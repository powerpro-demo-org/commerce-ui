import { I1, I2, ctx, line, promo, type Context, type Promo } from "./promotion.fixtures";
import { sampleResult, type SampleResult } from "./sample-result";
import { sameDecimal, sql, sqlError } from "./sql";

/* Expected values are worked out BY HAND in the comments, never copied from the implementation's output. */

interface PromotionCase {
	name: string;
	promotions: Promo[];
	context: Context;
	/** Expected adjustment total per line id (decimal strings). */
	expect: Record<string, string>;
	/** Expected non-adjustment actions, as "kind:code". */
	expectFlags?: string[];
}

const PROMOTION_CASES: PromotionCase[] = [
	{
		// 250/400 x 100 = 62.5 ; 150/400 x 100 = 37.5
		name: "fixed 100 across the order: split by line share (the 250/150 example)",
		promotions: [promo("P", 100, { target: "order" })],
		context: ctx([I1(), I2()]),
		expect: { i1: "62.5", i2: "37.5" },
	},
	{
		// second 100 works on what is left: 187.5 + 112.5 = 300 -> 62.5 / 37.5 again, so 125 / 75 in total
		name: "two fixed 100 across promotions stack on the remainder",
		promotions: [promo("A", 100, { target: "order" }), promo("B", 100, { target: "order" })],
		context: ctx([I1(), I2()]),
		expect: { i1: "125", i2: "75" },
	},
	{
		// each, 1 unit by default: item1 unit 125 -> 12.5 ; item2 unit 150 -> 15
		name: "10% each: one unit per line by default",
		promotions: [promo("P", 10, { type: "percentage", allocation: "each" })],
		context: ctx([I1(), I2()]),
		expect: { i1: "12.5", i2: "15" },
	},
	{
		// maxQuantity 2: item1 both units (250 -> 25) ; item2 has 1 unit (15)
		name: "10% each with maxQuantity 2",
		promotions: [promo("P", 10, { type: "percentage", allocation: "each", maxQuantity: 2 })],
		context: ctx([I1(), I2()]),
		expect: { i1: "25", i2: "15" },
	},
	{
		name: "10% across items: percentage of each line",
		promotions: [promo("P", 10, { type: "percentage", allocation: "across" })],
		context: ctx([I1(), I2()]),
		expect: { i1: "25", i2: "15" },
	},
	{
		name: "10% on the order (always across)",
		promotions: [promo("P", 10, { type: "percentage", target: "order" })],
		context: ctx([I1(), I2()]),
		expect: { i1: "25", i2: "15" },
	},
	{
		name: "fixed 20 each: 20 per line (one unit)",
		promotions: [promo("P", 20, { allocation: "each" })],
		context: ctx([I1(), I2()]),
		expect: { i1: "20", i2: "20" },
	},
	{
		// maxQuantity 2: item1 2 units -> 40 ; item2 only 1 unit -> 20
		name: "fixed 20 each with maxQuantity 2: units capped by the line's quantity",
		promotions: [promo("P", 20, { allocation: "each", maxQuantity: 2 })],
		context: ctx([I1(), I2()]),
		expect: { i1: "40", i2: "20" },
	},
	{
		// 200 per unit is more than a unit costs: capped at 125 and 150
		name: "fixed each never exceeds the unit price",
		promotions: [promo("P", 200, { allocation: "each" })],
		context: ctx([I1(), I2()]),
		expect: { i1: "125", i2: "150" },
	},
	{
		// cheapest unit price first: item1 (125) takes 2 units = 20, the last unit of quota goes to item2 = 10
		name: "fixed 10 once, 3 units: cheapest lines first",
		promotions: [promo("P", 10, { allocation: "once", maxQuantity: 3 })],
		context: ctx([I1(), I2()]),
		expect: { i1: "20", i2: "10" },
	},
	{
		// one unit only, the cheapest (125): 50% = 62.5
		name: "50% once, 1 unit: half of the cheapest unit",
		promotions: [promo("P", 50, { type: "percentage", allocation: "once", maxQuantity: 1 })],
		context: ctx([I1(), I2()]),
		expect: { i1: "62.5" },
	},
	{
		// 500 > 400: every line is discounted fully, never below zero
		name: "fixed 500 across a 400 order: capped at each line",
		promotions: [promo("P", 500, { target: "order" })],
		context: ctx([I1(), I2()]),
		expect: { i1: "250", i2: "150" },
	},
	{
		// inclusive 10.80 on a line with net 100 / gross 108 -> 10.80 ; that is 10.80/1.08 = 10 pre-tax,
		// so the exclusive 10 that follows sees 100 - 10 = 90 left and gets its full 10
		name: "tax-inclusive and tax-exclusive promotions stack on one line",
		promotions: [promo("INCL", "10.80", { inclusive: true }), promo("EXCL", 10)],
		context: ctx([line("t", 1, 100, { originalTotal: 108 })]),
		expect: { t: "20.8" },
	},
	{
		name: "promotion limit reached",
		promotions: [promo("P", 10, { limit: 5, used: 5 })],
		context: ctx([I1()]),
		expect: {},
		expectFlags: ["promotionLimitExceeded:P"],
	},
	{
		name: "eligibility rule fails when the attribute is missing",
		promotions: [promo("P", 20, { rules: [{ attribute: "customer_group", operator: "eq", values: ["vip"] }] })],
		context: ctx([I1()]),
		expect: {},
	},
	{
		name: "eligibility rule passes for the right customer group",
		promotions: [promo("P", 20, { rules: [{ attribute: "customer_group", operator: "eq", values: ["vip"] }] })],
		context: ctx([I1()], { attributes: { customer_group: "vip" } }),
		expect: { i1: "20" },
	},
	{
		name: "numeric eligibility rule: order_total >= 300",
		promotions: [promo("P", 20, { rules: [{ attribute: "order_total", operator: "gte", values: ["300"] }] })],
		context: ctx([I1()], { attributes: { order_total: 400 } }),
		expect: { i1: "20" },
	},
	{
		name: "target rule limits which lines are discounted",
		promotions: [promo("P", 20, { targetRules: [{ attribute: "product_id", operator: "in", values: ["p1"] }] })],
		context: ctx([line("i1", 2, 250, { attributes: { product_id: "p1" } }), line("i2", 1, 150, { attributes: { product_id: "p2" } })]),
		expect: { i1: "20" },
	},
	{
		name: "currency mismatch: promotion skipped",
		promotions: [promo("P", 20, { currency: "eur" })],
		context: ctx([I1()]),
		expect: {},
	},
	{
		name: "currency match is case-insensitive",
		promotions: [promo("P", 20, { currency: "EUR" })],
		context: ctx([I1()], { currencyCode: "eur" }),
		expect: { i1: "20" },
	},
	{
		name: "non-discountable lines are skipped",
		promotions: [promo("P", 20, { allocation: "each" })],
		context: ctx([line("i1", 2, 250, { isDiscountable: false }), I2()]),
		expect: { i2: "20" },
	},
	{
		name: "shipping: fixed 5 off an 8 shipping method",
		promotions: [promo("P", 5, { target: "shipping_methods" })],
		context: ctx([I1()], { shippingMethods: [line("s", 1, 8)] }),
		expect: { s: "5" },
	},
	{
		name: "shipping: 100% is free shipping",
		promotions: [promo("P", 100, { type: "percentage", target: "shipping_methods" })],
		context: ctx([I1()], { shippingMethods: [line("s", 1, 8)] }),
		expect: { s: "8" },
	},
	{
		name: "shipping: fixed 20 is capped at the shipping price",
		promotions: [promo("P", 20, { target: "shipping_methods" })],
		context: ctx([I1()], { shippingMethods: [line("s", 1, 8)] }),
		expect: { s: "8" },
	},
	{
		// room 100-90 = 10; both lines want more than 10 -> nothing applied, reported once
		name: "spend budget exhausted: nothing applied, reported once",
		promotions: [promo("P", 100, { target: "order", budget: { type: "spend", limit: 100, used: 90 } })],
		context: ctx([I1(), I2()]),
		expect: {},
		expectFlags: ["campaignBudgetExceeded:P"],
	},
	{
		// room 50: item1 wants 62.5 (rejected), item2 wants 37.5 (fits)
		name: "spend budget: lines that no longer fit are skipped",
		promotions: [promo("P", 100, { target: "order", budget: { type: "spend", limit: 100, used: 50 } })],
		context: ctx([I1(), I2()]),
		expect: { i2: "37.5" },
		expectFlags: ["campaignBudgetExceeded:P"],
	},
	{
		name: "usage budget exhausted",
		promotions: [promo("P", 20, { budget: { type: "usage", limit: 3, used: 3 } })],
		context: ctx([I1()]),
		expect: {},
		expectFlags: ["campaignBudgetExceeded:P"],
	},
	{
		// ordered by value: fixed 50 first -> 50 ; then 10% of the 50 left = 5
		name: "promotions apply in descending value order",
		promotions: [promo("PCT", 10, { type: "percentage" }), promo("FIX", 50)],
		context: ctx([line("t", 1, 100)]),
		expect: { t: "55" },
	},
];

