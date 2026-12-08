import type { StoreCart } from "@commerce/lib";
import type { StorefrontMarket } from "@commerce/storefront-ui";
import { cartApi } from "./cart-api.server";
import { readSessionToken } from "../session/session-cookie.server";

/**
 * The shopper's open cart (their session's), in the URL's country; null when there is none (or no session yet). One cart per shopper: a cart
 * from another country is moved here (its shipping country changes, the database reprices it and drops
 * lines that can't be sold here) -- one extra call, only when the country differs.
 */
export async function loadCart(request: Request, market: StorefrontMarket): Promise<StoreCart | null> {
	const token = await readSessionToken(request);
	if (!token) return null;
	const cart = await cartApi.get(token);
	if (!cart || cart.completedAt) return null;
	if (cart.shippingAddress?.countryCode === market.country) return cart;

	const moved = await cartApi.update(token, {
		shippingAddress: { ...cart.shippingAddress, countryCode: market.country, provinceCode: null },
	});
	return moved.ok ? moved.value : cart;
}
