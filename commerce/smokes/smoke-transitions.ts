/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test for the rules on the rows (C1 of backlog/docs/designs/2026-10-30-commerce-rules-on-rows-design.html): the guards and
// consequences of payment_capture / payment_refund / payment_void / fulfillment, written to DIRECTLY -- the way a form or
// a script would -- with no command function in between. Every legal status change goes through and sets off its
// consequence (ledger, captured_at, the void action queued); every other one is refused (CM409 by the payment guards,
// RR409 by the state machines of order / fulfillment / refund_request, 23514 by a CHECK); the same status again is a no-op.
// Against the real local database with the sample data; no services needed.
//   pnpm tsx --env-file=.env commerce/smokes/smoke-transitions.ts
// One order is placed (the no-charge test provider) and removed at the end; everything else runs in one transaction that
// is rolled back. Inside it the payment is switched to Stripe, so its calls stay pending (nothing is sent to Stripe).
import type { Knex } from "knex";
import { checkViolationMessage, db } from "@commerce/dev";
import { addLineItem, createCart, initPaymentSession, placeOrder, setShippingMethod, updateCart } from "./support/shop";
import { withoutSeededProcesses } from "./support/processes";
import { loadSample, sample } from "./support/sample";

let failed = 0;
const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };
const ROLLBACK = new Error("rollback");

function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

/**
 * Runs a statement in a savepoint: "ok", or "<SQLSTATE> <message>" (the savepoint is rolled back, the test goes on). A
 * CHECK's message is its description in meta, what the writer is told.
 */
async function attempt(trx: Knex.Transaction, sql: string, bindings: unknown[] = []): Promise<string> {
	try {
		await trx.transaction(async (sp) => {
			await sp.raw(sql, bindings as never[]);
		});
		return "ok";
	} catch (error: any) {
		const message = String(error?.message ?? error);
		return `${error?.code ?? "?"} ${(await checkViolationMessage(error)) ?? message.slice(message.lastIndexOf(" - ") + 3)}`;
	}
}

const one = async (trx: Knex.Transaction, sql: string, bindings: unknown[] = []) => (await trx.raw(sql, bindings as never[])).rows[0];

async function placeSampleOrder(): Promise<{ orderId: string; cartId: string }> {
	const { cartId, cart } = await createCart({ countryCode: "us" });
	await addLineItem(cartId, { variantId: sample.variant.tote, quantity: 1 });
	await updateCart(cartId, { email: "transitions@example.com", shippingAddress: ADDRESS });
	await setShippingMethod(cartId, { optionId: sample.shippingOption.usStd });
	await initPaymentSession(cartId, { providerId: sample.provider.system });
	const placed = await placeOrder(cartId);
	if (!("order" in placed)) throw new Error("the sample order was not placed");
	return { orderId: placed.order.id, cartId: cart.id };
}

