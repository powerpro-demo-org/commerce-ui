/* eslint-disable @typescript-eslint/no-explicit-any */
import { db } from "@commerce/dev";
import { withStoredScript } from "@commerce/dev";
import { drain } from "./processes";

/*
 * Driving the real processes from outside, as staff's buttons and the running timers do. Everything here waits: a
 * process runs after the commit, in the workflows service.
 */

const API = process.env.VITE_WORKFLOWS_API_URL;
const TOKEN = process.env.WORKFLOWS_API_TOKEN;
const TIMEOUT_MS = 90_000;
const POLL_MS = 250;
/** Polls between two drains: the queue would otherwise wait for its 1-minute schedule. */
const DRAIN_EVERY = 8;

async function post(path: string, body: unknown) {
	const res = await fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body) });
	if (res.status !== 200) throw new Error(`${path}: ${res.status} ${await res.text()}`);
	return res.json().catch(() => null);
}

/** Runs a script inside the workflows service, where `context.api` is the real Action API. */
const runScript = (script: string) => withStoredScript(script, (scriptSha256) => post("/dynamic-script/execute", { scriptSha256, context: {} }));

async function waitFor<T>(what: string, read: () => Promise<T | undefined | null | false>): Promise<T> {
	const until = Date.now() + TIMEOUT_MS;
	for (let poll = 1; ; poll++) {
		const value = await read();
		if (value) return value;
		if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
		if (poll % DRAIN_EVERY === 0) await drain();
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
}

const stepsOf = async (instanceId: string): Promise<string[]> =>
	(await db("bpmn_instance_step").where({ bpmn_instance_id: instanceId }).orderBy("created_at").select("name", "status")).map((step) => `${step.name}:${step.status}`);

/** A call between the services that didn't connect (seen once in a run, cause unknown). The processes' scripts say what to do: Retry, it is idempotent. */
const NOT_CONNECTED = "fetch failed";
const MAX_RETRIES = 3;
/** The failed steps already retried, by instance. A retry keeps the failed step and makes a new one. */
const retried = new Map<string, Set<string>>();

/** What staff's Retry does, for a call that didn't connect. Answers false when this failure isn't one to retry. */
async function retriedAfterNotConnecting(instanceId: string, failed: { id: string; name: string; context: any }): Promise<boolean> {
	if (failed.context?.error !== NOT_CONNECTED) return false;
	const steps = retried.get(instanceId) ?? new Set<string>();
	retried.set(instanceId, steps);
	if (steps.has(failed.id)) return true;
	if (steps.size >= MAX_RETRIES) return false;
	steps.add(failed.id);
	console.warn(`Retrying instance ${instanceId} at "${failed.name}": ${NOT_CONNECTED}`);
	await runScript(`await context.api.bpmn.retry(${JSON.stringify(instanceId)});`);
	return true;
}

/** Stops the wait the moment an instance fails, saying which step and why. */
async function assertNotFailed(instanceId: string) {
	const instance = await db("bpmn_instance").where({ id: instanceId }).first("status");
	if (instance?.status !== "Error") return;
	const failed = await db("bpmn_instance_step").where({ bpmn_instance_id: instanceId, status: "Error" }).orderBy("created_at", "desc").first("id", "name", "context");
	if (await retriedAfterNotConnecting(instanceId, failed)) return;
	throw new Error(`Instance ${instanceId} failed at "${failed?.name}": ${JSON.stringify(failed?.context)}\nits steps: ${JSON.stringify(await stepsOf(instanceId))}`);
}

/** The instance a fact started for a subject row. */
export async function instanceOf(bpmnId: string, rowId: string): Promise<string> {
	await drain();
	return waitFor(`the process ${bpmnId} to start for ${rowId}`, async () => (await db("bpmn_instance").where({ bpmn_id: bpmnId, row_id: rowId }).first("id"))?.id);
}

/** Waits until the instance has passed through one of `anyOf` ("<name>:<status>"). */
export async function reached(instanceId: string, ...anyOf: string[]): Promise<void> {
	await waitFor(`${anyOf.join(" or ")} in ${instanceId}`, async () => {
		await assertNotFailed(instanceId);
		const steps = await stepsOf(instanceId);
		if (anyOf.some((step) => steps.includes(step))) return true;
		const instance = await db("bpmn_instance").where({ id: instanceId }).first("status");
		if (instance?.status === "Completed") throw new Error(`Instance ${instanceId} ended without ${anyOf.join(" or ")}: ${JSON.stringify(steps)}`);
		return false;
	});
}

export async function finished(instanceId: string): Promise<void> {
	await waitFor(`${instanceId} to finish`, async () => {
		await assertNotFailed(instanceId);
		return (await db("bpmn_instance").where({ id: instanceId }).first("status"))?.status === "Completed";
	});
}

/** Fires the cancel window's timer now, what "Fire timer now" does for staff. Already fired on its own: nothing to do. */
export async function fireCancelWindow(instanceId: string): Promise<void> {
	const step = await db("bpmn_instance_step").where({ bpmn_instance_id: instanceId, name: "Cancel window", status: "Waiting" }).first("id");
	if (step) await post("/bpmn/timers/fire", { stepId: step.id });
}

/** What the task forms do: completes the instance's waiting task. */
export async function completeTask(instanceId: string, stepName: string, variables: Record<string, unknown>): Promise<void> {
	await reached(instanceId, `${stepName}:Waiting`);
	const task: any = await waitFor(`the task "${stepName}"`, () => db("bpmn_user_task_inbox").where({ bpmn_instance_id: instanceId, name: stepName }).first("bpmn_instance_step_id"));
	await runScript(`await context.api.bpmn.completeTask(${JSON.stringify(task.bpmn_instance_step_id)}, ${JSON.stringify(variables)});`);
}

/** Pauses an instance waiting at `stepName`: what it waits for stays unanswered. */
export async function pause(instanceId: string, stepName: string): Promise<void> {
	await runScript(`return await context.api.bpmn.pause(${JSON.stringify(instanceId)});`);
	await reached(instanceId, `${stepName}:Pause`);
}

/** Until nothing due is left in the queue: the last facts have reached their processes. */
export async function queueSettled(): Promise<void> {
	let quiet = 0;
	await waitFor("the queue to settle", async () => {
		await drain();
		const { rows } = await db.raw("select count(*) as n from pgmq.q_meta_dispatch where vt <= now()");
		quiet = Number(rows[0].n) === 0 ? quiet + 1 : 0;
		return quiet >= 3;
	});
}
