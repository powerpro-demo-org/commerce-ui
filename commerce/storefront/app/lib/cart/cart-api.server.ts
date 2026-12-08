import type { StoreAddress, StoreAttributionInput, StoreCart } from "@commerce/lib";
import { doorAction, type DoorResult } from "../door/door.server";
import { ACTION } from "../door/items";

/*
 * The cart: commerce's storefront actions on the door, with the shopper's session token. The cart is the session's
 * (commerce.session_cart()): no call names one. Business failures (400/404/409) come back as results with the door's
 * message for the shopper; anything else throws.
 */

export type CartResult<T = StoreCart> = DoorResult<T>;

export const cartApi = {
	/** A new cart for the market's country: the session's one open cart (an open one it had is dropped). */
	create: (token: string, countryCode: string) => doorAction<StoreCart>(token, ACTION.cartCreate, { countryCode }),
	/** null when the session has no cart. */
	get: async (token: string): Promise<StoreCart | null> => {
		const result = await doorAction<StoreCart | null>(token, ACTION.cartGet);
		return result.ok ? result.value : null;
	},
	/** Only the keys present change; a new shipping country may move the cart to another region. */
	update: (token: string, patch: { email?: string; shippingAddress?: StoreAddress | null; attribution?: StoreAttributionInput | null }) =>
		doorAction<StoreCart>(token, ACTION.cartUpdate, patch),
	addLineItem: (token: string, variantId: string, quantity: number) => doorAction<StoreCart>(token, ACTION.cartAddLine, { variantId, quantity }),
	/** 0 removes the line. */
	updateLineItem: (token: string, lineId: string, quantity: number) => doorAction<StoreCart>(token, ACTION.cartUpdateLine, { lineId, quantity }),
	addPromotion: (token: string, code: string) => doorAction<StoreCart>(token, ACTION.cartAddPromotion, { code }),
	removePromotion: (token: string, code: string) => doorAction<StoreCart>(token, ACTION.cartRemovePromotion, { code }),
};
