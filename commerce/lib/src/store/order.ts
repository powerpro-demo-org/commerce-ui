import type { StoreAmounts } from "./amounts";
import type { StoreAddress, StoreCartLineItem, StoreCartShippingMethod } from "./cart";
import type { FulfillmentStatus } from "../admin/fulfillment";
import type { StoreOrderPaymentStatus } from "../admin/payment";
import type { StoreRegion } from "./catalog";
import type { StoreSalesChannel } from "./channel";

/** A placed order's status. Never "draft": an order is written as a draft and placed in the same transaction (checkout, an import). */
export type StoreOrderStatus = "pending" | "completed" | "canceled";

/**
 * A placed order: a read-only snapshot of its cart. Lines and shipping methods have the cart's shapes
 * (display fields as they were at completion), totals are computed exactly as the cart's were.
 * An order imported from a marketplace has the same shape: its amounts are what the marketplace charged, and it
 * may have no email or shipping address (marketplaces hide them).
 */
export interface StoreOrder {
  id: string;
  /** The human-facing order number. */
  displayId: number;
  status: StoreOrderStatus;
  channel: StoreSalesChannel;
  /** The marketplace's order id; null for storefront orders. */
  externalId: string | null;
  region: StoreRegion;
  locale: string | null;
  email: string | null;
  shippingAddress: StoreAddress | null;
  billingAddress: StoreAddress | null;
  /** Codes of the promotions that discounted it (automatic ones included). */
  promotionCodes: string[];
  items: StoreCartLineItem[];
  shippingMethods: StoreCartShippingMethod[];
  totals: StoreAmounts;
  itemsTotals: StoreAmounts;
  shippingTotals: StoreAmounts;
  itemCount: number;
  payment: StoreOrderPayment;
  /** Its parcels (one per location it ships from), oldest first; canceled ones left out. */
  fulfillments: StoreOrderFulfillment[];
  /**
   * The shopper may still ask to cancel it: a storefront order, pending, not asked yet, payment not released, and
   * nothing handed over for shipping yet (a captured order canceled in that window is refunded in full).
   */
  cancelable: boolean;
  /** When the shopper asked to cancel; the order process decides (it may already be past that point). */
  cancelRequestedAt: string | null;
  /**
   * Why it was canceled, as the canceling call said; the order process says customer_request, staff_request or
   * authorization_expiring. null while not canceled (or none was given).
   */
  cancelReason: string | null;
  canceledAt: string | null;
  createdAt: string;
  /** When the buyer placed it: on the marketplace for imported orders, else createdAt. */
  placedAt: string;
}

/** One parcel of an order, for the shopper (where it ships from stays internal). */
export interface StoreOrderFulfillment {
  id: string;
  status: FulfillmentStatus;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  items: { lineItemId: string; title: string; quantity: number }[];
}

/** Where the order's money stands, for the shopper. */
export interface StoreOrderPayment {
  status: StoreOrderPaymentStatus;
  captured: string;
  refunded: string;
}

/**
 * What placing an order answers: the order, or the payment provider's page the shopper has to go
 * through first (Stripe Checkout), which sends them back to the storefront to finish.
 */
export type StorePlaceOrderResult = { order: StoreOrder } | { redirectUrl: string };
