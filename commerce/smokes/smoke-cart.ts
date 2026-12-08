/* eslint-disable @typescript-eslint/no-non-null-assertion */
// One-off smoke test for the cart service, run against the real local database.
// Needs the sample data:  pnpm tsx ../platform/tools/supabase/apps/install.mjs commerce --target local --demo
//   pnpm tsx --env-file=.env commerce/smokes/smoke-cart.ts
// Expected values are derived by hand from commerce/demo/*.json.
// Every cart it creates is deleted at the end.
import { randomUUID } from "node:crypto";
import { db, RowRuleError } from "@commerce/dev";
import type { StoreCart } from "@commerce/lib";
import {
	addLineItem,
	addPromotionCode,
	createCart,
	getCart,
	listShippingOptions,
	removePromotionCode,
	setShippingMethod,
	updateCart,
	updateLineItem,
} from "./support/shop";
import { loadSample, sample, variantKey } from "./support/sample";

let failed = 0;
const created: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
	const a = JSON.stringify(actual);
	const e = JSON.stringify(expected);
	const ok = a === e;
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${e}\n      got      ${a}`}`);
}

async function rejects(name: string, promise: Promise<unknown>, status: number) {
	try {
		await promise;
		check(name, "resolved", `RowRuleError ${status}`);
	} catch (error) {
		check(name, error instanceof RowRuleError ? `RowRuleError ${error.status}` : String(error), `RowRuleError ${status}`);
	}
}

const summary = (c: StoreCart) => ({
	cur: c.region.currencyCode,
	items: c.items.map((i) => [variantKey(i.variantId), i.quantity, i.unitPrice]),
	shipping: c.shippingMethods.map((m) => [m.name, m.totals.total]),
	discount: c.totals.discountTotal,
	tax: c.totals.taxTotal,
	total: c.totals.total,
});

async function newCart(countryCode: string) {
	const { cartId, cart } = await createCart({ countryCode, locale: "en" });
	created.push(cart.id);
	return { cartId, cart };
}

