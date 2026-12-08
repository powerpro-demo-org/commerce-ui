/* eslint-disable @typescript-eslint/no-explicit-any */
import { db } from "@commerce/dev";

/*
 * What the generated data covers. Whether each board's Stat numbers equal SQL over the same rows is smoke-cube's
 * (backend/data/scripts/smoke-cube.ts): the numbers come from Cube now, not from a query this generator can run.
 */

/** What the data covers, and any instance that ended in Error. */
export async function report(): Promise<void> {
	const counts = async (table: string, column: string) =>
		Object.fromEntries((await db(table).groupBy(column).select(column).count("* as n")).map((row: any) => [row[column], Number(row.n)]));
	console.log("orders", await counts("commerce.order", "status"));
	console.log("fulfillment_status", await counts("commerce.order", "fulfillment_status"));
	console.log("fulfillments", await counts("commerce.fulfillment", "status"));
	console.log("refund requests", await counts("commerce.refund_request", "status"));
	console.log("instances", await counts("public.bpmn_instance", "status"));
	const { rows } = await db.raw(`select min(placed_at) as first, max(placed_at) as last, count(distinct customer_id) as customers from commerce."order"`);
	console.log("placed between", rows[0].first, "and", rows[0].last, "customers with orders", rows[0].customers);
}
