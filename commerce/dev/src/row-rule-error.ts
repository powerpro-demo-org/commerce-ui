import { db } from "./db";

/**
 * A row refused the write: one of its rules said no -- a guard's own SQLSTATE (commerce's CM4xx, the platform's RR409),
 * a CHECK (23514, in its description's words), a UNIQUE constraint (23505). The same shape the platform gives scripts
 * (its RowRuleError), so a smoke reads `${error.status} ${error.message}` whatever refused.
 */
export class RowRuleError extends Error {
	override readonly name = "RowRuleError";
	constructor(
		readonly code: string,
		message: string,
	) {
		super(message);
	}

	/** The HTTP answer: a guard's SQLSTATE says it (CM404, RR409); a CHECK is 400; anything else a guard raises, 409. */
	get status(): number {
		if (this.code === "23514" || this.code === "428C9") return 400;
		const status = /^[A-Z]{2}(4\d\d)$/.exec(this.code)?.[1];
		return status ? Number(status) : 409;
	}
}

/** A CHECK's own words: its description in meta (meta_constraint), else its name. null for any other error. */
export async function checkViolationMessage(error: unknown): Promise<string | null> {
	const { code, schema, table, constraint } = (error ?? {}) as { code?: unknown; schema?: unknown; table?: unknown; constraint?: unknown };
	if (code !== "23514" || typeof constraint !== "string") return null;
	const row = await db("public.meta_constraint")
		.where({ schema_physical_id: schema, table_physical_id: table, physical_id: constraint })
		.first<{ description: string | null } | undefined>("description")
		.catch(() => undefined);
	return row?.description ?? `${String(table)} doesn't allow that (${constraint})`;
}

/** The rule behind a failed write, or null when it wasn't one (a RAISE in a guard, a CHECK, a UNIQUE). */
export async function rowRuleError(error: unknown): Promise<RowRuleError | null> {
	if (error instanceof RowRuleError) return error;
	const check = await checkViolationMessage(error);
	if (check) return new RowRuleError("23514", check);
	const { routine, code, message } = (error ?? {}) as { routine?: unknown; code?: unknown; message?: unknown };
	if (code === "23505") return new RowRuleError("23505", "A row with these values already exists");
	if ((routine !== "exec_stmt_raise" && code !== "428C9") || typeof code !== "string" || typeof message !== "string") return null;
	return new RowRuleError(code, message.slice(message.lastIndexOf(" - ") + 3));
}
