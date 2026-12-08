import { useMemo, useRef } from "react";
import type { StoreAddressSuggestion, StorePlaceAddress } from "@commerce/lib";
import { marketHref, type AddressLookup } from "@commerce/storefront-ui";
import { useStorefront } from "../use-storefront";

/**
 * The template's street-line autocomplete, through /:market/address-lookup. One session token runs from
 * the first keystroke to the pick that ends it (Google bills the session, not each keystroke).
 */
export function useAddressLookup(): AddressLookup {
	const { market } = useStorefront();
	const session = useRef<string | null>(null);
	return useMemo<AddressLookup>(() => {
		const lookup = async <T>(query: Record<string, string>, fallback: T, signal?: AbortSignal): Promise<T> => {
			session.current ??= crypto.randomUUID();
			const response = await fetch(`${marketHref(market, "/address-lookup")}?${new URLSearchParams({ ...query, session: session.current })}`, { signal });
			return response.ok ? ((await response.json()) as T) : fallback;
		};
		return {
			attribution: "Google Maps",
			suggest: async (input, countryCode, signal) => (await lookup<{ suggestions: StoreAddressSuggestion[] }>({ input, country: countryCode }, { suggestions: [] }, signal)).suggestions,
			pick: async (placeId) => {
				try {
					return (await lookup<{ address: StorePlaceAddress | null }>({ placeId }, { address: null })).address;
				} finally {
					// The pick ended the session; the next keystroke starts another.
					session.current = null;
				}
			},
		};
	}, [market]);
}
