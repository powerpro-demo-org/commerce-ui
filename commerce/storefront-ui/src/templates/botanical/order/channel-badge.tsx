import type { StoreSalesChannel } from "@commerce/lib";

/** Where an order was bought, when not here (a marketplace): nothing for the storefront's own orders. */
export function ChannelBadge({ channel }: { channel: StoreSalesChannel }) {
	if (channel.kind === "storefront") return null;
	return <span className="border-border text-muted-foreground rounded-pill border px-2 py-0.5 align-middle text-xs font-medium">{channel.name}</span>;
}

/** A marketplace order is managed there (cancel, return, refund): where to go, instead of our own buttons. */
export function ManagedOnChannel({ channel }: { channel: StoreSalesChannel }) {
	return (
		<p className="bg-muted mt-6 rounded-sm px-4 py-3 text-sm">
			You bought this on {channel.name}. To cancel, return or get a refund, use your {channel.name} account
			{channel.manageUrl ? (
				<>
					{": "}
					<a href={channel.manageUrl} target="_blank" rel="noreferrer" className="font-medium underline">
						manage this order on {channel.name} ↗
					</a>
				</>
			) : (
				"."
			)}
		</p>
	);
}