async function captures(trx: Knex.Transaction, paymentId: string) {
	const ledger = async () => Number((await one(trx, "select count(*) from commerce.order_transaction t join commerce.payment p on p.order_id = t.order_id where p.id = ? and t.kind = 'capture'", [paymentId])).count);

	check("capture: not the whole amount -> 409", await attempt(trx, "insert into commerce.payment_capture (payment_id, amount) values (?, 0.01)", [paymentId]), "CM409 A payment is captured once, in full");
	const capture = await one(trx, "insert into commerce.payment_capture (payment_id) values (?) returning id, status, amount", [paymentId]);
	check("capture: written pending, the amount filled in", [capture.status, Number(capture.amount) > 0], ["pending", true]);
	const again = await one(trx, "insert into commerce.payment_capture (payment_id) values (?) on conflict (payment_id) where status <> 'failed' do update set payment_id = excluded.payment_id returning id", [paymentId]);
	check("capture: asking again answers the same row", again.id, capture.id);
	check("capture: a second one -> unique", (await attempt(trx, "insert into commerce.payment_capture (payment_id) values (?)", [paymentId])).slice(0, 5), "23505");
	check("capture: pending again is a no-op", await attempt(trx, "update commerce.payment_capture set status = 'pending' where id = ?", [capture.id]), "ok");
	check("capture: amount never changes", await attempt(trx, "update commerce.payment_capture set amount = amount + 1 where id = ?", [capture.id]), "CM409 A capture's payment and amount never change");
	check("void: an authorization being captured can't be released", await attempt(trx, "insert into commerce.payment_void (payment_id) values (?)", [paymentId]), "CM409 This payment was captured; there is no authorization to release");

	await trx.transaction(async (sp) => {
		await sp.raw("update commerce.payment_capture set status = 'failed' where id = ?", [capture.id]);
		const row = (await sp.raw("select failure, failed_at is not null as stamped from commerce.payment_capture where id = ?", [capture.id])).rows[0];
		check("capture: pending -> failed, a reason and a time", [row.failure, row.stamped], ["No reason given", true]);
		check("capture: failed -> succeeded -> 409", await attempt(sp, "update commerce.payment_capture set status = 'succeeded' where id = ?", [capture.id]), "CM409 This capture is failed; it can't become succeeded");
		check("capture: after a failed one, a new one may be written", await attempt(sp, "insert into commerce.payment_capture (payment_id) values (?)", [paymentId]), "ok");
		throw ROLLBACK;
	}).catch((error) => {
		if (error !== ROLLBACK) throw error;
	});

	check("capture: no ledger while pending", await ledger(), 0);
	check("capture: pending -> succeeded", await attempt(trx, "update commerce.payment_capture set status = 'succeeded', reference = 'ch_smoke' where id = ?", [capture.id]), "ok");
	const payment = await one(trx, "select captured_at is not null as captured from commerce.payment where id = ?", [paymentId]);
	check("capture succeeded -> payment captured, one ledger row", [payment.captured, await ledger()], [true, 1]);
	check("capture: succeeded again is a no-op (no second ledger row)", [await attempt(trx, "update commerce.payment_capture set status = 'succeeded' where id = ?", [capture.id]), await ledger()], ["ok", 1]);
	check("capture: succeeded -> pending -> 409", await attempt(trx, "update commerce.payment_capture set status = 'pending' where id = ?", [capture.id]), "CM409 This capture is succeeded; it can't become pending");
}

async function refunds(trx: Knex.Transaction, orderId: string, paymentId: string) {
	const ledger = async () => Number((await one(trx, "select coalesce(sum(amount), 0) as s from commerce.order_transaction where order_id = ? and kind = 'refund'", [orderId])).s);
	const captured = Number((await one(trx, "select amount from commerce.payment_capture where payment_id = ? and status = 'succeeded'", [paymentId])).amount);

	check("refund: more than captured -> 409", (await attempt(trx, "insert into commerce.payment_refund (payment_id, amount) values (?, ?)", [paymentId, captured + 1])).startsWith("CM409 At most"), true);
	const request = await one(trx, "insert into commerce.refund_request (order_id, amount) values (?, 1) returning id", [orderId]);
	check("refund: a request not approved can't be carried out", await attempt(trx, "insert into commerce.payment_refund (payment_id, refund_request_id) values (?, ?)", [paymentId, request.id]), "CM409 This refund request is requested, not approved");
	await trx.raw("update commerce.refund_request set status = 'approved', decided_at = now() where id = ?", [request.id]);
	const refund = await one(trx, "insert into commerce.payment_refund (payment_id, refund_request_id) values (?, ?) returning id, status, amount", [paymentId, request.id]);
	check("refund: carries its approved request's amount, pending", [refund.status, Number(refund.amount)], ["pending", 1]);
	check("refund: pending -> failed", await attempt(trx, "update commerce.payment_refund set status = 'failed', failure = 'card closed' where id = ?", [refund.id]), "ok");
	const shown = await one(trx, "select commerce.store_refund_request(?) as v", [request.id]);
	check("request: lastFailure is its latest refund's", [shown.v.lastFailure, shown.v.refund.status], ["card closed", "failed"]);
	const retry = await one(trx, "insert into commerce.payment_refund (payment_id, refund_request_id) values (?, ?) returning id", [paymentId, request.id]);
	check("refund: retried, then succeeded -> ledger -1", [await attempt(trx, "update commerce.payment_refund set status = 'succeeded' where id = ?", [retry.id]), await ledger()], ["ok", -1]);
	const after = await one(trx, "select commerce.store_refund_request(?) as v", [request.id]);
	check("request: the latest refund succeeded, no failure shown", [after.v.refund.status, after.v.lastFailure], ["succeeded", null]);
	check("refund: failed -> succeeded -> 409", await attempt(trx, "update commerce.payment_refund set status = 'succeeded' where id = ?", [refund.id]), "CM409 This refund is failed; it can't become succeeded");
}

