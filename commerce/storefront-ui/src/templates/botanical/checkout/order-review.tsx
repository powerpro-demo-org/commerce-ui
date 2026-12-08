import type { StoreCartLineItem } from "@commerce/lib";
import { cartSummary, type Summarizable } from "@core/cart-summary";
import { CartSummaryPanel } from "../cart/cart-summary-panel";
import { ReviewLine } from "./review-line";

/** Lines + totals, read-only. Shared by the checkout sidebar and the order confirmation. */
export function OrderReview({ source, items }: { source: Summarizable; items: readonly StoreCartLineItem[] }) {
	const summary = cartSummary(source);
	return (
		<div className="flex flex-col gap-4">
			<ul className="divide-border divide-y">
				{items.map((line) => (
					<ReviewLine key={line.id} line={line} currencyCode={summary.currencyCode} />
				))}
			</ul>
			<CartSummaryPanel summary={summary} />
		</div>
	);
}
