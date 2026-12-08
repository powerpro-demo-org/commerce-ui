// The shopper (or staff) canceled in the window after the capture: give back what is left of the captured amount,
// so "Cancel order" can then cancel it. The process already decided, so the refund request is born approved (no Refund
// Process, no approval, no refund email -- the cancellation email says it) and carried out here. Its idempotency key
// cancel:<order> makes a retry find the same request, whose refund then resumes or answers as done: nothing is refunded
// twice. A refusal is recorded; "Cancel order" then refuses too (not refunded in full) and no cancellation email goes out.
const orderId = context.vars.order.id;
const key = `cancel:${orderId}`;
try {
	let payment = await context.api.actions.call("commerce.order_payment", { orderId });
	const left = Number(payment.captured) - Number(payment.refunded);
	if (left > 0) {
		await context.api.db.row.insert({
			table: "commerce.refund_request",
			data: { order_id: orderId, amount: left, reason: "canceled", status: "approved", idempotency_key: key },
			onConflict: "ignore",
		});
		const request = await context.api.db.query.commerce.refund_request.findFirst({ where: { idempotency_key: key } });
		const done = await context.api.actions.call("commerce.refund_request_execute", { refundRequestId: request.id });
		if (!done.refunded) throw Object.assign(new Error(done.refundRequest.lastFailure ?? "the refund was refused"), { name: "RowRuleError", code: "CM409" });
		payment = done.payment;
	}
	context.vars.refund = { refunded: payment.refunded, status: payment.status, at: new Date().toISOString() };
} catch (error) {
	if (error.name !== "RowRuleError") throw error;
	context.api.log("warn", `Order ${orderId}: refund refused: ${error.message}`);
	context.vars.refund = { refused: error.message, at: new Date().toISOString() };
}
