import { cartAmounts, rolledBack, writeCart, trxSql, type Amounts, type CartRows, type ItemRow, type LineOpts, type ShippingRow } from "./cart-rows";
import { sampleResult, type SampleResult } from "./sample-result";
import { sameDecimal, sql } from "./sql";

/* Expected values are worked out BY HAND in the comments, never copied from the implementation's output. */

function item(unitPrice: number | string, quantity: number, o: LineOpts = {}): ItemRow {
	return { unitPrice, quantity, ...o };
}

function shipping(amount: number | string, o: LineOpts = {}): ShippingRow {
	return { amount, ...o };
}

function cart(items: ItemRow[], shippingMethods: ShippingRow[] = []): CartRows {
	return { items, shippingMethods };
}

interface TotalsCase {
	name: string;
	cart: CartRows;
	/** The currency's decimal digits. Without it, 4: enough that a case stating exact amounts isn't rounded. */
	roundTo?: number;
	expect: Partial<Amounts>;
}

const TOTALS_CASES: TotalsCase[] = [
	{
		name: "plain: 2 x 10.00, no tax",
		cart: cart([item("10.00", 2)]),
		expect: { subtotal: "20", taxTotal: "0", total: "20", originalTotal: "20" },
	},
	{
		name: "tax-exclusive 10%: 100 + 10",
		cart: cart([item(100, 1, { tax: [10] })]),
		expect: { subtotal: "100", taxTotal: "10", total: "110", originalTotal: "110" },
	},
	{
		name: "tax-inclusive 8%: sticker 108 = 100 net + 8 tax",
		cart: cart([item(108, 1, { inclusive: true, tax: [8] })]),
		expect: { subtotal: "100", taxTotal: "8", total: "108", originalTotal: "108" },
	},
	{
		// net 100, discount 10 pre-tax => net 90; tax 9; total 99. Tax the discount removed = 10 - 9 = 1.
		name: "tax-exclusive with a 10 discount at 10% tax",
		cart: cart([item(100, 1, { tax: [10], adj: [[10]] })]),
		expect: { subtotal: "100", discountSubtotal: "10", taxTotal: "9", discountTaxTotal: "1", discountTotal: "11", total: "99", originalTotal: "110" },
	},
	{
		// sticker 108 (net 100 @8%); a 10.80 tax-inclusive discount = 10 net + 0.80 tax => net 90, tax 7.20, pay 97.20.
		name: "tax-inclusive discount on a tax-inclusive line",
		cart: cart([item(108, 1, { inclusive: true, tax: [8], adj: [["10.80", true]] })]),
		expect: { discountSubtotal: "10", taxTotal: "7.2", discountTotal: "10.8", total: "97.2", originalTotal: "108" },
	},
	{
		name: "tax rates on one line add, not compound: 6% + 2.5% = 8.5",
		cart: cart([item(100, 1, { tax: [6, 2.5] })]),
		expect: { taxTotal: "8.5", total: "108.5" },
	},
	{
		// 100% discount: net 0, tax 0. Saved = 50 + 5 tax = 55.
		name: "fully discounted line",
		cart: cart([item(50, 1, { tax: [10], adj: [[50]] })]),
		expect: { taxTotal: "0", total: "0", discountTotal: "55", discountTaxTotal: "5" },
	},
	{
		// per line: 3.29835 -> 3.30 ; 0.4125 -> 0.41 ; tax 3.71 ; total 44.98 + 3.71 = 48.69
		name: "cart with shipping, rounded to 2 digits (per-line tax rounding)",
		cart: cart([item("19.99", 2, { tax: [8.25] })], [shipping(5, { tax: [8.25] })]),
		roundTo: 2,
		expect: { subtotal: "44.98", taxTotal: "3.71", total: "48.69" },
	},
	{
		// 10.00 * 3.333% = 0.3333 per tax line -> 0.33 each -> 0.66 (rounding the sum first would give 0.67)
		name: "rounding is per tax line, not per sum",
		cart: cart([item("10.00", 1, { tax: [3.333, 3.333] })]),
		roundTo: 2,
		expect: { taxTotal: "0.66", total: "10.66" },
	},
	{
		// two lines, each 0.10 * 5% = 0.005 -> 0.01 (half up) each -> 0.02; summing first would give 0.01
		name: "rounding is per line: 2 x (0.10 @ 5%)",
		cart: cart([item("0.10", 1, { tax: [5] }), item("0.10", 1, { tax: [5] })]),
		roundTo: 2,
		expect: { taxTotal: "0.02", total: "0.22" },
	},
	{
		// net = 10 / 1.0825 = 9.2378752886..., tax = 0.7621247113... -> 0.76 ; net derived = 10 - 0.76 = 9.24 ; customer still pays 10.00
		name: "tax-inclusive rounding keeps the sticker price",
		cart: cart([item("10.00", 1, { inclusive: true, tax: [8.25] })]),
		roundTo: 2,
		expect: { subtotal: "9.24", taxTotal: "0.76", total: "10", originalTotal: "10" },
	},
	{
		// zero-decimal currency: 3 x 333 = 999 ; 999 * 8% = 79.92 -> 80 ; total 1079
		name: "zero-decimal currency (JPY): digits 0",
		cart: cart([item(333, 3, { tax: [8] })]),
		roundTo: 0,
		expect: { subtotal: "999", taxTotal: "80", total: "1079" },
	},
];

