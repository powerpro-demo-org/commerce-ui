/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test for the Order Process (commerce/template/bpmn/order-process.json) deciding when
// a payment is captured and the fulfillments are released, through commerce's actions. Against the real local database and
// RUNNING services (nitric start: workflows :9001). The seeded processes are paused while it runs; a
// throwaway copy of the Order Process is published instead, and the orders it places start it through order.placed.
// The shopper's emails are commerce's subscriptions (A5.4), read back from Mailpit:
//   storefront order -> confirmed, captured, waits out the cancel window; window over -> released;
//   commerce failing (order row locked) -> instance Error on "Release fulfillments", api.bpmn.retry -> released once;
//   commerce refusals a script can catch (RowRuleError: unknown order CM404, capture of a released authorization CM409);
//   a capture refused -> "Capture failed" (staff) -> cancel -> the order canceled, the shopper mailed (subscriptions).
//   pnpm tsx --env-file=.env commerce/smokes/smoke-order-process.ts
// Orders are placed with the no-charge test provider. Everything it creates is removed at the end.
import { db } from "@commerce/dev";
import { releasedFulfillments as releasedOf } from "./support/rows";
import { addLineItem, createCart, initPaymentSession, placeOrder, setShippingMethod, updateCart } from "./support/shop";
import { downCopy, instanceFor, publishCopy, removeProcess, SEED_PROCESSES, withoutSeededProcesses } from "./support/processes";
import { loadSample, sample } from "./support/sample";
import { withStoredScript } from "@commerce/dev";
import { displayIdOf, mailTo } from "./support/mail";

const NAME = "Smoke Order Process";
/** The order process's "Capture failed" task form (template/forms/resolve-capture.json). */
const CAPTURE_FAILED_FORM = "5a3f0a8e-000a-4c6e-9a51-00000000001d";
const SLUG = "smoke-order-process";
const API = process.env.VITE_WORKFLOWS_API_URL;
const TOKEN = process.env.WORKFLOWS_API_TOKEN;
const EMAIL = "process@example.com";
const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };

let failed = 0;
const createdCarts: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

