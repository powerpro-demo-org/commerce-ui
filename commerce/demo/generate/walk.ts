import { db } from "@commerce/dev";
import { completeTask, finished, fireCancelWindow, instanceOf, pause, reached } from "./instances";
import type { Placed } from "./place";
import { type Fate, random } from "./plan";
import { SEED_PROCESSES } from "./processes";

/*
 * Takes one placed order to its fate through the real entries: the shopper's cancel, the provider's facts on the
 * fulfillment, staff's refund request and task decisions. The running processes do the rest.
 */

const CARRIERS = ["UPS", "USPS", "FedEx"];
const FAILURES = ["Shelf empty", "Address can't be served", "Parcel damaged in the warehouse"];
const REFUND_REASONS = ["damaged", "damaged", "wrong_item", "not_as_described", "changed_mind", "late", "other"];
/** One parcel in this many ships without a tracking number (it counts against the channel's valid tracking rate). */
const UNTRACKED_EVERY = 20;
/** What part of what was captured a refund request asks for. */
const REFUND_SHARE: Partial<Record<Fate, number>> = { refund_review: 0.5, refund_rejected: 0.25, refund_partial: 0.3, refund_full: 1, refund_failed: 0.25 };
const MIN_REFUND = 1;

type Rng = ReturnType<typeof random>;

const money = (value: number) => value.toFixed(2);

/** The shopper asks to cancel, as the storefront's door action does (commerce.storefront_order_cancel): signed in as
 *  their account (the realm session's claims). */
async function requestOrderCancel(customerId: string, orderId: string) {
	await db.transaction(async (trx) => {
		await trx.raw("select set_config('request.jwt.claims', ?, true)", [JSON.stringify({ role: "realm_user", realm_account: customerId })]);
		await trx.raw("select commerce.customer_order_cancel_request(?::uuid)", [orderId]);
	});
}

/** A provider's fact on the fulfillment row, as staff's Mark shipped / Mark delivered / Can't ship write it. */
async function reportFulfillment(id: string, fact: { kind: "shipped" | "delivered" | "failed"; carrier?: string; trackingNumber?: string; reason?: string }) {
	await db.raw(
		"update commerce.fulfillment set status = ?::commerce.fulfillment_status, carrier = coalesce(?, carrier), tracking_number = coalesce(?, tracking_number), failure_reason = coalesce(?, failure_reason) where id = ?",
		[fact.kind, fact.carrier ?? null, fact.trackingNumber ?? null, fact.reason ?? null, id],
	);
}

/** Staff's Refund form: a request row, born requested. */
async function createRefundRequest(orderId: string, input: { amount: string; reason: string }): Promise<string> {
	const [row] = await db("commerce.refund_request").insert({ order_id: orderId, amount: input.amount, reason: input.reason }).returning("id");
	return row.id;
}

async function ship(id: string, run: string, rng: Rng, ref: number, parcel: number) {
	const tracked = (ref + parcel) % UNTRACKED_EVERY !== 0;
	await reportFulfillment(id, { kind: "shipped", carrier: rng.pick(CARRIERS), trackingNumber: tracked ? `DEMO${ref}${parcel}` : undefined });
	await reached(run, "Wait for delivery:Waiting");
}

async function deliver(id: string, run: string) {
	await reportFulfillment(id, { kind: "delivered" });
	await finished(run);
}

/** The order's parcels, each waiting for its provider. */
async function parcelsOf(orderId: string): Promise<{ id: string; run: string }[]> {
	const ids: string[] = await db("commerce.fulfillment").where({ order_id: orderId }).orderBy("created_at").pluck("id");
	return Promise.all(
		ids.map(async (id) => {
			const run = await instanceOf(SEED_PROCESSES.fulfillment, id);
			await reached(run, "Wait for the provider:Waiting");
			return { id, run };
		}),
	);
}

async function shipAll({ plan, orderId }: Placed, orderRun: string, rng: Rng, thenDeliver: boolean) {
	const parcels = await parcelsOf(orderId);
	for (const [index, { id, run }] of parcels.entries()) {
		await ship(id, run, rng, plan.ref, index);
		if (thenDeliver) await deliver(id, run);
	}
	await finished(orderRun);
}

