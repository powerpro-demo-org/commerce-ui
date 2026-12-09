// Smoke test for Amazon's order push into commerce (A4 E6, TASK-93.6; E7; moved from the platform in TASK-96.6): the
// door (POST /hooks/<connection>/notifications on the running hooks service, VITE_HOOKS_API_URL from the platform's
// .env) on the amazon_sp_api connector's endpoint notifications, commerce's received fact amazon.notification and its
// sql action, and the hourly pull as push's health check (run against a stubbed Amazon: support/amazon.ts). The door's
// own rules (the shared-secret header, a body that isn't JSON) are the platform's (its smoke-endpoints). The smoke's
// connections are seller accounts in two regions with push set up, plus one without. Needs the platform running
// (nitric start) and commerce installed. What it checks:
//   - a pushed order commerce doesn't have: one amazon.order_changed {source: push} queued for the import (received
//     in a rolled-back transaction, so the running drain never imports it with the smoke's credentials); the
//     repeat a duplicate
//   - through the door: an order we have -- received, its repeat a duplicate, a later change too -- queues nothing
//   - a Pending order, or a marketplace no channel sells in: 200, nothing queued
//   - a second seller account (another region) receives on its own connection: its channel gets the order
//   - the same order by push, then pull: the pull emits nothing
//   - missed orders: amazon.notifications_missed only where push is set up (the connection has a pushSecret)
//   pnpm tsx --env-file=.env commerce/smokes/smoke-amazon-push.ts
import { db } from "@commerce/dev";
import { appScript, MARKETPLACE, money, removeSmokeAmazon, runWithAmazon, smokeChannel, smokeConnection, type AmazonState } from "./support/amazon";

let failed = 0;
function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

const run = Date.now().toString(36);
const { US, CA, UK } = MARKETPLACE;
const orderIds = { pushed: `112-${run}-0000001`, missedUs: `112-${run}-0000002`, missedCa: `112-${run}-0000003`, pending: `112-${run}-0000004`, eu: `202-${run}-0000005` };

/** Three seller accounts: two with push set up (pushHeader / pushSecret; North America and Europe), one without. */
const PUSHED = `smoke_push_${run}`;
const PUSHED_EU = `smoke_push_eu_${run}`;
const PULLED = `smoke_pull_${run}`;
const HEADER = "x-smoke-push-secret";
const SECRET = `smoke-${run}-secret`;

function amazonOrder(orderId: string, marketplaceId: string = US) {
	return {
		orderId,
		createdTime: "2026-11-26T10:00:00Z",
		lastUpdatedTime: "2026-11-26T10:01:00Z",
		salesChannel: { channelName: "AMAZON", marketplaceId, marketplaceName: "Amazon" },
		fulfillment: { fulfillmentStatus: "UNSHIPPED", fulfilledBy: "MERCHANT", fulfillmentServiceLevel: "STANDARD" },
		proceeds: { grandTotal: money("19.99") },
		orderItems: [
			{
				orderItemId: `${orderId}-item-1`,
				quantityOrdered: 1,
				product: { asin: "B000SMOKE2", sellerSku: `SMOKE-PUSH-${run}`, title: "Smoke gadget", price: { unitPrice: money("19.99") } },
				proceeds: { proceedsTotal: money("19.99"), breakdowns: [{ type: "ITEM", subtotal: money("19.99") }] },
			},
		],
		buyer: { buyerName: "Smoke Buyer", buyerEmail: `smoke-push-${run}@marketplace.amazon.com` },
		recipient: { deliveryAddress: { name: "Grace Hopper", addressLine1: "1 Main St", city: "Seattle", stateOrRegion: "WA", postalCode: "98101", countryCode: "US" } },
	};
}

/** What each smoke account's Amazon answers: searchOrders by marketplace (one page), getOrder for any of these ids. */
function amazon(search: Record<string, string[]>): AmazonState {
	const orders = Object.fromEntries(Object.values(orderIds).map((id) => [id, amazonOrder(id)]));
	const pages = Object.fromEntries(Object.entries(search).map(([marketplace, ids]) => [marketplace, [ids]]));
	return { [PUSHED]: { orders, search: pages }, [PUSHED_EU]: { orders, search: pages }, [PULLED]: { orders, search: pages } };
}

