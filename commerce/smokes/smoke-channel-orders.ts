/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test for OMS O1 (backlog/docs/plans/2026-10-23-oms-o1-channels-plan.zh.md): sales channels, orders imported from a
// marketplace, their ledger, traffic-source attribution and the Order Process's channel gateway. Against the real
// local database; the process part also needs the RUNNING workflows service (nitric start) and is skipped without it.
//   pnpm tsx --env-file=.env commerce/smokes/smoke-channel-orders.ts
// Uses the sample "Test Marketplace" channel (apps/commerce/demo/commerce.sales_channel.json). The seeded processes are paused while it
// runs; the process part publishes a throwaway copy of the Order Process, which the orders it imports then start.
// Everything it creates is removed at the end.
import { db, RowRuleError } from "@commerce/dev";
import { releasedFulfillments } from "./support/rows";
import { addLineItem, createCart, initPaymentSession, placeOrder, setShippingMethod, updateCart } from "./support/shop";
import { importChannelOrder, recordChannelOrderTransactions } from "./support/sql";
import { ACTION, DoorError, QUERY, call, query, shopperSession } from "./support/door";
import { downCopy, instanceFor, publishCopy, removeProcess, SEED_PROCESSES, withoutSeededProcesses } from "./support/processes";
import { refund } from "./support/refund";
import { loadSample, sample } from "./support/sample";

const NAME = "Smoke Channel Orders";
const SLUG = "smoke-channel-orders";
const API = process.env.VITE_WORKFLOWS_API_URL;
const TOKEN = process.env.WORKFLOWS_API_TOKEN;
const EMAIL = "smoke-channel@example.com";
const PREFIX = `SMOKE-${Date.now()}`;
const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };
/** A marketplace order we ship (not fulfilledByChannel) is placed only with a complete address (the order's draft -> pending). */
const BUYER_ADDRESS = { firstName: "Grace", lastName: "Hopper", address1: "1 Ocean Ave", city: "Los Angeles", postalCode: "90001", provinceCode: "ca", countryCode: "us" };

let failed = 0;
const createdCarts: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

async function outcome(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
		return "resolved";
	} catch (error) {
		return error instanceof RowRuleError || error instanceof DoorError ? `${error.status} ${error.message}` : String(error);
	}
}

async function waitFor<T>(what: string, read: () => Promise<T | undefined | null | false>, timeoutMs = 20_000): Promise<T> {
	const until = Date.now() + timeoutMs;
	for (;;) {
		const value = await read();
		if (value) return value;
		if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 200));
	}
}

const reserved = async (orderId: string) =>
	Number((await db.raw("select coalesce(sum(r.quantity), 0) as n from commerce.reservation r join commerce.order_line_item li on li.id = r.order_line_item_id where li.order_id = ?", [orderId])).rows[0].n);

async function storefrontOrder(attribution: unknown): Promise<string> {
	const { cartId, cart } = await createCart({ countryCode: "us" });
	createdCarts.push(cart.id);
	await addLineItem(cartId, { variantId: sample.variant.tote, quantity: 1 });
	await updateCart(cartId, { email: EMAIL, shippingAddress: ADDRESS, attribution });
	await setShippingMethod(cartId, { optionId: sample.shippingOption.usStd });
	await initPaymentSession(cartId, { providerId: sample.provider.system });
	const result = await placeOrder(cartId);
	if (!("order" in result)) throw new Error("the test provider should place the order right away");
	return result.order.id;
}

/** A day's [gross, refunded, fees, net] for a channel (commerce.v_sales_by_channel), zeros for none. */
async function salesOn(day: string, channelId: string): Promise<number[]> {
	const row = await db("commerce.v_sales_by_channel").where({ day, sales_channel_id: channelId }).sum({ gross: "gross", refunded: "refunded", fees: "fees", net: "net" }).first();
	return [row?.gross, row?.refunded, row?.fees, row?.net].map((n) => Number(n ?? 0));
}

