import type { SampleResult } from "./sample-result";
import { sameDecimal, sql } from "./sql";

/* Expected values are worked out BY HAND in the comments, never copied from the implementation's output. */

const REGIONS = [
	{ id: "r_ca", countryCode: "ca", provinceCode: null, parentId: null },
	{ id: "r_qc", countryCode: "ca", provinceCode: "qc", parentId: "r_ca" },
	{ id: "r_on", countryCode: "ca", provinceCode: "on", parentId: "r_ca" },
	{ id: "r_de", countryCode: "de", provinceCode: null, parentId: null },
];

type RateRule = { reference: "product" | "product_type" | "shipping_option"; referenceId: string };

function rate(id: string, taxRegionId: string, pct: number | string, o: { isDefault?: boolean; isCombinable?: boolean; rules?: RateRule[] } = {}) {
	return { id, taxRegionId, code: id, name: id, rate: pct, isDefault: o.isDefault ?? false, isCombinable: o.isCombinable ?? false, rules: o.rules ?? [] };
}

const RATES = [
	rate("GST", "r_ca", 5, { isDefault: true }),
	rate("GST-ZERO", "r_ca", 0, { rules: [{ reference: "product", referenceId: "book" }] }),
	rate("REDUCED", "r_ca", 2, { rules: [{ reference: "product_type", referenceId: "food" }] }),
	rate("SHIP", "r_ca", 5, { rules: [{ reference: "shipping_option", referenceId: "express" }] }),
	rate("QST", "r_qc", "9.975", { isDefault: true, isCombinable: true }),
	rate("HST", "r_on", 13, { isDefault: true }),
];

type Taxable = { kind: "item"; productId: string; productTypeId?: string } | { kind: "shipping"; shippingOptionId: string };
const product = (productId: string, productTypeId?: string): Taxable => ({ kind: "item", productId, productTypeId });
const shipping = (shippingOptionId: string): Taxable => ({ kind: "shipping", shippingOptionId });

interface TaxCase {
	name: string;
	taxable: Taxable;
	address: { countryCode: string; provinceCode?: string };
	/** Expected [code, rate] per line, in order. */
	expect: [string, string][];
}

const TAX_CASES: TaxCase[] = [
	{ name: "country only: the default rate", taxable: product("tee"), address: { countryCode: "ca" }, expect: [["GST", "5"]] },
	{ name: "combinable province rate adds the parent's: QST 9.975 + GST 5", taxable: product("tee"), address: { countryCode: "ca", provinceCode: "qc" }, expect: [["QST", "9.975"], ["GST", "5"]] },
	{ name: "non-combinable province rate replaces the country's: HST 13 only", taxable: product("tee"), address: { countryCode: "ca", provinceCode: "on" }, expect: [["HST", "13"]] },
	{ name: "unknown country: no tax", taxable: product("tee"), address: { countryCode: "zz" }, expect: [] },
	{ name: "known country, region without rates: no tax", taxable: product("tee"), address: { countryCode: "de" }, expect: [] },
	{ name: "province with no region falls back to the country region", taxable: product("tee"), address: { countryCode: "ca", provinceCode: "bc" }, expect: [["GST", "5"]] },
	{ name: "product-specific rate beats the default", taxable: product("book"), address: { countryCode: "ca" }, expect: [["GST-ZERO", "0"]] },
	{
		// QC's default wins (province beats country), and its combinable parent slot goes to the parent's BEST rate: the zero rate for books
		name: "book in QC: QST plus the parent's zero-rate",
		taxable: product("book"),
		address: { countryCode: "ca", provinceCode: "qc" },
		expect: [["QST", "9.975"], ["GST-ZERO", "0"]],
	},
	{ name: "product-type rate beats the default", taxable: product("apple", "food"), address: { countryCode: "ca" }, expect: [["REDUCED", "2"]] },
	{ name: "shipping option rate", taxable: shipping("express"), address: { countryCode: "ca" }, expect: [["SHIP", "5"]] },
	{ name: "other shipping options get the default", taxable: shipping("standard"), address: { countryCode: "ca" }, expect: [["GST", "5"]] },
	{ name: "codes are case-insensitive", taxable: product("tee"), address: { countryCode: "CA", provinceCode: "QC" }, expect: [["QST", "9.975"], ["GST", "5"]] },
];

async function checkTax(c: TaxCase): Promise<SampleResult> {
	const lines = await sql<{ code: string; rate: string }[]>("commerce.resolve_tax_lines(?::jsonb, ?::jsonb, ?::jsonb, ?::jsonb)", [c.taxable, c.address, REGIONS, RATES]);
	const got = lines.map((l) => [l.code, l.rate]);
	const ok = got.length === c.expect.length && c.expect.every(([code, pct], i) => got[i][0] === code && sameDecimal(got[i][1], pct));
	return { name: `tax: ${c.name}`, ok, detail: ok ? undefined : `expected ${JSON.stringify(c.expect)}, got ${JSON.stringify(got)}` };
}

export async function runTaxSamples(): Promise<SampleResult[]> {
	return Promise.all(TAX_CASES.map(checkTax));
}