async function voids(trx: Knex.Transaction, paymentId: string) {
	// The row fact payment_void.requested queues its js action (payment-void-on-requested) on meta_dispatch.
	const queued = async (id: string) =>
		Number((await one(trx, "select count(*) from pgmq.q_meta_dispatch where message ->> 'factName' = 'payment_void.requested' and message ->> 'consumer' = 'meta_action' and message #>> '{payload,id}' = ?", [id])).count);
	const row = await one(trx, "insert into commerce.payment_void (payment_id) values (?) returning id, status", [paymentId]);
	check("void: written pending, its action queued", [row.status, await queued(row.id)], ["pending", 1]);
	check("void: pending -> succeeded", await attempt(trx, "update commerce.payment_void set status = 'succeeded' where id = ?", [row.id]), "ok");
	check("void: succeeded -> failed -> 409", await attempt(trx, "update commerce.payment_void set status = 'failed' where id = ?", [row.id]), "CM409 This void is succeeded; it can't become failed");
}

/**
 * Runs `body` in a savepoint that is rolled back, so each section starts from the same order. Plain SQL savepoints on
 * the same transaction: a knex nested transaction would hold back every query on `trx` until it ends.
 */
let savepoints = 0;
async function isolated(trx: Knex.Transaction, body: () => Promise<void>) {
	const name = `isolated_${++savepoints}`;
	await trx.raw(`savepoint ${name}`);
	try {
		await body();
	} finally {
		await trx.raw(`rollback to savepoint ${name}`);
	}
}

const RELEASE_REFUSED = "RR409 An order is released once, and never once it is canceled or the shopper asked to cancel it";