async function run() {
	await loadSample();
	// A customer with the buyer's email: the imported order links to them.
	const sessionToken = await shopperSession(EMAIL);
	// The imported day may hold other orders already (the demo backdates its own): the checks read what this smoke adds.
	const salesBefore = await salesOn("2026-10-22", sample.channel.test);

	// ---- import ------------------------------------------------------------------------------------------
	const input = {
		externalId: `${PREFIX}-1`,
		currencyCode: "USD",
		placedAt: "2026-10-22T08:00:00Z",
		email: EMAIL.toUpperCase(),
		shippingAddress: BUYER_ADDRESS,
		items: [
			{ externalId: "L1", sku: "TEE-M", title: "Tee (marketplace title)", quantity: 2, unitPrice: "25.00", discount: "5.00", taxes: [{ code: "US-CA", name: "Sales tax", amount: "3.90" }] },
			{ sku: "NOT-OURS", title: "Something we don't sell", quantity: 1, unitPrice: "10.00" },
		],
		shippingMethods: [{ name: "Standard", amount: "4.99", taxes: [{ amount: "0.40" }] }],
		metadata: { source: "smoke" },
	};
	const imported = await importChannelOrder(sample.channel.test, input);
	const order = imported.order;
	check("import: created, channel + manage link, external id", [imported.created, order.channel, order.externalId], [
		true,
		{ id: sample.channel.test, kind: "other", name: "Test Marketplace", manageUrl: `https://example.com/marketplace/my-orders/${PREFIX}-1`, orderManagedBy: "channel" },
		`${PREFIX}-1`,
	]);
	check("import: totals as charged (60 - 5 + 3.90 + 4.99 + 0.40)", [order.totals.total, order.totals.subtotal, order.totals.discountTotal, order.totals.taxTotal], ["64.29", "64.99", "5.00", "4.30"]);
	check("import: lines in input order, unknown SKU kept without a variant", order.items.map((i: any) => [i.productTitle, i.variantId, i.totals.total]), [
		["Tee (marketplace title)", sample.variant.teeM, "48.90"],
		["Something we don't sell", null, "10.00"],
	]);
	check("import: stock reserved for the mapped line only, linked to the customer, not cancelable", [await reserved(imported.orderId), order.cancelable, order.payment.status], [
		2, false, "awaiting_settlement",
	]);
	const linked = await db("commerce.order").where({ id: imported.orderId }).first();
	check("import: customer linked by email, placedAt kept", [!!linked.customer_id, order.placedAt], [true, "2026-10-22T08:00:00.000Z"]);

	const again = await importChannelOrder(sample.channel.test, { ...input, items: [{ quantity: 1, unitPrice: "1.00" }] });
	const rows = await db("commerce.order").where({ sales_channel_id: sample.channel.test, external_id: input.externalId }).count("* as n");
	check("re-import: answered as it is, still one order (one order.placed)", [again.created, again.orderId, again.order.totals.total, rows], [false, imported.orderId, "64.29", [{ n: "1" }]]);

	// ---- the marketplace ships it itself / oversells -------------------------------------------------
	const fba = await importChannelOrder(sample.channel.test, {
		externalId: `${PREFIX}-2`, currencyCode: "usd", fulfilledByChannel: true,
		items: [{ sku: "HOOD-GRY", quantity: 5, unitPrice: "54.00", isTaxInclusive: true, taxes: [{ amount: "20.00" }] }],
	});
	check("fulfilled by the marketplace: no stock reserved, tax-inclusive total", [await reserved(fba.orderId), fba.order.totals.total, fba.order.totals.taxTotal], [0, "270.00", "20.00"]);
	const oversold = await importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-3`, currencyCode: "usd", shippingAddress: BUYER_ADDRESS, items: [{ sku: "HOOD-GRY", quantity: 50, unitPrice: "54.00" }] });
	check("short of stock: imported anyway, all 50 reserved (oversold)", [oversold.created, await reserved(oversold.orderId)], [true, 50]);

	const odd = await importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-4 #a/b`, currencyCode: "usd", shippingAddress: BUYER_ADDRESS, items: [{ quantity: 1, unitPrice: "1.00" }] });
	check("buyer link: the external id is URL-encoded, no shipping charge is fine", [odd.order.channel.manageUrl, odd.order.shippingMethods.length], [
		`https://example.com/marketplace/my-orders/${PREFIX}-4%20%23a%2Fb`, 0,
	]);

	// ---- refusals -----------------------------------------------------------------------------------
	check("wrong currency refused", await outcome(importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-x`, currencyCode: "eur", items: [{ quantity: 1, unitPrice: "1" }] })), "400 currencyCode must be usd for Test Marketplace");
	check("no lines: the order's own rule refuses it, nothing stays", [await outcome(importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-empty`, currencyCode: "usd", items: [] })), await db("commerce.order").where({ sales_channel_id: sample.channel.test, external_id: `${PREFIX}-empty` }).first()], ["409 An order needs at least one line", undefined]);
	check("storefront can't import", await outcome(importChannelOrder(sample.channel.storefront, { externalId: "x" })), "409 The storefront's orders come from carts, not imports");
	check("refund here refused", await outcome(refund(imported.orderId, { amount: "1.00" })), "409 This order is managed on Test Marketplace");
	check("shopper cancel refused", await outcome(call(sessionToken, ACTION.orderCancel, { orderId: imported.orderId })), "409 This order is managed on Test Marketplace");

	await db("commerce.sales_channel").where({ id: sample.channel.test }).update({ is_active: false });
	try {
		check("inactive channel: re-import still answers the order", (await importChannelOrder(sample.channel.test, input)).created, false);
		check("inactive channel: a new import refused", await outcome(importChannelOrder(sample.channel.test, { ...input, externalId: `${PREFIX}-new` })), "409 Sales channel Test Marketplace is inactive");
	} finally {
		await db("commerce.sales_channel").where({ id: sample.channel.test }).update({ is_active: true });
	}

	// ---- who collects, who manages: the channel's policy, not its kind ---------------------------------
	const [unconfigured] = await db("commerce.sales_channel").insert({ kind: "other", name: `${PREFIX} channel` }).returning(["id", "payment_collected_by", "order_managed_by"]);
	await db("commerce.sales_channel").where({ id: unconfigured.id }).del();
	check("a new channel: it collects and manages", [unconfigured.payment_collected_by, unconfigured.order_managed_by], ["channel", "channel"]);
	const storefrontPolicy = await db("commerce.sales_channel").where({ id: sample.channel.storefront }).update({ order_managed_by: "channel" }).catch((error) => error.constraint);
	check("the storefront stays merchant / merchant", storefrontPolicy, "sales_channel_storefront_is_merchant");
	await db("commerce.sales_channel").where({ id: sample.channel.test }).update({ payment_collected_by: "merchant" });
	try {
		check("we collect: an order without its payment refused", await outcome(importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-collect`, currencyCode: "usd", shippingAddress: BUYER_ADDRESS, items: [{ quantity: 1, unitPrice: "1.00" }] })), "409 The payment doesn't match the order's total");
	} finally {
		await db("commerce.sales_channel").where({ id: sample.channel.test }).update({ payment_collected_by: "channel" });
	}
	await db("commerce.sales_channel").where({ id: sample.channel.test }).update({ order_managed_by: "merchant" });
	try {
		check("we manage: short of stock refused, marketplace or not", await outcome(importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-manage`, currencyCode: "usd", shippingAddress: BUYER_ADDRESS, items: [{ sku: "HOOD-GRY", quantity: 500, unitPrice: "54.00" }] })), "409 Some items in your cart are no longer in stock");
	} finally {
		await db("commerce.sales_channel").where({ id: sample.channel.test }).update({ order_managed_by: "channel" });
	}

	// ---- the ledger -----------------------------------------------------------------------------------
	const ledger = await recordChannelOrderTransactions(imported.orderId, [
		{ kind: "settlement", amount: "64.29", externalId: `${PREFIX}-set` },
		{ kind: "channel_fee", amount: "9.64", externalId: `${PREFIX}-fee`, note: "Referral fee" },
	]);
	const replay = await recordChannelOrderTransactions(imported.orderId, [{ kind: "channel_fee", amount: "9.64", externalId: `${PREFIX}-fee` }]);
	check("ledger: settled, fees apart, replay is a no-op", [ledger.recorded, replay.recorded, replay.payment.status, replay.payment.paid, replay.payment.channelFees, replay.payment.pendingDifference], [
		2, 0, "settled", "64.29", "9.64", "0.00",
	]);
	const batch = await recordChannelOrderTransactions(fba.orderId, [{ kind: "settlement", amount: "270.00", externalId: `${PREFIX}-set` }]);
	check("ledger: one settlement batch id on another order is that order's own row", [batch.recorded, batch.payment.status], [1, "settled"]);
	const refunded = await recordChannelOrderTransactions(imported.orderId, [{ kind: "channel_refund", amount: "10.00", externalId: `${PREFIX}-ref` }]);
	check("ledger: a marketplace refund", [refunded.payment.status, refunded.payment.refunded, refunded.payment.paid], ["partially_refunded", "10.00", "54.29"]);

	// ---- storefront: attribution, account view -------------------------------------------------------
	const sloppy = await createCart({ countryCode: "us" });
	createdCarts.push(sloppy.cart.id);
	await updateCart(sloppy.cartId, { attribution: { source: "x".repeat(150), touchedAt: "not a date", campaign: 5 } });
	const kept = (await db("commerce.cart").where({ id: sloppy.cart.id }).first()).attribution;
	check("attribution never fails the cart: cut, bad fields dropped", [kept?.source.length, kept?.campaign, typeof kept?.touchedAt], [100, undefined, "string"]);
	const storefront = await storefrontOrder({ referrer: "https://l.facebook.com/l.php?u=x", landingPath: "/en-us/products/tote" });
	check("ledger: refused when we collect", await outcome(recordChannelOrderTransactions(storefront, [{ kind: "settlement", amount: "1.00", externalId: `${PREFIX}-no` }])), "409 This order is paid through captures and refunds");
	const attribution = (await db("commerce.order").where({ id: storefront }).first()).attribution;
	check("storefront: attribution from the referrer, channel storefront", [attribution?.source, attribution?.medium, attribution?.landingPath], ["facebook", "referral", "/en-us/products/tote"]);
	const account = (await query(sessionToken, QUERY.myOrders, "customer_orders", { limit: 20, offset: 0 })).value as { orders: { id: string; channel: { kind: string } }[] };
	check("account: both orders listed with their channel", account.orders.filter((o) => [imported.orderId, storefront].includes(o.id)).map((o) => o.channel.kind).sort(), ["other", "storefront"]);
	const sales = await salesOn("2026-10-22", sample.channel.test);
	check("sales by channel: gross / refunded / fees / net the imports added to their day", sales.map((n, i) => (n - salesBefore[i]).toFixed(2)), ["64.29", "10.00", "9.64", "44.65"]);
	const today = await db("commerce.v_sales_by_channel").where({ sales_channel_id: sample.channel.storefront, source: "facebook" }).first();
	check("sales by channel: the storefront order under source facebook", !!today, true);

}

