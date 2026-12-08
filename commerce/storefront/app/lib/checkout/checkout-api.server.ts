import type { StoreAddress, StoreAttributionInput, StoreCart, StoreCheckoutOptions } from "@commerce/lib";
import { cartApi } from "../cart/cart-api.server";
import { doorAction } from "../door/door.server";
import { ACTION } from "../door/items";

/** The checkout: like the cart's, the session's cart's actions on the door, answered as CartResults. */
export const checkoutApi = {
	/** Shipping options + payment providers for the cart, in one call. */
	options: (token: string) => doorAction<StoreCheckoutOptions>(token, ACTION.checkoutOptions),
	setEmail: (token: string, email: string) => cartApi.update(token, { email }),
	/** With where the shopper came from (the order keeps it), when known. */
	setShippingAddress: (token: string, address: StoreAddress, attribution: StoreAttributionInput | null) =>
		cartApi.update(token, attribution ? { shippingAddress: address, attribution } : { shippingAddress: address }),
	setShippingMethod: (token: string, optionId: string) => doorAction<StoreCart>(token, ACTION.shippingMethod, { optionId }),
	selectPaymentProvider: (token: string, providerId: string) => doorAction<StoreCart>(token, ACTION.paymentProvider, { providerId }),
	/**
	 * Places the order (placing again answers the same order), or answers the payment provider's page to send the
	 * shopper to first; it sends them back to returnUrl (paid) or cancelUrl. `requestId`: the same on a retry.
	 */
	complete: (token: string, urls: { returnUrl: string; cancelUrl: string }, requestId?: string) =>
		doorAction<{ orderId: string } | { redirectUrl: string }>(token, ACTION.checkoutStart, urls, requestId),
	/** Back from Stripe Checkout: places the order the shopper just paid for; orderId null when it isn't paid. */
	completeStripe: (token: string, checkoutSessionId: string) => doorAction<{ orderId: string | null }>(token, ACTION.checkoutReturn, { checkoutSessionId }),
};