async function orders(trx: Knex.Transaction, orderId: string, paymentId: string) {
	const order = () => one(trx, 'select status, canceled_at is not null as stamped, fulfillment_released_at, cancel_requested_at from commerce."order" where id = ?', [orderId]);
	const set = (data: string, bindings: unknown[] = []) => attempt(trx, `update commerce."order" set ${data} where id = ?`, [...bindings, orderId]);
	const reserved = async () => Number((await one(trx, "select count(*) from commerce.reservation r join commerce.order_line_item li on li.id = r.order_line_item_id where li.order_id = ?", [orderId])).count);

	check("order: fulfillment_status is its formula's, not a writer's", [await set("fulfillment_status = 'fulfilled'"), (await one(trx, 'select fulfillment_status from commerce."order" where id = ?', [orderId])).fulfillment_status], ["428C9 fulfillment_status is a formula: only the platform computes it", "unfulfilled"]);
	await isolated(trx, async () => {
		const line = await one(trx, "select id from commerce.order_line_item where order_id = ? limit 1", [orderId]);
		check("order: a placed order's line can't change", await attempt(trx, "update commerce.order_line_item set quantity = quantity + 1 where id = ?", [line.id]), "RR409 This order is pending; its lines can't change");
		check("order: ...nor its lines' lines", await attempt(trx, "insert into commerce.order_line_item_tax_line (item_id, code, name, rate) values (?, 'X', 'x', 1)", [line.id]), "RR409 This order is pending; its lines can't change");
		check("order: ...nor can one go", await attempt(trx, "delete from commerce.order_line_item where id = ?", [line.id]), "RR409 This order is pending; its lines can't change");
		check("order: its snapshot is frozen once placed", await set("email = 'someone@else.test'"), "RR409 An order is a snapshot once it is placed");
		check("order: its shipping address can still be corrected before release", await set("shipping_address = shipping_address || '{\"address_2\": \"Apt 1\"}'"), "ok");
	});
	await isolated(trx, async () => {
		const draft = (bindings: string) => attempt(trx, `insert into commerce."order" (status, sales_channel_id, external_id, region_id, currency_id, fulfilled_by_channel) select ${bindings}, c.id, 'smoke-draft', c.region_id, c.currency_id, true from commerce.sales_channel c where c.id = ?`, [sample.channel.test]);
		check("order: a new order can't start pending", await draft("'pending'"), "RR409 A new order can't start pending");
		check("order: a draft is written (imported: no email, no address)", await draft("'draft'"), "ok");
		const { cart_id: cartId } = await one(trx, 'select cart_id from commerce."order" where id = ?', [orderId]);
		const sourced = (columns: string, values: string, bindings: unknown[]) => attempt(trx, `insert into commerce."order" (status, sales_channel_id, region_id, currency_id${columns}) select 'draft', c.id, c.region_id, c.currency_id${values} from commerce.sales_channel c where c.id = ?`, [...bindings, sample.channel.test]);
		check("order: both a cart and an external id refused", await sourced(", cart_id, external_id, email, shipping_address", ", ?, 'smoke-both', 'a@b.test', '{}'", [cartId]), "23514 order doesn't allow that (order_source)");
		check("order: neither refused", await sourced("", "", []), "23514 order doesn't allow that (order_source)");
		check("order: from a cart without an email refused", await sourced(", cart_id, shipping_address", ", ?, '{}'", [cartId]), "23514 order doesn't allow that (order_from_cart_complete)");
		check("order: draft -> pending without a line -> 409", await attempt(trx, `update commerce."order" set status = 'pending' where external_id = 'smoke-draft'`), "RR409 An order needs at least one line");
	});
	await isolated(trx, async () => {
		check("order: the shopper asks to cancel", await set("cancel_requested_at = now()"), "ok");
		check("order: a cancel request can't be taken back", await set("cancel_requested_at = null"), "RR409 This order can no longer be canceled");
		const asked = (await order()).cancel_requested_at;
		check("order: asking again (a second write) -> 409", await set("cancel_requested_at = now() + interval '1 hour'"), "RR409 This order can no longer be canceled");
		check("order: the first ask stays", (await order()).cancel_requested_at.toISOString(), asked.toISOString());
		check("order: an order the shopper asked to cancel isn't released", await set("fulfillment_released_at = now()"), RELEASE_REFUSED);
	});

	await isolated(trx, async () => {
		check("order: pending -> canceled", await set("status = 'canceled', cancel_reason = 'changed mind'"), "ok");
		const row = await one(trx, 'select o.status, o.cancel_reason, o.canceled_at is not null as stamped, p.canceled_at is not null as released from commerce."order" o join commerce.payment p on p.order_id = o.id where o.id = ?', [orderId]);
		const fulfillmentStatuses = (await trx.raw("select status from commerce.fulfillment where order_id = ?", [orderId])).rows.map((r: any) => r.status);
		const voids = (await trx.raw("select status from commerce.payment_void where payment_id = ?", [paymentId])).rows.map((r: any) => r.status);
		check("canceled -> stamped, reason kept, fulfillments canceled, stock freed, authorization released, a void pending", [row.status, row.cancel_reason, row.stamped, fulfillmentStatuses, await reserved(), row.released, voids], [
			"canceled", "changed mind", true, ["canceled"], 0, true, ["pending"],
		]);
		check("order: canceled -> pending -> 409", await set("status = 'pending'"), "RR409 This order is canceled; it can't be pending");
		check("order: a canceled order isn't released", await set("fulfillment_released_at = now()"), RELEASE_REFUSED);
	});

	await isolated(trx, async () => {
		check("order: released", await set("fulfillment_released_at = now()"), "ok");
		const released = (await order()).fulfillment_released_at;
		// The release reaches the fulfillments through the recompute queue: run it here, in this transaction, which sees its own messages.
		await trx.raw("select public.process_aggregator_recompute_queue(1000)");
		const fulfillmentReleased = (await trx.raw("select released from commerce.fulfillment where order_id = ?", [orderId])).rows.map((r: any) => r.released);
		check("released -> each fulfillment released with it", fulfillmentReleased, [true]);
		check("order: releasing again (a second write) -> 409", await set("fulfillment_released_at = now() + interval '1 hour'"), RELEASE_REFUSED);
		check("order: the first release stays", (await order()).fulfillment_released_at.toISOString(), released.toISOString());
		check("order: a release can't be undone", await set("fulfillment_released_at = null"), RELEASE_REFUSED);
		check("order: released -> its shipping address is frozen too", await set("shipping_address = shipping_address || '{\"address_2\": \"Apt 2\"}'"), "RR409 This order's shipping address can no longer change: it was handed over for shipping");
	});
}

