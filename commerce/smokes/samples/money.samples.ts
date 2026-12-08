import type { SampleResult } from "./sample-result";
import { sql } from "./sql";

async function eq(name: string, expr: string, bindings: unknown[], expected: string | boolean): Promise<SampleResult> {
	const actual = await sql<string | boolean>(expr, bindings);
	const ok = String(actual) === String(expected);
	return { name, ok, detail: ok ? undefined : `expected ${String(expected)}, got ${String(actual)}` };
}

export async function runMoneySamples(): Promise<SampleResult[]> {
	return Promise.all([
		eq("toMinorUnits 12.34 @2", "commerce.to_minor_units(?::numeric, 2)", ["12.34"], "1234"),
		eq("toMinorUnits 500 @0 (JPY)", "commerce.to_minor_units(?::numeric, 0)", ["500"], "500"),
		eq("toMinorUnits 1.234 @3 (KWD)", "commerce.to_minor_units(?::numeric, 3)", ["1.234"], "1234"),
		eq("toMinorUnits rounds half up: 0.005 @2", "commerce.to_minor_units(?::numeric, 2)", ["0.005"], "1"),
		eq("fromMinorUnits 1234 @2", "commerce.from_minor_units(?::bigint, 2)", ["1234"], "12.34"),
		eq("equalsAtDigits 12.344 vs 12.34 @2", "commerce.equals_at_digits(?::numeric, ?::numeric, 2)", ["12.344", "12.34"], true),
		eq("equalsAtDigits 12.345 vs 12.34 @2 (12.35 != 12.34)", "commerce.equals_at_digits(?::numeric, ?::numeric, 2)", ["12.345", "12.34"], false),
	]);
}