/** promotion_actions, summarized in the database: exact adjustment total per line, and the flags in order. */
async function summarize(promotions: Promo[], context: Context): Promise<{ sums: Record<string, string>; flags: string[] }> {
	return sql(
		`(WITH actions AS (
		   SELECT a, o FROM jsonb_array_elements(commerce.promotion_actions(?::jsonb, ?::jsonb)) WITH ORDINALITY AS x(a, o)
		 )
		 SELECT jsonb_build_object(
		   'sums', coalesce((SELECT jsonb_object_agg(id, total) FROM (
		              SELECT coalesce(a->>'itemId', a->>'shippingMethodId') AS id, sum((a->>'amount')::numeric) AS total
		              FROM actions WHERE a->>'action' IN ('addItemAdjustment', 'addShippingAdjustment') GROUP BY 1) s), '{}'::jsonb),
		   'flags', coalesce((SELECT jsonb_agg((a->>'action') || ':' || (a->>'code') ORDER BY o)
		              FROM actions WHERE a->>'action' IN ('campaignBudgetExceeded', 'promotionLimitExceeded')), '[]'::jsonb)
		 ))`,
		[promotions, context],
	);
}

async function checkPromotion(c: PromotionCase): Promise<SampleResult> {
	const { sums, flags } = await summarize(c.promotions, c.context);
	const mismatches: string[] = [];
	for (const id of new Set([...Object.keys(sums), ...Object.keys(c.expect)])) {
		if (!sameDecimal(sums[id], c.expect[id])) mismatches.push(`${id}: expected ${c.expect[id] ?? "none"}, got ${sums[id] ?? "none"}`);
	}
	if (JSON.stringify(flags) !== JSON.stringify(c.expectFlags ?? [])) mismatches.push(`flags: expected ${JSON.stringify(c.expectFlags ?? [])}, got ${JSON.stringify(flags)}`);
	return sampleResult(`promotion: ${c.name}`, mismatches);
}

async function rejects(name: string, p: Promo): Promise<SampleResult> {
	const error = await sqlError("commerce.promotion_actions(?::jsonb, ?::jsonb)", [[p], ctx([I1()])]);
	return { name, ok: error !== null, detail: error === null ? "did not throw" : undefined };
}

export async function runPromotionSamples(): Promise<SampleResult[]> {
	return Promise.all([
		...PROMOTION_CASES.map(checkPromotion),
		rejects("promotion: rejects a percentage over 100", promo("P", 150, { type: "percentage" })),
		rejects("promotion: rejects a negative value", promo("P", -5)),
	]);
}
