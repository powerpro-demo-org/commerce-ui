/* eslint-disable @typescript-eslint/no-non-null-assertion */
// One-off smoke test for capture / refund / webhooks (SQL: commerce/schema/87-payment), against
// the real local database with the sample data -- and Stripe test mode (STRIPE_SECRET_KEY) for the Stripe part:
// a PaymentIntent is authorized server-side with the test card pm_card_visa, then captured and refunded for real.
// Stripe keys come from the org's `stripe` connection (the demo writes it from .env). Stripe's events are signed locally
// with its webhookSigningSecret (no `stripe listen` needed) and posted to the platform's door, /hooks/stripe/events (the
// workflows service's hooks API, HOOKS_URL, default http://localhost:9006): they become the received facts
// stripe.payment_intent / stripe.refund (sql actions, in the request) and stripe.checkout_completed (js action, after it).
// A canceled order's void is carried out by the workflows service too, so nitric must be running.
//   pnpm tsx --env-file=.env commerce/smokes/smoke-payments.ts
// Everything it creates is removed at the end.
import { db, RowRuleError } from "@commerce/dev";
import { addLineItem, completeCart, createCart, initPaymentSession, placeOrder, setShippingMethod, updateCart } from "./support/shop";
import { captureOrder, orderPayment } from "./support/actions";
import { cancelOrder } from "./support/rows";
import { stripeAccount } from "@commerce/dev";
import { withoutSeededProcesses } from "./support/processes";
import { refund } from "./support/refund";
import { loadSample, sample } from "./support/sample";

/** The Stripe client of the org's `stripe` connection. */
const stripe = async () => (await stripeAccount()).client;
let failed = 0;
const createdCarts: string[] = [];
const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };

function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

async function outcome(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
		return "resolved";
	} catch (error) {
		return error instanceof RowRuleError || error instanceof RowRuleError ? `${error.status} ${error.message}` : String(error);
	}
}

async function readyCart(provider: string) {
	const { cartId: token, cart } = await createCart({ countryCode: "us" });
	createdCarts.push(cart.id);
	await addLineItem(token, { variantId: sample.variant.tote, quantity: 1 });
	await updateCart(token, { email: "pay@example.com", shippingAddress: ADDRESS });
	await setShippingMethod(token, { optionId: sample.shippingOption.usStd });
	await initPaymentSession(token, { providerId: provider });
	return token;
}

/** An order paid by Stripe test mode: a PaymentIntent authorized server-side with the test card, then the cart completed with it. */
async function stripeOrder() {
	const token = await readyCart(sample.provider.stripe);
	const pending = await completeCart(token);
	const request = "paymentRequired" in pending ? pending.paymentRequired : null;
	const intent = await (await stripe()).paymentIntents.create({
		amount: request!.amountMinor, currency: request!.currencyCode.toLowerCase(), capture_method: "manual", confirm: true,
		payment_method: "pm_card_visa", automatic_payment_methods: { enabled: true, allow_redirects: "never" }, metadata: { payment_session_id: request!.paymentSessionId },
	});
	const placed = await completeCart(token, {
		paymentSessionId: request!.paymentSessionId, reference: intent.id, amountMinor: intent.amount, currencyCode: intent.currency, data: { paymentIntentId: intent.id },
	});
	return { orderId: "order" in placed ? placed.order.id : "", intent };
}

const money = async (orderId: string) => {
	const payment = await orderPayment(orderId);
	return [payment.status, payment.captured, payment.refunded, payment.pendingDifference];
};

const HOOKS_URL = (process.env.HOOKS_URL ?? "http://localhost:9006").replace(/\/$/, "");

/** Posts a body to Stripe's endpoint as Stripe would: answers the status and the door's JSON. */
async function post(payload: string, signature: string): Promise<{ status: number; body: { duplicate?: boolean; facts?: string[]; message?: string } }> {
	const response = await fetch(`${HOOKS_URL}/hooks/stripe/events`, { method: "POST", headers: { "content-type": "application/json", "stripe-signature": signature }, body: payload });
	return { status: response.status, body: (await response.json().catch(() => ({}))) as { duplicate?: boolean; facts?: string[]; message?: string } };
}

