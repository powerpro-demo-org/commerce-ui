// The money moves here, once: commerce.refund_request_execute. A refusal by the payment provider comes back
// refunded: false with its reason (-> "Refund failed"); an unknown outcome throws -- Retry the instance and the same
// refund resumes. A business refusal (CM409, e.g. less is left than asked) goes to "Refund failed" too.
try {
	const done = await context.api.actions.call("commerce.refund_request_execute", { refundRequestId: context.vars.refundRequest.id });
	context.vars.refund = { refunded: done.refunded, failure: done.refundRequest.lastFailure, at: new Date().toISOString() };
} catch (error) {
	if (error.name !== "RowRuleError") throw error;
	context.vars.refund = { refunded: false, failure: error.message, at: new Date().toISOString() };
}
