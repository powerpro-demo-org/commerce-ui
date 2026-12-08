import type { StoreAddress, StoreAddressCheck, StoreAddressReview, StoreAddressSuggestion, StorePlaceAddress } from "@commerce/lib";
import { doorAction } from "../door/door.server";
import { ACTION } from "../door/items";

/*
 * The address actions on the door (commerce's, which call Google through the org's google_maps connection), with the
 * shopper's session. None of them stands in the shopper's way: the actions answer "nothing found" when Google is
 * unavailable, and so does this client when the door refuses.
 */

function orElse<T>(result: { ok: true; value: T } | { ok: false; status: number; message: string }, fallback: T): T {
	if (result.ok) return result.value;
	console.error(`[storefront] address action refused (${result.status}): ${result.message}`);
	return fallback;
}

export const addressApi = {
	/** What the shopper has to settle before `address` is saved; null = save it as entered. */
	check: async (token: string, address: StoreAddress): Promise<StoreAddressReview | null> =>
		orElse(await doorAction<StoreAddressCheck>(token, ACTION.addressCheck, { address }), { review: null }).review,
	suggestions: async (token: string, input: { text: string; countryCode: string; languageCode: string; sessionToken: string }): Promise<StoreAddressSuggestion[]> =>
		orElse(await doorAction<StoreAddressSuggestion[]>(token, ACTION.addressSuggest, input), []),
	place: async (token: string, input: { placeId: string; languageCode: string; sessionToken: string }): Promise<StorePlaceAddress | null> =>
		orElse(await doorAction<StorePlaceAddress | null>(token, ACTION.addressPlace, input), null),
};
