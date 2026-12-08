"use memo";

import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import type { AccountPageProps } from "@template";
import { AddressLines } from "../address/address-lines";
import { OrderList } from "../account/order-list";
import { ProfileForm } from "../account/profile-form";

export function BotanicalAccount({ customer, orders, page, actions }: AccountPageProps) {
	const href = useMarketHref();
	const defaultAddress = customer.addresses.find((entry) => entry.isDefault);
	return (
		<div className="mx-auto max-w-5xl px-4 py-16 md:px-16">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<h1 className="font-display text-heading text-4xl md:text-5xl">Hi {customer.firstName || customer.email}!</h1>
				<button type="button" disabled={actions.busy} onClick={actions.signOut} className="text-sm font-semibold tracking-[0.1em] uppercase underline-offset-4 hover:underline">
					Sign out
				</button>
			</div>
			{actions.error ? (
				<p role="alert" className="border-highlight mt-6 rounded-sm border px-4 py-3 text-[15px]">
					{actions.error}
				</p>
			) : null}
			<div className="mt-12 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_340px]">
				<section aria-labelledby="account-orders">
					<h2 id="account-orders" className="font-display text-heading mb-5 text-2xl">
						Orders
					</h2>
					<OrderList orders={orders} page={page} />
				</section>
				<div className="flex flex-col gap-6">
					<section aria-labelledby="account-profile" className="bg-card border-border rounded-lg border p-6">
						<h2 id="account-profile" className="font-display text-heading mb-5 text-2xl">
							Profile
						</h2>
						<ProfileForm customer={customer} actions={actions} />
					</section>
					<section aria-labelledby="account-addresses" className="bg-card border-border rounded-lg border p-6">
						<h2 id="account-addresses" className="font-display text-heading mb-4 text-2xl">
							Addresses
						</h2>
						{defaultAddress ? <AddressLines address={defaultAddress.address} /> : <p className="text-muted-foreground">No saved addresses yet.</p>}
						<StorefrontLink href={href("/account/addresses")} className="mt-4 inline-block text-sm font-medium underline underline-offset-4">
							Manage addresses ({customer.addresses.length})
						</StorefrontLink>
					</section>
				</div>
			</div>
		</div>
	);
}
