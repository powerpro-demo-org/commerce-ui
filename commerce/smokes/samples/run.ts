/*
 * Table-driven samples for the in-database commerce calculations (commerce/schema/60-calc),
 * one file per module. Runs against the local database:
 *   pnpm tsx ../platform/tools/supabase/apps/install.mjs commerce --target local
 *   pnpm tsx --env-file=.env commerce/smokes/samples/run.ts
 */
import { db } from "@commerce/dev";
import { runCatalogSamples } from "./catalog.samples";
import { runMoneySamples } from "./money.samples";
import { runPriceSamples } from "./price.samples";
import { runPromotionPipelineSamples } from "./promotion-pipeline.samples";
import { runPromotionSamples } from "./promotion.samples";
import { runTaxSamples } from "./tax.samples";
import { runTotalsSamples } from "./totals.samples";

async function main(): Promise<number> {
	const results = [
		...(await runTotalsSamples()),
		...(await runMoneySamples()),
		...(await runPriceSamples()),
		...(await runCatalogSamples()),
		...(await runPromotionSamples()),
		...(await runPromotionPipelineSamples()),
		...(await runTaxSamples()),
	];
	for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `\n      ${r.detail}` : ""}`);
	const failed = results.filter((r) => !r.ok).length;
	console.log(`\n${results.length - failed}/${results.length} passed`);
	return failed ? 1 : 0;
}

main()
	.catch((error) => {
		console.error(error);
		return 1;
	})
	.then(async (code) => {
		await db.destroy();
		process.exit(code);
	});
