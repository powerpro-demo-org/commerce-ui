// commerce.payment_capture (args {orderId}): captures an order's payment, once. The capture row is written pending
// (commerce.payment_capture_start: payment_capture_guard checks the authorization is still there) -> the provider
// captures it (the row's id is the idempotency key, and its metadata, which the webhook matches) -> the row is written
// succeeded (the ledger follows) or failed when the provider refused for good. An unknown outcome (timeout, 5xx) is
// thrown on and keeps the row pending: calling again resumes the same row, or the webhook settles it. The test
// provider's capture succeeds as it is written. Answers the payment (commerce.order_payment).
// Refusals: a RowRuleError (no payment, CM409 the guard's -- e.g. the authorization was released), or the provider's
// for good -- written on the row and thrown on as a RowRuleError CM409 with the provider's words.
const { api } = context;
const { orderId } = context.args;
const call = await api.actions.call("commerce.payment_capture_start", { orderId });
if (call.status === "pending") {
	if (call.providerCode !== "stripe") throw new Error(`No capture for the payment provider ${call.providerCode}`);
	try {
		const intent = await api.connections.stripe.capture(
			{ paymentIntentId: call.reference, amountMinor: call.amountMinor, metadata: { capture_id: call.id } },
			{ idempotencyKey: `capture:${call.id}` },
		);
		const charge = typeof intent.latest_charge === "string" ? intent.latest_charge : intent.latest_charge?.id;
		await api.actions.call("commerce.payment_call_settle", { table: "payment_capture", id: call.id, reference: charge ?? null });
	} catch (error) {
		if (error.name !== "ConnectorRefusal") throw error;
		await api.actions.call("commerce.payment_call_settle", { table: "payment_capture", id: call.id, failure: error.message });
		throw Object.assign(new Error(`The payment provider refused the capture: ${error.message}`), { name: "RowRuleError", code: "CM409" });
	}
}
return api.actions.call("commerce.order_payment", { orderId });
