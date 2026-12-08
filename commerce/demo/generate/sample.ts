import { db } from "@commerce/dev";

/** The rows of demo/sample.sql the orders use, by their natural keys: the seed never fixes an id. */
export const sample = { variantBySku: {} as Record<string, string>, usStandardShipping: "", testProvider: "", marketplace: "" };

function found(row: { id: string } | undefined, what: string): string {
	if (!row) throw new Error(`Sample row missing: ${what}. Install with --demo first`);
	return row.id;
}

export async function loadSample(): Promise<void> {
	const variants: { id: string; sku: string }[] = await db("commerce.product_variant").whereNull("deleted_at").select("id", "sku");
	sample.variantBySku = Object.fromEntries(variants.map((variant) => [variant.sku, variant.id]));
	const shipping = await db("commerce.shipping_option as o").join("commerce.region as r", "r.id", "o.region_id").whereNull("o.deleted_at").where({ "r.name": "United States", "o.name": "Standard" }).first("o.id");
	sample.usStandardShipping = found(shipping, "shipping option Standard in the United States");
	sample.testProvider = found(await db("commerce.payment_provider").where({ code: "system" }).first("id"), "payment provider system");
	sample.marketplace = found(await db("commerce.sales_channel").where({ name: "Test Marketplace" }).first("id"), "sales channel Test Marketplace");
}
