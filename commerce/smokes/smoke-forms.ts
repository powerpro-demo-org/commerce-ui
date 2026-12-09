// Smoke test for commerce's forms (TASK-39; moved from the platform's smoke-forms in TASK-96.6). No database, no
// services: reads the package and runs each button's script with the platform's api replaced by a recorder.
//   pnpm tsx commerce/smokes/smoke-forms.ts
//   - every form a board or a BPMN node names exists (commerce's own, or one of the platform's it names below);
//     every showWhen names a field of its form
//   - a form with a fixed choice does what each value says, and refuses any other value before touching anything:
//     the value comes from the request, so it can be forged
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const AsyncFunction = (async () => {}).constructor as new (...args: string[]) => (...args: unknown[]) => Promise<unknown>;
const checks: string[] = [];
const check = (ok: boolean, what: string, got?: unknown) => checks.push(`${ok ? "PASS" : "FAIL"} ${what}${ok || got === undefined ? "" : `: ${JSON.stringify(got)}`}`);

/** The platform's forms commerce's boards open (commerce requires the platform app, which installs them). */
const PLATFORM_FORMS: Record<string, string> = { "5a3f0a8e-000a-4c6e-9a51-000000000002": "Manage instance" };

type Json = Record<string, any>;
const readJson = (dir: string): Json[] =>
	readdirSync(dir)
		.filter((name) => name.endsWith(".json"))
		.map((name) => ({ dir, ...JSON.parse(readFileSync(join(dir, name), "utf8")) }));
const forms = [...readJson(join(APP, "template", "forms")), ...readJson(join(APP, "managed", "forms"))];
const byId = new Map(forms.map((form) => [form.id as string, form]));
const byTitle = new Map(forms.map((form) => [form.title as string, form]));

check(byId.size === forms.length, "no two forms share an id");
check(!forms.some((form) => PLATFORM_FORMS[form.id]), "no commerce form takes a platform form's id");

// --- References ---
const missing: string[] = [];
// The forms a view's clicks name (its columns', custom columns', footer buttons'); a form the row names ({{ thisRow.x }}) is no reference.
const clickForm = ({ onClick }: Json): string[] => (onClick?.kind === "open-form" && !onClick.formId.includes("{{") ? [onClick.formId] : []);
const viewForms = (view: Json): string[] =>
	[...(view.columns ?? []), ...(view.customColumns ?? []), ...(view.tableActions ?? [])].flatMap(clickForm).concat((view.drilldowns ?? []).flatMap(viewForms));
const known = (id: string) => byId.has(id) || id in PLATFORM_FORMS;
for (const board of readJson(join(APP, "template", "dockviews"))) {
	for (const id of (board.panels as Json[]).flatMap(viewForms)) if (!known(id)) missing.push(`${board.name}: ${id}`);
}
for (const process of readJson(join(APP, "template", "bpmn"))) {
	for (const version of process.versions) for (const node of version.nodes) if (node.form && !known(node.form)) missing.push(`${process.name} / ${node.name}: ${node.form}`);
}
check(missing.length === 0, "every form a board or a BPMN node names exists", missing);

const badShowWhen = forms.flatMap((form) =>
	((form.fields ?? []) as Json[])
		.filter((field) => field.showWhen && !(form.fields as Json[]).some((other) => other.name === field.showWhen.field))
		.map((field) => `${form.title}.${field.name}`),
);
check(badShowWhen.length === 0, "every showWhen names a field of its form", badShowWhen);

// --- Scripts ---
type Call = { path: string; args: any[] };
type Run = { calls: Call[]; error?: string };

/** What db.query reads: the fulfillment's provider comes from the database, not from the request. */
const PROVIDERS: Record<string, { code: string; name: string }> = { "p-manual": { code: "manual", name: "Manual" }, "p-acme": { code: "acme", name: "Acme" } };
const FORGED = ["delete", "constructor", "__proto__", "toString", "", undefined, null];

/** Runs a form's button script with `row` as thisRow: what it called on the api, and the error it threw. */
async function run(title: string, row: Json, instance: Json | null = null): Promise<Run> {
	const form = byTitle.get(title);
	if (!form) return { calls: [], error: `no form "${title}"` };
	const script = readFileSync(join(form.dir, form.button.script), "utf8");
	const calls: Call[] = [];
	const record =
		(path: string) =>
		async (...args: any[]) =>
			calls.push({ path, args });
	const api = {
		bpmn: {
			pause: record("bpmn.pause"),
			resume: record("bpmn.resume"),
			retry: record("bpmn.retry"),
			completeTask: record("bpmn.completeTask"),
			findInstance: async () => instance,
		},
		db: {
			row: { update: record("db.row.update"), insert: record("db.row.insert") },
			query: { commerce: { fulfillment_provider: { findFirst: async ({ where }: Json) => PROVIDERS[where.id] ?? null } } },
		},
	};
	try {
		await new AsyncFunction("context", script)({ thisRow: row, api, currentUser: { id: "user-1" } });
		return { calls };
	} catch (error) {
		return { calls, error: (error as Error).message };
	}
}

async function refusesForged(title: string, field: string, base: Json = {}) {
	for (const value of FORGED) {
		const { calls, error } = await run(title, { ...base, [field]: value });
		check(!!error && calls.length === 0, `${title}: ${JSON.stringify(value) ?? "no value"} is refused, nothing runs`, { calls, error });
	}
}

