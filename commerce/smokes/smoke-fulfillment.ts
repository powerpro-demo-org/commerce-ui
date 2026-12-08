/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test for OMS O2 (backlog/docs/plans/2026-10-24-oms-o2-fulfillment-plan.zh.md): where orders ship from, fulfillments
// (release, submit, the provider's facts, reroute), canceling in the post-capture window, and the Order Process +
// Fulfillment Process. Against the real local database; the process part also needs the RUNNING commerce and
// workflows services (nitric start) and is skipped without them.
//   pnpm tsx --env-file=.env commerce/smokes/smoke-fulfillment.ts
// Needs the sample data (two locations: totes only at East, hoodies only at Main). The seeded processes are paused
// while it runs; the process part publishes throwaway copies of them, which the facts of its own orders and
// fulfillments (order.placed, fulfillment.released / .shipped / ...) start and reach. Reminders only leave a mark; the
// shopper's emails are subscriptions (A5.4), read back from Mailpit.
// Everything it creates is removed at the end and the stock it shipped is put back.
import { db, RowRuleError } from "@commerce/dev";
import { addLineItem, createCart, initPaymentSession, placeOrder, setShippingMethod, updateCart } from "./support/shop";
import { importChannelOrder } from "./support/sql";
import { captureOrder, rerouteFulfillment, submitFulfillment } from "./support/actions";
import { cancelOrder, releasedFulfillments, releaseOrderFulfillments, reportFulfillment } from "./support/rows";
import { downCopy, instanceFor, type ProcessCopy, publishCopy, removeProcess, SEED_PROCESSES, withoutSeededProcesses } from "./support/processes";
import { refund } from "./support/refund";
import { loadSample, locationKey, sample, withSampleStock } from "./support/sample";
import { withStoredScript } from "@commerce/dev";
import { displayIdOf, mailTo, sentFor } from "./support/mail";

/** A marketplace order we ship is placed only with a complete address (the order's draft -> pending). */
const BUYER_ADDRESS = { firstName: "Grace", lastName: "Hopper", address1: "1 Ocean Ave", city: "Los Angeles", postalCode: "90001", provinceCode: "ca", countryCode: "us" };
const API = process.env.VITE_WORKFLOWS_API_URL;
const TOKEN = process.env.WORKFLOWS_API_TOKEN;
const PREFIX = `SMOKE-FUL-${Date.now()}`;
const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };
const EMAIL = "smoke-fulfillment@example.com";
const MAILING = ["Remind staff"];
/** The throwaway copies of the seeded processes. */
const COPIES = {
	order: { seed: SEED_PROCESSES.order, name: "Smoke Fulfillment Order", slug: "smoke-fulfillment-order" },
	fulfillment: { seed: SEED_PROCESSES.fulfillment, name: "Smoke Fulfillment Process", slug: "smoke-fulfillment-process" },
};

let failed = 0;
const createdCarts: string[] = [];
let stockBefore: { id: string; stocked_quantity: number }[] = [];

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
		return error instanceof RowRuleError || error instanceof RowRuleError ? `${error.status} ${error.message}` : String(error);
	}
}