async function refundRequests(trx: Knex.Transaction, orderId: string) {
	check("refund request: amount 0 -> 400", await attempt(trx, "insert into commerce.refund_request (order_id, amount) values (?, 0)", [orderId]), "23514 amount must be more than zero");
	check("refund request: more than is left -> 409", (await attempt(trx, "insert into commerce.refund_request (order_id, amount) values (?, 1000000)", [orderId])).startsWith("RR409 At most"), true);
	check("refund request: more decimals than the currency -> 409 (the writer rounds)", await attempt(trx, "insert into commerce.refund_request (order_id, amount, status) values (?, 1.005, 'approved')", [orderId]), "RR409 amount has more decimals than its currency");
	const born = await one(trx, "insert into commerce.refund_request (order_id, amount, status) values (?, 1.01, 'approved') returning id, amount, decided_at is not null as decided", [orderId]);
	check("refund request: born approved by a process -> decided", [born.decided, Number(born.amount)], [true, 1.01]);
	check("refund request: approved -> rejected -> 409", await attempt(trx, "update commerce.refund_request set status = 'rejected' where id = ?", [born.id]), "RR409 This refund request is approved; it can't be rejected");
	check("refund request: amount never changes", await attempt(trx, "update commerce.refund_request set amount = 2 where id = ?", [born.id]), "RR409 A refund request's order and amount never change");
	await trx.raw("insert into commerce.payment_refund (payment_id, refund_request_id) select p.id, ? from commerce.payment p where p.order_id = ?", [born.id, orderId]);
	check("refund request: its refund in flight -> can't be canceled", await attempt(trx, "update commerce.refund_request set status = 'canceled' where id = ?", [born.id]), "RR409 Its refund is with the payment provider; wait for the answer");
	const asked = await one(trx, "insert into commerce.refund_request (order_id, amount, idempotency_key) values (?, 1, 'smoke-key') returning id", [orderId]);
	const again = await trx.raw("insert into commerce.refund_request (order_id, amount, idempotency_key) values (?, 1, 'smoke-key') on conflict (idempotency_key) do nothing returning id", [orderId]);
	check("refund request: the same idempotency key again -> nothing new", again.rows.length, 0);
	check("refund request: requested -> approved", [await attempt(trx, "update commerce.refund_request set status = 'approved' where id = ?", [asked.id]), (await one(trx, "select decided_at is not null as d from commerce.refund_request where id = ?", [asked.id])).d], ["ok", true]);
}

async function reservations(trx: Knex.Transaction, orderId: string) {
	const r = await one(trx, "select r.id from commerce.reservation r join commerce.order_line_item li on li.id = r.order_line_item_id where li.order_id = ? limit 1", [orderId]);
	check(
		"reservation: held anywhere but where it ships -> 409",
		await attempt(trx, "update commerce.reservation set inventory_level_id = (select l.id from commerce.inventory_level l where l.location_id <> (select f.location_id from commerce.fulfillment f where f.order_id = ? limit 1) limit 1) where id = ?", [orderId, r.id]),
		"CM409 Stock is held where its fulfillment ships from",
	);
}

