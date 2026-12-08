/* eslint-disable @typescript-eslint/no-non-null-assertion */
// One-off smoke test for the catalog read functions (SQL: commerce/schema/70-catalog), run against the real local database.
// Needs the sample data:  pnpm tsx ../platform/tools/supabase/apps/install.mjs commerce --target local --demo
//   pnpm tsx --env-file=.env commerce/smokes/smoke-catalog.ts
// Expected values are derived by hand from commerce/demo/*.json.
import { db, RowRuleError } from "@commerce/dev";
import { resolveRegion, storeProduct, storeProducts, storeRegions, storeSite } from "./support/shop";
import { loadSample, sample } from "./support/sample";

let failed = 0;
/** The HTTP status a call fails with, or "resolved". */
async function statusOf(promise: Promise<unknown>): Promise<number | string> {
	try {
		await promise;
		return "resolved";
	} catch (error) {
		return error instanceof RowRuleError ? error.status : String(error);
	}
}

function check(name: string, actual: unknown, expected: unknown) {
	const a = JSON.stringify(actual);
	const e = JSON.stringify(expected);
	const ok = a === e;
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${e}\n      got      ${a}`}`);
}

async function run() {
	await loadSample();
	const eu = await resolveRegion({ countryCode: "de" });
	const jp = await resolveRegion({ countryCode: "JP" });
	const us = await resolveRegion({ regionId: sample.region.us });
	if (!eu || !jp || !us) throw new Error("sample regions missing — load the sample data first");

	check("region by country: de -> Europe", { id: eu.id, cur: eu.currencyCode, digits: eu.currencyDigits, incl: eu.isTaxInclusive, countries: eu.countries }, {
		id: sample.region.eu, cur: "eur", digits: 2, incl: true, countries: ["de", "es", "fr"],
	});
	check("region by country is case-insensitive: JP -> yen, 0 digits", { cur: jp.currencyCode, digits: jp.currencyDigits }, { cur: "jpy", digits: 0 });
	check("unknown country -> null", await resolveRegion({ countryCode: "zz" }), null);
	check("unknown region id -> null", await resolveRegion({ regionId: "00000000-0000-0000-0000-000000000000" }), null);
	check("listRegions includes the three sample regions", (await storeRegions()).map((r) => r.id).filter((id) => Object.values(sample.region).includes(id)).sort(), Object.values(sample.region).sort());

	const euList = await storeProducts({ regionId: eu.id }, { limit: 20, offset: 0 });
	check("EU list: 3 published products, draft excluded", { count: euList.count, handles: euList.products.map((p) => p.handle).sort() }, {
		count: 3, handles: ["canvas-tote", "classic-tee", "zip-hoodie"],
	});

	const tee = euList.products.find((p) => p.handle === "classic-tee")!;
	check("tee option picker", tee.options, [{ title: "Size", values: ["S", "M", "L"] }]);
	check("EU tee prices: M has the region rule price 22.50 over base 23", tee.variants.map((v) => [v.title, v.price?.amount]), [["S", "23.00"], ["M", "22.50"], ["L", "23.00"]]);
	check("EU price flags", tee.variants[0].price, { amount: "23.00", currencyCode: "eur", isTaxInclusive: true });

	const tote = euList.products.find((p) => p.handle === "canvas-tote")!;
	check("tote: no options -> no pickers, eur 17.00", { options: tote.options, price: tote.variants[0].price?.amount }, { options: [], price: "17.00" });

	const hoodieEu = euList.products.find((p) => p.handle === "zip-hoodie")!;
	check("hoodie picker + eur prices", { options: hoodieEu.options, prices: hoodieEu.variants.map((v) => v.price?.amount) }, {
		options: [{ title: "Color", values: ["Black", "Grey"] }], prices: ["55.00", "55.00"],
	});

	const jpList = await storeProducts({ regionId: jp.id }, { limit: 20, offset: 0 });
	const teeJp = jpList.products.find((p) => p.handle === "classic-tee")!;
	check("JP tee S: zero-decimal formatting '3500'", teeJp.variants[0].price?.amount, "3500");
	const hoodieJp = jpList.products.find((p) => p.handle === "zip-hoodie")!;
	check("JP hoodie: black 8500, grey has no jpy price -> null", hoodieJp.variants.map((v) => v.price?.amount ?? null), ["8500", null]);

	const usTee = (await storeProduct("classic-tee", { regionId: us.id })).product;
	check("US tee M: usd 25.00, tax-exclusive", usTee.variants[1].price, { amount: "25.00", currencyCode: "usd", isTaxInclusive: false });

	check("draft product by handle -> 404", await statusOf(storeProduct("secret-prototype", { regionId: us.id })), 404);
	check("unknown handle -> 404", await statusOf(storeProduct("nope", { regionId: us.id })), 404);
	check("list for a country no region sells to -> 404 (CM404 raised in SQL)", await statusOf(storeProducts({ countryCode: "zz" }, { limit: 2, offset: 0 })), 404);
	check("list without region or country -> 400 (CM400 raised in SQL)", await statusOf(storeProducts({}, { limit: 2, offset: 0 })), 400);

	const p1 = await storeProducts({ regionId: us.id }, { limit: 2, offset: 0 });
	const p2 = await storeProducts({ regionId: us.id }, { limit: 2, offset: 2 });
	check("pagination: 2 + 1 of 3, count stable", [p1.products.length, p2.products.length, p1.count, p2.count], [2, 1, 3, 3]);
	check("pagination: no overlap", new Set([...p1.products, ...p2.products].map((p) => p.id)).size, 3);

	const site = await storeSite();
	check("site: sample row as StoreSite (camelCase, arrays not null)", {
		name: site.name, template: site.template, theme: site.theme, fonts: site.fontStylesheets, nav: site.nav,
		announcements: site.announcements, market: [site.defaultLanguage, site.defaultCountry], logo: site.logoUrl,
	}, {
		name: "Sample Store", template: "botanical", theme: {}, fonts: [], nav: [{ href: "/", label: "Shop" }],
		announcements: ["Sample data only: nothing here ships"], market: ["en", "us"], logo: null,
	});
}

run()
	.catch((error) => {
		failed++;
		console.error(error);
	})
	.finally(async () => {
		await db.destroy();
		console.log(failed ? `\n${failed} FAILED` : "\nall passed");
		process.exit(failed ? 1 : 0);
	});
