import type { StoreAddress } from "../store/cart";

/**
 * requested (placed; waits for the order process to release it) -> submitted (the provider has it) -> shipped ->
 * delivered; failed (the provider can't ship it: staff reroute it) and canceled (rerouted, or the order canceled).
 */
export type FulfillmentStatus = "requested" | "submitted" | "shipped" | "delivered" | "canceled" | "failed";

/** One location's share of an order, for staff and the fulfillment process (commerce.fulfillment_admin). */
export interface AdminFulfillment {
  id: string;
  orderId: string;
  displayId: number;
  status: FulfillmentStatus;
  location: { id: string; name: string };
  /** Who ships it; code 'manual' = staff by hand (the Fulfillments view). */
  provider: { id: string; code: string; name: string };
  /** The provider's id for it; none for the manual provider. */
  externalId: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  failureReason: string | null;
  /** Rerouted: the fulfillment that ships these lines instead. */
  reroutedToId: string | null;
  submittedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  canceledAt: string | null;
  failedAt: string | null;
  createdAt: string;
  items: { lineItemId: string; productTitle: string; variantTitle: string; sku: string | null; quantity: number }[];
}

/** What a provider adapter is handed to ship a fulfillment (commerce.fulfillment_submit_input). */
export interface FulfillmentSubmitInput {
  fulfillmentId: string;
  /** Which adapter ships it (fulfillment_provider.code). */
  providerCode: string;
  location: { id: string; name: string };
  order: { id: string; displayId: number; email: string | null; externalId: string | null; channelKind: string };
  shippingAddress: StoreAddress | null;
  items: { lineItemId: string; externalId: string | null; sku: string | null; productTitle: string; variantTitle: string; quantity: number }[];
}

/** A location a fulfillment could be rerouted to (it has every line in stock), best first. */
export interface FulfillmentRerouteOption {
  id: string;
  name: string;
  position: number;
}
