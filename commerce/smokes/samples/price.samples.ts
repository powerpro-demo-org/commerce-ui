import type { SampleResult } from "./sample-result";
import { sql, sqlError } from "./sql";

/* Expected values are worked out BY HAND in the comments, never copied from the implementation's output. */

type RuleTuple = [attribute: string, value: string, operator?: "eq" | "gt" | "gte" | "lt" | "lte"];

function price(id: string, amount: number, o: { currency?: string; min?: number; max?: number; rules?: RuleTuple[] } = {}) {
	return {
		id,
		currencyCode: o.currency ?? "usd",
		amount,
		minQuantity: o.min ?? null,
		maxQuantity: o.max ?? null,
		rules: (o.rules ?? []).map(([attribute, value, operator]) => ({ attribute, value, operator: operator ?? "eq" })),
	};
}

interface PriceQuery {
	currencyCode: string;
	quantity?: number;
	context?: Record<string, string | number>;
}

interface PriceCase {
	name: string;
	candidates: ReturnType<typeof price>[];
	query: PriceQuery;
	/** Expected winning id, or null for "no price applies". */
	expect: string | null;
}

const BASE = price("base", 20);

const PRICE_CASES: PriceCase[] = [
	{ name: "single base price", candidates: [BASE], query: { currencyCode: "usd" }, expect: "base" },
	{ name: "currency filter picks the eur price", candidates: [BASE, price("eur", 18, { currency: "eur" })], query: { currencyCode: "EUR" }, expect: "eur" },
	{ name: "no price in the requested currency", candidates: [BASE], query: { currencyCode: "jpy" }, expect: null },
	{
		name: "region rule matches: specific price wins",
		candidates: [BASE, price("reg_a", 18, { rules: [["region_id", "reg_a"]] })],
		query: { currencyCode: "usd", context: { region_id: "reg_a" } },
		expect: "reg_a",
	},
	{
		name: "region rule does not match: falls back to base",
		candidates: [BASE, price("reg_a", 18, { rules: [["region_id", "reg_a"]] })],
		query: { currencyCode: "usd", context: { region_id: "reg_b" } },
		expect: "base",
	},
	{
		name: "specificity beats a lower amount: region price 25 wins over base 20",
		candidates: [BASE, price("reg_a", 25, { rules: [["region_id", "reg_a"]] })],
		query: { currencyCode: "usd", context: { region_id: "reg_a" } },
		expect: "reg_a",
	},
	{
		name: "a rule on an attribute the context lacks fails",
		candidates: [price("vip", 15, { rules: [["customer_group", "vip"]] })],
		query: { currencyCode: "usd", context: { region_id: "reg_a" } },
		expect: null,
	},
	{
		name: "all rules must match (region ok, group missing)",
		candidates: [BASE, price("both", 10, { rules: [["region_id", "reg_a"], ["customer_group", "vip"]] })],
		query: { currencyCode: "usd", context: { region_id: "reg_a" } },
		expect: "base",
	},
	{
		name: "more rules win: region+group over region only",
		candidates: [price("r", 18, { rules: [["region_id", "reg_a"]] }), price("rg", 17, { rules: [["region_id", "reg_a"], ["customer_group", "vip"]] })],
		query: { currencyCode: "usd", context: { region_id: "reg_a", customer_group: "vip" } },
		expect: "rg",
	},
	{ name: "same specificity: lowest amount wins", candidates: [price("hi", 30), price("lo", 25)], query: { currencyCode: "usd" }, expect: "lo" },
	{ name: "tie on amount and rules: lowest id", candidates: [price("b", 10), price("a", 10)], query: { currencyCode: "usd" }, expect: "a" },
	{
		name: "quantity tiers: q=5 uses the base price",
		candidates: [price("base", 10), price("bulk", 8, { min: 10 })],
		query: { currencyCode: "usd", quantity: 5 },
		expect: "base",
	},
	{
		name: "quantity tiers: q=10 hits the bulk tier (min is inclusive)",
		candidates: [price("base", 10), price("bulk", 8, { min: 10 })],
		query: { currencyCode: "usd", quantity: 10 },
		expect: "bulk",
	},
	{
		name: "quantity tiers with max: q=9 -> small tier, q=10 -> large tier",
		candidates: [price("small", 10, { min: 1, max: 9 }), price("large", 8, { min: 10 })],
		query: { currencyCode: "usd", quantity: 9 },
		expect: "small",
	},
	{
		name: "quantity tiers with max: q=10 -> large tier",
		candidates: [price("small", 10, { min: 1, max: 9 }), price("large", 8, { min: 10 })],
		query: { currencyCode: "usd", quantity: 10 },
		expect: "large",
	},
	{
		name: "numeric rule gte: cart_total 150 >= 100 matches",
		candidates: [BASE, price("big", 15, { rules: [["cart_total", "100", "gte"]] })],
		query: { currencyCode: "usd", context: { cart_total: 150 } },
		expect: "big",
	},
	{
		name: "numeric rule gte: cart_total 50 < 100 does not match",
		candidates: [BASE, price("big", 15, { rules: [["cart_total", "100", "gte"]] })],
		query: { currencyCode: "usd", context: { cart_total: 50 } },
		expect: "base",
	},
	{
		name: "numeric rule with a non-numeric context value never matches",
		candidates: [price("big", 15, { rules: [["cart_total", "100", "gte"]] })],
		query: { currencyCode: "usd", context: { cart_total: "lots" } },
		expect: null,
	},
	{ name: "no candidates", candidates: [], query: { currencyCode: "usd" }, expect: null },
];

async function checkPrice(c: PriceCase): Promise<SampleResult> {
	const picked = await sql<{ id: string } | null>("commerce.select_price(?::jsonb, ?, ?, ?::jsonb)", [
		c.candidates,
		c.query.currencyCode,
		c.query.quantity ?? 1,
		c.query.context ?? {},
	]);
	const id = picked?.id ?? null;
	return { name: `price: ${c.name}`, ok: id === c.expect, detail: id === c.expect ? undefined : `expected ${String(c.expect)}, got ${String(id)}` };
}

async function checkPriceThrows(): Promise<SampleResult> {
	const error = await sqlError("commerce.select_price(?::jsonb, 'usd', 0)", [[BASE]]);
	return { name: "price: rejects quantity 0", ok: error !== null, detail: error === null ? "did not throw" : undefined };
}

export async function runPriceSamples(): Promise<SampleResult[]> {
	return Promise.all([...PRICE_CASES.map(checkPrice), checkPriceThrows()]);
}