async function run() {
	await loadSample();
	// ---- US: tiers, shipping, promotions, then California tax -------------------------------
	const { cartId: usCart, cart: fresh } = await newCart("us");
	check("new US cart: usd, empty, address seeded with country", { ...summary(fresh), addr: fresh.shippingAddress?.countryCode }, {
		cur: "usd", items: [], shipping: [], discount: "0.00", tax: "0.00", total: "0.00", addr: "us",
	});
	check("the cart by its id; another id finds nothing", [(await getCart(usCart))?.id === fresh.id, await getCart(randomUUID())], [true, null]);

	let c = await addLineItem(usCart, { variantId: sample.variant.teeM, quantity: 2 });
	check("tee M x2 at 25 = 50", summary(c), { cur: "usd", items: [["teeM", 2, "25.00"]], shipping: [], discount: "0.00", tax: "0.00", total: "50.00" });

	check(
		"US shipping options by rank",
		(await listShippingOptions(usCart)).map((o) => [o.id, o.amount]),
		[[sample.shippingOption.usStd, "5.00"], [sample.shippingOption.usExp, "15.00"]],
	);
	c = await setShippingMethod(usCart, { optionId: sample.shippingOption.usStd });
	check("FREESHIP (automatic, items >= 50) zeroes standard shipping", summary(c), {
		cur: "usd", items: [["teeM", 2, "25.00"]], shipping: [["Standard", "0.00"]], discount: "5.00", tax: "0.00", total: "50.00",
	});

	c = await addPromotionCode(usCart, { code: "save10" });
	check("SAVE10 (entered lowercase) takes 10% off items; free shipping stays (threshold is pre-discount)", { codes: c.promotionCodes, ...summary(c) }, {
		codes: ["SAVE10"], cur: "usd", items: [["teeM", 2, "25.00"]], shipping: [["Standard", "0.00"]], discount: "10.00", tax: "0.00", total: "45.00",
	});

	c = await updateLineItem(usCart, c.items[0].id, { quantity: 1 });
	check("tee x1: 25 - 2.50, below threshold so shipping 5 is back", summary(c), {
		cur: "usd", items: [["teeM", 1, "25.00"]], shipping: [["Standard", "5.00"]], discount: "2.50", tax: "0.00", total: "27.50",
	});

	c = await addLineItem(usCart, { variantId: sample.variant.tote, quantity: 3 });
	check("tote x3 hits the 3+ tier (15 not 18); items 70, SAVE10 7, free shipping", summary(c), {
		cur: "usd", items: [["teeM", 1, "25.00"], ["tote", 3, "15.00"]], shipping: [["Standard", "0.00"]], discount: "12.00", tax: "0.00", total: "63.00",
	});

	c = await updateCart(usCart, { shippingAddress: { countryCode: "us", provinceCode: "ca" }, email: "shopper@example.com" });
	// tee: (25 - 2.50) x 7.25% = 1.63125 -> 1.63; tote (accessory): (45 - 4.50) x 2.5% = 1.0125 -> 1.01;
	// shipping fully discounted -> 0 tax. total = 75 - 12 + 2.64 = 65.64
	// discountTotal also counts the tax the discounts removed (per line, rounded):
	//   tee 1.8125->1.81 - 1.63 = 0.18; tote 1.125->1.13 - 1.01 = 0.12; shipping 0.3625->0.36 - 0 = 0.36 => 12.66
	check("California: 7.25% default, 2.5% accessory rate by product type", {
		...summary(c),
		rates: c.items.map((i) => i.totals.taxTotal),
		email: c.email,
	}, {
		cur: "usd", items: [["teeM", 1, "25.00"], ["tote", 3, "15.00"]], shipping: [["Standard", "0.00"]], discount: "12.66", tax: "2.64", total: "65.64",
		rates: ["1.63", "1.01"], email: "shopper@example.com",
	});

	await rejects("MAXED (limit reached) -> 409", addPromotionCode(usCart, { code: "MAXED" }), 409);
	await rejects("SUMMER (campaign ended) -> 404", addPromotionCode(usCart, { code: "SUMMER" }), 404);
	await rejects("unknown code -> 404", addPromotionCode(usCart, { code: "NOPE" }), 404);
	await rejects("draft product -> 404", addLineItem(usCart, { variantId: sample.variant.draft, quantity: 1 }), 404);
	await rejects("other region's shipping option -> 404", setShippingMethod(usCart, { optionId: sample.shippingOption.euStd }), 404);
	await rejects("unknown line -> 404", updateLineItem(usCart, randomUUID(), { quantity: 1 }), 404);
	await rejects("quantity 0 on add -> 400", addLineItem(usCart, { variantId: sample.variant.tote, quantity: 0 }), 400);
	await rejects("country without a region -> 400", updateCart(usCart, { shippingAddress: { countryCode: "zz" } }), 400);

	c = await removePromotionCode(usCart, "SAVE10");
	// Only free shipping is left: 5 + its 0.36 California tax.
	check("SAVE10 removed", { codes: c.promotionCodes, discount: c.totals.discountTotal }, { codes: [], discount: "5.36" });

	// ---- move to Germany: region/currency switch, reprice, shipping dropped -------------------
	c = await updateCart(usCart, { shippingAddress: { countryCode: "de" } });
	await addLineItem(usCart, { variantId: sample.variant.hoodieGrey, quantity: 1 });
	c = (await getCart(usCart))!;
	// Tax-inclusive: tee 22.50 (EU region price), tote 17 x 3 = 51, hoodie 55 -> 128.50.
	// tax: 22.5 - 22.5/1.19 = 3.5924 -> 3.59; 51 - 51/1.07 = 3.3364 -> 3.34; 55 - 55/1.19 = 8.7815 -> 8.78 => 15.71
	check("Germany: eur, EU prices, US shipping method dropped, 19%/7% inclusive tax", summary(c), {
		cur: "eur", items: [["teeM", 1, "22.50"], ["tote", 3, "17.00"], ["hoodieGrey", 1, "55.00"]], shipping: [], discount: "0.00", tax: "15.71", total: "128.50",
	});

	// A promotion takes its percentage off the net price, so these lines carry net adjustments; what the shopper reads next
	// to a tax-inclusive line is in the line's own basis, which adds up to the cart's discount.
	c = await addPromotionCode(usCart, { code: "SAVE10" });
	const lineDiscounts = c.items.flatMap((i) => i.adjustments.map((a) => Number(a.amount)));
	// each line rounds its own, so the sum may differ from the cart's by a cent a line; in the net basis it would be 15% off
	const gap = Math.abs(lineDiscounts.reduce((a, b) => a + b, 0) - Number(c.totals.discountTotal));
	check("Germany + SAVE10: the lines' adjustments (tax-inclusive, like the lines) add up to the cart's discount, to the cent a line", { discount: c.totals.discountTotal, within: gap <= 0.01 * c.items.length }, { discount: "12.85", within: true });
	c = await removePromotionCode(usCart, "SAVE10");

	// ---- move to Japan: grey hoodie has no jpy price and leaves the cart -----------------------
	c = await updateCart(usCart, { shippingAddress: { countryCode: "jp" } });
	// 3500 + 2600 x 3 = 11300; tax 3500 - 3500/1.1 = 318.18 -> 318; 7800 - 7800/1.1 = 709.09 -> 709 => 1027
	check("Japan: jpy 0 digits, unpriced variant dropped", { ...summary(c), count: c.itemCount }, {
		cur: "jpy", items: [["teeM", 1, "3500"], ["tote", 3, "2600"]], shipping: [], discount: "0", tax: "1027", total: "11300", count: 4,
	});
	await rejects("adding the unpriced variant in Japan -> 409", addLineItem(usCart, { variantId: sample.variant.hoodieGrey, quantity: 1 }), 409);

	// ---- concurrency: the cart lock serializes parallel adds ----------------------------------
	const race = await newCart("us");
	await Promise.all(Array.from({ length: 5 }, () => addLineItem(race.cartId, { variantId: sample.variant.tote, quantity: 1 })));
	const raced = (await getCart(race.cartId))!;
	check("5 parallel adds -> one line, quantity 5, tier price 15", raced.items.map((i) => [i.quantity, i.unitPrice]), [[5, "15.00"]]);

	// ---- reading recomputes: an input changed behind the cart's back shows on the next read ------
	await setShippingMethod(race.cartId, { optionId: sample.shippingOption.usExp });
	await db("commerce.shipping_option").where({ id: sample.shippingOption.usExp }).update({ amount: 17 });
	try {
		const reread = (await getCart(race.cartId))!;
		// tote 5 x 15 = 75 (>= 50, so FREESHIP zeroes the new 17 as well): the method's amount must be 17.00
		check("getCart picks up a shipping option's new price (17)", reread.shippingMethods.map((m) => [m.name, m.amount, m.totals.total]), [["Express", "17.00", "0.00"]]);
	} finally {
		await db("commerce.shipping_option").where({ id: sample.shippingOption.usExp }).update({ amount: 15 });
	}

	// ---- a read of an unchanged cart writes nothing --------------------------------------------
	await getCart(race.cartId);
	const cartId = raced.id;
	const snapshot = async () => ({
		updatedAt: (await db("commerce.cart").where({ id: cartId }).first("updated_at")).updated_at.toISOString(),
		taxLineIds: (await db("commerce.cart_line_item_tax_line as t").join("commerce.cart_line_item as li", "li.id", "t.item_id").where("li.cart_id", cartId).pluck("t.id")).sort(),
		adjustmentIds: (await db("commerce.cart_shipping_method_adjustment as a").join("commerce.cart_shipping_method as sm", "sm.id", "a.shipping_method_id").where("sm.cart_id", cartId).pluck("a.id")).sort(),
	});
	const before = await snapshot();
	await getCart(race.cartId);
	check("getCart of an unchanged cart writes nothing (updated_at, tax line and adjustment ids unchanged)", await snapshot(), before);
}

run()
	.catch((error) => {
		failed++;
		console.error(error);
	})
	.finally(async () => {
		if (created.length) await db("commerce.cart").whereIn("id", created).delete();
		await db.destroy();
		console.log(failed ? `\n${failed} FAILED` : "\nall passed");
		process.exit(failed ? 1 : 0);
	});
