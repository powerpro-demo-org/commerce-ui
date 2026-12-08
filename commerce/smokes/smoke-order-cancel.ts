/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test for the shopper canceling an order: the request (fn_customer_order_cancel_request sets
// cancel_requested_at -- the row fact order.cancel_requested) and the Order Process acting on it in its cancel window.
// Against the real local database and RUNNING services (nitric start: workflows :9001). The seeded
// processes are paused while it runs; a throwaway copy of the Order Process is published instead, and the orders it
// places start it through order.placed (the shopper's emails are subscriptions, read back from Mailpit):
//   request in the window -> the fact reaches the waiting copy (correlation subject_row) -> refunded in full,
//   canceled (payment, stock, fulfillment), mailed; a second request changes nothing (one fact);
//   window over -> released: the shopper can no longer ask, staff can't cancel (refund instead).
//   pnpm tsx --env-file=.env commerce/smokes/smoke-order-cancel.ts
// Orders are placed with the no-charge test provider. Everything it creates is removed at the end.
import { db, RowRuleError } from "@commerce/dev";
import { addLineItem, createCart, initPaymentSession, placeOrder, setShippingMethod, updateCart } from "./support/shop";
import { ACTION, DoorError, call, shopperSession } from "./support/door";
import { downCopy, drain, instanceFor, publishCopy, removeProcess, SEED_PROCESSES, withoutSeededProcesses } from "./support/processes";
import { loadSample, sample } from "./support/sample";
import { withStoredScript } from "@commerce/dev";
import { displayIdOf, mailTo } from "./support/mail";

const NAME = "Smoke Order Cancel";
const SLUG = "smoke-order-cancel";
const API = process.env.VITE_WORKFLOWS_API_URL;
const TOKEN = process.env.WORKFLOWS_API_TOKEN;
const EMAIL = "smoke-cancel@example.com";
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

async function outcome(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
		return "resolved";
	} catch (error) {
		return error instanceof DoorError || error instanceof RowRuleError ? `${error.status} ${error.message}` : String(error);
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

const storeOrder = async (orderId: string) => (await db.raw("select commerce.store_order(?) as o", [orderId])).rows[0].o;
const reservations = async (orderId: string) =>
	Number((await db.raw("select count(*) as n from commerce.reservation r join commerce.order_line_item li on li.id = r.order_line_item_id where li.order_id = ?", [orderId])).rows[0].n);
const fulfillmentsOf = (orderId: string) => db("commerce.fulfillment").where({ order_id: orderId }).select("status", "released");

async function run() {
	await loadSample();
	const copy = await publishCopy(SEED_PROCESSES.order, NAME);
	// The shopper signs in on the storefront's door (a code from Mailpit) and asks there, as commerce/storefront does.
	const sessionToken = await shopperSession(EMAIL);

	// ---- the shopper asks in the window: the fact reaches the waiting process ------------------------
	const orderId = await placedOrder();
	const instanceId = await instanceFor(copy, orderId);
	await reached(instanceId, "Cancel window:Waiting");
	const before = await storeOrder(orderId);
	check("in the window: captured, cancelable, stock reserved", [before.payment.status, before.cancelable, (await reservations(orderId)) > 0], ["captured", true, true]);
	const requested = (await call(sessionToken, ACTION.orderCancel, { orderId })).order;
	check("request: recorded, no longer cancelable, still pending", [!!requested.cancelRequestedAt, requested.cancelable, requested.status], [true, false, "pending"]);
	const requestedAt = (await db("commerce.order").where({ id: orderId }).first()).cancel_requested_at.toISOString();
	await call(sessionToken, ACTION.orderCancel, { orderId });
	check("request again: idempotent (cancel_requested_at unchanged -> one fact)", (await db("commerce.order").where({ id: orderId }).first()).cancel_requested_at.toISOString(), requestedAt);
	await drain();
	const canceled = await reached(instanceId, "Canceled:Completed");
	check("order.cancel_requested -> refunded in full, canceled", [canceled.status, (await stepsOf(instanceId)).slice(-5), canceled.context?.canceled?.reason], [
		"Completed",
		["Cancel requested:Completed", "Refund in full:Completed", "Cancel order:Completed", "Canceled?:Completed", "Canceled:Completed"],
		"customer_request",
	]);
	const number = await displayIdOf(orderId);
	const mails = [await mailTo(EMAIL, `Order #${number} confirmed`), await mailTo(EMAIL, `Order #${number} canceled`), await mailTo(EMAIL, "Your refund")];
	check("...the shopper mailed: confirmed, canceled as they asked, refunded (subscriptions)", [!!mails[0], mails[1]?.text.includes("As you asked, we canceled order"), !!mails[2]], [true, true, true]);
	check("...vars.cancelRequest is the order row as asked", canceled.context?.cancelRequest?.cancel_requested_at != null, true);
	const after = await storeOrder(orderId);
	check("...order canceled, payment refunded, stock freed, fulfillment canceled, nothing released", [
		after.status, after.payment.status, await reservations(orderId), (await fulfillmentsOf(orderId)).map((f) => [f.status, f.released]),
	], ["canceled", "refunded", 0, [["canceled", false]]]);
	const again = await runScript(
		`await context.api.db.row.update({ table: "commerce.order", id: ${JSON.stringify(orderId)}, data: { status: "canceled", cancel_reason: "again" } }); return (await context.api.actions.call("commerce.order_payment", { orderId: ${JSON.stringify(orderId)} })).status;`,
	);
	check("canceling again (a row write): changes nothing", again.json?.result, "refunded");

	// ---- window over: released, the shopper can no longer ask ----------------------------------------
	const lateOrder = await placedOrder();
	const lateId = await instanceFor(copy, lateOrder);
	await reached(lateId, "Cancel window:Waiting");
	const windowStep = await db("bpmn_instance_step").where({ bpmn_instance_id: lateId, name: "Cancel window", status: "Waiting" }).first();
	check("window over fired", (await post("/bpmn/timers/fire", { stepId: windowStep.id })).status, 200);
	await reached(lateId, "All shipped:Waiting");
	check("released: the shopper can't ask any more", [(await storeOrder(lateOrder)).cancelable, await outcome(call(sessionToken, ACTION.orderCancel, { orderId: lateOrder }))], [false, "409 This order can no longer be canceled"]);
	const refused = await runScript(
		`try { await context.api.db.row.update({ table: "commerce.order", id: ${JSON.stringify(lateOrder)}, data: { status: "canceled" } }); } catch (e) { return { name: e.name, code: e.code, message: e.message }; }`,
	);
	check("captured: the order's state machine refuses canceling it (refund instead)", refused.json?.result, {
		name: "RowRuleError",
		code: "RR409",
		message: "This order's payment was captured; refund it in full before canceling",
	});

	await downCopy(copy);
}

async function cleanup() {
	await removeProcess(SLUG);
	const orders = await db("commerce.order").whereIn("cart_id", createdCarts).pluck("id");
	await db("bpmn_message").whereRaw("business_key in (select public.bpmn_subject_key(public.meta_table_id_of('commerce.order'), id) from unnest(?::uuid[]) id)", [orders]).del();
	await db("commerce.payment").whereIn("order_id", orders).delete();
	await db("commerce.payment_collection").whereIn("cart_id", createdCarts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", createdCarts).delete();
	const customers = await db("commerce.customer").where({ email: EMAIL }).pluck("id");
	await db("public.realm_session").whereIn("account_id", customers).delete();
	await db("commerce.customer").whereIn("id", customers).delete();
}

(async () => {
	await removeProcess(SLUG);
	try {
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
