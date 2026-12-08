/*
 * What the demo data will be, decided before anything is written: one row per order, the same on every run. An order's
 * age follows from what became of it: the ones still moving are recent, the ones long done are old.
 */

export type Fate =
	| "in_window" // storefront: paid, the cancel window still open
	| "to_ship" // released, waiting for the warehouse
	| "partly_shipped" // two parcels, one on its way
	| "shipped"
	| "delivered"
	| "ship_failed" // the warehouse can't ship: a task waits for staff
	| "by_channel" // the marketplace ships it itself
	| "canceled" // the shopper asked in the window
	| "cancel_requested" // the shopper asked, nobody answered yet: its instance is paused
	| "refund_review" // waits for approval
	| "refund_rejected"
	| "refund_partial"
	| "refund_full"
	| "refund_failed"; // approved, then less was left than asked: a task waits for staff

export type Channel = "storefront" | "marketplace";

export interface Line {
	sku: string;
	quantity: number;
}

export interface PlannedOrder {
	ref: number;
	channel: Channel;
	fate: Fate;
	/** Index in the customers; a marketplace often hides its buyer, then null. */
	customer: number | null;
	daysAgo: number;
	lines: Line[];
	/** Where a storefront shopper came from; undefined is direct. */
	source?: { source: string; medium: string };
}

export const CUSTOMERS = 60;
/** The last two customers joined today: their only orders are the ones still in the cancel window. */
const NEW_TODAY = [58, 59];
const FATES: Record<Channel, [Fate, number, [number, number]][]> = {
	storefront: [
		["delivered", 54, [8, 60]],
		["shipped", 14, [1, 7]],
		["to_ship", 12, [0, 2]],
		["in_window", 4, [0, 0]],
		["partly_shipped", 4, [1, 4]],
		["ship_failed", 3, [1, 5]],
		["canceled", 12, [0, 60]],
		["cancel_requested", 3, [0, 0]],
		["refund_full", 8, [3, 55]],
		["refund_partial", 6, [3, 55]],
		["refund_review", 5, [2, 6]],
		["refund_rejected", 3, [10, 40]],
		["refund_failed", 2, [2, 7]],
	],
	marketplace: [
		["delivered", 28, [8, 60]],
		["shipped", 10, [1, 7]],
		["to_ship", 10, [0, 2]],
		["ship_failed", 3, [1, 5]],
		["by_channel", 19, [0, 60]],
	],
};
/** TEE-L stays out: the sample has none of it, and that is the out-of-stock the boards show. */
const SKUS = ["TEE-S", "TEE-M", "TOTE-1", "HOOD-BLK", "HOOD-GRY"];
/** Stocked in one warehouse each: an order with both ships as two parcels. */
const TWO_PARCELS = ["HOOD-BLK", "TOTE-1"];
const SOURCES = [
	{ source: "google", medium: "cpc" },
	{ source: "facebook", medium: "referral" },
	{ source: "newsletter", medium: "email" },
];

/** Seeded, so a run reads the same every time. */
export function random(seed: number) {
	let state = seed;
	const next = () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const between = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
	const pick = <T>(items: readonly T[]): T => items[between(0, items.length - 1)];
	return { next, between, pick };
}

function linesOf(fate: Fate, rng: ReturnType<typeof random>): Line[] {
	if (fate === "partly_shipped") return TWO_PARCELS.map((sku) => ({ sku, quantity: 1 }));
	const skus = new Set(Array.from({ length: rng.between(1, 3) }, () => rng.pick(SKUS)));
	return [...skus].map((sku) => ({ sku, quantity: rng.between(1, 2) }));
}

function customerOf(channel: Channel, fate: Fate, rng: ReturnType<typeof random>): number | null {
	if (fate === "in_window") return rng.pick(NEW_TODAY);
	if (channel === "marketplace" && rng.next() < 0.5) return null;
	return rng.between(0, NEW_TODAY[0] - 1);
}

/** The orders, shuffled; the first is a storefront order, the one run alone to see what its mail does. */
export function buildPlan(): PlannedOrder[] {
	const rng = random(42);
	const planned = (Object.keys(FATES) as Channel[]).flatMap((channel) =>
		FATES[channel].flatMap(([fate, count, [min, max]]) =>
			Array.from({ length: count }, () => ({
				channel,
				fate,
				customer: customerOf(channel, fate, rng),
				daysAgo: rng.between(min, max),
				lines: linesOf(fate, rng),
				source: channel === "storefront" && rng.next() < 0.7 ? rng.pick(SOURCES) : undefined,
			})),
		),
	);
	const shuffled = planned.map((order) => ({ order, key: rng.next() })).sort((a, b) => a.key - b.key).map(({ order }) => order);
	const first = shuffled.findIndex((order) => order.channel === "storefront" && order.fate === "delivered");
	[shuffled[0], shuffled[first]] = [shuffled[first], shuffled[0]];
	return shuffled.map((order, ref) => ({ ...order, ref }));
}
