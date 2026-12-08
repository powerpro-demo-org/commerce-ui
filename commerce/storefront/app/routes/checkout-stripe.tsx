import { redirect } from "react-router";
import { marketHref } from "@commerce/storefront-ui";
import type { Route } from "./+types/checkout-stripe";
import { readSessionToken } from "../lib/session/session-cookie.server";
import { redirectToOrder } from "../lib/checkout/checkout-action.server";
import { checkoutApi } from "../lib/checkout/checkout-api.server";
import { PAYMENT_ERROR_PARAM } from "../lib/checkout/payment-error";
import { requireMarket } from "../lib/require-market";

/**
 * Where Stripe Checkout sends the shopper after they paid (?checkout_session_id=...): place the order with
 * that payment, then show it. A refusal (cart changed, out of stock...) goes back to checkout with the reason;
 * the door's action has released the payment by then. Not paid (yet): back to checkout too.
 */
export async function loader({ params, request }: Route.LoaderArgs) {
	const market = requireMarket(params.market);
	const token = await readSessionToken(request);
	const checkoutSessionId = new URL(request.url).searchParams.get("checkout_session_id");
	if (!token || !checkoutSessionId) throw redirect(marketHref(market, "/cart"));

	const placed = await checkoutApi.completeStripe(token, checkoutSessionId);
	if (placed.ok && placed.value.orderId) return redirectToOrder(market, placed.value.orderId);
	if (placed.ok) throw redirect(`${marketHref(market, "/checkout")}?${new URLSearchParams({ [PAYMENT_ERROR_PARAM]: "Your payment was not completed. Please try again" })}`);
	throw redirect(`${marketHref(market, "/checkout")}?${new URLSearchParams({ [PAYMENT_ERROR_PARAM]: placed.message })}`);
}