const refused = (result: Run) => !!result.error && result.calls.length === 0;
const paths = (result: Run) => result.calls.map((call) => call.path);

async function main() {
	// Update fulfillment
	const manual = { id: "f1", provider_id: "p-manual", ship_carrier: "UPS", ship_tracking_number: "1Z", ship_tracking_url: "u", fail_reason: "lost" };
	const shipped = await run("Update fulfillment", { ...manual, new_status: "shipped" });
	check(shipped.calls[0]?.args[0]?.data?.status === "shipped" && shipped.calls[0].args[0].data.carrier === "UPS", "Update fulfillment: shipped writes the carrier", shipped);
	const delivered = await run("Update fulfillment", { ...manual, new_status: "delivered" });
	check(JSON.stringify(delivered.calls[0]?.args[0]?.data) === '{"status":"delivered"}', "Update fulfillment: delivered writes only the status", delivered);
	const failed = await run("Update fulfillment", { ...manual, new_status: "failed" });
	check(failed.calls[0]?.args[0]?.data?.failure_reason === "lost", "Update fulfillment: failed writes the reason", failed);
	await refusesForged("Update fulfillment", "new_status", manual);
	const forgedStatus = await run("Update fulfillment", { ...manual, new_status: "canceled" });
	check(refused(forgedStatus), "Update fulfillment: a real status it doesn't offer is refused", forgedStatus);
	const provider = await run("Update fulfillment", { ...manual, provider_id: "p-acme", new_status: "shipped" });
	check(refused(provider), "Update fulfillment: another provider's is refused", provider);

	// Review refund
	for (const decision of ["approve", "reject"]) {
		const result = await run("Review refund", { bpmn_instance_step_id: "s1", decision, decision_note: "n" });
		const [step, answer] = result.calls[0]?.args ?? [];
		check(step === "s1" && answer?.decision === decision && answer?.decisionNote === "n" && answer?.decidedBy === "user-1", `Review refund: ${decision}`, result);
	}
	await refusesForged("Review refund", "decision", { bpmn_instance_step_id: "s1" });

	// Resolve refund
	for (const decision of ["retry", "give_up"]) {
		const result = await run("Resolve refund", { bpmn_instance_step_id: "s1", decision });
		check(result.calls[0]?.args[1]?.decision === decision, `Resolve refund: ${decision}`, result);
	}
	await refusesForged("Resolve refund", "decision", { bpmn_instance_step_id: "s1" });
	const approveHere = await run("Resolve refund", { bpmn_instance_step_id: "s1", decision: "approve" });
	check(refused(approveHere), "Resolve refund: approve isn't its to answer", approveHere);

	// Resolve fulfillment
	const retry = await run("Resolve fulfillment", { bpmn_instance_step_id: "s1", decision: "retry" });
	check(retry.calls[0]?.args[1]?.decision === "retry", "Resolve fulfillment: retry", retry);
	const reroute = await run("Resolve fulfillment", { bpmn_instance_step_id: "s1", decision: "reroute", reroute_location_id: "l1" });
	check(reroute.calls[0]?.args[1]?.rerouteTo === "l1", "Resolve fulfillment: reroute names the location", reroute);
	const nowhere = await run("Resolve fulfillment", { bpmn_instance_step_id: "s1", decision: "reroute" });
	check(refused(nowhere), "Resolve fulfillment: reroute needs a location", nowhere);
	await refusesForged("Resolve fulfillment", "decision", { bpmn_instance_step_id: "s1" });

	// Handle cancel request
	const paused = await run("Handle cancel request", { id: "o1", cancel_action: "resume" }, { id: "i1", status: "Pause" });
	check(paths(paused).join() === "bpmn.resume" && paused.calls[0].args[0] === "i1", "Handle cancel request: resume a paused process", paused);
	const errored = await run("Handle cancel request", { id: "o1", cancel_action: "retry" }, { id: "i1", status: "Error" });
	check(paths(errored).join() === "bpmn.retry", "Handle cancel request: retry a failed process", errored);
	const wrong = await run("Handle cancel request", { id: "o1", cancel_action: "resume" }, { id: "i1", status: "Running" });
	check(refused(wrong), "Handle cancel request: resume refuses a process that isn't paused", wrong);
	const direct = await run("Handle cancel request", { id: "o1", cancel_action: "cancel" });
	check(direct.calls[0]?.args[0]?.data?.cancel_reason === "customer_request", "Handle cancel request: cancel with no process", direct);
	const blocked = await run("Handle cancel request", { id: "o1", cancel_action: "cancel" }, { id: "i1", status: "Running" });
	check(refused(blocked), "Handle cancel request: cancel refuses while a process can still act", blocked);
	await refusesForged("Handle cancel request", "cancel_action", { id: "o1" });
}

main()
	.catch((error) => checks.push(`FAIL ${(error as Error).stack}`))
	.finally(() => {
		for (const line of checks) console.log(line);
		const failed = checks.filter((line) => line.startsWith("FAIL")).length;
		console.log(failed ? `smoke-forms: ${failed} FAILED` : `smoke-forms: ${checks.length} checks passed`);
		process.exit(failed ? 1 : 0);
	});
