"use memo";

import { cartSummary } from "@core/cart-summary";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import type { CartPageProps } from "@template";
import { CartLine } from "../cart/cart-line";
import { CartSummaryPanel } from "../cart/cart-summary-panel";
import { PromoCodeForm } from "../cart/promo-code-form";

export function BotanicalCart({ cart, actions }: CartPageProps) {
	const href = useMarketHref();

	if (!cart || cart.items.length === 0) {
		return (
			<div className="mx-auto max-w-7xl px-4 py-24 text-center md:px-16">
				<h1 className="font-display text-heading text-4xl">Your cart is empty</h1>
				<StorefrontLink href={href("/")} className="bg-primary text-primary-foreground rounded-pill mt-8 inline-flex h-13 items-center px-8 font-semibold">
					Continue shopping
				</StorefrontLink>
			</div>
		);
	}

	const summary = cartSummary(cart);
	return (
		<div className="mx-auto max-w-7xl px-4 py-12 md:px-16 md:py-16">
			<h1 className="font-display text-heading text-4xl md:text-5xl">Your cart</h1>
			{actions.error ? (
				<p role="alert" className="border-highlight mt-6 rounded-sm border px-4 py-3 text-[15px]">
					{actions.error}
				</p>
			) : null}
			<div className="mt-10 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_380px]">
				<ul className="divide-border border-border divide-y border-y" aria-busy={actions.busy}>
					{cart.items.map((line) => (
						<CartLine key={line.id} line={line} currencyCode={summary.currencyCode} busy={actions.busy} onQuantity={(quantity) => actions.updateQuantity(line.id, quantity)} />
					))}
				</ul>
				<aside aria-label="Order summary" className="bg-card border-border flex flex-col gap-6 rounded-lg border p-6">
					<h2 className="font-display text-heading text-2xl">Summary</h2>
					<CartSummaryPanel summary={summary} />
					<PromoCodeForm codes={cart.promotionCodes} busy={actions.busy} onApply={actions.addPromotionCode} onRemove={actions.removePromotionCode} />
					<StorefrontLink href={href("/checkout")} aria-disabled={actions.busy} className="bg-primary text-primary-foreground rounded-pill flex h-13 items-center justify-center font-semibold aria-disabled:pointer-events-none aria-disabled:opacity-50">
						Checkout
					</StorefrontLink>
				</aside>
			</div>
		</div>
	);
}