async function post(path: string, body: unknown): Promise<{ status: number; json: any }> {
	const res = await fetch(`${API}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
		body: JSON.stringify(body),
	});
	return { status: res.status, json: await res.json().catch(() => null) };
}

/** Runs a script inside the workflows service, where `context.api` is the real Action API. */
const runScript = (script: string) => withStoredScript(script, (scriptSha256) => post("/dynamic-script/execute", { scriptSha256, context: {} }));

async function waitFor<T>(what: string, read: () => Promise<T | undefined | null | false>, timeoutMs = 20_000): Promise<T> {
	const until = Date.now() + timeoutMs;
	for (;;) {
		const value = await read();
		if (value) return value;
		if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 200));
	}
}

async function placedOrder(): Promise<string> {
	const { cartId, cart } = await createCart({ countryCode: "us" });
	createdCarts.push(cart.id);
	await addLineItem(cartId, { variantId: sample.variant.tote, quantity: 1 });
	await updateCart(cartId, { email: EMAIL, shippingAddress: ADDRESS });
	await setShippingMethod(cartId, { optionId: sample.shippingOption.usStd });
	await initPaymentSession(cartId, { providerId: sample.provider.system });
	const result = await placeOrder(cartId);
	if (!("order" in result)) throw new Error("the test provider should place the order right away");
	return result.order.id;
}

const paymentOf = async (orderId: string) => (await runScript(`return await context.api.actions.call("commerce.order_payment", { orderId: ${JSON.stringify(orderId)} });`)).json?.result;
const stepsOf = async (instanceId: string) =>
	(await db("bpmn_instance_step").where({ bpmn_instance_id: instanceId }).orderBy("created_at").select("name", "status")).map((s) => `${s.name}:${s.status}`);

/** Waits until the instance's last step is `last` ("<name>:<status>"), or it is in Error. */
async function reached(instanceId: string, last: string) {
	await waitFor(`${last} in ${instanceId}`, async () => {
		const steps = await stepsOf(instanceId);
		return steps.at(-1) === last || (await db("bpmn_instance").where({ id: instanceId }).first())?.status === "Error";
	});
	return db("bpmn_instance").where({ id: instanceId }).first();
}

/** Fires the cancel window's timer now (what "Fire timer now" does for staff). */
async function windowOver(instanceId: string) {
	const step = await db("bpmn_instance_step").where({ bpmn_instance_id: instanceId, name: "Cancel window", status: "Waiting" }).first();
	return (await post("/bpmn/timers/fire", { stepId: step.id })).status;
}

const UP_TO_WINDOW = [
	"Order placed:Completed",
	"Which channel?:Completed",
	"Capture payment:Completed",
	"Captured?:Completed",
	"Cancel window:Waiting",
];

async function run() {
	// ---- commerce refusals a script can catch (before the copy: these orders start nothing) --------
	const missing = await runScript(`try { await context.api.actions.call("commerce.payment_capture", { orderId: "00000000-0000-4000-8000-000000000000" }); } catch (e) { return { name: e.name, code: e.code }; }`);
	check("unknown order: a RowRuleError CM404", missing.json?.result, { name: "RowRuleError", code: "CM404" });
	const releasedAuth = await placedOrder();
	await db("commerce.payment").where({ order_id: releasedAuth }).update({ canceled_at: db.fn.now() });
	const refused = await runScript(`try { await context.api.actions.call("commerce.payment_capture", { orderId: ${JSON.stringify(releasedAuth)} }); } catch (e) { return { name: e.name, code: e.code }; }`);
	check("authorization released: a RowRuleError CM409 (Capture payment records it, the process ends)", refused.json?.result, { name: "RowRuleError", code: "CM409" });

	const copy = await publishCopy(SEED_PROCESSES.order, NAME);

	// ---- storefront: confirmed, captured, the cancel window, released --------------------------------
	const orderId = await placedOrder();
	const instanceId = await instanceFor(copy, orderId);
	const waiting = await reached(instanceId, "Cancel window:Waiting");
	check("order.placed started it: subject the order, vars.order the row", [waiting.row_id, waiting.context?.order?.id, waiting.context?.order?.status], [orderId, orderId, "pending"]);
	check("storefront: captured, waiting out the window", [await stepsOf(instanceId), waiting.context?.capture?.status, (await paymentOf(orderId))?.status], [UP_TO_WINDOW, "captured", "captured"]);
	const number = await displayIdOf(orderId);
	const confirmation = await mailTo(EMAIL, `Order #${number} confirmed`);
	check("the shopper's confirmation (subscription to the order's customer): subject, number, total", [confirmation?.subject.endsWith(" confirmed - " + (process.env.VITE_ORG_NAME || "Workspace")), confirmation?.text.includes(`Order **#${number}** is confirmed`), confirmation?.html.includes("You get this email because you shopped at")], [true, true, true]);
	check("in the window: nothing released", await releasedOf(orderId), 0);
	check("window over fired", await windowOver(instanceId), 200);
	const released = await reached(instanceId, "All shipped:Waiting");
	check("window over -> released, waits for order.fulfilled", [(await stepsOf(instanceId)).slice(-4), released.context?.release?.released, await releasedOf(orderId)], [
		["Window over:Completed", "Release fulfillments:Completed", "Cancel asked?:Completed", "All shipped:Waiting"], true, 1,
	]);

	// ---- commerce failing: instance Error, retried -> released exactly once ---------------------------
	const lockedOrder = await placedOrder();
	const lockedId = await instanceFor(copy, lockedOrder);
	await reached(lockedId, "Cancel window:Waiting");
	const trx = await db.transaction();
	try {
		await trx.raw("select id from commerce.order where id = ? for update", [lockedOrder]); // the script's row write gives up after its lock_timeout (3s) -> the step fails
		check("window over fired (order row locked)", await windowOver(lockedId), 200);
		const failedInstance = await reached(lockedId, "never");
		check("commerce failing: instance Error on Release fulfillments", [failedInstance.status, (await stepsOf(lockedId)).at(-1)], ["Error", "Release fulfillments:Error"]);
	} finally {
		await trx.rollback();
	}
	check("...nothing released", await releasedOf(lockedOrder), 0);
	check("retry accepted", (await runScript(`await context.api.bpmn.retry(${JSON.stringify(lockedId)});`)).status, 200);
	await reached(lockedId, "All shipped:Waiting");
	check("retried: the failed step kept, the new one Completed, released once", [(await stepsOf(lockedId)).slice(-4), await releasedOf(lockedOrder)], [
		["Release fulfillments:Error", "Release fulfillments:Completed", "Cancel asked?:Completed", "All shipped:Waiting"], 1,
	]);
	await downCopy(copy);
	await removeProcess(SLUG);

	// ---- capture refused -> staff decide (Capture failed): cancel ------------------------------------
	// A refusal the test provider can't give: the copy's Capture payment records one, as the real script does.
	const refusing = await publishCopy(SEED_PROCESSES.order, NAME, {
		scripts: { "Capture payment": `context.vars.capture = { refused: "The authorization was released", at: new Date().toISOString() };` },
	});
	const refusedOrder = await placedOrder();
	const refusedId = await instanceFor(refusing, refusedOrder);
	await reached(refusedId, "Capture failed:Waiting");
	check("capture refused -> Capture failed waits for staff", (await stepsOf(refusedId)).slice(-3), ["Capture payment:Completed", "Captured?:Completed", "Capture failed:Waiting"]);
	const task = await db("bpmn_user_task_inbox").where({ bpmn_instance_id: refusedId }).first();
	check("...in the inbox with its form", task?.form_definition_id, CAPTURE_FAILED_FORM);
	await runScript(`await context.api.bpmn.completeTask(${JSON.stringify(task.bpmn_instance_step_id)}, { decision: "cancel" });`);
	const canceled = await reached(refusedId, "Canceled:Completed");
	check("...cancel -> the order canceled (staff_request)", [
		(await stepsOf(refusedId)).slice(-4), canceled.context?.canceled?.reason, (await db("commerce.order").where({ id: refusedOrder }).first()).status,
	], [
		["Retry or cancel?:Completed", "Cancel order:Completed", "Canceled?:Completed", "Canceled:Completed"],
		"staff_request",
		"canceled",
	]);
	const cancellation = await mailTo(EMAIL, `Order #${await displayIdOf(refusedOrder)} canceled`);
	check("...the shopper mailed, worded by the reason", cancellation?.text.includes("We're sorry: we had to cancel order"), true);
	await downCopy(refusing);
}

async function cleanup() {
	await removeProcess(SLUG);
	const orders = await db("commerce.order").whereIn("cart_id", createdCarts).pluck("id");
	await db("commerce.payment").whereIn("order_id", orders).delete();
	await db("commerce.payment_collection").whereIn("cart_id", createdCarts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", createdCarts).delete();
	await db("commerce.customer").where({ email: EMAIL }).delete();
}

(async () => {
	await removeProcess(SLUG);
	try {
		await loadSample();
		if (!API || !TOKEN) throw new Error("VITE_WORKFLOWS_API_URL / WORKFLOWS_API_TOKEN must be set");
		await withoutSeededProcesses(run);
	} catch (error) {
		failed++;
		console.error(error);
	} finally {
		await cleanup();
		await db.destroy();
		console.log(failed ? `\n${failed} FAILED` : "\nall passed");
		process.exit(failed ? 1 : 0);
	}
})();
