import { data, redirect } from "react-router";
import type { StoreAddress, StoreAddressReview, StoreAttributionInput, StoreCart } from "@commerce/lib";
import { marketHref, type StorefrontMarket } from "@commerce/storefront-ui";
import { addressApi } from "../address/address-api.server";
import { readAttribution } from "../attribution/attribution-cookie.server";
import type { CartResult } from "../cart/cart-api.server";
import { readSessionToken } from "../session/session-cookie.server";
import { checkoutApi } from "./checkout-api.server";

/*
 * Every checkout step posts JSON here (the /:market/checkout route's action) with an `intent`.
 * Steps answer { error } (the cart itself reloads through the market layout). Checking the address saves
 * nothing: it answers { addressReview } or { addressVerified }. Placing the order saves the shipping address
 * first (checked or not), then redirects to its confirmation -- or, when the payment provider has to take the payment
 * first, to the provider's page (see routes/checkout-stripe.tsx). The placed cart is done: the session's next add starts
 * a new one, and the session keeps seeing the order it placed.
 */

export type CheckoutActionData = { error: string | null; addressReview?: StoreAddressReview | null; addressVerified?: boolean };

type Body = Record<string, unknown>;

const text = (body: Body, key: string) => (typeof body[key] === "string" ? (body[key] as string) : "");

const steps: Record<string, (token: string, body: Body) => Promise<CartResult<StoreCart>>> = {
	contact: (token, body) => checkoutApi.setEmail(token, text(body, "email")),
	shipping: (token, body) => checkoutApi.setShippingMethod(token, text(body, "optionId")),
	payment: (token, body) => checkoutApi.selectPaymentProvider(token, text(body, "providerId")),
};

/** The order's confirmation page. */
export function redirectToOrder(market: StorefrontMarket, orderId: string) {
	return redirect(marketHref(market, `/orders/${orderId}`));
}

const failure = (message: string, status: number) => data<CheckoutActionData>({ error: message }, { status });

/**
 * The address goes onto the cart just before the order, with where the shopper came from. When it changes the
 * total (tax follows the address), the payment session chosen for the old total is renewed with the same provider.
 */
async function saveShippingAddress(token: string, address: StoreAddress, attribution: StoreAttributionInput | null): Promise<CartResult<StoreCart>> {
	const saved = await checkoutApi.setShippingAddress(token, address, attribution);
	if (!saved.ok) return saved;
	const session = saved.value.paymentSession;
	return session && session.amount !== saved.value.totals.total ? checkoutApi.selectPaymentProvider(token, session.providerId) : saved;
}

export async function checkoutAction(request: Request, market: StorefrontMarket) {
	const token = await readSessionToken(request);
	if (!token) return failure("Your cart has expired.", 404);
	const body = (await request.json().catch(() => ({}))) as Body;
	const intent = text(body, "intent");

	if (intent === "complete") {
		const saved = await saveShippingAddress(token, body.shippingAddress as StoreAddress, await readAttribution(request));
		if (!saved.ok) return failure(saved.message, saved.status);
		const origin = new URL(request.url).origin;
		const placed = await checkoutApi.complete(token, {
			returnUrl: origin + marketHref(market, "/checkout/stripe"),
			cancelUrl: origin + marketHref(market, "/checkout"),
		});
		if (!placed.ok) return failure(placed.message, placed.status);
		// The provider's page (Stripe Checkout, another origin): React Router follows it as a full navigation.
		if ("redirectUrl" in placed.value) return redirect(placed.value.redirectUrl);
		return redirectToOrder(market, placed.value.orderId);
	}

	if (intent === "verify-address") {
		const addressReview = await addressApi.check(token, body.address as StoreAddress);
		return data<CheckoutActionData>({ error: null, addressReview, addressVerified: !addressReview });
	}

	const step = steps[intent];
	if (!step) return failure("Unknown checkout step.", 400);
	const result = await step(token, body);
	return result.ok ? data<CheckoutActionData>({ error: null }) : failure(result.message, result.status);
}