async function post(path: string, body: unknown): Promise<{ status: number; json: any }> {
	const res = await fetch(`${API}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
		body: JSON.stringify(body),
	});
	return { status: res.status, json: await res.json().catch(() => null) };
}

async function runScript(script: string): Promise<any> {
	const res = await withStoredScript(script, (scriptSha256) => post("/dynamic-script/execute", { scriptSha256, context: {} }));
	if (res.status !== 200 || res.json?.error) throw new Error(`script failed: ${JSON.stringify(res.json)}`);
	return res.json?.result;
}

async function waitFor<T>(what: string, read: () => Promise<T | undefined | null | false>, timeoutMs = 30_000): Promise<T> {
	const until = Date.now() + timeoutMs;
	for (;;) {
		const value = await read();
		if (value) return value;
		if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 250));
	}
}

// ---- reading state ---------------------------------------------------------------------------------------

const fulfillmentsOf = (orderId: string) => db("commerce.fulfillment").where({ order_id: orderId }).orderBy([{ column: "created_at" }, { column: "id" }]);
const shipsFrom = async (orderId: string) => (await fulfillmentsOf(orderId)).filter((f) => f.status !== "canceled").map((f) => locationKey(f.location_id)).sort();
const reservedAt = async (orderId: string) =>
	(
		await db.raw(
			"select l.location_id, sum(r.quantity)::int as n from commerce.reservation r join commerce.inventory_level l on l.id = r.inventory_level_id join commerce.order_line_item li on li.id = r.order_line_item_id where li.order_id = ? group by 1",
			[orderId],
		)
	).rows.map((r: any) => `${locationKey(r.location_id)}:${r.n}`).sort();
const stocked = async (levelId: string | undefined) => (await db("commerce.inventory_level").where({ id: levelId }).first()).stocked_quantity;
const orderStatus = async (orderId: string) => (await db("commerce.order").where({ id: orderId }).first()).status;
const fulfillmentStatus = async (orderId: string) => (await db("commerce.order").where({ id: orderId }).first()).fulfillment_status;
const cancelable = async (orderId: string) => (await db.raw("select commerce.order_cancelable(?) as ok", [orderId])).rows[0].ok;

// ---- making orders ---------------------------------------------------------------------------------------

async function storefrontOrder(lines: [string, number][]): Promise<string> {
	const { cartId, cart } = await createCart({ countryCode: "us" });
	createdCarts.push(cart.id);
	for (const [variantId, quantity] of lines) await addLineItem(cartId, { variantId, quantity });
	await updateCart(cartId, { email: EMAIL, shippingAddress: ADDRESS });
	await setShippingMethod(cartId, { optionId: sample.shippingOption.usStd });
	await initPaymentSession(cartId, { providerId: sample.provider.system });
	const result = await placeOrder(cartId);
	if (!("order" in result)) throw new Error("the test provider should place the order right away");
	return result.order.id;
}

let imports = 0;
const marketplaceOrder = async (items: { sku: string; quantity: number }[]) =>
	(await importChannelOrder(sample.channel.test, { externalId: `${PREFIX}-${++imports}`, currencyCode: "usd", shippingAddress: BUYER_ADDRESS, items: items.map((i) => ({ ...i, unitPrice: "20.00" })) })).orderId;

// ---- A. SQL + Node lib -----------------------------------------------------------------------------------

async function runLib() {
	// Where orders ship from: whole order first, then line by line; a line never splits.
	const whole = await storefrontOrder([
		[sample.variant.teeS, 1],
		[sample.variant.hoodieBlack, 1],
	]);
	check("storefront Tee + Hoodie: whole order from Main (rank 1)", await shipsFrom(whole), ["main"]);
	const toteOnly = await storefrontOrder([
		[sample.variant.teeS, 1],
		[sample.variant.tote, 1],
	]);
	check("storefront Tee + Tote: Main has no totes -> whole order from East", await shipsFrom(toteOnly), ["east"]);
	const split = await marketplaceOrder([
		{ sku: "TOTE-1", quantity: 2 },
		{ sku: "HOOD-BLK", quantity: 1 },
	]);
	check("marketplace Tote + Hoodie: nobody has both -> split East + Main", [await shipsFrom(split), await reservedAt(split)], [
		["east", "main"],
		["east:2", "main:1"],
	]);

	// Release, submit, ship.
	const [east, main] = (await fulfillmentsOf(split)).sort((a, b) => locationKey(a.location_id).localeCompare(locationKey(b.location_id)));
	check("submit before release -> 409", await outcome(submitFulfillment(east.id)), "409 This order's fulfillments are not released yet");
	const released = await releaseOrderFulfillments(split);
	const again = await releaseOrderFulfillments(split);
	check("release: once, both fulfillments released, again releases nothing", [released.released, again.released, await releasedFulfillments(split)], [true, false, 2]);
	check("submit (manual provider) -> submitted; again -> same", [(await submitFulfillment(east.id)).status, (await submitFulfillment(east.id)).status], [
		"submitted",
		"submitted",
	]);
	const toteBefore = await stocked(sample.level.tote.east);
	const shipped = await reportFulfillment(east.id, { kind: "shipped", carrier: "UPS", trackingNumber: "1Z999", trackingUrl: "https://example.com/track/1Z999" });
	await reportFulfillment(east.id, { kind: "shipped" });
	check("shipped: tracking kept, the same fact again sets nothing off", [shipped.fulfillment.status, (await fulfillmentsOf(split)).find((f) => f.id === east.id).carrier], ["shipped", "UPS"]);
	check("shipped: 2 totes off the shelf, their reservation gone, order still unfulfilled", [toteBefore - (await stocked(sample.level.tote.east)), await reservedAt(split), await fulfillmentStatus(split)], [
		2,
		["main:1"],
		"unfulfilled",
	]);
	await submitFulfillment(main.id);
	await reportFulfillment(main.id, { kind: "shipped" });
	check("last one shipped -> order fulfilled (order.fulfilled), still pending", [await fulfillmentStatus(split), await orderStatus(split)], ["fulfilled", "pending"]);
	check("delivered", (await reportFulfillment(main.id, { kind: "delivered" })).fulfillment.status, "delivered");
	check("illegal: a delivered parcel can't fail", await outcome(reportFulfillment(main.id, { kind: "failed", reason: "x" })), "409 This fulfillment is delivered; it can't be failed");
	check("a tracking link that isn't one -> 400", await outcome(reportFulfillment(main.id, { kind: "delivered", trackingUrl: "ftp://x" })), "400 tracking_url must be an http(s) link");

	// Failed -> reroute.
	const tee = await marketplaceOrder([{ sku: "TEE-S", quantity: 3 }]);
	const [teeEast] = await fulfillmentsOf(tee);
	await releaseOrderFulfillments(tee);
	await submitFulfillment(teeEast.id);
	check("can't ship -> failed with the reason", (await reportFulfillment(teeEast.id, { kind: "failed", reason: "Shelf empty" })).fulfillment.failureReason, "Shelf empty");
	const options = (await db.raw<{ rows: { options: { id: string }[] }[] }>("select commerce.fulfillment_reroute_options(?::uuid) as options", [teeEast.id])).rows[0].options;
	check("reroute options: Main only", options.map((l) => l.id), [sample.location.main]);
	const toteFulfillment = (await fulfillmentsOf(toteOnly))[0];
	check("reroute to a location without totes -> 409", await outcome(rerouteFulfillment(toteFulfillment.id, sample.location.main)), "409 That location doesn't have enough of: Canvas Tote Bag / One size");
	const rerouted = (await rerouteFulfillment(teeEast.id, sample.location.main));
	await releasedFulfillments(tee);
	const after = await fulfillmentsOf(tee);
	check(
		"rerouted: old canceled -> new requested at Main, stock moved, new one released",
		[after.map((f) => `${locationKey(f.location_id)}:${f.status}`).sort(), after[0].rerouted_to_id === rerouted.id, await reservedAt(tee), after.find((f) => f.id === rerouted.id)?.released],
		[["east:canceled", "main:requested"], true, ["main:3"], true],
	);

	// Canceling: before release only; a captured order once refunded in full.
	await captureOrder(whole);
	check("captured, not released: the shopper may still cancel", await cancelable(whole), true);
	check("captured, not refunded -> cancel refused", await outcome(cancelOrder(whole, {})), "409 This order's payment was captured; refund it in full before canceling");
	await refund(whole, { amount: (await db("commerce.v_order_payment").where({ order_id: whole }).first()).captured });
	await cancelOrder(whole, { reason: "customer_request" });
	check("refunded in full -> canceled, fulfillment canceled, stock released", [await orderStatus(whole), (await fulfillmentsOf(whole)).map((f) => f.status), await reservedAt(whole)], [
		"canceled",
		["canceled"],
		[],
	]);
	await releaseOrderFulfillments(toteOnly);
	check("released: the shopper can't cancel any more", await cancelable(toteOnly), false);
}

// ---- B. the processes (need the commerce + workflows services) -------------------------------------------

/** The fulfillment-process instances the order's released fulfillments started (fulfillment.released), by fulfillment id. */
async function fulfillmentRuns(copy: ProcessCopy, orderId: string): Promise<Map<string, string>> {
	const started = new Map<string, string>();
	await releasedFulfillments(orderId);
	for (const f of (await fulfillmentsOf(orderId)).filter((row) => row.released && row.status !== "canceled")) started.set(f.id, await instanceFor(copy, f.id));
	return started;
}

const stepsOf = async (instanceId: string) => (await db("bpmn_instance_step").where({ bpmn_instance_id: instanceId }).orderBy("created_at").select("name", "status")).map((s) => `${s.name}:${s.status}`);
const stepNames = async (instanceId: string) => (await stepsOf(instanceId)).map((s) => s.slice(0, s.lastIndexOf(":")));
const instance = (instanceId: string) => db("bpmn_instance").where({ id: instanceId }).first();

async function waitingAt(instanceId: string, stepName: string) {
	try {
		await waitFor(`"${stepName}" to wait`, async () => {
			const row = await instance(instanceId);
			if (row?.status === "Error") throw new Error(`instance ${instanceId} failed`);
			return (await stepsOf(instanceId)).includes(`${stepName}:Waiting`);
		});
	} catch (error) {
		throw new Error(`${(error as Error).message}; its steps: ${JSON.stringify(await stepsOf(instanceId))}`);
	}
}

async function finished(instanceId: string) {
	return waitFor(`instance ${instanceId} to finish`, async () => {
		const row = await instance(instanceId);
		return row && ["Completed", "Error"].includes(row.status) ? row : null;
	});
}

async function completeTask(instanceId: string, variables: Record<string, unknown>) {
	const task = await waitFor("the user task", () => db("bpmn_user_task_inbox").where({ bpmn_instance_id: instanceId }).first());
	await runScript(`await context.api.bpmn.completeTask(${JSON.stringify(task.bpmn_instance_step_id)}, ${JSON.stringify(variables)});`);
}

async function runProcesses() {
	const order = await publishCopy(COPIES.order.seed, COPIES.order.name, { stub: MAILING });
	const fulfillment = await publishCopy(COPIES.fulfillment.seed, COPIES.fulfillment.name, { stub: MAILING });

	// Storefront order, no buffer: captured -> released -> its one fulfillment shipped -> delivered.
	const shop = await storefrontOrder([
		[sample.variant.teeS, 1],
		[sample.variant.hoodieBlack, 1],
	]);
	const shopRun = await instanceFor(order, shop);
	const shopInstance = await db("bpmn_instance as i").join("meta_table as t", "t.id", "i.meta_table_id").where("i.id", shopRun).first("t.physical_id", "i.row_id", "i.free_key");
	check("subject: the order row, no own key", [shopInstance?.physical_id, shopInstance?.row_id, shopInstance?.free_key], ["order", shop, null]);
	await waitingAt(shopRun, "Cancel window");
	// Due timers are drained every minute; fire the window's timer now (what "Fire timer now" does for staff).
	const windowStep = await db("bpmn_instance_step").where({ bpmn_instance_id: shopRun, name: "Cancel window", status: "Waiting" }).first();
	check("cancel window: its timer fired early", (await post("/bpmn/timers/fire", { stepId: windowStep.id })).status, 200);
	await waitingAt(shopRun, "All shipped");
	check("storefront: capture, window over, released", (await stepNames(shopRun)).slice(1), [
		"Which channel?",
		"Capture payment",
		"Captured?",
		"Cancel window",
		"Window over",
		"Release fulfillments",
		"Cancel asked?",
		"All shipped",
	]);
	const [[shopFulfillment, shopFulRun]] = [...(await fulfillmentRuns(fulfillment, shop)).entries()];
	await waitingAt(shopFulRun, "Wait for the provider");
	await reportFulfillment(shopFulfillment, { kind: "shipped", carrier: "UPS", trackingNumber: "1Z1" });
	await waitingAt(shopFulRun, "Wait for delivery");
	const orderDone = await finished(shopRun);
	const shopFul = await instance(shopFulRun);
	check("shipped -> the shipped row in vars, straight to delivery; order.fulfilled ends the order process", [shopFul.context?.shipped?.tracking_number, (await stepNames(shopFulRun)).slice(-2), orderDone.status, (await stepsOf(shopRun)).at(-1)], [
		"1Z1",
		["Who manages the order?", "Wait for delivery"],
		"Completed",
		"Done:Completed",
	]);
	const shipment = await mailTo(EMAIL, `Order #${await displayIdOf(shop)} shipped`);
	check("...the shopper's shipment email (subscription through the parcel's order), with its tracking", shipment?.text.includes("Tracking number: 1Z1"), true);
	await reportFulfillment(shopFulfillment, { kind: "delivered" });
	const fulDone = await finished(shopFulRun);
	check("delivered -> fulfillment process Done", [fulDone.status, (await stepsOf(shopFulRun)).slice(-2)], ["Completed", ["Delivered:Completed", "Done:Completed"]]);

	// Marketplace order: released at once; East can't ship -> staff reroute to Main -> shipped, no mail.
	const market = await marketplaceOrder([{ sku: "TEE-S", quantity: 1 }]);
	const marketRun = await instanceFor(order, market);
	await waitingAt(marketRun, "All shipped");
	check("marketplace: no mail, no capture, released at once", await stepNames(marketRun), ["Order placed", "Which channel?", "Release fulfillments", "Cancel asked?", "All shipped"]);
	const [[eastId, eastRun]] = [...(await fulfillmentRuns(fulfillment, market)).entries()];
	await waitingAt(eastRun, "Wait for the provider");
	await reportFulfillment(eastId, { kind: "failed", reason: "Shelf empty" });
	await waitingAt(eastRun, "Fulfillment failed");
	await completeTask(eastRun, { decision: "reroute", rerouteTo: sample.location.main });
	const eastDone = await finished(eastRun);
	check("can't ship -> task -> reroute -> Done (rerouted)", [eastDone.status, (await stepNames(eastRun)).slice(-4)], [
		"Completed",
		["Retry or reroute?", "Reroute", "Rerouted?", "Done (rerouted)"],
	]);
	const mainId = eastDone.context?.reroute?.to;
	const mainRun = await instanceFor(fulfillment, mainId);
	await waitingAt(mainRun, "Wait for the provider");
	await reportFulfillment(mainId, { kind: "shipped" });
	await waitingAt(mainRun, "Wait for delivery");
	check("rerouted one shipped -> the channel is told; waits for delivery; order process Done", [
		(await stepNames(mainRun)).slice(-3), (await finished(marketRun)).status,
	], [["Who manages the order?", "Confirm shipment to the channel", "Wait for delivery"], "Completed"]);
	check("...a marketplace order has no customer: no shopper email", await sentFor([market, eastId, mainId]), []);

	await downCopy(order);
	await downCopy(fulfillment);
}

// ---- cleanup ---------------------------------------------------------------------------------------------

async function cleanup() {
	await removeProcess(COPIES.order.slug);
	await removeProcess(COPIES.fulfillment.slug);
	const orders = [
		...(await db("commerce.order").whereIn("cart_id", createdCarts).pluck("id")),
		...(await db("commerce.order").where({ sales_channel_id: sample.channel.test }).whereLike("external_id", `${PREFIX}-%`).pluck("id")),
	];
	const fulfillments = await db("commerce.fulfillment").whereIn("order_id", orders).pluck("id");
	// Facts kept for a wait that never came (e.g. the lib part's fulfillments have no process).
	await db("bpmn_message")
		.whereRaw(
			`business_key in (select public.bpmn_subject_key(public.meta_table_id_of('commerce.order'), id) from unnest(?::uuid[]) id
			                  union all select public.bpmn_subject_key(public.meta_table_id_of('commerce.fulfillment'), id) from unnest(?::uuid[]) id)`,
			[orders, fulfillments],
		)
		.del();
	await db("commerce.payment").whereIn("order_id", orders).delete();
	await db("commerce.payment_collection").whereIn("cart_id", createdCarts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", createdCarts).delete();
	await db("commerce.customer").where({ email: EMAIL }).delete();
	for (const level of stockBefore) await db("commerce.inventory_level").where({ id: level.id }).update({ stocked_quantity: level.stocked_quantity });
}

(async () => {
	await loadSample();
	stockBefore = await db("commerce.inventory_level").select("id", "stocked_quantity");
	await removeProcess(COPIES.order.slug);
	await removeProcess(COPIES.fulfillment.slug);
	try {
		await withoutSeededProcesses(() =>
			withSampleStock(async () => {
				await runLib();
				if (API && TOKEN) await runProcesses();
				else console.log("SKIP  processes (VITE_WORKFLOWS_API_URL / WORKFLOWS_API_TOKEN not set)");
			}),
		);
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
