import type { StoreAddress, StoreAddressReview } from "@commerce/lib";
import { addressApi } from "./address-api.server";

/**
 * The gate an address-book save passes (checkout only checks on request: lib/checkout): a typed address is checked first, and a
 * review sends it back to the shopper instead of saving. `confirmed` (they settled it: picked from a
 * review, or a saved address) skips the check.
 */
export async function reviewBeforeSave(token: string, address: StoreAddress, confirmed: boolean): Promise<StoreAddressReview | null> {
	return confirmed ? null : addressApi.check(token, address);
}
