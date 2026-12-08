"use memo";

import { useEffect, useState } from "react";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import type { AccountAddressesPageProps } from "@template";
import { AddressForm } from "../account/address-form";
import { AddressLines } from "../address/address-lines";
import { submitButton } from "../checkout/field";

/** The address book: add, edit, make default, remove. Orders add their address on their own. */
export function BotanicalAccountAddresses({ customer, countries, actions, addressLookup }: AccountAddressesPageProps) {
	const href = useMarketHref();
	// Which form is open: an address id, "new", or none.
	const [editing, setEditing] = useState<string | null>(null);
	// One review at a time, for the open form: opening or closing a form drops a pending one.
	const openForm = (id: string | null) => {
		actions.dismissReview();
		setEditing(id);
	};
	// Close the form once its save lands.
	useEffect(() => {
		if (actions.saved && !actions.busy) setEditing(null);
	}, [actions.saved, actions.busy]);

	return (
		<div className="mx-auto max-w-3xl px-4 py-16">
			<StorefrontLink href={href("/account")} className="text-muted-foreground text-sm hover:underline">
				← Your account
			</StorefrontLink>
			<h1 className="font-display text-heading mt-4 text-4xl md:text-5xl">Addresses</h1>
			{actions.error ? (
				<p role="alert" className="border-highlight mt-6 rounded-sm border px-4 py-3 text-[15px]">
					{actions.error}
				</p>
			) : null}

			<ul className="mt-10 flex flex-col gap-4">
				{customer.addresses.map((entry) => (
					<li key={entry.id} className="bg-card border-border rounded-lg border p-6">
						{editing === entry.id ? (
							<AddressForm entry={entry} countries={countries} actions={actions} addressLookup={addressLookup} onCancel={() => openForm(null)} />
						) : (
							<div className="flex flex-wrap items-start justify-between gap-4">
								<div>
									{entry.isDefault ? <p className="text-highlight mb-2 text-[13px] font-semibold tracking-[0.14em] uppercase">Default</p> : null}
									<AddressLines address={entry.address} />
								</div>
								<div className="flex flex-wrap gap-4 text-sm font-medium">
									<button type="button" disabled={actions.busy} onClick={() => openForm(entry.id)} className="underline-offset-4 hover:underline">
										Edit
									</button>
									{entry.isDefault ? null : (
										<button
											type="button"
											disabled={actions.busy}
											onClick={() => actions.save(entry.address, { id: entry.id, isDefault: true, confirmed: true })}
											className="underline-offset-4 hover:underline"
										>
											Make default
										</button>
									)}
									<button type="button" disabled={actions.busy} onClick={() => actions.remove(entry.id)} className="underline-offset-4 hover:underline">
										Remove
									</button>
								</div>
							</div>
						)}
					</li>
				))}
			</ul>

			{customer.addresses.length === 0 && editing !== "new" ? <p className="text-muted-foreground">No saved addresses yet. Your orders add theirs automatically.</p> : null}

			<div className="mt-8">
				{editing === "new" ? (
					<div className="bg-card border-border rounded-lg border p-6">
						<h2 className="font-display text-heading mb-5 text-2xl">New address</h2>
						<AddressForm countries={countries} actions={actions} addressLookup={addressLookup} onCancel={() => openForm(null)} />
					</div>
				) : (
					<button type="button" disabled={actions.busy} onClick={() => openForm("new")} className={submitButton}>
						Add an address
					</button>
				)}
			</div>
		</div>
	);
}
