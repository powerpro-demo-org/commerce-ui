import type { StoreAmounts } from "./amounts";
import type { StoreRegion } from "./catalog";

export interface StoreAddress {
  firstName?: string | null;
  lastName?: string | null;
  company?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  postalCode?: string | null;
  /** Lowercase subdivision code without the country prefix ("ca" for US-CA). Drives provincial tax. */
  provinceCode?: string | null;
  /** Lowercase ISO 3166-1 alpha-2. */
  countryCode: string;
  phone?: string | null;
}

export interface StoreCartAdjustment {
  code: string;
  /** Rounded to the currency; tax-inclusive iff the line is. */
  amount: string;
}

export interface StoreCartLineItem {
  id: string;
  variantId: string;
  variantTitle: string;
  sku: string | null;
  options: Record<string, string>;
  productId: string;
  productHandle: string;
  productTitle: string;
  thumbnail: string | null;
  quantity: number;
  /** Rounded to the currency; tax-inclusive iff `isTaxInclusive`. */
  unitPrice: string;
  isTaxInclusive: boolean;
  adjustments: StoreCartAdjustment[];
  totals: StoreAmounts;
}

export interface StoreShippingOption {
  id: string;
  name: string;
  amount: string;
  isTaxInclusive: boolean;
}

export interface StoreCartShippingMethod {
  id: string;
  shippingOptionId: string;
  name: string;
  amount: string;
  isTaxInclusive: boolean;
  adjustments: StoreCartAdjustment[];
  totals: StoreAmounts;
}

export interface StoreCart {
  id: string;
  region: StoreRegion;
  locale: string | null;
  email: string | null;
  shippingAddress: StoreAddress | null;
  billingAddress: StoreAddress | null;
  /** Codes the shopper entered (automatic promotions show up only as adjustments). */
  promotionCodes: string[];
  items: StoreCartLineItem[];
  shippingMethods: StoreCartShippingMethod[];
  /** Whole cart. `itemsTotals` / `shippingTotals` split it. */
  totals: StoreAmounts;
  itemsTotals: StoreAmounts;
  shippingTotals: StoreAmounts;
  /** Item count (sum of quantities), for the mini-cart badge. */
  itemCount: number;
  /** The live payment session, once the shopper chose how to pay. */
  paymentSession: StorePaymentSession | null;
  completedAt: string | null;
}

export type StorePaymentSessionStatus = "pending" | "requires_more" | "authorized" | "error" | "canceled";

export interface StorePaymentSession {
  id: string;
  providerId: string;
  /** Which implementation it is (payment_provider.code), e.g. 'stripe' / 'system'. */
  providerCode: string;
  status: StorePaymentSessionStatus;
  /** The total it was opened for. Checkout needs it to equal `totals.total` (compare the strings). */
  amount: string;
}

export interface StorePaymentProvider {
  id: string;
  /** Which implementation it is, e.g. 'stripe' / 'system'. */
  code: string;
  name: string;
}

/** What the checkout page offers for a cart (one call). */
export interface StoreCheckoutOptions {
  shippingOptions: StoreShippingOption[];
  paymentProviders: StorePaymentProvider[];
}
