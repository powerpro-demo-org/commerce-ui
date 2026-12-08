// Hands the order's fulfillments to their providers: writing the order's fulfillment_released_at makes each
// fulfillment's formula released true (through the recompute queue) -- the fact fulfillment.released, which starts its
// own fulfillment process (submit, wait for shipped, mail the shopper). From here on the shopper can't cancel.
// The order row decides, not the order the engine heard things in: a shopper who asked to cancel (cancel_requested_at)
// is not released -- vars.cancelRequest = the order row, as Cancel requested would have written it, and Cancel asked?
// takes the cancel way. That happens when the engine was down: the window's timer was queued before the ask, so it runs
// first. The order's guard refuses a release once asked, so an ask landing between this read and the write fails the
// write, and the retry reads the ask.
// Idempotent: an order released before (a retry) is left as it is -- a release is written once.
const orderId = context.vars.order.id;
const before = await context.api.db.query.commerce.order.findFirst({ where: { id: orderId } });
if (before?.cancel_requested_at && !before.fulfillment_released_at) {
	context.vars.cancelRequest = before;
	context.vars.release = { cancelRequested: true, at: new Date().toISOString() };
} else {
	if (!before?.fulfillment_released_at) {
		await context.api.db.row.update({ table: "commerce.order", id: orderId, data: { fulfillment_released_at: new Date().toISOString() } });
	}
	const fulfillments = await context.api.db.query.commerce.fulfillment.findMany({ where: { order_id: orderId, status: { not: "canceled" } } });
	context.vars.release = { released: !before?.fulfillment_released_at, fulfillmentIds: fulfillments.map((f) => f.id), at: new Date().toISOString() };
}
