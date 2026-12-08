export type SalesChannelKind = "storefront" | "amazon" | "tiktok_shop" | "other";
export type SalesChannelParty = "merchant" | "channel";

/**
 * Where an order was sold: the storefront itself, or a marketplace whose orders are imported into commerce.
 * An order its channel manages is canceled, refunded and returned there, never here.
 */
export interface StoreSalesChannel {
  id: string;
  kind: SalesChannelKind;
  name: string;
  /** Where the order is managed on the marketplace; null for the storefront or when not configured. */
  manageUrl: string | null;
  orderManagedBy: SalesChannelParty;
}

/** Where a storefront shopper came from: their last non-direct visit within 30 days. */
export interface StoreAttributionInput {
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  content?: string | null;
  term?: string | null;
  /** An outside page that linked here; with no source, the source is derived from its host. */
  referrer?: string | null;
  landingPath?: string | null;
  touchedAt?: string | null;
}
