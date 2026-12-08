import type { StoreAmounts, StoreCart, StoreCartLineItem, StoreOrder } from "@commerce/lib";

/*
 * What a cart shows, in the region's price convention: gross in tax-inclusive regions, net elsewhere.
 * Only picks fields from the computed totals -- no money arithmetic here. The rows always add up:
 *   net:   items.subtotal + shipping.subtotal - discountSubtotal + taxTotal = total
 *   gross: items.originalTotal + shipping.originalTotal - discountTotal = total  (tax is included)
 */

/** "0", "0.00", "-0.000" */
export function isZeroAmount(amount: string): boolean {
	return /^-?0+(\.0+)?$/.test(amount);
}

const beforeDiscounts = (amounts: StoreAmounts, isTaxInclusive: boolean) => (isTaxInclusive ? amounts.originalTotal : amounts.subtotal);

/** The line's price before discounts (unit price × quantity), in the region's convention. */
export function linePrice(line: StoreCartLineItem): string {
	return beforeDiscounts(line.totals, line.isTaxInclusive);
}

/** "M / Black", or null for an option-less product. */
export function lineOptionsLabel(line: StoreCartLineItem): string | null {
	const values = Object.values(line.options);
	return values.length > 0 ? values.join(" / ") : null;
}

export interface CartSummary {
	currencyCode: string;
	isTaxInclusive: boolean;
	items: string;
	/** null until a shipping method is chosen (checkout). */
	shipping: string | null;
	/** null when nothing is discounted. */
	discount: string | null;
	/** Added on top in net regions, already contained in gross ones. */
	tax: string;
	total: string;
}

/** A cart or an order: both carry the same computed totals. */
export type Summarizable = Pick<StoreCart | StoreOrder, "region" | "totals" | "itemsTotals" | "shippingTotals" | "shippingMethods">;

export function cartSummary(cart: Summarizable): CartSummary {
	const isTaxInclusive = cart.region.isTaxInclusive;
	const discount = isTaxInclusive ? cart.totals.discountTotal : cart.totals.discountSubtotal;
	return {
		currencyCode: cart.region.currencyCode,
		isTaxInclusive,
		items: beforeDiscounts(cart.itemsTotals, isTaxInclusive),
		shipping: cart.shippingMethods.length > 0 ? beforeDiscounts(cart.shippingTotals, isTaxInclusive) : null,
		discount: isZeroAmount(discount) ? null : discount,
		tax: cart.totals.taxTotal,
		total: cart.totals.total,
	};
}
