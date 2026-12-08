// commerce.stripe_checkout_session_complete (args {checkoutSessionId}): place the order a Stripe Checkout Session paid
// for (manual capture: the order holds an authorization). Stripe is asked (outside any transaction) what the session
// holds: one not authorized yet (an asynchronous payment method) answers null -- its later event comes back here. The
// authorization -- the PaymentIntent waiting for capture, tied to the cart by its metadata's payment_session_id -- goes to
// commerce.checkout_session_complete, which checks it is this cart's, for exactly its total, and places the order; the
// shopper coming back and Stripe's webhook serialize on the cart, and the second sees the same order.
// An authorization no order takes is released (voidAuthorization): refused (the cart changed after paying: a
// RowRuleError, thrown on after the release) or not needed (the cart was paid another way). Any other failure (a lost
// connection) may have placed the order: the authorization is kept, and the error thrown on (retried).
// Answers {orderId, displayId} or null.
const { api } = context;
const session = await api.connections.stripe.retrieveCheckoutSession({ id: context.args.checkoutSessionId });
const intent = session.payment_intent;
if (session.status !== "complete" || !intent || typeof intent === "string" || intent.status !== "requires_capture") return null;
const paymentSessionId = intent.metadata?.payment_session_id;
if (!paymentSessionId) throw Object.assign(new Error("This payment does not belong to this store"), { name: "RowRuleError", code: "CM409" });

const release = async () => {
	try {
		await api.connections.stripe.voidAuthorization({ paymentIntentId: intent.id }, { idempotencyKey: `release:${intent.id}` });
	} catch (error) {
		// Best effort: an unused authorization expires anyway.
		api.log("warn", `Checkout Session ${session.id}: could not release authorization ${intent.id}: ${error.message}`);
	}
};
const authorization = {
	paymentSessionId,
	reference: intent.id,
	amountMinor: intent.amount,
	currencyCode: intent.currency,
	data: { checkoutSessionId: session.id, paymentIntentId: intent.id },
};
let result;
try {
	result = await api.actions.call("commerce.checkout_session_complete", { paymentSessionId, authorization });
} catch (error) {
	if (error.name === "RowRuleError") await release();
	throw error;
}
if (!result.order) throw new Error(`cart_complete did not take authorization ${intent.id}`);
if (!result.authorizationUsed) await release();
return { orderId: result.order.id, displayId: result.order.displayId };
