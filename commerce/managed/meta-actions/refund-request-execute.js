// commerce.refund_request_execute (args {refundRequestId}): carries an approved refund request out, once. The refund row
// is written pending (commerce.refund_request_start: payment_refund_guard -- the request is approved, at most what is
// refundable) -> the provider refunds (the row's id is the idempotency key, and its metadata, which the webhook
// matches) -> the row is written succeeded (the ledger follows), or failed with the provider's reason: that comes back
// `refunded: false` with the reason as the request's lastFailure (the Refund Process asks staff to retry or give up).
// An unknown outcome is thrown on and keeps the row pending: calling again resumes it, or the provider's webhook
// settles it. Answers {refunded, refundRequest, payment}. A business refusal (CM404 / CM409) throws a RowRuleError.
const { api } = context;
const { refundRequestId } = context.args;
const call = await api.actions.call("commerce.refund_request_start", { refundRequestId });
if (call.status === "pending") {
	if (call.providerCode !== "stripe") throw new Error(`No refund for the payment provider ${call.providerCode}`);
	try {
		const refund = await api.connections.stripe.refund(
			{ paymentIntentId: call.reference, amountMinor: call.amountMinor, metadata: { refund_id: call.id } },
			{ idempotencyKey: `refund:${call.id}` },
		);
		await api.actions.call("commerce.payment_call_settle", { table: "payment_refund", id: call.id, reference: refund.id });
	} catch (error) {
		if (error.name !== "ConnectorRefusal") throw error;
		await api.actions.call("commerce.payment_call_settle", { table: "payment_refund", id: call.id, failure: `The payment provider refused the refund: ${error.message}` });
	}
}
const refundRequest = await api.actions.call("commerce.refund_request", { refundRequestId });
const payment = await api.actions.call("commerce.order_payment", { orderId: refundRequest.orderId });
// The webhook may have settled it meanwhile: then the refund went through after all.
return { refunded: refundRequest.refund?.status === "succeeded", refundRequest, payment };
