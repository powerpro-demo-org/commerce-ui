// Smoke test for commerce's Amazon scripts (A4 E5, TASK-93.5; moved from the platform in TASK-96.6), run in the local
// workflows service against a stubbed Amazon (support/amazon.ts: the connection answers from fixtures, emitted facts are
// collected). The connector itself -- LWA, schemas, 401 / 429 / 400 -- is the platform's (its smoke-http-connector).
// Needs the platform running (nitric start) and commerce installed. What it checks:
//   - the hourly pull pages through searchOrders with one window, emits amazon.order_changed only for orders not in
//     commerce, and moves the channel's cursor
//   - the import maps an order into channel_order_import (money, tax, shipping, address) and a repeat writes nothing;
//     a PENDING order is not imported
//   - confirm-shipment.js confirms the parcel with carrier, tracking and Amazon's line ids
//   pnpm tsx --env-file=.env commerce/smokes/smoke-amazon.ts
import { db } from "@commerce/dev";
import { appScript, MARKETPLACE, money, removeSmokeAmazon, runWithAmazon, smokeChannel, smokeConnection, type AmazonState } from "./support/amazon";

let failed = 0;
function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

const run = Date.now().toString(36);
const CONNECTION = `smoke_amazon_${run}`;
const orderIds = [`111-${run}-0000001`, `111-${run}-0000002`, `111-${run}-0000003`];

/** An Amazon order as getOrder answers it: two units at 19.99 with tax, shipping with tax, a discount. */
function amazonOrder(orderId: string, fulfillmentStatus = "UNSHIPPED") {
	return {
		orderId,
		createdTime: "2026-11-25T10:00:00Z",
		lastUpdatedTime: "2026-11-25T10:05:00Z",
		programs: ["PRIME"],
		salesChannel: { channelName: "AMAZON", marketplaceId: MARKETPLACE.US, marketplaceName: "Amazon.com" },
		fulfillment: { fulfillmentStatus, fulfilledBy: "MERCHANT", fulfillmentServiceLevel: "STANDARD", shipByWindow: { latestDateTime: "2026-11-27T07:59:59Z" } },
		proceeds: { grandTotal: money("44.45") },
		orderItems: [
			{
				orderItemId: `${orderId}-item-1`,
				quantityOrdered: 2,
				product: { asin: "B000SMOKE1", sellerSku: `SMOKE-AMZ-${run}`, title: "Smoke widget", price: { unitPrice: money("19.99") } },
				proceeds: {
					proceedsTotal: money("44.45"),
					breakdowns: [
						{ type: "ITEM", subtotal: money("39.98") },
						{ type: "SHIPPING", subtotal: money("4.99") },
						{ type: "TAX", subtotal: money("3.48"), detailedBreakdowns: [{ subtype: "ITEM", value: money("3.20") }, { subtype: "SHIPPING", value: money("0.28") }] },
						{ type: "DISCOUNT", subtotal: money("-4.00"), detailedBreakdowns: [{ subtype: "ITEM", value: money("-4.00") }] },
					],
				},
			},
		],
		buyer: { buyerName: "Smoke Buyer", buyerEmail: `smoke-${run}@marketplace.amazon.com` },
		recipient: { deliveryAddress: { name: "Ada Lovelace", addressLine1: "1 Main St", city: "Seattle", stateOrRegion: "WA", postalCode: "98101", countryCode: "US", phone: "+1 206 555 0100" } },
	};
}

const amazon = (orders: Record<string, unknown>, search?: Record<string, string[][]>): AmazonState => ({ [CONNECTION]: { orders, search } });
const IMPORT = appScript("managed/meta-actions/amazon-order-import.js");
const PULL = appScript("managed/meta-actions/amazon-orders-pull.js");
const CONFIRM = appScript("template/bpmn/fulfillment-process/confirm-shipment.js");

