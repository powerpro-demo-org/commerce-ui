"use memo";

import type { StoreAddress, StoreCustomer } from "@commerce/lib";
import { useEffect, useState, type Ref } from "react";
import type { AddressLookup, CheckoutActions } from "@template";
import { AddressFields, addressFromForm } from "../address/address-fields";
import { addressSummary, sameAddress } from "../address/address-lines";
import { AddressReview } from "../address/address-review";
import { useSubmitting } from "../address/use-submitting";
import { CheckoutSection } from "./checkout-section";
import { ChoiceList } from "./choice-list";
import { Field, submitButton } from "./field";

/**
 * The country is the market's (the cart was moved there); changing it means switching market. Nothing here
 * saves: the page reads this form (`formRef`) on "Place order", and the address is saved with the order.
 * "Verify address" only checks it; a review's pick, or a signed-in customer's saved address, fills the form.
 * While a review is up the fields stay mounted (hidden), so "Edit address" returns to what was typed.
 */
export function AddressSection({
	address,
	customer,
	actions,
	addressLookup,
	formRef,
}: {
	address: StoreAddress | null;
	customer: StoreCustomer | null;
	actions: CheckoutActions;
	addressLookup: AddressLookup;
	formRef: Ref<HTMLFormElement>;
}) {
	const countryCode = address?.countryCode ?? "";
	const saved = (customer?.addresses ?? []).filter((entry) => entry.address.countryCode === countryCode);
	// What the inputs (uncontrolled) start from; a new fill re-mounts them. `settled`: picked, not typed since.
	const [fill, setFill] = useState({ address, version: 0, settled: false });
	const [edited, setEdited] = useState(false);
	// The check passed (latched: the next step's answer replaces actions.addressVerified).
	const [passed, setPassed] = useState(false);
	useEffect(() => {
		if (actions.addressVerified) setPassed(true);
	}, [actions.addressVerified]);
	const selected = fill.settled ? (saved.find((entry) => sameAddress(entry.address, fill.address))?.id ?? null) : null;
	const review = actions.review;
	const verifying = useSubmitting(actions.busy);
	const fillWith = (next: StoreAddress) => {
		setFill((current) => ({ address: next, version: current.version + 1, settled: true }));
		setEdited(false);
	};
	const verified = !edited && (fill.settled || passed);
	return (
		<CheckoutSection step={2} title="Shipping address" done={verified}>
			{saved.length > 0 ? (
				<div className="mb-6">
					<ChoiceList
						legend="Saved addresses"
						choices={saved.map((entry) => ({
							id: entry.id,
							label: addressSummary(entry.address),
							detail: entry.isDefault ? <span className="text-muted-foreground text-sm">Default</span> : undefined,
						}))}
						selected={selected}
						disabled={actions.busy}
						onSelect={(id) => {
							const entry = saved.find((candidate) => candidate.id === id);
							if (entry) fillWith(entry.address);
						}}
					/>
					<p className="text-muted-foreground mt-4 text-sm">Or enter another address:</p>
				</div>
			) : null}
			<form
				ref={formRef}
				key={fill.version}
				className="grid grid-cols-1 gap-4 sm:grid-cols-2"
				onInput={() => setEdited(true)}
				onSubmit={(event) => {
					event.preventDefault();
					setEdited(false);
					setPassed(false);
					setFill((current) => ({ ...current, settled: false }));
					verifying.start();
					actions.verifyAddress(addressFromForm(new FormData(event.currentTarget), countryCode));
				}}
			>
				{review ? (
					<AddressReview
						review={review}
						busy={actions.busy}
						onUse={(chosen) => {
							actions.dismissReview();
							fillWith(chosen);
						}}
						onEdit={actions.dismissReview}
					/>
				) : null}
				<div className={review ? "hidden" : "contents"}>
					<input type="hidden" name="countryCode" value={countryCode} />
					<AddressFields address={fill.address} lookup={addressLookup} country={<Field label="Country" name="country" value={countryCode.toUpperCase()} readOnly aria-readonly="true" />} />
					<div className="flex items-center gap-4 sm:col-span-2">
						<button type="submit" disabled={actions.busy} className={submitButton}>
							{verifying.submitting ? "Verifying…" : "Verify address"}
						</button>
						{verified ? <p className="text-muted-foreground text-sm">✓ Address verified</p> : <p className="text-muted-foreground text-sm">Optional: it is saved with your order either way.</p>}
					</div>
				</div>
			</form>
		</CheckoutSection>
	);
}
