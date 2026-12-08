import type { Route } from "./+types/home";
import { skipAfterCartChange } from "../lib/cart/skip-after-cart-change";
import { commerceApi } from "../lib/commerce-api.server";
import { requireMarket } from "../lib/require-market";
import { useStorefront } from "../lib/use-storefront";

export async function loader({ params }: Route.LoaderArgs) {
	const { country } = requireMarket(params.market);
	const list = await commerceApi.listProducts(country, { limit: 24, offset: 0 });
	if (!list) throw new Response("We don't ship to this country yet.", { status: 404 });
	return { products: list.products };
}

export const shouldRevalidate = skipAfterCartChange;

export default function Home({ loaderData }: Route.ComponentProps) {
	const { template } = useStorefront();
	return <template.pages.Home products={loaderData.products} />;
}
