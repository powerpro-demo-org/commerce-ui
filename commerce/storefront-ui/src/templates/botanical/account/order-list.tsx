import type { StoreCustomerOrders } from "@commerce/lib";
import { formatMoney } from "@core/format";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import { ChannelBadge } from "../order/channel-badge";

const STATUS_LABEL: Record<string, string> = { pending: "Processing", completed: "Completed", canceled: "Canceled" };

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

export function OrderList({ orders, page }: { orders: StoreCustomerOrders; page: number }) {
	const href = useMarketHref();
	if (orders.orders.length === 0 && page === 1) return <p className="text-muted-foreground">You haven't placed any orders yet.</p>;
	return (
		<>
			<ul className="divide-border border-border divide-y border-y">
				{orders.orders.map((order) => (
					<li key={order.id}>
						<StorefrontLink href={href(`/account/orders/${order.id}`)} className="hover:bg-card flex items-center gap-4 py-4 transition-colors">
							<div className="flex -space-x-3">
								{order.items.map((item, index) => (
									<div key={index} className="bg-muted border-background size-12 overflow-hidden rounded-sm border-2">
										{item.thumbnail ? <img src={item.thumbnail} alt="" className="h-full w-full object-cover" /> : null}
									</div>
								))}
							</div>
							<div className="min-w-0 flex-1">
								<p className="font-medium">
									Order #{order.displayId} <span className="text-muted-foreground font-normal">· {formatDate(order.placedAt)}</span> <ChannelBadge channel={order.channel} />
								</p>
								<p className="text-muted-foreground truncate text-sm">
									{order.itemCount} {order.itemCount === 1 ? "item" : "items"} · {STATUS_LABEL[order.status] ?? order.status}
								</p>
							</div>
							<p className="font-semibold tabular-nums">{formatMoney(order.total, order.currencyCode)}</p>
						</StorefrontLink>
					</li>
				))}
			</ul>
			{page > 1 || orders.hasMore ? (
				<nav aria-label="Order pages" className="mt-6 flex justify-between text-sm font-medium">
					{page > 1 ? <StorefrontLink href={href(page === 2 ? "/account" : `/account?page=${page - 1}`)} className="hover:underline">← Newer orders</StorefrontLink> : <span />}
					{orders.hasMore ? <StorefrontLink href={href(`/account?page=${page + 1}`)} className="hover:underline">Older orders →</StorefrontLink> : null}
				</nav>
			) : null}
		</>
	);
}