/** An ORDER_CHANGE as the Pipe posts it: the SQS body under `notification`. */
function notification(orderId: string, options: { status?: string; marketplace?: string; id?: string } = {}) {
	return {
		notification: {
			NotificationVersion: "1.0",
			NotificationType: "ORDER_CHANGE",
			PayloadVersion: "1.0",
			EventTime: "2026-11-26T10:01:00.000Z",
			Payload: {
				OrderChangeNotification: {
					NotificationLevel: "OrderLevel",
					SellerId: "A3SMOKESELLER",
					AmazonOrderId: orderId,
					OrderChangeType: "OrderStatusChange",
					Summary: { MarketplaceId: options.marketplace ?? US, OrderStatus: options.status ?? "Unshipped", FulfillmentType: "MFN" },
				},
			},
			NotificationMetadata: { ApplicationId: "amzn1.sellerapps.app.smoke", SubscriptionId: "smoke", PublishTime: "2026-11-26T10:01:01.000Z", NotificationId: options.id ?? `smoke-${run}-${Math.random().toString(36).slice(2, 10)}` },
		},
	};
}

/** Through the running door, committed: only for notifications that queue nothing (the running drain would import them). */
async function post(body: unknown, connection = PUSHED): Promise<{ status: number; body: any }> {
	const res = await fetch(`${process.env.VITE_HOOKS_API_URL}/hooks/${connection}/notifications`, {
		method: "POST",
		headers: { "Content-Type": "application/json", [HEADER]: SECRET },
		body: JSON.stringify(body),
	});
	return { status: res.status, body: await res.json().catch(() => null) };
}

/** The order_changed messages queued for the import, inside `trx` (or committed). */
async function queued(trx: typeof db, orderId: string) {
	const { rows } = await trx.raw<{ rows: { payload: unknown }[] }>(
		"select message -> 'payload' as payload from pgmq.q_meta_dispatch where message ->> 'factName' = 'amazon.order_changed' and message -> 'payload' ->> 'orderId' = ?",
		[orderId],
	);
	return rows.map((row) => row.payload);
}

type Fixture = { endpointId: string; channels: { us: string; ca: string; uk: string }; connectionIds: Record<string, string> };

/**
 * Receives as the door does once the request is verified (the payload is the body; the key the endpoint's event key,
 * Amazon's NotificationId), in a transaction that is rolled back: what it would queue.
 */
async function receiveRolledBack(fixture: Fixture, connection: string, orderId: string, bodies: ReturnType<typeof notification>[]) {
	const seen: { statuses: string[]; queued: unknown[] } = { statuses: [], queued: [] };
	const rollback = new Error("rollback");
	await db
		.transaction(async (trx) => {
			for (const body of bodies) {
				const { rows } = await trx.raw<{ rows: { result: { status: string } }[] }>("select public.meta_endpoint_receive(?::uuid, ?::uuid, ?, ?::jsonb) as result", [
					fixture.connectionIds[connection],
					fixture.endpointId,
					body.notification.NotificationMetadata.NotificationId,
					JSON.stringify(body),
				]);
				seen.statuses.push(rows[0].result.status);
			}
			seen.queued = await queued(trx as unknown as typeof db, orderId);
			throw rollback;
		})
		.catch((error) => {
			if (error !== rollback) throw error;
		});
	return seen;
}

const IMPORT = appScript("managed/meta-actions/amazon-order-import.js");
const PULL = appScript("managed/meta-actions/amazon-orders-pull.js");

/** One hourly pull over a fresh window: what it emitted for the smoke's channels. */
async function pull(fixture: Fixture, search: Record<string, string[]>) {
	const channels = Object.values(fixture.channels);
	await db("commerce.sales_channel").whereIn("id", channels).update({ orders_pulled_until: null });
	const { emits, error } = await runWithAmazon(PULL, { event: {} }, amazon(search));
	if (error && error.name !== "SmokeForeignConnection") throw new Error(`the pull failed: ${error.message}`);
	return emits.filter((emit) => channels.includes(emit.payload?.channelId)).map((emit) => [emit.name, emit.payload]);
}

async function setUp(): Promise<Fixture> {
	const endpoint = await db("public.meta_endpoint").where({ connector_id: "amazon_sp_api", name: "notifications" }).first<{ id: string } | undefined>("id");
	if (!endpoint) throw new Error("No amazon_sp_api/notifications endpoint: install commerce (it requires the connector package)");
	if (!process.env.VITE_HOOKS_API_URL) throw new Error("Set VITE_HOOKS_API_URL in .env (from the platform's .env)");
	const push = { header: HEADER, secret: SECRET };
	const connectionIds = {
		[PUSHED]: await smokeConnection(PUSHED, "Smoke Amazon push", { push }),
		[PUSHED_EU]: await smokeConnection(PUSHED_EU, "Smoke Amazon push EU", { url: "https://sellingpartnerapi-eu.amazon.com", push }),
		[PULLED]: await smokeConnection(PULLED, "Smoke Amazon pull"),
	};
	const channels = {
		us: await smokeChannel(`Amazon US push smoke ${run}`, US, PUSHED),
		ca: await smokeChannel(`Amazon CA pull smoke ${run}`, CA, PULLED),
		uk: await smokeChannel(`Amazon UK push smoke ${run}`, UK, PUSHED_EU),
	};
	return { endpointId: endpoint.id, channels, connectionIds };
}

