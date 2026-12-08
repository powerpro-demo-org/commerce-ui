import type { StoreOrder } from "@commerce/lib";
import { AddressLines } from "../address/address-lines";
import { OrderReview } from "../checkout/order-review";
import { OrderShipments } from "./shipments";

/**
 * An order's lines and totals, its parcels on their way, where it ships and how: shared by the confirmation and the
 * account's order page.
 * Marketplace orders may have no address (the marketplace keeps it) or no shipping charge.
 */
export function OrderDetails({ order }: { order: StoreOrder }) {
	return (
		<>
			<div className="bg-card border-border mt-10 rounded-lg border p-6">
				<OrderReview source={order} items={order.items} />
			</div>
			<OrderShipments order={order} />
			<div className="mt-8 grid gap-6 sm:grid-cols-2">
				{order.shippingAddress && (
					<div>
						<h2 className="font-display text-heading text-xl">Shipping to</h2>
						<AddressLines address={order.shippingAddress} className="text-muted-foreground mt-2 leading-relaxed not-italic" />
					</div>
				)}
				{order.shippingMethods.length > 0 && (
					<div>
						<h2 className="font-display text-heading text-xl">Shipping method</h2>
						<p className="text-muted-foreground mt-2">{order.shippingMethods.map((method) => method.name).join(", ")}</p>
					</div>
				)}
			</div>
		</>
	);
}
