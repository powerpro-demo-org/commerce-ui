/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AdminFulfillment, AdminRefundRequest } from "@commerce/lib";
import { db } from "@commerce/dev";
import { write } from "./sql";

/*
 * Row writes, the way a process's script or staff's form makes them (`api.db.row`): the rules are on the rows (the
 * state machines in commerce/managed/state-machines, CHECKs, the payment guards). A refusal comes
 * back as a RowRuleError (support/sql.ts: the status from its SQLSTATE), so a smoke's `outcome`
 * reads it like any commerce refusal.
 */

const fulfillmentAdmin = async (id: string): Promise<AdminFulfillment> => (await db.raw("select commerce.fulfillment_admin(?) as v", [id])).rows[0].v;
const refundRequestOf = async (id: string): Promise<AdminRefundRequest> => (await db.raw("select commerce.store_refund_request(?) as v", [id])).rows[0].v;

/** The order process's "Cancel order", staff's "Cancel without process". */
export async function cancelOrder(orderId: string, input: { reason?: string } = {}) {
	await write(`update commerce."order" set status = 'canceled', cancel_reason = ? where id = ?`, [input.reason ?? null, orderId]);
}

/** The order process's "Release fulfillments" -> whether this write released it (false: released before). */
export async function releaseOrderFulfillments(orderId: string): Promise<{ released: boolean }> {
	const before = await db("commerce.order").where({ id: orderId }).first("fulfillment_released_at");
	if (!before?.fulfillment_released_at) await write(`update commerce."order" set fulfillment_released_at = now() where id = ?`, [orderId]);
	return { released: !before?.fulfillment_released_at };
}

/**
 * How many of the order's fulfillments are released (their formula `released`), once the order's release reached them.
 * It reaches them through the recompute queue (rel.column, out of the document), so this runs the queue and then waits
 * until every fulfillment agrees with the order (an order not released: none is).
 */
export async function releasedFulfillments(orderId: string): Promise<number> {
	const deadline = Date.now() + 30_000;
	for (;;) {
		await db.raw("select public.process_aggregator_recompute_queue(1000)");
		const row = (
			await db.raw(
				`select count(*) filter (where f.released)::int as released, count(*) filter (where f.released is distinct from (o.fulfillment_released_at is not null))::int as behind
				   from commerce.fulfillment f join commerce."order" o on o.id = f.order_id where f.order_id = ?`,
				[orderId],
			)
		).rows[0];
		if (row.behind === 0) return row.released;
		if (Date.now() > deadline) throw new Error(`the release of order ${orderId} didn't reach its fulfillments`);
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
}

/** A provider's fact on the fulfillment row, as staff's Mark shipped / Mark delivered / Can't ship write it. */
export async function reportFulfillment(
	id: string,
	fact: { kind: "shipped" | "delivered" | "failed"; carrier?: string; trackingNumber?: string; trackingUrl?: string; reason?: string },
): Promise<{ fulfillment: AdminFulfillment }> {
	await write(
		`update commerce.fulfillment set status = ?::commerce.fulfillment_status, carrier = coalesce(?, carrier), tracking_number = coalesce(?, tracking_number),
		   tracking_url = coalesce(?, tracking_url), failure_reason = coalesce(?, failure_reason) where id = ?`,
		[fact.kind, fact.carrier ?? null, fact.trackingNumber ?? null, fact.trackingUrl ?? null, fact.reason ?? null, id],
	);
	return { fulfillment: await fulfillmentAdmin(id) };
}

/** Staff's Refund form: a request row (born requested -> the row fact refund.requested). */
export async function createRefundRequest(orderId: string, input: { amount: string | number; reason?: string; note?: string }): Promise<{ refundRequest: AdminRefundRequest }> {
	const [row] = await write("insert into commerce.refund_request (order_id, amount, reason, note) values (?, ?, ?, ?) returning id", [
		orderId,
		input.amount,
		input.reason ?? null,
		input.note ?? null,
	]);
	return { refundRequest: await refundRequestOf(row.id) };
}

/** The Refund Process's "Record decision". */
export async function decideRefundRequest(id: string, input: { approve: boolean; note?: string }): Promise<{ refundRequest: AdminRefundRequest }> {
	await write("update commerce.refund_request set status = ?::commerce.refund_request_status, decision_note = ? where id = ?", [
		input.approve ? "approved" : "rejected",
		input.note ?? null,
		id,
	]);
	return { refundRequest: await refundRequestOf(id) };
}