/** A Stripe event, signed with the connection's webhookSigningSecret and posted to the door; throws unless it answers 200. */
async function deliver(type: string, object: unknown, eventId = `evt_smoke_${Math.random().toString(36).slice(2)}`) {
	const payload = JSON.stringify({ id: eventId, object: "event", type, data: { object }, api_version: null, created: 0, livemode: false, pending_webhooks: 0, request: null });
	const secret = (await stripeAccount()).webhookSigningSecret;
	if (!secret) throw new Error("The stripe connection needs webhookSigningSecret");
	const answer = await post(payload, (await stripe()).webhooks.generateTestHeaderString({ payload, secret }));
	if (answer.status !== 200) throw new Error(`${answer.status} ${answer.body.message}`);
	return { eventId, ...answer.body };
}

/** Until the workflows service ran what the facts queued (js actions run after the request), at most 20 s. */
async function drained() {
	for (let i = 0; i < 40; i++) {
		const { rows } = await db.raw<{ rows: { n: number }[] }>("select count(*)::int as n from pgmq.q_meta_dispatch where message ->> 'factName' like 'stripe.%'");
		if (rows[0].n === 0) return;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new Error("The workflows service didn't run the stripe facts' actions within 20 s: is nitric running?");
}

async function run() {
	await loadSample();
	// ---- test provider: checkout only authorizes; capturing is the order process's (or staff's) call ---
	const auto = await placeOrder(await readyCart(sample.provider.system));
	const autoId = "order" in auto ? auto.order.id : "";
	const total = "order" in auto ? auto.order.totals.total : "";
	check("checkout leaves the payment authorized", (await money(autoId))[0], "authorized");
	check("refund before capture -> 409", await outcome(refund(autoId, { amount: "1.00" })), "409 At most 0.00 can be refunded");
	await captureOrder(autoId);
	check("captured, nothing owed", await money(autoId), ["captured", total, "0.00", "0.00"]);
	check("capturing again is a no-op", (await captureOrder(autoId)).status, "captured");
	check("ledger: one capture", (await orderPayment(autoId)).transactions.map((t) => [t.kind, t.amount]), [["capture", total]]);

	check("refund more than captured -> 409", await outcome(refund(autoId, { amount: "999.00" })), `409 At most ${total} can be refunded`);
	check("refund 0 -> 400", await outcome(refund(autoId, { amount: "0" })), "400 amount must be more than zero");
	check("refund a negative amount -> 400", await outcome(refund(autoId, { amount: "-5" })), "400 amount must be more than zero");
	await refund(autoId, { amount: "5.00", reason: "damaged" });
	check("partial refund: partially_refunded, owed back = -5.00", await money(autoId), ["partially_refunded", total, "5.00", "5.00"]);
	const rest = (Number(total) - 5).toFixed(2);
	await refund(autoId, { amount: rest });
	check("the rest: refunded, ledger sums to zero", await money(autoId), ["refunded", total, total, total]);
	check("nothing left to refund -> 409", await outcome(refund(autoId, { amount: "0.01" })), "409 At most 0.00 can be refunded");

	check("StoreOrder carries the payment status", (await db.raw("select commerce.store_order(?) -> 'payment' ->> 'status' as s", [autoId])).rows[0].s, "refunded");

	// ---- Stripe test mode: authorize -> order -> capture -> refund, for real ---------------------------
	const { orderId: stripeOrderId, intent } = await stripeOrder();
	check("Stripe authorized the test card", intent.status, "requires_capture");
	await captureOrder(stripeOrderId); // what the order process does
	check("captured on Stripe", (await (await stripe()).paymentIntents.retrieve(intent.id)).status, "succeeded");
	check("...and in the ledger", (await money(stripeOrderId))[0], "captured");
	await refund(stripeOrderId, { amount: "3.00" });
	const refunds = await (await stripe()).refunds.list({ payment_intent: intent.id });
	check("refunded on Stripe, our row id in its metadata", refunds.data.map((r) => [r.amount, r.status, /^[0-9a-f-]{36}$/.test(r.metadata?.refund_id ?? "")]), [[300, "succeeded", true]]);
	check("...and in the ledger", (await money(stripeOrderId)).slice(0, 3), ["partially_refunded", (intent.amount / 100).toFixed(2), "3.00"]);

	// ---- Stripe: canceling releases the authorization -- a void row, carried out by its js action (workflows) ----
	const toCancel = await stripeOrder();
	await cancelOrder(toCancel.orderId, { reason: "smoke" });
	const voided = () => db("commerce.payment_void as v").join("commerce.payment as p", "p.id", "v.payment_id").where("p.order_id", toCancel.orderId).first("v.status");
	check("canceled: the payment released at once, a void written", [(await money(toCancel.orderId))[0], Boolean(await voided())], ["canceled", true]);
	// The workflows service is woken after commit (meta_dispatch_wake) and drains every minute anyway.
	for (const until = Date.now() + 90_000; (await voided())?.status === "pending" && Date.now() < until; ) await new Promise((r) => setTimeout(r, 250));
	check("the void action released it on Stripe and wrote it back", [(await (await stripe()).paymentIntents.retrieve(toCancel.intent.id)).status, (await voided())?.status], ["canceled", "succeeded"]);

	// ---- webhooks -----------------------------------------------------------------------------------
	const ourRefund = refunds.data[0];
	const { eventId: replay } = await deliver("refund.updated", ourRefund);
	check("our own refund echoed back: not counted twice", (await money(stripeOrderId))[2], "3.00");
	check("the same event id again: deduplicated", (await deliver("refund.updated", ourRefund, replay)).duplicate, true);
	const dashboardRefund = await (await stripe()).refunds.create({ payment_intent: intent.id, amount: 200 });
	await deliver("refund.created", dashboardRefund);
	check("a dashboard refund is recorded (reason 'provider')", [(await money(stripeOrderId))[2], (await db("commerce.payment_refund").where("reference", dashboardRefund.id).first())?.reason], ["5.00", "provider"]);
	check("bad signature -> 401", (await post("{}", "t=1,v1=bad")).status, 401);
	check("events about payments that aren't ours are ignored", (await deliver("payment_intent.succeeded", { id: "pi_not_ours", object: "payment_intent", amount_received: 100, latest_charge: null })).facts, ["stripe.payment_intent"]);

	// checkout.session.completed for a shopper who never came back: the webhook places the order
	const lostToken = await readyCart(sample.provider.stripe);
	const lost = await completeCart(lostToken);
	const lostRequest = "paymentRequired" in lost ? lost.paymentRequired : null;
	const session = await (await stripe()).checkout.sessions.create({
		mode: "payment", line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: lostRequest!.amountMinor, product_data: { name: "smoke" } } }],
		payment_intent_data: { capture_method: "manual", metadata: { payment_session_id: lostRequest!.paymentSessionId } }, success_url: "http://localhost:4203/en-us/checkout/stripe", cancel_url: "http://localhost:4203/en-us/checkout",
	});
	check("checkout.session.completed is the fact stripe.checkout_completed", (await deliver("checkout.session.completed", session)).facts, ["stripe.checkout_completed"]);
	await drained();
	check("an unpaid Checkout Session's event places nothing", await db("commerce.cart").where("id", createdCarts.at(-1)).first().then((c) => c.completed_at), null);
	await (await stripe()).checkout.sessions.expire(session.id);
}

async function cleanup() {
	const orders = await db("commerce.order").whereIn("cart_id", createdCarts).pluck("id");
	await db("commerce.payment").whereIn("order_id", orders).delete();
	await db("commerce.payment_collection").whereIn("cart_id", createdCarts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", createdCarts).delete();
	await db("public.meta_endpoint_receipt").where("key", "like", "evt_smoke_%").delete();
}

withoutSeededProcesses(run)
	.catch((error) => {
		failed++;
		console.error(error);
	})
	.finally(async () => {
		await cleanup();
		await db.destroy();
		console.log(failed ? `\n${failed} FAILED` : "\nall passed");
		process.exit(failed ? 1 : 0);
	});
