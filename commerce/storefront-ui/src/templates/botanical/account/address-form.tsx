"use memo";

import type { StoreAddress } from "@commerce/lib";
import { useRef } from "react";
import type { AddressBookActions, AddressLookup } from "@template";
import { AddressFields, addressFromForm } from "../address/address-fields";
import { AddressReview } from "../address/address-review";
import { useSubmitting } from "../address/use-submitting";
import { submitButton } from "../checkout/field";

const countryName = (code: string) => {
	try {
		return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? code.toUpperCase();
	} catch {
		return code.toUpperCase();
	}
};

type AddressFormProps = {
	/** Editing this entry, or adding when undefined. */
	entry?: { id: string; address: StoreAddress; isDefault: boolean };
	countries: string[];
	actions: AddressBookActions;
	addressLookup: AddressLookup;
	onCancel: () => void;
};

/** While the check's review is up, the fields stay mounted (hidden) so "Edit address" returns to what was typed. */
export function AddressForm({ entry, countries, actions, addressLookup, onCancel }: AddressFormProps) {
	const country = entry?.address.countryCode ?? countries[0] ?? "";
	// The submitted "make default", for the save the review resumes.
	const makeDefault = useRef(false);
	const review = actions.review;
	const typed = useSubmitting(actions.busy);
	return (
		<form
			className="grid grid-cols-1 gap-4 sm:grid-cols-2"
			onSubmit={(event) => {
				event.preventDefault();
				const form = new FormData(event.currentTarget);
				const countryCode = form.get("countryCode");
				makeDefault.current = form.get("isDefault") === "on";
				typed.start();
				actions.save(addressFromForm(form, typeof countryCode === "string" ? countryCode : country), { id: entry?.id, isDefault: makeDefault.current });
			}}
		>
			{review ? (
				<AddressReview
					review={review}
					busy={actions.busy}
					onUse={(address: StoreAddress) =>
						actions.save(address, {
							id: entry?.id,
							isDefault: makeDefault.current,
							confirmed: true,
						})
					}
					onEdit={actions.dismissReview}
				/>
			) : null}
			<div className={review ? "hidden" : "contents"}>
				<AddressFields
					lookup={addressLookup}
					address={entry?.address ?? null}
					country={
						<label className="flex flex-col gap-1.5 text-sm font-medium">
							Country
							<select name="countryCode" defaultValue={country} className="border-input bg-card h-11 rounded-sm border px-3 text-[15px] font-normal">
								{countries.map((code) => (
									<option key={code} value={code}>
										{countryName(code)}
									</option>
								))}
							</select>
						</label>
					}
				/>
				{entry?.isDefault ? null : (
					<label className="flex items-center gap-2.5 text-[15px] sm:col-span-2">
						<input type="checkbox" name="isDefault" className="accent-primary size-4" />
						Make this my default address
					</label>
				)}
				<div className="flex items-center gap-4 sm:col-span-2">
					<button type="submit" disabled={actions.busy} className={submitButton}>
						{typed.submitting ? "Verifying…" : "Save address"}
					</button>
					<button type="button" onClick={onCancel} className="text-sm font-medium underline-offset-4 hover:underline">
						Cancel
					</button>
				</div>
			</div>
		</form>
	);
}
