/**
 * Where an order's money stands. Storefront orders: authorized at checkout, then captured, then possibly refunded.
 * Imported orders: awaiting the marketplace's settlement, then settled, then possibly refunded (on the marketplace).
 */
export type StoreOrderPaymentStatus =
  | "not_paid"
  | "authorized"
  | "canceled"
  | "captured"
  | "partially_refunded"
  | "refunded"
  | "awaiting_settlement"
  | "settled";

/** Ledger kinds: capture / refund for storefront orders; settlement / channel_fee / channel_refund for imported ones. */
export type OrderTransactionKind = "capture" | "refund" | "settlement" | "channel_fee" | "channel_refund";

/** An order's money for staff, with the ledger. Money strings, like everywhere. */
export interface AdminOrderPayment {
  orderId: string;
  providerId: string | null;
  /** Which implementation it is (payment_provider.code), e.g. 'stripe'; null for imported orders. */
  providerCode: string | null;
  status: StoreOrderPaymentStatus;
  currencyCode: string;
  total: string;
  authorized: string;
  captured: string;
  refunded: string;
  /** Refunds sent to the provider and not confirmed yet. */
  refundPending: string;
  /** The ledger's sum, fees aside: captured - refunded. */
  paid: string;
  /** total - paid: > 0 still to collect, < 0 owed back to the shopper. */
  pendingDifference: string;
  /** What marketplaces kept (imported orders); "0.00" otherwise. */
  channelFees: string;
  /** Each points at what it records: our capture / refund (captureId / refundId), or the marketplace's event (externalId). */
  transactions: {
    kind: OrderTransactionKind;
    amount: string;
    captureId: string | null;
    refundId: string | null;
    externalId: string | null;
    note: string | null;
    createdAt: string;
  }[];
}
