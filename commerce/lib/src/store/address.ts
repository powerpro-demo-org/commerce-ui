import type { StoreAddress } from "./cart";

/*
 * Address check and lookup (Google Address Validation + Places Autocomplete, called by the commerce API).
 * A typed address is checked before it is saved; the shopper settles anything the check found.
 */

/**
 * What the check found in an address before it was saved. null (in StoreAddressCheck): save it as entered.
 * `suggestion`: Google corrected it; the shopper picks the suggestion or keeps theirs.
 * `unverified`: Google could not confirm it (`not-found`), or a US building likely needs a unit (`missing-unit`);
 * the shopper edits it or keeps it anyway.
 */
export type StoreAddressReview =
  | { kind: "suggestion"; entered: StoreAddress; suggested: StoreAddress }
  | { kind: "unverified"; entered: StoreAddress; issue: "not-found" | "missing-unit" };

export interface StoreAddressCheck {
  review: StoreAddressReview | null;
}

/** One autocomplete prediction for what the shopper is typing in the street line. */
export interface StoreAddressSuggestion {
  placeId: string;
  /** The street part ("1600 Amphitheatre Parkway"). */
  mainText: string;
  /** The rest ("Mountain View, CA, USA"). */
  secondaryText: string | null;
}

/** The address parts of a picked prediction: what the form fills in (names, phone, company stay as typed). */
export type StorePlaceAddress = Pick<StoreAddress, "address1" | "address2" | "city" | "postalCode" | "provinceCode" | "countryCode">;
