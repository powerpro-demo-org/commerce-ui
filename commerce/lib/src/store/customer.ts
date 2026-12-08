import type { StoreAddress } from "./cart";
import type { StoreSalesChannel } from "./channel";
import type { StoreOrderStatus } from "./order";

/** A shopper's own account (commerce keeps it; never Supabase Auth). The email is their sign-in identity. */
export interface StoreCustomer {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  /** The address book: the default first, then the most recently used or edited. */
  addresses: StoreCustomerAddress[];
}

/** A saved address. Orders add theirs automatically; the first one becomes the default. */
export interface StoreCustomerAddress {
  id: string;
  isDefault: boolean;
  address: StoreAddress;
}

/** An order as a line of the account's order list. */
export interface StoreOrderSummary {
  id: string;
  displayId: number;
  status: StoreOrderStatus;
  channel: StoreSalesChannel;
  createdAt: string;
  /** When the buyer placed it: on the marketplace for imported orders, else createdAt. */
  placedAt: string;
  currencyCode: string;
  /** Formatted like every other money string. */
  total: string;
  itemCount: number;
  /** The first three lines, for a preview. */
  items: { title: string; variantTitle: string | null; thumbnail: string | null; quantity: number }[];
}

/** A page of the account's orders, newest first. */
export interface StoreCustomerOrders {
  orders: StoreOrderSummary[];
  hasMore: boolean;
}
