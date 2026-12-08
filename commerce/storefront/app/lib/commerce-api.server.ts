import type { StoreProduct, StoreProductList, StoreRegion, StoreSite } from "@commerce/lib";
import { doorQuery, valueOf, type DoorResult } from "./door/door.server";
import { QUERY } from "./door/items";

/*
 * The catalog: commerce's queries anyone may read on the door (Storefront: anyone) -- no session, so browsing starts
 * none. `.server`: the browser never talks to the door.
 */

/** The value, or null for a 404 (no such product, a country no region sells in); any other failure throws. */
function orNotFound<T>(result: DoorResult<T>, what: string): T | null {
	if (result.ok) return result.value;
	if (result.status === 404) return null;
	throw new Error(`${what}: ${result.status} ${result.message}`);
}

export const commerceApi = {
	/** Throws when the site row is missing: nothing can render without it. */
	getSite: async () => {
		const site = valueOf(await doorQuery<StoreSite | null>(null, QUERY.site, "store_site"), "Storefront: site");
		if (!site) throw new Error("commerce.site has no row: create the site settings first");
		return site;
	},
	listRegions: async () => valueOf(await doorQuery<StoreRegion[] | null>(null, QUERY.regions, "store_regions"), "Storefront: regions") ?? [],
	/** null for a country no region sells in. */
	listProducts: async (country: string, page: { limit: number; offset: number }) =>
		orNotFound(await doorQuery<StoreProductList>(null, QUERY.products, "store_products", { countryCode: country, ...page }), "Storefront: products"),
	/** null for an unknown product (or a country no region sells in). */
	getProduct: async (handle: string, country: string) =>
		orNotFound(await doorQuery<{ product: StoreProduct; region: StoreRegion }>(null, QUERY.product, "store_product", { handle, countryCode: country }), "Storefront: product"),
};
