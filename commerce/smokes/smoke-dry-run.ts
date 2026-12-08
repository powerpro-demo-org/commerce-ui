// Smoke test for commerce taking part in dry runs (T3 of backlog/docs/designs/2026-10-29-dry-run-design.html), against the real
// local database and RUNNING services (nitric start: workflows :9001):
//   pnpm tsx --env-file=.env commerce/smokes/smoke-dry-run.ts
//
//   - a BPMN dry run whose script captures the order (commerce's actions, by name): they run in the run's transaction,
//     so a later read in the same run sees it captured -- and afterwards the order still isn't; the trace shows each
//     action call, the js action's own calls inside it first
//   - a scenario that makes its own order (setup: commerce.test_order): placed, captured, gone afterwards;
//     test_order outside a dry run is refused (public.is_dry_run)
//   - the same capture live commits
// One order placed with the no-charge test provider (no Stripe call); the seeded processes are paused meanwhile.
// Everything it creates is removed at the end.
import { db } from "@commerce/dev";
import { v4 as uuid } from "uuid";
/** What POST /bpmn/dry-run answers, as far as this smoke reads it. */
type DryRunResult = { paths?: { status: string; error?: string; vars: Record<string, unknown>; effects: { kind: string; path?: string; args?: unknown[] }[] }[] };
import { addLineItem, createCart, initPaymentSession, placeOrder, setShippingMethod, updateCart } from "./support/shop";
import { withoutSeededProcesses } from "./support/processes";
import { loadSample, sample } from "./support/sample";
import { withStoredScript } from "@commerce/dev";
import { captureOrder } from "./support/actions";

const NAME = "Smoke Commerce Dry Run";
const WORKFLOWS = process.env.VITE_WORKFLOWS_API_URL;
const WORKFLOWS_TOKEN = process.env.WORKFLOWS_API_TOKEN;
const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };

let failed = 0;
const createdCarts: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

async function placedOrder(): Promise<string> {
	const { cartId, cart } = await createCart({ countryCode: "us" });
	createdCarts.push(cart.id);
	await addLineItem(cartId, { variantId: sample.variant.tote, quantity: 1 });
	await updateCart(cartId, { email: "dry-run@example.com", shippingAddress: ADDRESS });
	await setShippingMethod(cartId, { optionId: sample.shippingOption.usStd });
	await initPaymentSession(cartId, { providerId: sample.provider.system });
	const result = await placeOrder(cartId);
	if (!("order" in result)) throw new Error("the test provider should place the order right away");
	return result.order.id;
}

/** What the order's payment is, as stored. */
const storedStatus = async (orderId: string) => (await db("commerce.v_order_payment").where({ order_id: orderId }).first("status"))?.status;

/** A Draft that only runs a script: never published -- a dry run reads the database. */
async function scriptDraft(body: string, name = NAME) {
	const bpmnId = uuid();
	const versionId = uuid();
	const ids = { start: uuid(), script: uuid(), end: uuid() };
	await db("bpmn").insert({ id: bpmnId, name, schema_id: db.raw("(select id from public.meta_schema where physical_id = ?)", ["commerce"]) });
	await db("bpmn_version").insert({ id: versionId, bpmn_id: bpmnId, name: "v1", status: "Draft" });
	await db("bpmn_node").insert([
		{ id: ids.start, name: "Start", type: "bpmn:startEvent", engine_payload: {}, bpmn_version_id: versionId },
		{ id: ids.script, name: "Capture", type: "bpmn:scriptTask", engine_payload: { script: { language: "javascript", body } }, bpmn_version_id: versionId },
		{ id: ids.end, name: "End", type: "bpmn:endEvent", engine_payload: {}, bpmn_version_id: versionId },
	]);
	await db("bpmn_edge").insert([
		{ id: uuid(), source_id: ids.start, target_id: ids.script, type: "bpmn:sequenceFlow", engine_payload: {}, bpmn_version_id: versionId },
		{ id: uuid(), source_id: ids.script, target_id: ids.end, type: "bpmn:sequenceFlow", engine_payload: {}, bpmn_version_id: versionId },
	]);
	await db("bpmn_version").where({ id: versionId }).update({ start_node_id: ids.start });
	return { versionId, startId: ids.start };
}

async function removeDraft() {
	for (const bpmn of await db("bpmn").where("name", "like", `${NAME}%`)) await removeBpmn(bpmn.id);
}

async function removeBpmn(id: string) {
	const bpmn = { id };
	// The diagrams cascade with their versions (bpmn_diagram_draft_only).
	await db("bpmn_version").where({ bpmn_id: bpmn.id }).del();
	await db("bpmn").where({ id: bpmn.id }).del();
}

