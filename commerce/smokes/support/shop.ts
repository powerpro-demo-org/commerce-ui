import type { StoreCart, StoreCheckoutOptions, StoreOrder, StoreProduct, StoreProductList, StoreRegion, StoreShippingOption, StoreSite } from "@commerce/lib";
import { RowRuleError } from "@commerce/dev";
import { callJson } from "./sql";

/*
 * A shopper's cart and checkout for the smokes, in SQL by the cart's id (commerce/schema/80-cart,
 * 85-checkout) -- the way the staff test order makes one (managed/meta-actions/test-order.sql). The storefront's own way
 * is the public door: its actions find the cart by the shopper's realm session (smoke-storefront-door.ts). Refusals are
 * RowRuleErrors (CM400 -> 400, ...).
 */

export type CartInput = Record<string, unknown>;
const json = (input: CartInput) => JSON.stringify(input);

/** A cart of no session (a storefront's is its session's: commerce.session_cart()). */
export async function createCart(input: CartInput): Promise<{ cartId: string; cart: StoreCart }> {
	const cart = await callJson<StoreCart>("commerce.cart_create(?::jsonb)", [json(input)]);
	return { cartId: cart.id, cart };
}
export const getCart = (cartId: string) => callJson<StoreCart | null>("commerce.cart_get(?::uuid)", [cartId]);
export const updateCart = (cartId: string, patch: CartInput) => callJson<StoreCart>("commerce.cart_update(?::uuid, ?::jsonb)", [cartId, json(patch)]);
export const addLineItem = (cartId: string, input: CartInput) => callJson<StoreCart>("commerce.cart_add_line_item(?::uuid, ?::jsonb)", [cartId, json(input)]);
/** quantity 0 removes the line. */
export const updateLineItem = (cartId: string, itemId: string, input: CartInput) =>
	callJson<StoreCart>("commerce.cart_update_line_item(?::uuid, ?::uuid, ?::jsonb)", [cartId, itemId, json(input)]);
export const addPromotionCode = (cartId: string, input: CartInput) => callJson<StoreCart>("commerce.cart_add_promotion(?::uuid, ?::jsonb)", [cartId, json(input)]);
export const removePromotionCode = (cartId: string, code: string) => callJson<StoreCart>("commerce.cart_remove_promotion(?::uuid, ?::text)", [cartId, code]);
export const listShippingOptions = (cartId: string) => callJson<StoreShippingOption[]>("commerce.cart_shipping_options(?::uuid)", [cartId]);
export const setShippingMethod = (cartId: string, input: CartInput) => callJson<StoreCart>("commerce.cart_set_shipping_method(?::uuid, ?::jsonb)", [cartId, json(input)]);
export const checkoutOptions = (cartId: string) => callJson<StoreCheckoutOptions>("commerce.cart_checkout_options(?::uuid)", [cartId]);
export const initPaymentSession = (cartId: string, input: CartInput) => callJson<StoreCart>("commerce.cart_payment_session_init(?::uuid, ?::jsonb)", [cartId, json(input)]);

/** A provider authorization a script verified with the provider (commerce.payment_session_authorize). */
export interface PaymentAuthorization {
	paymentSessionId: string;
	reference: string;
	amountMinor: number;
	currencyCode: string;
	data: Record<string, unknown>;
}
export type CompleteResult = { order: StoreOrder; authorizationUsed: boolean } | { paymentRequired: { paymentSessionId: string; providerId: string; providerCode: string; status: string; amountMinor: number; currencyCode: string; email: string | null; data: Record<string, unknown> } };

/** Places the order (recording `authorization` first), or answers {paymentRequired}; a completed cart answers its order. */
export const completeCart = (cartId: string, authorization?: PaymentAuthorization) =>
	callJson<CompleteResult>("commerce.cart_complete(?::uuid, ?::jsonb)", [cartId, authorization ? JSON.stringify(authorization) : null]);
/** Keeps provider state on the cart's pending payment session. */
export const attachPaymentSessionData = (cartId: string, paymentSessionId: string, data: Record<string, unknown>) =>
	callJson<boolean>("commerce.cart_payment_session_attach(?::uuid, ?::jsonb)", [cartId, JSON.stringify({ paymentSessionId, data })]);
export const getOrder = (orderId: string) => callJson<StoreOrder>("commerce.order_get(?::uuid)", [orderId]);

/** "Place order" with a provider that authorizes at once (the no-charge test provider): {order}. */
export async function placeOrder(cartId: string): Promise<{ order: StoreOrder }> {
	const result = await completeCart(cartId);
	if (!("order" in result)) throw new Error(`the cart's payment provider (${result.paymentRequired.providerCode}) needs a payment page first`);
	return { order: result.order };
}

// ---- the catalog (schema/70-catalog, 75-site): what the storefront's queries call ----------------------------------

/** The region by id, else by the shopper's country. */
export type RegionSelector = { regionId?: string | null; countryCode?: string | null };
const regionArgs = (region: RegionSelector) => [region.regionId ?? null, region.countryCode ?? null];

export const storeSite = () => callJson<StoreSite>("commerce.store_site()");
export const storeRegions = () => callJson<StoreRegion[]>("commerce.store_regions()");
export const storeProducts = (region: RegionSelector, page: { limit: number; offset: number }) =>
	callJson<StoreProductList>("commerce.store_products(?::uuid, ?::text, ?::integer, ?::integer)", [...regionArgs(region), page.limit, page.offset]);
export const storeProduct = (handle: string, region: RegionSelector) =>
	callJson<{ product: StoreProduct; region: StoreRegion }>("commerce.store_product(?::text, ?::uuid, ?::text)", [handle, ...regionArgs(region)]);
/** The region as StoreRegion, or null when there is none. */
export const resolveRegion = (region: RegionSelector) =>
	callJson<StoreRegion | null>("commerce.store_region(commerce.region_id_for(?::uuid, ?::text))", regionArgs(region)).catch((error: unknown) => {
		if (error instanceof RowRuleError && error.status === 404) return null;
		throw error;
	});
