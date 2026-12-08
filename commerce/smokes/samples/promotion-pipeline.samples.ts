import type { Knex } from "knex";
import { cartAmounts, rolledBack, trxSql, writeCart, type Amounts, type CartRows } from "./cart-rows";
import { promo, type Promo } from "./promotion.fixtures";
import { sampleResult, type SampleResult } from "./sample-result";
import { sameDecimal } from "./sql";

/* Expected values are worked out BY HAND in the comments, never copied from the implementation's output. */

type Action = { action: string; itemId?: string; shippingMethodId?: string; amount: string; isTaxInclusive: boolean };

/** Writes the cart, runs the promotions on it as a recompute does and stores what they answer as its adjustments. */
async function amountsAfter(trx: Knex.Transaction, promotions: Promo[], rows: CartRows): Promise<Amounts> {
	const { cartId } = await writeCart(trx, rows, 2);
	const actions = await trxSql<Action[]>(
		trx,
		`select commerce.promotion_actions(?::jsonb, commerce.cart_promotion_context(?) || jsonb_build_object('currencyCode', 'usd'))`,
		[JSON.stringify(promotions), cartId],
	);
	for (const a of actions) {
		const [table, key, lineId] = a.itemId ? ["cart_line_item", "item_id", a.itemId] : ["cart_shipping_method", "shipping_method_id", a.shippingMethodId as string];
		await trx.raw(`insert into commerce.${table}_adjustment (${key}, code, amount, is_tax_inclusive) values (?, 'P', ?, ?)`, [lineId, a.amount, a.isTaxInclusive]);
	}
	return cartAmounts(trx, cartId);
}

export async function runPromotionPipelineSamples(): Promise<SampleResult[]> {
	const t = await rolledBack((trx) =>
		amountsAfter(trx, [promo("P", 100, { target: "order" })], {
			items: [
				{ unitPrice: 125, quantity: 2, tax: [10] },
				{ unitPrice: 150, quantity: 1, tax: [10] },
			],
			shippingMethods: [{ amount: 10, tax: [10] }],
		}),
	);

	// discount 100 pre-tax; items tax (400-100) x 10% = 30, shipping tax 1 => tax 31
	// total = 300 + 30 + 10 + 1 = 341 ; discountTotal = 100 + 10 = 110 ; originalTotal = 400 x 1.1 + 11 = 451
	const want: [keyof Amounts, string][] = [
		["discountSubtotal", "100"],
		["taxTotal", "31"],
		["total", "341"],
		["discountTotal", "110"],
		["originalTotal", "451"],
	];
	const mismatches = want.filter(([k, v]) => !sameDecimal(t[k], v)).map(([k, v]) => `${k}: expected ${v}, got ${t[k]}`);

	// tax-inclusive: sticker 108 (8%), inclusive 10.80 discount => pay 97.20 after rounding, sticker price kept
	const rounded = await rolledBack((trx) =>
		amountsAfter(trx, [promo("INCL", "10.80", { inclusive: true })], { items: [{ unitPrice: 108, quantity: 1, inclusive: true, tax: [8] }] }),
	);
	if (!sameDecimal(rounded.total, "97.2")) mismatches.push(`inclusive total: expected 97.2, got ${rounded.total}`);
	if (!sameDecimal(rounded.originalTotal, "108")) mismatches.push(`inclusive originalTotal: expected 108, got ${rounded.originalTotal}`);

	return [sampleResult("pipeline: promotions -> adjustments -> totals (exclusive and inclusive)", mismatches)];
}