interface ThrowCase {
	name: string;
	cart: CartRows;
	/** Substring the error message must contain. */
	message: string;
}

const THROW_CASES: ThrowCase[] = [
	{ name: "rejects a negative quantity", cart: cart([item(10, -1)]), message: "quantity" },
	{ name: "rejects a negative tax rate", cart: cart([item(10, 1, { tax: [-5] })]), message: "rate_range" },
	{ name: "rejects discounts larger than the line, at checkout", cart: cart([item(10, 1, { adj: [[11]] })]), message: "exceed" },
];

/** The AmountBreakdown identities, checked exactly in the database. */
async function brokenIdentities(totals: Amounts): Promise<string[]> {
	const holds = await sql<{ discountTotal: boolean; total: boolean; originalTotal: boolean }>(
		`(SELECT jsonb_build_object(
		   'discountTotal', (t->>'discountTotal')::numeric = (t->>'discountSubtotal')::numeric + (t->>'discountTaxTotal')::numeric,
		   'total', (t->>'total')::numeric = (t->>'subtotal')::numeric - (t->>'discountSubtotal')::numeric + (t->>'taxTotal')::numeric,
		   'originalTotal', (t->>'originalTotal')::numeric = (t->>'subtotal')::numeric + (t->>'originalTaxTotal')::numeric
		 ) FROM (SELECT ?::jsonb AS t) x)`,
		[totals],
	);
	return Object.entries(holds)
		.filter(([, ok]) => !ok)
		.map(([field]) => `identity broken: ${field}`);
}

async function checkTotals(c: TotalsCase): Promise<SampleResult> {
	const totals = await rolledBack(async (trx) => {
		const { cartId } = await writeCart(trx, c.cart, c.roundTo ?? 4);
		return cartAmounts(trx, cartId);
	});
	const mismatches = Object.entries(c.expect)
		.filter(([field, expected]) => !sameDecimal(totals[field as keyof Amounts], expected))
		.map(([field, expected]) => `${field}: expected ${expected}, got ${totals[field as keyof Amounts]}`);
	mismatches.push(...(await brokenIdentities(totals)));
	return sampleResult(c.name, mismatches);
}

async function checkThrows(c: ThrowCase): Promise<SampleResult> {
	try {
		await rolledBack(async (trx) => {
			const { cartId } = await writeCart(trx, c.cart, 2);
			await trxSql(trx, "commerce.checkout_require_payable(?)", [cartId]);
		});
		return { name: c.name, ok: false, detail: "did not throw" };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return message.includes(c.message) ? { name: c.name, ok: true } : { name: c.name, ok: false, detail: `threw "${message}", expected to contain "${c.message}"` };
	}
}

export async function runTotalsSamples(): Promise<SampleResult[]> {
	const results: SampleResult[] = [];
	for (const c of TOTALS_CASES) results.push(await checkTotals(c));
	for (const c of THROW_CASES) results.push(await checkThrows(c));
	return results;
}
