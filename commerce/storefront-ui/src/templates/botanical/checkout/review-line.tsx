import type { StoreCartLineItem } from "@commerce/lib";
import { lineOptionsLabel, linePrice } from "@core/cart-summary";
import { formatMoney } from "@core/format";
import { LineThumbnail } from "../cart/line-thumbnail";

/** A line as a read-only row (checkout summary, order confirmation). */
export function ReviewLine({ line, currencyCode }: { line: StoreCartLineItem; currencyCode: string }) {
	return (
		<li className="flex gap-4 py-4">
			<div className="relative">
				<LineThumbnail line={line} className="size-16" />
				<span className="bg-primary text-primary-foreground rounded-pill absolute -top-2 -right-2 flex h-5 min-w-5 items-center justify-center px-1.5 text-xs font-semibold tabular-nums">
					{line.quantity}
				</span>
			</div>
			<div className="min-w-0 flex-1">
				<p className="font-display leading-tight">{line.productTitle}</p>
				{lineOptionsLabel(line) ? <p className="text-muted-foreground mt-0.5 text-sm">{lineOptionsLabel(line)}</p> : null}
			</div>
			<p className="text-sm font-semibold tabular-nums">{formatMoney(linePrice(line), currencyCode)}</p>
		</li>
	);
}
