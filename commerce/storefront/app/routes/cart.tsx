import type { Route } from "./+types/cart";
import { cartAction } from "../lib/cart/cart-action.server";
import { useCartActions, useMarketCart } from "../lib/cart/use-cart";
import { requireMarket } from "../lib/require-market";
import { useStorefront } from "../lib/use-storefront";

export const meta: Route.MetaFunction = ({ matches }) => {
	const siteName = matches[0].data?.site.name;
	return [{ title: siteName ? `Cart · ${siteName}` : "Cart" }];
};

/** Every cart change (add, quantity, promotion codes) posts here; see lib/cart/cart-action.server.ts. */
export async function action({ params, request }: Route.ActionArgs) {
	return cartAction(request, requireMarket(params.market));
}

/** No loader: the market layout loads the cart and re-reads it whenever this page opens. */
export default function Cart() {
	const { template } = useStorefront();
	return <template.pages.Cart cart={useMarketCart()} actions={useCartActions()} />;
}