async function main() {
	const fixture = await setUp();
	const receipts = async (connection: string) =>
		Number((await db("public.meta_endpoint_receipt").where({ endpoint_id: fixture.endpointId, connection_id: fixture.connectionIds[connection] }).count({ n: "*" }).first())?.n);
	try {
		const first = notification(orderIds.pushed);
		const pushed = await receiveRolledBack(fixture, PUSHED, orderIds.pushed, [first, first]);
		check("a pushed order: one amazon.order_changed {source: push} for the import; the repeat is a duplicate", pushed, {
			statuses: ["received", "duplicate"],
			queued: [{ source: "push", orderId: orderIds.pushed, channelId: fixture.channels.us }], // as jsonb orders the keys
		});
		const imported = await runWithAmazon(IMPORT, { event: { channelId: fixture.channels.us, orderId: orderIds.pushed, source: "push" } }, amazon({}));
		check("the import of the pushed order runs", imported.error, undefined);

		const repeat = notification(orderIds.pushed, { id: `smoke-${run}-repeat` });
		const delivered = await post(repeat);
		const again = await post(repeat);
		const shipped = await post(notification(orderIds.pushed, { status: "Shipped" }));
		check(
			"through the door, an order we have: received, its repeat a duplicate, a later change too; nothing queued",
			[delivered.status, again.body?.duplicate, shipped.status, (await queued(db, orderIds.pushed)).length],
			[200, true, 200, 0],
		);
		const byNotificationId = await db("public.meta_endpoint_receipt").where({ connection_id: fixture.connectionIds[PUSHED], key: `smoke-${run}-repeat` }).first("key");
		check("the door dedupes on Amazon's NotificationId (the endpoint's event key)", byNotificationId?.key, `smoke-${run}-repeat`);
		const orders = await db("commerce.order").where({ sales_channel_id: fixture.channels.us, external_id: orderIds.pushed }).count({ n: "*" }).first();
		check("the pushed order is imported once", Number(orders?.n), 1);

		const pending = await post(notification(orderIds.pending, { status: "Pending" }));
		const elsewhere = await post(notification(orderIds.missedUs, { marketplace: UK }));
		check(
			"a Pending order, a marketplace no channel sells in: 200, nothing queued",
			[pending.status, elsewhere.status, (await queued(db, orderIds.pending)).length, (await queued(db, orderIds.missedUs)).length],
			[200, 200, 0, 0],
		);

		const eu = await receiveRolledBack(fixture, PUSHED_EU, orderIds.eu, [notification(orderIds.eu, { marketplace: UK })]);
		const euPending = await post(notification(orderIds.eu, { marketplace: UK, status: "Pending" }), PUSHED_EU);
		check("a second seller account receives on its own connection: its channel gets the order", [eu, euPending.status, await receipts(PUSHED_EU)], [
			{ statuses: ["received"], queued: [{ source: "push", orderId: orderIds.eu, channelId: fixture.channels.uk }] },
			200,
			1,
		]);

		check("the same order by push, then pull: the pull emits nothing", await pull(fixture, { [US]: [orderIds.pushed], [CA]: [], [UK]: [] }), []);

		check("missed orders: notifications_missed only on the channel whose connection has a pushSecret", await pull(fixture, { [US]: [orderIds.missedUs], [CA]: [orderIds.missedCa], [UK]: [] }), [
			["amazon.order_changed", { channelId: fixture.channels.us, orderId: orderIds.missedUs, source: "pull" }],
			["amazon.notifications_missed", { channelId: fixture.channels.us, channel: `Amazon US push smoke ${run}`, count: 1 }],
			["amazon.order_changed", { channelId: fixture.channels.ca, orderId: orderIds.missedCa, source: "pull" }],
		]);
	} finally {
		await removeSmokeAmazon(Object.values(fixture.channels), [PUSHED, PUSHED_EU, PULLED]);
		await db.destroy();
	}
	console.log(failed ? `\n${failed} FAILED` : "\nall passed");
	process.exitCode = failed ? 1 : 0;
}

await main();
