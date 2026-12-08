"use memo";

import type { StoreAddress, StoreAddressReview } from "@commerce/lib";
import { cn } from "#ui";
import { useState } from "react";
import { submitButton } from "../checkout/field";
import { AddressLines } from "./address-lines";

const UNVERIFIED_MESSAGE = {
	"not-found": "We couldn't verify this address. Check it, or use it as entered.",
	"missing-unit": "This building may need an apartment, suite or unit number. Add it, or use the address as entered.",
} as const;

type AddressReviewProps = {
	review: StoreAddressReview;
	busy: boolean;
	/** Save this one (confirmed: no second check). */
	onUse(address: StoreAddress): void;
	/** Back to the form. */
	onEdit(): void;
};

/** What the address check found, settled by the shopper: the suggestion or their own (or edit it). */
export function AddressReview({ review, busy, onUse, onEdit }: AddressReviewProps) {
	const [choice, setChoice] = useState<"suggested" | "entered">("suggested");
	const editButton = (
		<button type="button" onClick={onEdit} className="text-sm font-medium underline-offset-4 hover:underline">
			Edit address
		</button>
	);

	if (review.kind === "unverified") {
		return (
			<div role="alert" className="border-highlight flex flex-col gap-4 rounded-sm border p-5 sm:col-span-2">
				<p className="text-[15px]">{UNVERIFIED_MESSAGE[review.issue]}</p>
				<AddressLines address={review.entered} />
				<div className="flex items-center gap-4">
					<button type="button" disabled={busy} onClick={() => onUse(review.entered)} className={submitButton}>
						{busy ? "Saving…" : "Use as entered"}
					</button>
					{editButton}
				</div>
			</div>
		);
	}

	const options = [
		{ id: "suggested", label: "Suggested address", address: review.suggested },
		{ id: "entered", label: "Original address", address: review.entered },
	] as const;
	return (
		<fieldset className="flex flex-col gap-4 sm:col-span-2">
			<legend className="mb-1 text-[15px]">We found a closer match for your address. Which one should we use?</legend>
			{options.map((option) => (
				<label key={option.id} className={cn("bg-card flex cursor-pointer gap-3 rounded-sm border p-4", choice === option.id ? "border-primary" : "border-border")}>
					<input type="radio" name="addressChoice" checked={choice === option.id} onChange={() => setChoice(option.id)} className="accent-primary mt-1 size-4" />
					<span className="flex flex-col gap-1">
						<span className="text-sm font-semibold">{option.label}</span>
						<AddressLines address={option.address} />
					</span>
				</label>
			))}
			<div className="flex items-center gap-4">
				<button type="button" disabled={busy} onClick={() => onUse(choice === "suggested" ? review.suggested : review.entered)} className={submitButton}>
					{busy ? "Saving…" : "Use this address"}
				</button>
				{editButton}
			</div>
		</fieldset>
	);
}
