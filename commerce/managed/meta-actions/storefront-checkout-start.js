// commerce.storefront_checkout_start (A5.5, the storefront's "Place order" on the public door; args {returnUrl,
// cancelUrl}): places the order of the shopper's cart, or sends them to pay first. Answers {orderId} (the storefront
// shows it with the query "Storefront: order") or {redirectUrl}.
//   commerce.storefront_checkout_place (SQL, with this session: the session's cart) -> placed (a provider that authorizes
//   at once, or the cart was placed already): {orderId} | paymentRequired with Stripe -> the payment session's still open
//   Checkout Session if it asks for the same thing, else a new one (the old one expired first, so it can't be paid any
//   more) -> its id kept on the payment session (commerce.storefront_checkout_attach) -> {redirectUrl}.
// Paid on a page the shopper never came back from: it is placed now (commerce.stripe_checkout_session_complete, the same
// path as checkout_return and Stripe's webhook; the cart lock serializes them and the second sees the same order).
// A retried request (the same requestId) repeats its Stripe idempotency keys: no second Checkout Session.
const { api, args } = context;
const urlOf = (value, name) => {
	if (typeof value !== "string" || !/^https?:\/\//.test(value) || value.length > 2000) {
		throw Object.assign(new Error(`${name} must be an http(s) URL`), { name: "RowRuleError", code: "CM400" });
	}
	return value;
};
const returnUrl = urlOf(args.returnUrl, "returnUrl");
const cancelUrl = urlOf(args.cancelUrl, "cancelUrl");

const placed = await api.actions.call("commerce.storefront_checkout_place", {});
if (placed.order) return { orderId: placed.order.id };
const request = placed.paymentRequired;
if (request.providerCode !== "stripe") {
	throw Object.assign(new Error("This payment method is not available. Please choose another one"), { name: "RowRuleError", code: "CM409" });
}
const stripe = api.connections.stripe;
const authorized = (session) => session.status === "complete" && typeof session.payment_intent === "object" && session.payment_intent?.status === "requires_capture";
const finish = async (session) => {
	const done = await api.actions.call("commerce.stripe_checkout_session_complete", { checkoutSessionId: session.id });
	if (!done) throw Object.assign(new Error("Your payment was not completed. Please try again"), { name: "RowRuleError", code: "CM409" });
	return { orderId: done.orderId };
};

const existingId = typeof request.data?.checkoutSessionId === "string" ? request.data.checkoutSessionId : null;
if (existingId) {
	let existing = await stripe.retrieveCheckoutSession({ id: existingId });
	if (existing.status === "open" && existing.url) {
		const same = existing.customer_email === (request.email ?? null) && existing.amount_total === request.amountMinor && existing.currency === request.currencyCode.toLowerCase();
		if (same) return { redirectUrl: existing.url };
		// E.g. the shopper changed their email after first going to Stripe.
		try {
			await stripe.expireCheckoutSession({ id: existing.id }, { idempotencyKey: `expire:${existing.id}` });
		} catch (error) {
			// Expiring is refused once the session is paid: the shopper did pay on it meanwhile, finish with that.
			existing = await stripe.retrieveCheckoutSession({ id: existing.id });
			if (!authorized(existing)) throw error;
		}
	}
	if (authorized(existing)) return finish(existing);
}

// One line for the whole amount: the cart's lines, taxes and discounts were settled by commerce's own pricing. Manual
// capture: paying only authorizes. The payment session id in the metadata ties the authorization back to the cart.
const metadata = { payment_session_id: request.paymentSessionId };
const session = await stripe.openCheckoutSession(
	{
		mode: "payment",
		line_items: [
			{
				quantity: 1,
				price_data: {
					currency: request.currencyCode.toLowerCase(),
					unit_amount: request.amountMinor,
					product_data: { name: request.storeName ? `Your order at ${request.storeName}` : "Your order" },
				},
			},
		],
		customer_email: request.email ?? undefined,
		payment_intent_data: { capture_method: "manual", metadata },
		metadata,
		success_url: `${returnUrl}${returnUrl.includes("?") ? "&" : "?"}checkout_session_id={CHECKOUT_SESSION_ID}`,
		cancel_url: cancelUrl,
		// Stripe's minimum is 30 minutes; an hour leaves room for 3-D Secure and a slow shopper.
		expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
	},
	{ idempotencyKey: `${context.dispatch.id}:open:${request.paymentSessionId}` },
);
if (!session.url) throw new Error(`Stripe Checkout Session ${session.id} has no URL`);
await api.actions.call("commerce.storefront_checkout_attach", { paymentSessionId: request.paymentSessionId, data: { checkoutSessionId: session.id } });
return { redirectUrl: session.url };