async function fulfillments(trx: Knex.Transaction, orderId: string) {
	const f = await one(trx, "select id from commerce.fulfillment where order_id = ? and status = 'requested' limit 1", [orderId]);
	const set = (status: string, extra = "") => attempt(trx, `update commerce.fulfillment set status = '${status}'${extra} where id = ?`, [f.id]);

	check("fulfillment: born anything but requested -> 409", await attempt(trx, "insert into commerce.fulfillment (order_id, location_id, provider_id, status) select order_id, location_id, provider_id, 'shipped' from commerce.fulfillment where id = ?", [f.id]), "RR409 A new fulfillment can't start shipped");
	check("fulfillment: requested -> shipped -> 409", await set("shipped"), "RR409 This fulfillment is requested; it can't be shipped");
	check("fulfillment: submitted before release -> 409", await set("submitted"), "RR409 This order's fulfillments are not released yet");
	check("fulfillment: requested again is a no-op", await set("requested"), "ok");
	await trx.raw("update commerce.\"order\" set fulfillment_released_at = now() where id = ?", [orderId]);
	check("fulfillment: requested -> submitted once released", await set("submitted"), "ok");
	check("fulfillment: submitted_at stamped", (await one(trx, "select submitted_at is not null as s from commerce.fulfillment where id = ?", [f.id])).s, true);
	await isolated(trx, async () => {
		const held = await one(trx, "select r.inventory_level_id as level, r.quantity, l.stocked_quantity as stocked from commerce.reservation r join commerce.fulfillment_item fi on fi.id = r.fulfillment_item_id join commerce.inventory_level l on l.id = r.inventory_level_id where fi.fulfillment_id = ?", [f.id]);
		check("fulfillment: a tracking link that isn't one -> 400", await set("shipped", ", tracking_url = 'ftp://x'"), "23514 tracking_url must be an http(s) link");
		check("fulfillment: submitted -> shipped", await set("shipped", ", carrier = 'UPS'"), "ok");
		const after = await one(trx, 'select f.carrier, f.shipped_at is not null as stamped, (select stocked_quantity from commerce.inventory_level where id = ?) as stocked, (select count(*) from commerce.reservation r join commerce.fulfillment_item fi on fi.id = r.fulfillment_item_id where fi.fulfillment_id = f.id) as reserved, o.fulfillment_status from commerce.fulfillment f join commerce."order" o on o.id = f.order_id where f.id = ?', [held.level, f.id]);
		check("shipped -> stock off the shelf, its reservation gone, the order fulfilled (nothing left to ship)", [after.carrier, after.stamped, held.stocked - after.stocked, Number(after.reserved), after.fulfillment_status], [
			"UPS", true, Math.min(held.quantity, held.stocked), 0, "fulfilled",
		]);
	});
	check("fulfillment: submitted -> delivered -> 409", await set("delivered"), "RR409 This fulfillment is submitted; it can't be delivered");
	check("fulfillment: failed without a reason -> 409", await set("failed"), "RR409 Say why it failed (failure_reason)");
	check("fulfillment: submitted -> failed, with its reason", [await set("failed", ", failure_reason = 'Lost in the warehouse'"), (await one(trx, "select failure_reason, failed_at is not null as stamped from commerce.fulfillment where id = ?", [f.id]))], ["ok", { failure_reason: "Lost in the warehouse", stamped: true }]);
	check("fulfillment: failed -> canceled (reroute)", await set("canceled"), "ok");
	check("fulfillment: canceled -> requested -> 409", await set("requested"), "RR409 This fulfillment is canceled; it can't be requested");
}

async function run() {
	await loadSample();
	const { orderId, cartId } = await placeSampleOrder();
	try {
		await db.transaction(async (trx) => {
			const payment = await one(trx, "update commerce.payment set provider_id = ? where order_id = ? returning id", [sample.provider.stripe, orderId]);
			await isolated(trx, () => voids(trx, payment.id)); // a void needs an authorization nothing captured
			await isolated(trx, () => orders(trx, orderId, payment.id));
			await isolated(trx, () => reservations(trx, orderId));
			await isolated(trx, () => fulfillments(trx, orderId));
			await captures(trx, payment.id);
			await refunds(trx, orderId, payment.id);
			await refundRequests(trx, orderId);
			throw ROLLBACK;
		});
	} catch (error) {
		if (error !== ROLLBACK) throw error;
	} finally {
		await db("commerce.payment").where("order_id", orderId).delete();
		await db("commerce.payment_collection").where("cart_id", cartId).delete();
		await db("commerce.order").where("id", orderId).delete();
		await db("commerce.cart").where("id", cartId).delete();
	}
}

withoutSeededProcesses(run)
	.then(() => {
		console.log(failed ? `\n${failed} failed` : "\nall passed");
		process.exit(failed ? 1 : 0);
	})
	.catch((error) => {
		console.error(error);
		process.exit(1);
	});
