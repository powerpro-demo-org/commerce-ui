"use memo";

import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import type { OrderPageProps } from "@template";
import { OrderDetails } from "../order/order-details";

export function BotanicalOrder({ order }: OrderPageProps) {
	const href = useMarketHref();
	return (
		<div className="mx-auto max-w-3xl px-4 py-16">
			<p className="text-highlight text-[13px] font-semibold tracking-[0.14em] uppercase">Order #{order.displayId}</p>
			<h1 className="font-display text-heading mt-3 text-4xl md:text-5xl">Thank you for your order</h1>
			<p className="text-muted-foreground mt-4 text-[17px] leading-relaxed">
				We've received it and will let you know at <span className="text-foreground font-medium">{order.email}</span> when it ships.
			</p>
			<OrderDetails order={order} />
			<StorefrontLink href={href("/")} className="bg-primary text-primary-foreground rounded-pill mt-12 inline-flex h-13 items-center px-8 font-semibold">
				Continue shopping
			</StorefrontLink>
		</div>
	);
}
