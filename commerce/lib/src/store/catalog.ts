/*
 * Storefront-facing shapes: what the commerce API returns and the storefront renders.
 * These are API DTOs, not database rows — prices are already selected for the
 * requested region, amounts are decimal strings (never floats over JSON), and the
 * storefront must depend on these types rather than on any ORM/row type.
 */

export interface StoreRegion {
  id: string;
  name: string;
  currencyCode: string;
  /** Minor-unit exponent of the currency (from the currency table). */
  currencyDigits: number;
  isTaxInclusive: boolean;
  /** Lowercase ISO 3166-1 alpha-2 country codes belonging to the region. */
  countries: string[];
}

export interface StorePrice {
  /** Decimal string in the currency's major unit, e.g. "19.99". */
  amount: string;
  currencyCode: string;
  /** Whether `amount` already contains tax (the region's setting). */
  isTaxInclusive: boolean;
}

export interface StoreVariant {
  id: string;
  title: string;
  sku: string | null;
  options: Record<string, string>;
  /** null when no price applies for the requested region/currency. */
  price: StorePrice | null;
}

export interface StoreOptionPicker {
  title: string;
  values: string[];
}

export interface StoreProduct {
  id: string;
  handle: string;
  title: string;
  description: string | null;
  thumbnail: string | null;
  options: StoreOptionPicker[];
  variants: StoreVariant[];
}

export interface StoreProductList {
  products: StoreProduct[];
  /** Total matching products, ignoring limit/offset. */
  count: number;
  limit: number;
  offset: number;
}
