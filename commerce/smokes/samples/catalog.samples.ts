import type { SampleResult } from "./sample-result";
import { sql } from "./sql";

type Pickers = { title: string; values: string[] }[];

async function checkOptionPickers(): Promise<SampleResult[]> {
	const got = JSON.stringify(
		await sql<Pickers>("commerce.option_pickers(?::jsonb)", [
			[{ options: { Size: "S", Color: "Red" } }, { options: { Size: "M", Color: "Red" } }, { options: { Size: "M", Color: "Blue" } }],
		]),
	);
	// Title order follows the options object's key order as stored (jsonb orders keys shorter-first: "Size" before "Color").
	const want = JSON.stringify([
		{ title: "Size", values: ["S", "M"] },
		{ title: "Color", values: ["Red", "Blue"] },
	]);
	const none = await sql<Pickers>("commerce.option_pickers(?::jsonb)", [[{ options: {} }]]);
	return [
		{ name: "option pickers: distinct titles/values in first-seen order", ok: got === want, detail: got === want ? undefined : `expected ${want}, got ${got}` },
		{ name: "option pickers: no options -> none", ok: none.length === 0 },
	];
}

export function runCatalogSamples(): Promise<SampleResult[]> {
	return checkOptionPickers();
}
