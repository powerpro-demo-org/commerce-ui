import type { CartSummary } from "@core/cart-summary";
import { formatMoney } from "@core/format";

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
	return (
		<div className={strong ? "flex items-baseline justify-between text-lg font-semibold" : "flex items-baseline justify-between"}>
			<dt>{label}</dt>
			<dd className="tabular-nums">{value}</dd>
		</div>
	);
}

export function CartSummaryPanel({ summary }: { summary: CartSummary }) {
	const money = (amount: string) => formatMoney(amount, summary.currencyCode);
	return (
		<dl className="flex flex-col gap-3 text-[15px]">
			<Row label="Subtotal" value={money(summary.items)} />
			<Row label="Shipping" value={summary.shipping ? money(summary.shipping) : "Calculated at checkout"} />
			{summary.discount ? <Row label="Discount" value={`−${money(summary.discount)}`} /> : null}
			{summary.isTaxInclusive ? null : <Row label="Tax" value={money(summary.tax)} />}
			<div className="border-border mt-1 border-t pt-4">
				<Row label="Total" value={money(summary.total)} strong />
				{summary.isTaxInclusive ? <p className="text-muted-foreground mt-1 text-right text-sm">Includes {money(summary.tax)} tax</p> : null}
			</div>
		</dl>
	);
}
