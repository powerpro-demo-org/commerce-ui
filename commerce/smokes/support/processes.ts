/* eslint-disable @typescript-eslint/no-explicit-any */
import { db } from "@commerce/dev";
import { randomUUID as uuid } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

/*
 * The seeded processes (commerce/template/bpmn/) start on commerce's row facts (order.placed,
 * fulfillment.released, refund.requested): an order a smoke places starts whichever of them is current and Deployed.
 * Smokes pause those (withoutSeededProcesses) and, to run a process, publish a throwaway copy of the seed (publishCopy):
 * the same nodes and fact bindings, so the smoke's own rows start and reach the copy as they would the real one.
 */

/** The seeded processes' bpmn ids. */
export const SEED_PROCESSES = {
	order: "5a3f0a8e-0001-4c6e-9a51-000000000001",
	fulfillment: "5a3f0a8e-0001-4c6e-9a51-000000000002",
	refund: "5a3f0a8e-0001-4c6e-9a51-000000000003",
} as const;

const API = process.env.VITE_WORKFLOWS_API_URL;
const TOKEN = process.env.WORKFLOWS_API_TOKEN;

async function transition(versionId: string, action: string, options: object = {}): Promise<number> {
	if (!API || !TOKEN) throw new Error("VITE_WORKFLOWS_API_URL / WORKFLOWS_API_TOKEN must be set to change a version's lifecycle");
	const res = await fetch(`${API}/bpmn/lifecycle/transition`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
		body: JSON.stringify({ versionId, action, options }),
	});
	if (res.status !== 200) throw new Error(`${action} ${versionId}: ${res.status} ${await res.text()}`);
	return res.status;
}

async function waitFor(what: string, read: () => Promise<unknown>, timeoutMs = 20_000): Promise<void> {
	const until = Date.now() + timeoutMs;
	while (!(await read())) {
		if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 200));
	}
}

/**
 * Runs `body` with the seeded processes' current versions paused (those that are Deployed; their instances are left
 * alone), then resumes them, also when `body` fails: the orders a smoke places must not start the real processes (they
 * would mail made-up addresses, and be left waiting on rows the smoke deletes). Needs the workflows service only when
 * one of them is published.
 */
export async function withoutSeededProcesses<T>(body: () => Promise<T>): Promise<T> {
	const deployed: string[] = await db("bpmn as b")
		.join("bpmn_version as v", "v.id", "b.current_version_id")
		.whereIn("b.id", Object.values(SEED_PROCESSES))
		.where("v.status", "Deployed")
		.pluck("v.id");
	for (const versionId of deployed) await transition(versionId, "pause", { instances: "leave" });
	try {
		return await body();
	} finally {
		for (const versionId of deployed) await transition(versionId, "resume", { instances: "leave" });
	}
}

export interface ProcessCopy {
	bpmnId: string;
	versionId: string;
	slug: string;
}

const PACKAGE_BPMN = new URL("../../template/bpmn/", import.meta.url);

/** The version the package ships for a seeded process (its JSON's versions[0]): what a smoke tests, whatever is deployed. */
function packageVersionId(seedBpmnId: string): string {
	for (const file of readdirSync(PACKAGE_BPMN).filter((name) => name.endsWith(".json"))) {
		const process = JSON.parse(readFileSync(new URL(file, PACKAGE_BPMN), "utf8"));
		if (process.id === seedBpmnId) return process.versions[0].id;
	}
	throw new Error(`No package process ${seedBpmnId} in ${PACKAGE_BPMN.pathname}`);
}

/**
 * Publishes a copy of the version the package ships for a seeded process (installed, Draft or not -- not one someone
 * started since in the designer) under `name` -- nodes (with their fact bindings), edges, start event -- and makes it
 * current. Script nodes named in `stub` only leave a mark (`vars.mailed` gets their name), for
 * the steps that would really mail someone; `scripts` gives a node another body (an outcome a smoke can't cause). Call removeProcess(slug) before and after.
 */
