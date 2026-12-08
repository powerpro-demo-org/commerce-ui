// Cancels the order before anything was handed over for shipping: the shopper asked (fact order.cancel_requested,
// vars.cancelRequest = the order row then), or staff chose to after the capture failed ("Capture failed" -> cancel).
// Writing the order canceled is all it takes: its guard checks it may be (nothing handed over, the payment not captured
// or refunded in full), and the order's own consequences release the authorization and the stock. Canceling again
// changes nothing, so a retry is safe. A refusal is recorded; Canceled? then ends without mailing the shopper.
const orderId = context.vars.order.id;
const reason = context.vars.cancelRequest ? "customer_request" : "staff_request";
try {
	await context.api.db.row.update({ table: "commerce.order", id: orderId, data: { status: "canceled", cancel_reason: reason } });
	const payment = await context.api.actions.call("commerce.order_payment", { orderId });
	context.vars.canceled = { reason, paymentStatus: payment.status, at: new Date().toISOString() };
} catch (error) {
	if (error.name !== "RowRuleError") throw error;
	context.api.log("warn", `Order ${orderId}: cancel refused (${error.code}): ${error.message}`);
	context.vars.canceled = { reason, refused: error.message, at: new Date().toISOString() };
}