async function refund({ plan, orderId }: Placed, rng: Rng) {
	const { rows } = await db.raw<{ rows: { payment: { captured: string } }[] }>("select public.meta_action_call('commerce.order_payment', ?::jsonb) as payment", [JSON.stringify({ orderId })]);
	const captured = Number(rows[0].payment.captured);
	const amount = Math.max(MIN_REFUND, captured * (REFUND_SHARE[plan.fate] as number));
	const requestId = await createRefundRequest(orderId, { amount: money(amount), reason: rng.pick(REFUND_REASONS) });
	const run = await instanceOf(SEED_PROCESSES.refund, requestId);
	await reached(run, "Approve refund:Waiting");
	switch (plan.fate) {
		case "refund_review":
			return;
		case "refund_rejected":
			await completeTask(run, "Approve refund", { decision: "reject", decisionNote: "Outside the return window" });
			return finished(run);
		case "refund_failed":
			// Only a refund made in the provider's dashboard takes the money from under a request (as in smoke-refunds).
			await dashboardRefund(orderId, money(captured - (amount - 0.01)));
			await completeTask(run, "Approve refund", { decision: "approve" });
			return reached(run, "Refund failed:Waiting");
		default:
			await completeTask(run, "Approve refund", { decision: "approve", decisionNote: "Approved" });
			return finished(run);
	}
}

async function dashboardRefund(orderId: string, amount: string) {
	const row = await db("commerce.payment").where({ order_id: orderId }).first("id");
	await db("commerce.payment_refund").insert({ payment_id: row.id, amount, reason: "provider", status: "succeeded", reference: `demo-dashboard-${crypto.randomUUID()}` });
}

/** After the window (storefront) or the release (marketplace): the warehouse's part, and what follows it. */
async function afterRelease(order: Placed, orderRun: string, rng: Rng) {
	const { plan, orderId } = order;
	await reached(orderRun, "All shipped:Waiting");
	switch (plan.fate) {
		case "to_ship":
			return parcelsOf(orderId);
		case "shipped":
			return shipAll(order, orderRun, rng, false);
		case "delivered":
			return shipAll(order, orderRun, rng, true);
		case "partly_shipped": {
			const [first] = await parcelsOf(orderId);
			return ship(first.id, first.run, rng, plan.ref, 0);
		}
		case "ship_failed": {
			const [first] = await parcelsOf(orderId);
			await reportFulfillment(first.id, { kind: "failed", reason: rng.pick(FAILURES) });
			return reached(first.run, "Fulfillment failed:Waiting");
		}
		default:
			await shipAll(order, orderRun, rng, true);
			return refund(order, rng);
	}
}

/** A storefront order waits out its cancel window first; the shopper can ask to cancel in it. */
async function walkStorefront(order: Placed, orderRun: string, rng: Rng) {
	const { plan, orderId, customer } = order;
	if (!customer) throw new Error(`Order ${plan.ref}: a storefront order needs a customer`);
	await reached(orderRun, "Cancel window:Waiting", "Window over:Completed");
	switch (plan.fate) {
		case "in_window":
			return;
		case "canceled":
			await requestOrderCancel(customer.id, orderId);
			return finished(orderRun);
		case "cancel_requested":
			await pause(orderRun, "Cancel window");
			await requestOrderCancel(customer.id, orderId);
			return;
		default:
			await fireCancelWindow(orderRun);
			return afterRelease(order, orderRun, rng);
	}
}

export async function walk(order: Placed): Promise<void> {
	const rng = random(1000 + order.plan.ref);
	const orderRun = await instanceOf(SEED_PROCESSES.order, order.orderId);
	if (order.plan.channel === "storefront") {
		await walkStorefront(order, orderRun, rng);
		return;
	}
	if (order.plan.fate === "by_channel") {
		await finished(orderRun);
		return;
	}
	await afterRelease(order, orderRun, rng);
}
