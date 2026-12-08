import type { ChannelOrderImportResult, ChannelOrderTransactionsResult } from "@commerce/lib";
import { db, RowRuleError, rowRuleError } from "@commerce/dev";

/*
 * Calling commerce's SQL the way its scripts and the door do: one statement, a refusal comes back as the platform's
 * RowRuleError (its SQLSTATE says the status: CM400/CM404/CM409, RR409, a CHECK's 23514 -> 400), so a smoke reads
 * `${error.status} ${error.message}` whatever refused. A `?::uuid` that isn't a uuid names no row: CM404.
 */

async function refusal(error: unknown): Promise<unknown> {
	if ((error as { code?: unknown } | null)?.code === "22P02" && /uuid/.test(String((error as Error).message))) return new RowRuleError("CM404", "Not found");
	return (await rowRuleError(error)) ?? error;
}

/** `select <call> as v` -- e.g. callJson("commerce.cart_create(?::jsonb)", [...]). */
export async function callJson<T>(call: string, bindings: unknown[] = []): Promise<T> {
	try {
		return (await db.raw<{ rows: { v: T }[] }>(`select ${call} as v`, bindings as never[])).rows[0].v;
	} catch (error) {
		throw await refusal(error);
	}
}

/** One statement that writes rows (`update ... returning`): the rules on the rows refuse it like a guard. */
export async function write<T = any>(sql: string, bindings: unknown[] = []): Promise<T[]> {
	try {
		return (await db.raw<{ rows: T[] }>(sql, bindings as never[])).rows;
	} catch (error) {
		throw await refusal(error);
	}
}

/** A marketplace order, as its adapter hands it in: the sql action commerce.channel_order_import. */
export const importChannelOrder = (channelId: string, input: Record<string, unknown>) =>
	callJson<ChannelOrderImportResult>("public.meta_action_call('commerce.channel_order_import', ?::jsonb)", [JSON.stringify({ channelId, input })]);

/** What the marketplace reports about an imported order's money (settlement, fees, refunds). */
export const recordChannelOrderTransactions = (orderId: string, transactions: unknown) =>
	callJson<ChannelOrderTransactionsResult>("commerce.channel_order_transactions_record(?::uuid, ?::jsonb)", [orderId, JSON.stringify(transactions ?? null)]);