export async function publishCopy(
	seedBpmnId: string,
	name: string,
	{ stub = [], scripts = {} }: { stub?: string[]; scripts?: Record<string, string> } = {},
): Promise<ProcessCopy> {
	const seed = await db("bpmn_version").where({ id: packageVersionId(seedBpmnId) }).first();
	const nodes = seed ? await db("bpmn_node").where({ bpmn_version_id: seed.id }) : [];
	if (!seed?.start_node_id || nodes.length === 0) throw new Error("Install the package's processes first: install.mjs commerce --target local --reset-template");
	const edges = await db("bpmn_edge").where({ bpmn_version_id: seed.id });
	const bpmnId = uuid();
	const versionId = uuid();
	const ids = new Map<string, string>(nodes.map((node: any) => [node.id, uuid()]));
	await db("bpmn").insert({ id: bpmnId, name, schema_id: db("bpmn").where({ id: seedBpmnId }).select("schema_id") });
	await db("bpmn_version").insert({ id: versionId, bpmn_id: bpmnId, name: "v1", status: "Draft" });
	await db("bpmn_node").insert(
		nodes.map((node: any) => {
			const payload = { ...(node.engine_payload ?? {}) };
			if (payload.attachedToRef) payload.attachedToRef = ids.get(payload.attachedToRef);
			if (stub.includes(node.name)) payload.script = { language: "javascript", body: `context.vars.mailed = [...(context.vars.mailed ?? []), ${JSON.stringify(node.name)}];` };
			if (scripts[node.name]) payload.script = { language: "javascript", body: scripts[node.name] };
			return { ...node, id: ids.get(node.id), bpmn_version_id: versionId, engine_payload: payload, created_at: undefined, updated_at: undefined };
		}),
	);
	await db("bpmn_edge").insert(
		edges.map((edge: any) => ({
			...edge,
			created_at: undefined,
			id: uuid(),
			bpmn_version_id: versionId,
			source_id: ids.get(edge.source_id),
			target_id: ids.get(edge.target_id),
		})),
	);
	// Who may act on its user tasks goes with them: a user task without a role can't be deployed (BP409).
	const roles = await db("role_permission_bpmn_node").whereIn("bpmn_node_id", [...ids.keys()]).select("bpmn_node_id", "role_id");
	if (roles.length) await db("role_permission_bpmn_node").insert(roles.map((role: any) => ({ bpmn_node_id: ids.get(role.bpmn_node_id), role_id: role.role_id })));
	await db("bpmn_version").where({ id: versionId }).update({ start_node_id: ids.get(seed.start_node_id) });
	await transition(versionId, "deploy", { setCurrent: true });
	await waitFor(`${name} to be current`, async () => (await db("bpmn").where({ id: bpmnId }).first())?.current_version_id === versionId);
	const { slug } = await db("bpmn").where({ id: bpmnId }).first("slug");
	return { bpmnId, versionId, slug };
}

/** Takes a copy down (its unfinished instances abandoned), so it starts nothing more. */
export async function downCopy({ bpmnId, versionId }: ProcessCopy): Promise<void> {
	await transition(versionId, "down", { instances: "abandon" });
	await waitFor("the copy to be down", async () => (await db("bpmn").where({ id: bpmnId }).first())?.current_version_id === null);
}

/** Deletes a process with everything it ran (a smoke's copy, by its slug). */
export async function removeProcess(slug: string): Promise<void> {
	const bpmn = await db("bpmn").where({ slug }).first();
	if (!bpmn) return;
	const instanceIds = db("bpmn_instance").where({ bpmn_id: bpmn.id }).select("id");
	// timers still due for its steps (a cancel window, a 2-day reminder)
	const stepIds = await db("bpmn_instance_step").whereIn("bpmn_instance_id", instanceIds).pluck("id");
	await db.raw("delete from pgmq.q_meta_dispatch where message->>'stepId' = any(?)", [stepIds]);
	await db("bpmn_user_task_inbox").whereIn("bpmn_instance_id", instanceIds).del();
	await db("bpmn_instance").where({ bpmn_id: bpmn.id }).update({ current_step_id: null });
	await db("bpmn_instance_step").whereIn("bpmn_instance_id", instanceIds).del();
	await db("bpmn_instance").where({ bpmn_id: bpmn.id }).del();
	await db("bpmn").where({ id: bpmn.id }).update({ current_version_id: null });
	// The diagrams cascade with their versions: a deployed version's nodes go no other way (bpmn_diagram_draft_only).
	await db("bpmn_version").where({ bpmn_id: bpmn.id }).del();
	await db("bpmn").where({ id: bpmn.id }).del();
}

/**
 * Drains meta_dispatch now: the database wakes the workflows service itself when the vault holds its URL, else a
 * 1-minute schedule does -- a smoke doesn't wait for that.
 */
export async function drain(): Promise<void> {
	await fetch(`${API}/meta-dispatch/drain`, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}` } });
}

/** The instance a copy started for a subject row (a fact started it, not the smoke), once it exists. */
export async function instanceFor(copy: ProcessCopy, rowId: string, timeoutMs = 20_000): Promise<string> {
	let id: string | undefined;
	await drain();
	await waitFor(`${copy.slug} to start for ${rowId}`, async () => (id = (await db("bpmn_instance").where({ bpmn_id: copy.bpmnId, row_id: rowId }).first("id"))?.id), timeoutMs);
	return id as string;
}
