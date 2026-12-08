// A shopper paid on Stripe's Checkout page (received fact stripe.checkout_completed; context.event = the Stripe event):
// place the order if they didn't come back to the storefront to do it -- or are doing it right now: the cart lock
// serializes the two and the second sees the same order (commerce.stripe_checkout_session_complete). A session not
// authorized yet (an asynchronous payment method) is left for its later event. A cart that changed after paying is
// refused (RowRuleError) and its authorization released: no retry changes that, so it is logged, not failed.
const { api } = context;
const session = context.event.data.object;
try {
	const placed = await api.actions.call("commerce.stripe_checkout_session_complete", { checkoutSessionId: session.id });
	if (placed) api.log("info", `Checkout Session ${session.id}: order #${placed.displayId}`);
} catch (error) {
	if (error.name !== "RowRuleError") throw error;
	api.log("warn", `Checkout Session ${session.id}: no order (${error.message})`);
}
