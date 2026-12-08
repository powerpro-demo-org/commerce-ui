// Captures the order's payment (commerce.payment_capture). Idempotent: retrying this step (or a capture staff already
// did) never charges twice. A refusal (e.g. the authorization was released, the provider declined) is recorded here
// and goes to staff ("Capture failed": retry, or cancel the order); the provider being unreachable fails the instance
// -- retry it from the "Order Process" instances list.
const orderId = context.vars.order.id;
try {
	const payment = await context.api.actions.call("commerce.payment_capture", { orderId });
	context.vars.capture = { status: payment.status, captured: payment.captured, at: new Date().toISOString() };
} catch (error) {
	if (error.name !== "RowRuleError") throw error;
	context.api.log("warn", `Order ${orderId}: capture refused (${error.code}): ${error.message}`);
	context.vars.capture = { refused: error.message, at: new Date().toISOString() };
}
