import { db } from "@commerce/dev";

/*
 * The sample data's rows (commerce/demo/*.json), looked up by their natural keys -- the seed
 * never fixes an id. Call loadSample() once at the start of a smoke, then read `sample.*` anywhere.
 */

/** Variants by sku. */
const VARIANTS = { teeS: "TEE-S", teeM: "TEE-M", teeL: "TEE-L", tote: "TOTE-1", hoodieBlack: "HOOD-BLK", hoodieGrey: "HOOD-GRY", draft: "PROTO-1" } as const;
/** Inventory items by sku (one per stocked variant). */
const ITEMS = { teeS: "TEE-S", teeM: "TEE-M", teeL: "TEE-L", tote: "TOTE-1", hoodieBlack: "HOOD-BLK", hoodieGrey: "HOOD-GRY" } as const;
const REGIONS = { us: "United States", eu: "Europe", jp: "Japan" } as const;
const LOCATIONS = { main: "Main warehouse", east: "East warehouse" } as const;
/** Shipping options by region and name. */
const SHIPPING = { usStd: ["us", "Standard"], usExp: ["us", "Express"], euStd: ["eu", "Standard"], jpStd: ["jp", "Standard"] } as const;
const PROMOTIONS = { save10: "SAVE10", freeship: "FREESHIP", maxed: "MAXED", summer: "SUMMER" } as const;
/** Payment providers by code. */
const PROVIDERS = { system: "system", stripe: "stripe" } as const;

type Ids<T> = { [K in keyof T]: string };

export interface Sample {
	variant: Ids<typeof VARIANTS>;
	item: Ids<typeof ITEMS>;
	region: Ids<typeof REGIONS>;
	location: Ids<typeof LOCATIONS>;
	shippingOption: Ids<typeof SHIPPING>;
	promotion: Ids<typeof PROMOTIONS>;
	provider: Ids<typeof PROVIDERS>;
	/** inventory_level ids by item key and location key, e.g. level.tote.east -- only where the sample stocks it. */
	level: { [K in keyof typeof ITEMS]: Partial<Ids<typeof LOCATIONS>> };
	channel: { storefront: string; test: string };
}

export const sample = {} as Sample;

async function idsBy<T extends Record<string, string>>(table: string, column: string, keys: T, softDeleted = true): Promise<Ids<T>> {
	const query = db(table).whereIn(column, Object.values(keys));
	const rows: { id: string; key: string }[] = await (softDeleted ? query.whereNull("deleted_at") : query).select("id", `${column} as key`);
	return Object.fromEntries(Object.entries(keys).map(([name, key]) => [name, found(rows.find((r) => r.key === key)?.id, `${table}.${column} = ${key}`)])) as Ids<T>;
}

function found(id: string | undefined, what: string): string {
	if (!id) throw new Error(`Sample row missing: ${what} (deploy with --with-sample-data)`);
	return id;
}

/** Looks the sample rows up; throws when the sample data isn't loaded. */
export async function loadSample(): Promise<Sample> {
	const [variant, item, region, location, promotion, provider] = await Promise.all([
		idsBy("commerce.product_variant", "sku", VARIANTS),
		idsBy("commerce.inventory_item", "sku", ITEMS),
		idsBy("commerce.region", "name", REGIONS),
		idsBy("commerce.stock_location", "name", LOCATIONS),
		idsBy("commerce.promotion", "code", PROMOTIONS),
		idsBy("commerce.payment_provider", "code", PROVIDERS, false),
	]);
	const options: { id: string; region_id: string; name: string }[] = await db("commerce.shipping_option").whereNull("deleted_at").select("id", "region_id", "name");
	const shippingOption = Object.fromEntries(
		Object.entries(SHIPPING).map(([name, [regionKey, optionName]]) => [
			name,
			found(options.find((o) => o.region_id === region[regionKey] && o.name === optionName)?.id, `shipping_option ${regionKey} ${optionName}`),
		]),
	) as Sample["shippingOption"];
	const levels: { id: string; inventory_item_id: string; location_id: string }[] = await db("commerce.inventory_level").select("id", "inventory_item_id", "location_id");
	const level = Object.fromEntries(
		Object.keys(ITEMS).map((itemKey) => [
			itemKey,
			Object.fromEntries(
				Object.keys(LOCATIONS).flatMap((locationKey) => {
					const itemId = item[itemKey as keyof typeof ITEMS];
					const locationId = location[locationKey as keyof typeof LOCATIONS];
					const id = levels.find((l) => l.inventory_item_id === itemId && l.location_id === locationId)?.id;
					return id ? [[locationKey, id]] : [];
				}),
			),
		]),
	) as Sample["level"];
	const channels: { id: string; kind: string; name: string }[] = await db("commerce.sales_channel").select("id", "kind", "name");
	const channel = {
		storefront: found(channels.find((c) => c.kind === "storefront")?.id, "sales_channel storefront"),
		test: found(channels.find((c) => c.name === "Test Marketplace")?.id, "sales_channel Test Marketplace"),
	};
	return Object.assign(sample, { variant, item, region, location, shippingOption, promotion, provider, level, channel });
}

/** A sample variant's key (teeM, tote, ...) from its id, for readable expectations. */
export function variantKey(id: string): string {
	return Object.entries(sample.variant).find(([, value]) => value === id)?.[0] ?? id;
}

/** A sample location's key (main / east) from its id: expectations compare keys, since uuids sort at random. */
export function locationKey(id: string): string {
	return Object.entries(sample.location).find(([, value]) => value === id)?.[0] ?? id;
}

/** What the demo rows stock (demo/commerce.inventory_level.json): [sku, location, how many]. */
const SAMPLE_STOCK = [
	["TEE-S", "Main warehouse", 100],
	["TEE-M", "Main warehouse", 100],
	["TEE-L", "Main warehouse", 0],
	["TOTE-1", "Main warehouse", 0],
	["HOOD-BLK", "Main warehouse", 100],
	["HOOD-GRY", "Main warehouse", 2],
	["TEE-S", "East warehouse", 20],
	["TEE-M", "East warehouse", 20],
	["TOTE-1", "East warehouse", 20],
	["HOOD-BLK", "East warehouse", 0],
	["HOOD-GRY", "East warehouse", 0],
] as const;

/**
 * Runs `body` with the sample's numbers available at each level, whatever the demo orders hold or took (a smoke counting
 * on "only 2 left" doesn't depend on what else is in the store), then puts the levels back.
 */
export async function withSampleStock<T>(body: () => Promise<T>): Promise<T> {
	const levels: { id: string; sku: string; location: string; stocked_quantity: number; reserved_quantity: number }[] = await db("commerce.v_inventory_level as v")
		.join("commerce.inventory_item as i", "i.id", "v.inventory_item_id")
		.join("commerce.stock_location as s", "s.id", "v.location_id")
		.select("v.id", "i.sku", "s.name as location", "v.stocked_quantity", "v.reserved_quantity");
	for (const [sku, location, available] of SAMPLE_STOCK) {
		const level = levels.find((row) => row.sku === sku && row.location === location);
		if (level) await db("commerce.inventory_level").where({ id: level.id }).update({ stocked_quantity: level.reserved_quantity + available });
	}
	try {
		return await body();
	} finally {
		for (const level of levels) await db("commerce.inventory_level").where({ id: level.id }).update({ stocked_quantity: level.stocked_quantity });
	}
}
