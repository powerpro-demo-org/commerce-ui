"use memo";

import type { StoreCart } from "@commerce/lib";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "#ui";
import { cartSummary, lineOptionsLabel, linePrice } from "@core/cart-summary";
import { formatMoney } from "@core/format";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import type { ShellProps } from "@template";
import { LineThumbnail } from "../cart/line-thumbnail";

/** Read-only drawer: what's in the cart and a way to the cart page. Changes happen on the cart page. */
export function MiniCart({ cart, open, onOpenChange }: { cart: StoreCart | null } & ShellProps["miniCart"]) {
	const href = useMarketHref();
	const lines = cart?.items ?? [];
	const summary = cart && lines.length > 0 ? cartSummary(cart) : null;
	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent side="right" className="bg-background text-foreground flex w-full flex-col gap-0 sm:max-w-md">
				<SheetHeader className="border-border border-b px-6 py-5">
					<SheetTitle className="font-display text-heading text-2xl">Your cart{cart && cart.itemCount > 0 ? ` (${cart.itemCount})` : ""}</SheetTitle>
				</SheetHeader>
				{summary ? (
					<>
						<ul className="divide-border flex-1 divide-y overflow-y-auto px-6">
							{lines.map((line) => (
								<li key={line.id} className="flex gap-4 py-4">
									<LineThumbnail line={line} className="size-18" />
									<div className="min-w-0 flex-1">
										<p className="font-display text-lg leading-tight">{line.productTitle}</p>
										<p className="text-muted-foreground mt-1 text-sm">
											{[lineOptionsLabel(line), `Qty ${line.quantity}`].filter(Boolean).join(" · ")}
										</p>
									</div>
									<p className="text-sm font-semibold tabular-nums">{formatMoney(linePrice(line), summary.currencyCode)}</p>
								</li>
							))}
						</ul>
						<SheetFooter className="border-border gap-4 border-t px-6 py-5">
							<div className="flex items-baseline justify-between text-[15px]">
								<span>Subtotal</span>
								<span className="font-semibold tabular-nums">{formatMoney(summary.items, summary.currencyCode)}</span>
							</div>
							<StorefrontLink href={href("/cart")} onClick={() => onOpenChange(false)} className="bg-primary text-primary-foreground rounded-pill flex h-13 items-center justify-center font-semibold">
								View cart
							</StorefrontLink>
						</SheetFooter>
					</>
				) : (
					<p className="text-muted-foreground px-6 py-8">Your cart is empty.</p>
				)}
			</SheetContent>
		</Sheet>
	);
}
