import { db } from "@commerce/dev";

/*
 * Calling the commerce calc functions from samples. Results come back as jsonb text and are parsed
 * with every number kept as its exact decimal TEXT (JSON.parse source access): a JS number would
 * round numeric values the database computed exactly.
 */

type Reviver = (key: string, value: unknown, context: { source?: string }) => unknown;

export function parseExact(text: string): unknown {
	const reviver: Reviver = (_key, value, context) => (typeof value === "number" ? context.source : value);
	return (JSON.parse as (text: string, reviver: Reviver) => unknown)(text, reviver);
}

/** `select <expr>` as text, parsed exactly. Use `?::jsonb` placeholders and pass objects; they are JSON-encoded. */
export async function sql<T>(expr: string, bindings: unknown[] = []): Promise<T> {
	const encoded = bindings.map((b) => (b !== null && typeof b === "object" ? JSON.stringify(b) : b));
	const result = await db.raw<{ rows: { v: string | null }[] }>(`select (${expr})::text as v`, encoded as never[]);
	const v = result.rows[0]?.v;
	return (v === null || v === undefined ? null : parseExact(v)) as T;
}

/** The error message when `expr` raises, or null when it doesn't. */
export async function sqlError(expr: string, bindings: unknown[] = []): Promise<string | null> {
	try {
		await sql(expr, bindings);
		return null;
	} catch (error) {
		return error instanceof Error ? error.message : String(error);
	}
}

/** Numeric equality of two decimal strings ("20.0000" == "20", "-0" == "0"). */
export function sameDecimal(a: string | number | null | undefined, b: string | number | null | undefined): boolean {
	if (a === null || a === undefined || b === null || b === undefined) return a === b;
	const normalize = (v: string | number) => {
		let s = String(v).trim();
		const negative = s.startsWith("-");
		if (negative || s.startsWith("+")) s = s.slice(1);
		let [int, frac = ""] = s.split(".");
		int = int.replace(/^0+(?=\d)/, "");
		frac = frac.replace(/0+$/, "");
		const body = frac ? `${int}.${frac}` : int;
		return negative && body !== "0" ? `-${body}` : body;
	};
	return normalize(a) === normalize(b);
}
