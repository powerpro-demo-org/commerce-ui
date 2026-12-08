import type { StorePrice } from "@commerce/lib";

// Fixed locale on purpose: the server and the browser must format identically or hydration mismatches.
export const DEFAULT_LOCALE = "en-US";

/**
 * Display only. Amounts are already decimal strings at the currency's precision, so Number() is safe
 * here; never do arithmetic on the result (money math lives in Postgres, commerce 60-calc).
 */
export function formatMoney(amount: string, currencyCode: string, locale: string = DEFAULT_LOCALE): string {
	return new Intl.NumberFormat(locale, { style: "currency", currency: currencyCode.toUpperCase() }).format(Number(amount));
}

export function formatPrice(price: StorePrice, locale: string = DEFAULT_LOCALE): string {
	return formatMoney(price.amount, price.currencyCode, locale);
}

export function taxLabel(price: StorePrice): string {
	return price.isTaxInclusive ? "incl. tax" : "excl. tax";
}
