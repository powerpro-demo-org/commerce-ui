import type { StoreAddress } from "../store/cart";
import type { StoreOrder } from "../store/order";
import type { AdminOrderPayment } from "./payment";

/**
 * A marketplace order, normalized by its channel adapter, for commerce.channel_order_import. Money as decimal
 * strings in the channel's currency, as the marketplace charged it.
 */
export interface ChannelOrderImportInput {
  /** The marketplace's order id: importing it again is a no-op. */
  externalId: string;
  currencyCode: string;
  placedAt?: string | null;
  email?: string | null;
  shippingAddress?: StoreAddress | null;
  /** The marketplace ships it itself (Amazon FBA): no stock is reserved and commerce never fulfills it. */
  fulfilledByChannel?: boolean;
  items: ChannelOrderImportItem[];
  shippingMethods?: ChannelOrderImportCharge[];
  /** The marketplace's own fields, kept on the order for support. */
  metadata?: Record<string, unknown> | null;
}

export interface ChannelOrderImportTax {
  code?: string | null;
  name?: string | null;
  amount: string;
  /** Percent, when the marketplace says. */
  rate?: number | null;
}

export interface ChannelOrderImportCharge {
  name?: string | null;
  amount: string;
  isTaxInclusive?: boolean;
  /** Tax-exclusive discount on the whole charge. */
  discount?: string | null;
  taxes?: ChannelOrderImportTax[];
}

export interface ChannelOrderImportItem {
  /** The marketplace's id for the line (shipment confirmations name it). */
  externalId?: string | null;
  /** Matched to our variant; an unknown SKU still becomes a line. */
  sku?: string | null;
  title?: string | null;
  variantTitle?: string | null;
  quantity: number;
  unitPrice: string;
  isTaxInclusive?: boolean;
  /** Tax-exclusive discount on the whole line. */
  discount?: string | null;
  taxes?: ChannelOrderImportTax[];
}

export interface ChannelOrderImportResult {
  orderId: string;
  /** false: the order was already imported, and is answered as it is. */
  created: boolean;
  order: StoreOrder;
}

/** A money event a marketplace reports about an imported order. amount is positive; the kind gives the sign. */
export interface ChannelOrderTransactionInput {
  kind: "settlement" | "channel_fee" | "channel_refund";
  amount: string;
  /** The marketplace's id for the event: recording it again is a no-op. */
  externalId: string;
  note?: string | null;
  createdAt?: string | null;
}

/** The body of POST /commerce/admin/orders/:id/channel-transactions. */
export interface ChannelOrderTransactionsInput {
  transactions: ChannelOrderTransactionInput[];
}

export interface ChannelOrderTransactionsResult {
  /** How many were new. */
  recorded: number;
  payment: AdminOrderPayment;
}
