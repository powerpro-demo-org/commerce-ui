import { parseMarket, type StorefrontMarket } from "@commerce/storefront-ui";

/** For page loaders: they run in parallel with the root loader, so they parse the market themselves. */
export function requireMarket(segment: string | undefined): StorefrontMarket {
	const market = parseMarket(segment);
	if (!market) throw new Response("Page not found", { status: 404 });
	return market;
}