async function main() {
	await smokeConnection(CONNECTION, "Smoke Amazon");
	const channelId = await smokeChannel(`Amazon US smoke ${run}`, MARKETPLACE.US, CONNECTION);
	try {
		const [first, second, third] = orderIds;
		const orders = Object.fromEntries(orderIds.map((id) => [id, amazonOrder(id)]));

		// the pull: two pages, one order already in commerce (the third, imported first as Amazon's push would)
		const pushed = await runWithAmazon(IMPORT, { event: { channelId, orderId: third, source: "push" } }, amazon(orders));
		check("the import of a pushed order runs", pushed.error, undefined);
		const before = Date.now();
		const pulled = await runWithAmazon(PULL, { event: {} }, amazon(orders, { [MARKETPLACE.US]: [[first, second], [third]] }));
		// Another org's Amazon channel (not the smoke's) fails in the stub; the pull goes on with the others and throws it at the end.
		check("the pull runs (other channels than the smoke's aside)", pulled.error === undefined || pulled.error.name === "SmokeForeignConnection", true);
		const pages = pulled.calls.filter((call) => call.connection === CONNECTION && call.call === "searchOrders");
		check(
			"the pull reads both pages with the same window",
			[pages.length, pages[1]?.params.paginationToken, pages[0]?.params.lastUpdatedBefore === pages[1]?.params.lastUpdatedBefore, pages[0]?.params.marketplaceIds],
			[2, "1", true, [MARKETPLACE.US]],
		);
		check(
			"amazon.order_changed only for orders not in commerce",
			pulled.emits.filter((emit) => emit.payload?.channelId === channelId).map((emit) => [emit.name, emit.payload.orderId, emit.payload.source]),
			[
				["amazon.order_changed", first, "pull"],
				["amazon.order_changed", second, "pull"],
			],
		);
		const cursor = await db("commerce.sales_channel").where({ id: channelId }).first("orders_pulled_until");
		const moved = new Date(cursor.orders_pulled_until).getTime();
		check("the cursor moves to the window's end (a few minutes back)", moved < before && moved > before - 10 * 60 * 1000, true);

		// the import, and its repeat
		const imported = await runWithAmazon(IMPORT, { event: { channelId, orderId: first, source: "pull" } }, amazon(orders));
		const repeat = await runWithAmazon(IMPORT, { event: { channelId, orderId: first, source: "pull" } }, amazon(orders));
		check("the import runs; its repeat doesn't ask Amazon again", [imported.error, repeat.error, repeat.calls.length], [undefined, undefined, 0]);
		const rows = await db("commerce.order").where({ sales_channel_id: channelId, external_id: first }).select("id", "status", "email", "shipping_address", "ship_by", "metadata");
		check("imported once (a repeat writes nothing)", rows.length, 1);
		const order = rows[0];
		const line = await db("commerce.order_line_item").where({ order_id: order.id }).first("external_id", "sku", "quantity", "unit_price", "discount_subtotal");
		const lineTax = await db("commerce.order_line_item_tax_line as t").join("commerce.order_line_item as l", "l.id", "t.item_id").where("l.order_id", order.id).sum({ amount: "t.amount" }).first();
		const shipping = await db("commerce.order_shipping_method").where({ order_id: order.id }).first("name", "amount");
		check(
			"the order as Amazon charged it",
			{
				status: order.status,
				email: order.email,
				address: [order.shipping_address?.first_name, order.shipping_address?.last_name, order.shipping_address?.province_code, order.shipping_address?.country_code],
				shipBy: new Date(order.ship_by).toISOString(),
				line: [line?.external_id, line?.sku, line?.quantity, Number(line?.unit_price), Number(line?.discount_subtotal), Number(lineTax?.amount)],
				shipping: [shipping?.name, Number(shipping?.amount)],
				amazon: order.metadata?.amazon?.marketplaceId,
			},
			{
				status: "pending",
				email: `smoke-${run}@marketplace.amazon.com`,
				address: ["Ada", "Lovelace", "wa", "us"],
				shipBy: "2026-11-27T07:59:59.000Z",
				line: [`${first}-item-1`, `SMOKE-AMZ-${run}`, 2, 19.99, 4, 3.2],
				shipping: ["Amazon standard", 4.99],
				amazon: MARKETPLACE.US,
			},
		);

		// a PENDING order (payment not through) waits
		const pending = await runWithAmazon(IMPORT, { event: { channelId, orderId: second, source: "pull" } }, amazon({ [second]: amazonOrder(second, "PENDING") }));
		check("a PENDING order is not imported yet", [pending.error, await db("commerce.order").where({ sales_channel_id: channelId, external_id: second }).first("id")], [undefined, undefined]);

		// confirm-shipment.js on the imported order's parcel (placing it made its fulfillment), as it shipped
		const parcel = await db("commerce.fulfillment").where({ order_id: order.id }).first("id", "order_id");
		const shipped = { ...parcel, carrier: "UPS", tracking_number: "1Z999AA10123456784", shipped_at: "2026-11-26T15:00:00Z" };
		const confirmed = await runWithAmazon(CONFIRM, { vars: { shipped } }, amazon(orders));
		check(
			"confirmShipment: on the channel's connection, carrier, tracking, Amazon's line ids",
			{ error: confirmed.error, calls: confirmed.calls },
			{
				error: undefined,
				calls: [
					{
						connection: CONNECTION,
						call: "confirmShipment",
						params: {
							orderId: first,
							marketplaceId: MARKETPLACE.US,
							packageDetail: { packageReferenceId: "1", carrierCode: "UPS", trackingNumber: "1Z999AA10123456784", shipDate: "2026-11-26T15:00:00.000Z", orderItems: [{ orderItemId: `${first}-item-1`, quantity: 2 }] },
						},
					},
				],
			},
		);
	} finally {
		await removeSmokeAmazon([channelId], [CONNECTION]);
		await db.destroy();
	}
	console.log(failed ? `\n${failed} FAILED` : "\nall passed");
	process.exitCode = failed ? 1 : 0;
}

await main();
