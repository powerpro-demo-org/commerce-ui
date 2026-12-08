import type { StoreAddress } from "@commerce/lib";
import type { ReactNode } from "react";
import type { AddressLookup } from "@template";
import { Field } from "../checkout/field";
import { AddressAutocomplete } from "./address-autocomplete";

const text = (form: FormData, name: string) => {
	const value = form.get(name);
	return typeof value === "string" && value.trim() ? value.trim() : null;
};

/** The address in a form rendered with AddressFields. */
export function addressFromForm(form: FormData, countryCode: string): StoreAddress {
	return {
		firstName: text(form, "firstName"),
		lastName: text(form, "lastName"),
		company: text(form, "company"),
		address1: text(form, "address1"),
		address2: text(form, "address2"),
		city: text(form, "city"),
		postalCode: text(form, "postalCode"),
		provinceCode: text(form, "provinceCode")?.toLowerCase() ?? null,
		countryCode,
		phone: text(form, "phone"),
	};
}

/**
 * The address inputs, in a two-column grid cell set. `country` is the country control (fixed at checkout, a
 * choice in the book); either way the form has a countryCode field, which the street-line suggestions follow.
 */
export function AddressFields({ address, country, lookup }: { address: StoreAddress | null; country: ReactNode; lookup: AddressLookup }) {
	return (
		<>
			<Field label="First name" name="firstName" autoComplete="given-name" required defaultValue={address?.firstName ?? ""} />
			<Field label="Last name" name="lastName" autoComplete="family-name" required defaultValue={address?.lastName ?? ""} />
			<AddressAutocomplete lookup={lookup} defaultValue={address?.address1 ?? ""} />
			<Field label="Apartment, suite (optional)" name="address2" autoComplete="address-line2" defaultValue={address?.address2 ?? ""} className="sm:col-span-2" />
			<Field label="City" name="city" autoComplete="address-level2" required defaultValue={address?.city ?? ""} />
			<Field label="Postal code" name="postalCode" autoComplete="postal-code" required defaultValue={address?.postalCode ?? ""} />
			<Field label="State / province code (optional)" name="provinceCode" autoComplete="address-level1" defaultValue={address?.provinceCode ?? ""} />
			{country}
			<Field label="Phone (optional)" name="phone" type="tel" autoComplete="tel" defaultValue={address?.phone ?? ""} />
			<Field label="Company (optional)" name="company" autoComplete="organization" defaultValue={address?.company ?? ""} />
		</>
	);
}