// ---- the Order Process's channel gateway (needs the workflows service) ---------------------------------

const stepsOf = async (instanceId: string) => (await db("bpmn_instance_step").where({ bpmn_instance_id: instanceId }).orderBy("created_at").select("name", "status")).map((s) => `${s.name}:${s.status}`);

async function settled(instanceId: string, done: (steps: string[]) => boolean) {
	await waitFor(`instance ${instanceId} to settle`, async () => {
		const row = await db("bpmn_instance").where({ id: instanceId }).first();
		if (row?.status === "Error") throw new Error(`instance ${instanceId} failed: ${JSON.stringify(await stepsOf(instanceId))}`);
		return done(await stepsOf(instanceId));
	});
	return stepsOf(instanceId);
}

async function runProcess() {
	// The orders below start the copy through order.placed; storefront orders are smoke-fulfillment's.
	const copy = await publishCopy(SEED_PROCESSES.order, NAME);
	const fba = await importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-p1`, currencyCode: "usd", fulfilledByChannel: true, items: [{ sku: "TEE-S", quantity: 1, unitPrice: "20.00" }] });
	const fbaSteps = await settled(await instanceFor(copy, fba.orderId), (steps) => steps.at(-1) === "Done (marketplace ships it):Completed");
	check("marketplace ships it: gateway -> Done, nothing released", [fbaSteps.slice(1), await releasedFulfillments(fba.orderId)], [
		["Which channel?:Completed", "Done (marketplace ships it):Completed"], 0,
	]);
	const ours = await importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-p2`, currencyCode: "usd", shippingAddress: BUYER_ADDRESS, items: [{ sku: "TEE-S", quantity: 1, unitPrice: "20.00" }] });
	const oursSteps = await settled(await instanceFor(copy, ours.orderId), (steps) => steps.at(-1) === "All shipped:Waiting");
	check("we ship it: no mail, no capture, released at once", [oursSteps.slice(1), await releasedFulfillments(ours.orderId)], [
		["Which channel?:Completed", "Release fulfillments:Completed", "Cancel asked?:Completed", "All shipped:Waiting"], 1,
	]);
	await downCopy(copy);
}

async function cleanup() {
	await removeProcess(SLUG);
	const orders = [
		...(await db("commerce.order").whereIn("cart_id", createdCarts).pluck("id")),
		...(await db("commerce.order").where({ sales_channel_id: sample.channel.test }).whereLike("external_id", `${PREFIX}-%`).pluck("id")),
	];
	await db("commerce.payment").whereIn("order_id", orders).delete();
	await db("commerce.payment_collection").whereIn("cart_id", createdCarts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", createdCarts).delete();
	const customers = await db("commerce.customer").where({ email: EMAIL }).pluck("id");
	await db("public.realm_session").whereIn("account_id", customers).delete();
	await db("commerce.customer").whereIn("id", customers).delete();
}

(async () => {
	await removeProcess(SLUG);
	try {
		await withoutSeededProcesses(async () => {
			await run();
			if (API && TOKEN) await runProcess();
			else console.log("SKIP  the Order Process (VITE_WORKFLOWS_API_URL / WORKFLOWS_API_TOKEN not set)");
		});
	} catch (error) {
		failed++;
		console.error(error);
	} finally {
		await cleanup();
		await db.destroy();
		console.log(failed ? `\n${failed} FAILED` : "\nall passed");
		process.exit(failed ? 1 : 0);
	}
})();
