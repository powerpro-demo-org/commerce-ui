import { db } from "@commerce/dev";
import type { Knex } from "knex";
import { parseExact } from "./sql";

/*
 * A real cart for a sample: its amounts are formulas on the rows, so a sample writes the rows and reads the columns.
 * One transaction, rolled back. Run samples one at a time: each makes the same scratch currency.
 */

type Money = number | string;

export interface LineOpts {
	inclusive?: boolean;
	/** tax rates in percent */
	tax?: number[];
	/** [amount, isTaxInclusive] */
	adj?: [Money, boolean?][];
}

export interface ItemRow extends LineOpts {
	unitPrice: Money;
	quantity: number;
}

export interface ShippingRow extends LineOpts {
	amount: Money;
}

export interface CartRows {
	items: ItemRow[];
	shippingMethods?: ShippingRow[];
}

export type Amounts = Record<"subtotal" | "discountSubtotal" | "discountTaxTotal" | "discountTotal" | "taxTotal" | "originalTaxTotal" | "total" | "originalTotal", string>;

const ROLLBACK = new Error("rollback");

async function one(trx: Knex.Transaction, query: string, bindings: Knex.RawBinding[] = []): Promise<string> {
	const result = await trx.raw<{ rows: { id: string }[] }>(`${query} returning id`, bindings);
	return result.rows[0].id;
}

async function writeTaxAndDiscounts(trx: Knex.Transaction, table: string, key: string, lineId: string, o: LineOpts): Promise<void> {
	for (const rate of o.tax ?? []) {
		await trx.raw(`insert into commerce.${table}_tax_line (${key}, code, name, rate) values (?, 'T', 'Tax', ?)`, [lineId, rate]);
	}
	for (const [amount, inclusive] of o.adj ?? []) {
		await trx.raw(`insert into commerce.${table}_adjustment (${key}, code, amount, is_tax_inclusive) values (?, 'P', ?, ?)`, [lineId, amount, inclusive ?? false]);
	}
}

export async function writeCart(trx: Knex.Transaction, rows: CartRows, digits: number): Promise<{ cartId: string; itemIds: string[]; shippingIds: string[] }> {
	const currency = await one(trx, `insert into commerce.currency (code, name, symbol, decimal_digits) values ('qqq', 'Sample', 'Q', ?)`, [digits]);
	const region = await one(trx, `insert into commerce.region (name, currency_id) values ('Sample', ?)`, [currency]);
	const cartId = await one(trx, `insert into commerce.cart (region_id, currency_id) values (?, ?)`, [region, currency]);
	const itemIds: string[] = [];
	for (const item of rows.items) {
		const product = await one(trx, `insert into commerce.product (title, handle) values ('Sample', gen_random_uuid()::text)`);
		const variant = await one(trx, `insert into commerce.product_variant (product_id, title) values (?, 'Sample')`, [product]);
		const id = await one(trx, `insert into commerce.cart_line_item (cart_id, variant_id, quantity, unit_price, is_tax_inclusive) values (?, ?, ?, ?, ?)`, [
			cartId,
			variant,
			item.quantity,
			item.unitPrice,
			item.inclusive ?? false,
		]);
		itemIds.push(id);
		await writeTaxAndDiscounts(trx, "cart_line_item", "item_id", id, item);
	}
	const shippingIds: string[] = [];
	for (const method of rows.shippingMethods ?? []) {
		const option = await one(trx, `insert into commerce.shipping_option (region_id, name, amount) values (?, 'Sample', ?)`, [region, method.amount]);
		const id = await one(trx, `insert into commerce.cart_shipping_method (cart_id, shipping_option_id, amount, is_tax_inclusive) values (?, ?, ?, ?)`, [
			cartId,
			option,
			method.amount,
			method.inclusive ?? false,
		]);
		shippingIds.push(id);
		await writeTaxAndDiscounts(trx, "cart_shipping_method", "shipping_method_id", id, method);
	}
	return { cartId, itemIds, shippingIds };
}

/** `select <expr>` as text, parsed exactly, inside the transaction. */
export async function trxSql<T>(trx: Knex.Transaction, expr: string, bindings: Knex.RawBinding[] = []): Promise<T> {
	const result = await trx.raw<{ rows: { v: string }[] }>(`select (${expr})::text as v`, bindings);
	return parseExact(result.rows[0].v) as T;
}

export function cartAmounts(trx: Knex.Transaction, cartId: string): Promise<Amounts> {
	return trxSql<Amounts>(trx, `select commerce.row_amounts(to_jsonb(c), '') from commerce.cart c where c.id = ?`, [cartId]);
}

/** Runs `work` in a transaction that is always rolled back; returns what it returned. */
export async function rolledBack<T>(work: (trx: Knex.Transaction) => Promise<T>): Promise<T> {
	let value: T | undefined;
	await db.transaction(async (trx) => {
		value = await work(trx);
		throw ROLLBACK;
	}).catch((error: unknown) => {
		if (error !== ROLLBACK) throw error;
	});
	return value as T;
}
