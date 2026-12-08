import { useState } from "react";
import type { StoreAddressReview } from "@commerce/lib";
import type { AddressReviewState } from "@commerce/storefront-ui";

/**
 * The review an action answered (`data` is the fetcher's last answer), until the shopper dismisses it to
 * edit. Dismissing hides that answer only: the next save's review shows again.
 */
export function useAddressReview(data: { addressReview?: StoreAddressReview | null } | undefined): AddressReviewState {
	const [dismissed, setDismissed] = useState<object | null>(null);
	return {
		review: data && data !== dismissed ? data.addressReview ?? null : null,
		dismissReview: () => setDismissed(data ?? null),
	};
}
