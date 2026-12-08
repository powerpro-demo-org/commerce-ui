import { Navigate, redirect } from "react-router";
import { marketHref } from "@commerce/storefront-ui";
import type { Route } from "./+types/checkout";
import { skipAfterCartChange } from "../lib/cart/skip-after-cart-change";
import { useMarketCart } from "../lib/cart/use-cart";
import { checkoutAction } from "../lib/checkout/checkout-action.server";
import { checkoutApi } from "../lib/checkout/checkout-api.server";
import { customerApi } from "../lib/customer/customer-api.server";
import { readSessionToken } from "../lib/session/session-cookie.server";
import { useCheckoutActions } from "../lib/checkout/use-checkout-actions";
import { useAddressLookup } from "../lib/address/use-address-lookup";
import { requireMarket } from "../lib/require-market";
import { useStorefront } from "../lib/use-storefront";

export const meta: Route.MetaFunction = ({ matches }) => {
	const siteName = matches[0].data?.site.name;
	return [{ title: siteName ? `Checkout · ${siteName}` : "Checkout" }];
};

/**
 * What the page offers (shipping options, payment providers) and who is signed in; the cart itself comes
 * from the market layout. The two calls run in parallel.
 */
export async function loader({ params, request }: Route.LoaderArgs) {
	const market = requireMarket(params.market);
	const token = await readSessionToken(request);
	const [options, customer] = await Promise.all([token ? checkoutApi.options(token) : null, customerApi.get(token)]);
	if (!options?.ok) throw redirect(marketHref(market, "/cart"));
	return { options: options.value, customer };
}

/** Options don't change with the steps (the market fixes the region): don't reload them after each one. */
export const shouldRevalidate = skipAfterCartChange;

/** Every checkout step posts here; see lib/checkout/checkout-action.server.ts. */
export async function action({ params, request }: Route.ActionArgs) {
	return checkoutAction(request, requireMarket(params.market));
}

export default function Checkout({ loaderData }: Route.ComponentProps) {
	const { template, market } = useStorefront();
	const cart = useMarketCart();
	const actions = useCheckoutActions();
	const addressLookup = useAddressLookup();
	if (!cart || cart.items.length === 0) return <Navigate to={marketHref(market, "/cart")} replace />;
	return <template.pages.Checkout cart={cart} customer={loaderData.customer} options={loaderData.options} actions={actions} addressLookup={addressLookup} />;
}