async function removeOrders() {
	const orders = await db("commerce.order").whereIn("cart_id", createdCarts).pluck("id");
	await db("commerce.payment").whereIn("order_id", orders).delete();
	await db("commerce.payment_collection").whereIn("cart_id", createdCarts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", createdCarts).delete();
	await db("commerce.customer").where({ email: "dry-run@example.com" }).delete();
}

async function run() {
	await loadSample();
	await removeDraft();
	const orderId = await placedOrder();
	check("placed: authorized", await storedStatus(orderId), "authorized");

	// ---- a BPMN dry run calling commerce: the trace has the real answer, nothing stays ----
	const { versionId, startId } = await scriptDraft(
		`const id = context.vars.orderId; context.vars.before = (await context.api.actions.call("commerce.order_payment", { orderId: id })).status; context.vars.after = (await context.api.actions.call("commerce.payment_capture", { orderId: id })).status; context.vars.reread = (await context.api.actions.call("commerce.order_payment", { orderId: id })).status;`,
	);
	await db("bpmn_scenario").insert({ bpmn_node_id: startId, name: "the order", behaviour: JSON.stringify([{ kind: "fact", payload: { orderId } }]) });
	const res = await fetch(`${WORKFLOWS}/bpmn/dry-run`, {
		method: "POST",
		headers: { "content-type": "application/json", authorization: `Bearer ${WORKFLOWS_TOKEN}` },
		body: JSON.stringify({ versionId }),
	});
	const path = ((await res.json()) as DryRunResult).paths?.[0];
	check(
		"dry run: completed, captured inside it, and the next read in the run sees it",
		{ status: path?.status, before: path?.vars.before, after: path?.vars.after, reread: path?.vars.reread, error: path?.error },
		{ status: "completed", before: "authorized", after: "captured", reread: "captured", error: undefined },
	);
	check(
		"dry run: every action call in the trace, the capture's own calls first",
		path?.effects.filter((e) => e.kind === "call").map((e) => `${(e as { path: string }).path}:${(e as { args: unknown[] }).args[0]}`),
		[
			"actions.call:commerce.order_payment",
			"actions.call:commerce.payment_capture_start",
			"actions.call:commerce.order_payment",
			"actions.call:commerce.payment_capture",
			"actions.call:commerce.order_payment",
		],
	);
	check("dry run: the order is still authorized", await storedStatus(orderId), "authorized");

	// ---- a scenario makes its own order: nothing real is needed, and nothing stays ----
	const setup = `return await context.api.actions.call("commerce.test_order", { items: [{ variantId: ${JSON.stringify(sample.variant.tote)} }] });`;
	const { versionId: ownVersion, startId: ownStart } = await scriptDraft(
		`const id = context.vars.id; context.vars.before = (await context.api.actions.call("commerce.order_payment", { orderId: id })).status; context.vars.after = (await context.api.actions.call("commerce.payment_capture", { orderId: id })).status;`,
		`${NAME} (own order)`,
	);
	await db("bpmn_scenario").insert({ bpmn_node_id: ownStart, name: "test order", behaviour: JSON.stringify([{ kind: "fact", setup }]) });
	const own = await fetch(`${WORKFLOWS}/bpmn/dry-run`, {
		method: "POST",
		headers: { "content-type": "application/json", authorization: `Bearer ${WORKFLOWS_TOKEN}` },
		body: JSON.stringify({ versionId: ownVersion }),
	});
	const ownPath = ((await own.json()) as DryRunResult).paths?.[0];
	check("own order: placed in the run, captured", { status: ownPath?.status, before: ownPath?.vars.before, after: ownPath?.vars.after, error: ownPath?.error }, { status: "completed", before: "authorized", after: "captured", error: undefined });
	check("own order: gone afterwards", Number((await db("commerce.order").where({ id: String(ownPath?.vars.id) }).count("* as n").first())?.n), 0);
	const refused = await withStoredScript(setup, (scriptSha256) =>
		fetch(`${WORKFLOWS}/dynamic-script/execute`, {
			method: "POST",
			headers: { "content-type": "application/json", authorization: `Bearer ${WORKFLOWS_TOKEN}` },
			body: JSON.stringify({ scriptSha256, context: {} }),
		}),
	);
	check("test_order live: refused", JSON.stringify(await refused.json()).includes("only be placed in a dry run"), true);

	// ---- live, the same capture is real ----
	const live = await captureOrder(orderId);
	check("live capture: captured", live.status, "captured");
	check("live capture: stored", await storedStatus(orderId), "captured");
}

withoutSeededProcesses(run)
	.catch((error) => {
		failed++;
		console.error(error);
	})
	.finally(async () => {
		await removeDraft().catch((error) => console.error("cleanup failed:", error));
		await removeOrders().catch((error) => console.error("cleanup failed:", error));
		await db.destroy();
		console.log(failed ? `\n${failed} FAILED` : "\nall passed");
		process.exit(failed ? 1 : 0);
	});
