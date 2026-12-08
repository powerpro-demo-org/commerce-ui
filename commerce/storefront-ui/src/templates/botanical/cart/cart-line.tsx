"use memo";

import type { StoreCartLineItem } from "@commerce/lib";
import { lineOptionsLabel, linePrice } from "@core/cart-summary";
import { formatMoney } from "@core/format";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import { LineThumbnail } from "./line-thumbnail";
import { QuantityStepper } from "./quantity-stepper";

type CartLineProps = {
	line: StoreCartLineItem;
	currencyCode: string;
	busy: boolean;
	onQuantity: (quantity: number) => void;
};

export function CartLine({ line, currencyCode, busy, onQuantity }: CartLineProps) {
	const href = useMarketHref();
	const options = lineOptionsLabel(line);
	return (
		<li className="flex gap-5 py-6">
			<StorefrontLink href={href(`/products/${line.productHandle}`)} tabIndex={-1} aria-hidden="true">
				<LineThumbnail line={line} className="size-24 md:size-28" />
			</StorefrontLink>
			<div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:justify-between">
				<div className="min-w-0">
					<StorefrontLink href={href(`/products/${line.productHandle}`)} className="font-display text-xl leading-tight hover:underline">
						{line.productTitle}
					</StorefrontLink>
					{options ? <p className="text-muted-foreground mt-1 text-sm">{options}</p> : null}
					<p className="text-muted-foreground mt-1 text-sm">{formatMoney(line.unitPrice, currencyCode)} each</p>
					{line.adjustments.map((adjustment) => (
						<p key={adjustment.code} className="text-highlight mt-1 text-sm font-medium">
							{adjustment.code} −{formatMoney(adjustment.amount, currencyCode)}
						</p>
					))}
				</div>
				<div className="flex items-center gap-5 sm:flex-col sm:items-end">
					<p className="font-semibold tabular-nums">{formatMoney(linePrice(line), currencyCode)}</p>
					<div className="flex items-center gap-3">
						<QuantityStepper quantity={line.quantity} label={line.productTitle} disabled={busy} onChange={onQuantity} />
						<button type="button" className="text-muted-foreground text-sm underline-offset-4 hover:underline disabled:opacity-40" disabled={busy} onClick={() => onQuantity(0)}>
							Remove
						</button>
					</div>
				</div>
			</div>
		</li>
	);
}
