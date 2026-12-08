// commerce.storefront_checkout_return (A5.5: the shopper is back from Stripe Checkout; args {checkoutSessionId}): places
// the order the Checkout Session paid for -- commerce.stripe_checkout_session_complete, the same path as Stripe's webhook
// (whichever comes first places it; the second sees the same order). Answers {orderId} -- the storefront shows it with
// the query "Storefront: order", which only answers an order of this session -- or {orderId: null} when the session
// isn't paid (yet).
const { api, args } = context;
if (typeof args.checkoutSessionId !== "string" || !/^cs_[A-Za-z0-9_]{1,250}$/.test(args.checkoutSessionId)) {
	throw Object.assign(new Error("checkoutSessionId is required"), { name: "RowRuleError", code: "CM400" });
}
const placed = await api.actions.call("commerce.stripe_checkout_session_complete", { checkoutSessionId: args.checkoutSessionId });
return { orderId: placed?.orderId ?? null };
