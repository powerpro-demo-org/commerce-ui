import type { Route } from "./+types/product";
import { useOpenMiniCart } from "../lib/cart/mini-cart";
import { skipAfterCartChange } from "../lib/cart/skip-after-cart-change";
import { useAddToCart } from "../lib/cart/use-cart";
import { commerceApi } from "../lib/commerce-api.server";
import { requireMarket } from "../lib/require-market";
import { useStorefront } from "../lib/use-storefront";

export const meta: Route.MetaFunction = ({ data, matches }) => {
	const siteName = matches[0].data?.site.name;
	const title = data ? data.product.title : "Product";
	return [{ title: siteName ? `${title} · ${siteName}` : title }];
};

export async function loader({ params }: Route.LoaderArgs) {
	const { country } = requireMarket(params.market);
	const result = await commerceApi.getProduct(params.handle, country);
	if (!result) throw new Response("We couldn't find that product.", { status: 404 });
	return { product: result.product };
}

export const shouldRevalidate = skipAfterCartChange;

export default function Product({ loaderData }: Route.ComponentProps) {
	const { template } = useStorefront();
	const addToCart = useAddToCart(useOpenMiniCart());
	// Keyed so the variant selection resets when navigating between products.
	return <template.pages.Product key={loaderData.product.id} product={loaderData.product} addToCart={addToCart} />;
}
