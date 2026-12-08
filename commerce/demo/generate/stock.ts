import { db } from "@commerce/dev";

const levelOf = (sku: string, location: string) =>
	db("commerce.inventory_level as l")
		.join("commerce.inventory_item as i", "i.id", "l.inventory_item_id")
		.join("commerce.stock_location as s", "s.id", "l.location_id")
		.where({ "i.sku": sku, "s.name": location })
		.first("l.id");

async function setStock(sku: string, location: string, quantity: number) {
	const level = await levelOf(sku, location);
	if (!level) throw new Error(`No stock level for ${sku} in ${location}`);
	await db("commerce.inventory_level").where({ id: level.id }).update({ stocked_quantity: quantity });
}

const MAIN = "Main warehouse";
const EAST = "East warehouse";

/**
 * Enough for every order. The hoodie in black stays in Main only and the tote in East only, so an order with both ships
 * as two parcels; the levels the sample leaves at zero are the out-of-stock the boards show.
 */
export async function stockUp(): Promise<void> {
	await setStock("TEE-S", MAIN, 400);
	await setStock("TEE-M", MAIN, 400);
	await setStock("HOOD-BLK", MAIN, 300);
	await setStock("HOOD-GRY", MAIN, 200);
	await setStock("TEE-S", EAST, 200);
	await setStock("TEE-M", EAST, 200);
	await setStock("TOTE-1", EAST, 300);
}

/** Written once the orders are in: what is left of a few levels is what the "low stock" number counts. */
export async function leaveSomeLow(): Promise<void> {
	for (const [sku, location, left] of [["TEE-S", EAST, 3], ["HOOD-GRY", MAIN, 4]] as const) {
		const level = await levelOf(sku, location);
		const { reserved_quantity: reserved } = await db("commerce.v_inventory_level").where({ id: level.id }).first("reserved_quantity");
		await db("commerce.inventory_level").where({ id: level.id }).update({ stocked_quantity: reserved + left });
	}
}
