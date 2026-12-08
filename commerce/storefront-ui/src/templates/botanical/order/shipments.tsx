import type { StoreOrder, StoreOrderFulfillment } from "@commerce/lib";

/**
 * The order's parcels that are on their way, with tracking -- one per location it ships from, so an order can arrive
 * in more than one. Nothing until the first one ships.
 */
export function OrderShipments({ order }: { order: StoreOrder }) {
	const shipped = order.fulfillments.filter((parcel) => parcel.status === "shipped" || parcel.status === "delivered");
	if (shipped.length === 0) return null;
	return (
		<div className="mt-8">
			<h2 className="font-display text-heading text-xl">{shipped.length === 1 ? "Shipment" : "Shipments"}</h2>
			<ul className="mt-3 space-y-3">
				{shipped.map((parcel) => (
					<Shipment key={parcel.id} parcel={parcel} />
				))}
			</ul>
		</div>
	);
}

function Shipment({ parcel }: { parcel: StoreOrderFulfillment }) {
	return (
		<li className="bg-card border-border rounded-lg border p-4 text-sm">
			<p className="font-medium">{statusLine(parcel)}</p>
			<Tracking parcel={parcel} />
			<p className="text-muted-foreground mt-1">{parcel.items.map((item) => `${item.quantity} × ${item.title}`).join(", ")}</p>
		</li>
	);
}

function statusLine(parcel: StoreOrderFulfillment): string {
	if (parcel.status === "delivered" && parcel.deliveredAt) return `Delivered ${dateOf(parcel.deliveredAt)}`;
	return parcel.shippedAt ? `Shipped ${dateOf(parcel.shippedAt)}` : "Shipped";
}

function Tracking({ parcel }: { parcel: StoreOrderFulfillment }) {
	const label = [parcel.carrier, parcel.trackingNumber].filter(Boolean).join(" ");
	if (!label && !parcel.trackingUrl) return null;
	if (!parcel.trackingUrl) return <p className="text-muted-foreground mt-1">{label}</p>;
	return (
		<a href={parcel.trackingUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block underline">
			{label || "Track this parcel"} ↗
		</a>
	);
}

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
