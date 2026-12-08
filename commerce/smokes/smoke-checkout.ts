/* eslint-disable @typescript-eslint/no-non-null-assertion */
// One-off smoke test for checkout (SQL: commerce/schema/85-checkout), run against the real local database.
// Needs the sample data:  pnpm tsx ../platform/tools/supabase/apps/install.mjs commerce --target local --demo
//   pnpm tsx --env-file=.env commerce/smokes/smoke-checkout.ts
// Everything it creates (carts, orders, reservations, a temporary promotion + campaign) is
// removed at the end, and the counters and flags it moves are restored.
import { db, RowRuleError } from "@commerce/dev";
import type { StoreCart } from "@commerce/lib";
import {
	addLineItem,
	addPromotionCode,
	attachPaymentSessionData,
	checkoutOptions,
	completeCart,
	createCart,
	getOrder,
	initPaymentSession,
	setShippingMethod,
	updateCart,
	updateLineItem,
	type PaymentAuthorization,
} from "./support/shop";
import { withoutSeededProcesses } from "./support/processes";
import { loadSample, sample, withSampleStock } from "./support/sample";

let failed = 0;
const createdCarts: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
	const a = JSON.stringify(actual);
	const e = JSON.stringify(expected);
	const ok = a === e;
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${e}\n      got      ${a}`}`);
}

/** "409 Add your email address", or "resolved". */
async function outcome(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
		return "resolved";
	} catch (error) {
		return error instanceof RowRuleError ? `${error.status} ${error.message}` : String(error);
	}
}

const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };

async function newCart(countryCode = "us") {
	const { cartId, cart } = await createCart({ countryCode });
	createdCarts.push(cart.id);
	return cartId;
}

/** A US cart with everything checkout needs except the payment session. */
async function readyCart(lines: [string, number][]) {
	const token = await newCart();
	for (const [variantId, quantity] of lines) await addLineItem(token, { variantId, quantity });
	await updateCart(token, { email: "ada@example.com", shippingAddress: ADDRESS });
	await setShippingMethod(token, { optionId: sample.shippingOption.usStd });
	return token;
}

/** cart_complete must have placed the order (the test provider, or an authorization passed in). */
async function placed(token: string, authorization?: PaymentAuthorization) {
	const result = await completeCart(token, authorization);
	if (!("order" in result)) throw new Error(`expected an order, got paymentRequired for ${result.paymentRequired.providerId}`);
	return result;
}

const reservations = (orderId: string) =>
	db("commerce.reservation as r")
		.join("commerce.inventory_level as l", "l.id", "r.inventory_level_id")
		.join("commerce.order_line_item as li", "li.id", "r.order_line_item_id")
		.where("li.order_id", orderId)
		.orderBy("l.inventory_item_id")
		.select("l.inventory_item_id", "r.quantity")
		.then((rows) => rows.sort((a, b) => a.inventory_item_id.localeCompare(b.inventory_item_id)));

// Summed over every stock location: which one an order ships from is the allocation's business (smoke-fulfillment).
const available = (itemId: string) =>
	db("commerce.v_inventory_level").where("inventory_item_id", itemId).sum({ n: "available_quantity" }).first().then((l) => Number(l?.n));

async function run() {
	await loadSample();
	// ---- readiness, one requirement at a time -----------------------------------------------------
	const token = await newCart();
	await addLineItem(token, { variantId: sample.variant.teeM, quantity: 2 });
	await addLineItem(token, { variantId: sample.variant.tote, quantity: 1 });

	const options = await checkoutOptions(token);
	check("checkout options: US shipping options + the sample providers", {
		shipping: options.shippingOptions.map((o) => [o.id, o.amount]),
		providers: options.paymentProviders,
	}, {
		shipping: [[sample.shippingOption.usStd, "5.00"], [sample.shippingOption.usExp, "15.00"]],
		providers: [{ id: sample.provider.system, code: "system", name: "Test payment (no charge)" }, { id: sample.provider.stripe, code: "stripe", name: "Card" }],
	});

	check("complete without email -> 409", await outcome(completeCart(token)), "409 Add your email address");
	await updateCart(token, { email: "ada@example.com" });
	check("complete without address -> 409", await outcome(completeCart(token)), "409 Add a complete shipping address");
	await updateCart(token, { shippingAddress: { countryCode: "us", city: "Nowhere" } });
	check("incomplete address -> 409", await outcome(completeCart(token)), "409 Add a complete shipping address");
	await updateCart(token, { shippingAddress: ADDRESS });
	check("complete without shipping -> 409", await outcome(completeCart(token)), "409 Choose a shipping method");
	await setShippingMethod(token, { optionId: sample.shippingOption.usStd });
	check("complete without payment -> 409", await outcome(completeCart(token)), "409 Choose how to pay");
	check("unknown provider -> 400", await outcome(initPaymentSession(token, { providerId: "00000000-0000-4000-8000-000000000000" })), "400 Unknown payment provider");
	check("provider id that is no id -> 400", await outcome(initPaymentSession(token, { providerId: "nope" })), "400 providerId must be an id");

	let cart: StoreCart = await initPaymentSession(token, { providerId: sample.provider.system });
	const session = cart.paymentSession!;
	check("test provider authorizes for the current total", { providerId: session.providerId, status: session.status, amount: session.amount }, {
		providerId: sample.provider.system, status: "authorized", amount: cart.totals.total,
	});

	await updateLineItem(token, cart.items[0].id, { quantity: 3 });
	check("cart changed after authorizing -> 409, nothing placed", await outcome(completeCart(token)), "409 Your cart total changed. Please confirm your payment again");
	await addPromotionCode(token, { code: "SAVE10" });
	cart = await initPaymentSession(token, { providerId: sample.provider.system });
	check("choosing again replaces the session (one live session)", await db("commerce.payment_session as s")
		.join("commerce.payment_collection as pc", "pc.id", "s.collection_id")
		.where("pc.cart_id", cart.id)
		.select("s.status")
		.orderBy("s.created_at")
		.then((rows) => rows.map((r) => r.status)), ["canceled", "authorized"]);

	// ---- place the order ----------------------------------------------------------------------------
	const save10Before = (await db("commerce.promotion").where("id", sample.promotion.save10).first()).used as number;
	const teeBefore = await available(sample.item.teeM);
	const { order } = await placed(token);
	check("order: snapshot of the cart, same totals", {
		status: order.status, email: order.email, codes: order.promotionCodes, count: order.itemCount,
		items: order.items.map((i) => [i.productTitle, i.variantTitle, i.quantity, i.unitPrice]),
		shipping: order.shippingMethods.map((m) => m.name), totals: order.totals, address: order.shippingAddress?.city,
	}, {
		status: "pending", email: "ada@example.com", codes: ["FREESHIP", "SAVE10"], count: 4,
		items: [["Classic Tee", "M", 3, cart.items[0].unitPrice], ["Canvas Tote Bag", "One size", 1, cart.items[1].unitPrice]],
		shipping: ["Standard"], totals: cart.totals, address: "San Francisco",
	});
	check("displayId is a number", typeof order.displayId, "number");
	check("stock reserved per line", await reservations(order.id), [
		...[
			{ inventory_item_id: sample.item.teeM, quantity: 3 },
			{ inventory_item_id: sample.item.tote, quantity: 1 },
		].sort((a, b) => a.inventory_item_id.localeCompare(b.inventory_item_id)),
	]);
	check("available tee M went down by 3", await available(sample.item.teeM), teeBefore - 3);
	check("SAVE10 counted once", (await db("commerce.promotion").where("id", sample.promotion.save10).first()).used, save10Before + 1);
	check("cart completed, collection attached", {
		completed: !!(await db("commerce.cart").where("id", cart.id).first()).completed_at,
		collection: (await db("commerce.payment_collection").where("cart_id", cart.id).first()).order_id,
	}, { completed: true, collection: order.id });

	const again = await placed(token);
	check("completing again returns the same order, counts nothing twice", {
		id: again.order.id, used: (await db("commerce.promotion").where("id", sample.promotion.save10).first()).used,
		reservations: (await reservations(order.id)).length,
	}, { id: order.id, used: save10Before + 1, reservations: 2 });
	check("a completed cart can't change -> 409", await outcome(addLineItem(token, { variantId: sample.variant.tote })), "409 Cart is already completed");
	check("getOrder by id", (await getOrder(order.id)).id, order.id);
	check("getOrder unknown -> 404", await outcome(getOrder("00000000-0000-4000-8000-000000000000")), "404 Order not found");
	check("getOrder with an id that is no id -> 404", await outcome(getOrder("nope")), "404 Not found");

	// ---- a provider's authorization (Stripe), SQL side: Node's calls to Stripe are not exercised here --------
	const paying = await readyCart([[sample.variant.tote, 1]]);
	const payingCart = await initPaymentSession(paying, { providerId: sample.provider.stripe });
	const pending = await completeCart(paying);
	const request = "paymentRequired" in pending ? pending.paymentRequired : null;
	check("a pending provider session -> paymentRequired, nothing placed", request && {
		providerId: request.providerId, status: request.status, amountMinor: request.amountMinor, currencyCode: request.currencyCode, email: request.email,
	}, { providerId: sample.provider.stripe, status: "pending", amountMinor: Math.round(Number(payingCart.totals.total) * 100), currencyCode: "usd", email: "ada@example.com" });
	const auth = (over: Partial<PaymentAuthorization> = {}): PaymentAuthorization => ({
		paymentSessionId: request!.paymentSessionId, reference: "pi_smoke_1", amountMinor: request!.amountMinor, currencyCode: "usd", data: { paymentIntentId: "pi_smoke_1" }, ...over,
	});
	const sessionRow = () => db("commerce.payment_session").where("id", request!.paymentSessionId).first();

	await attachPaymentSessionData(paying, request!.paymentSessionId, { checkoutSessionId: "cs_smoke" });
	const reread = await completeCart(paying);
	check("attached provider state comes back with paymentRequired", "paymentRequired" in reread && reread.paymentRequired.data, { checkoutSessionId: "cs_smoke" });
	check("authorization for another amount -> 409", await outcome(completeCart(paying, auth({ amountMinor: request!.amountMinor + 1 }))), "409 The authorized amount does not match your cart total. Please pay again");
	check("authorization in another currency -> 409", await outcome(completeCart(paying, auth({ currencyCode: "eur" }))), "409 The authorized amount does not match your cart total. Please pay again");
	check("authorization for an unknown session -> 409", await outcome(completeCart(paying, auth({ paymentSessionId: "00000000-0000-4000-8000-000000000000" }))), "409 This payment no longer matches your cart. Please pay again");
	check("refused authorizations left the session pending", (await sessionRow()).status, "pending");

	const paid = await placed(paying, auth());
	const authorized = await sessionRow();
	check("a matching authorization places the order and is recorded on the session", {
		used: paid.authorizationUsed, status: authorized.status,
		// jsonb doesn't keep key order: compare field by field.
		data: [authorized.data.checkoutSessionId, authorized.data.paymentIntentId, authorized.data.reference], authorizedAt: !!authorized.authorized_at,
	}, { used: true, status: "authorized", data: ["cs_smoke", "pi_smoke_1", "pi_smoke_1"], authorizedAt: true });
	const repeat = await placed(paying, auth());
	check("the same authorization again (shopper reloads the return page) -> same order, used", [repeat.order.id, repeat.authorizationUsed], [paid.order.id, true]);
	const paidTwice = await placed(paying, auth({ reference: "pi_smoke_2" }));
	check("another authorization for a placed cart (paid twice) -> same order, not used (Node voids it)", [paidTwice.order.id, paidTwice.authorizationUsed], [paid.order.id, false]);

	const switching = await readyCart([[sample.variant.tote, 1]]);
	await initPaymentSession(switching, { providerId: sample.provider.stripe });
	const old = await completeCart(switching);
	await initPaymentSession(switching, { providerId: sample.provider.stripe });
	check("authorization for a session the shopper replaced -> 409", await outcome(completeCart(switching, {
		paymentSessionId: "paymentRequired" in old ? old.paymentRequired.paymentSessionId : "", reference: "pi_smoke_3",
		amountMinor: "paymentRequired" in old ? old.paymentRequired.amountMinor : 0, currencyCode: "usd", data: {},
	})), "409 This payment no longer matches your cart. Please pay again");

	// ---- stock ----------------------------------------------------------------------------------------
	const stock = await newCart();
	check("add more than available -> 409", await outcome(addLineItem(stock, { variantId: sample.variant.hoodieGrey, quantity: 3 })), "409 Only 2 left in stock");
	check("add an out-of-stock variant -> 409", await outcome(addLineItem(stock, { variantId: sample.variant.teeL })), "409 This item is out of stock");

	const first = await readyCart([[sample.variant.hoodieGrey, 2]]);
	const second = await readyCart([[sample.variant.hoodieGrey, 2]]);
	await initPaymentSession(first, { providerId: sample.provider.system });
	await initPaymentSession(second, { providerId: sample.provider.system });
	check("first order takes the last 2 greys", await outcome(completeCart(first)), "resolved");
	check("second order for them -> 409, rolled back", await outcome(completeCart(second)), "409 Some items in your cart are no longer in stock");
	check("the losing cart stays open and has no order", {
		open: (await db("commerce.cart").where("id", createdCarts.at(-1)).first()).completed_at,
		orders: (await db("commerce.order").where("cart_id", createdCarts.at(-1)).count("* as n"))[0].n,
	}, { open: null, orders: "0" });

	await db("commerce.product_variant").where("id", sample.variant.hoodieGrey).update({ allow_backorder: true });
	try {
		check("backorders: the losing cart completes anyway", await outcome(completeCart(second)), "resolved");
		check("available grey goes below zero", await available(sample.item.hoodieGrey), -2);
	} finally {
		await db("commerce.product_variant").where("id", sample.variant.hoodieGrey).update({ allow_backorder: false });
	}

	// ---- two orders racing for a promotion's last redemption -----------------------------------------
	const [campaign] = await db("commerce.campaign").insert({ name: "Smoke race", identifier: "smoke-race" }).returning("id");
	const [budget] = await db("commerce.campaign_budget").insert({ campaign_id: campaign.id, type: "usage", limit: 5 }).returning("id");
	const [promotion] = await db("commerce.promotion").insert({ code: "SMOKERACE", status: "active", limit: 1, campaign_id: campaign.id }).returning("id");
	await db("commerce.promotion_application_method").insert({ promotion_id: promotion.id, type: "percentage", value: 10, target: "items", allocation: "across" });
	const racers = [await readyCart([[sample.variant.tote, 1]]), await readyCart([[sample.variant.tote, 1]])];
	for (const racer of racers) {
		await addPromotionCode(racer, { code: "SMOKERACE" });
		await initPaymentSession(racer, { providerId: sample.provider.system });
	}
	const results = await Promise.all(racers.map((racer) => outcome(completeCart(racer))));
	check("exactly one racer wins; the other gets a 409", [results.filter((r) => r === "resolved").length, results.filter((r) => r.startsWith("409 ")).length], [1, 1]);
	check("the limit held and the budget counted one use", {
		used: (await db("commerce.promotion").where("id", promotion.id).first()).used,
		budget: Number((await db("commerce.campaign_budget").where("id", budget.id).first()).used),
	}, { used: 1, budget: 1 });
	console.log(`      (the loser saw: ${results.find((r) => r !== "resolved")})`);

	// Restore SAVE10's counter (orders are deleted below).
	await db("commerce.promotion").where("id", sample.promotion.save10).update({ used: save10Before });
}

async function cleanup() {
	const orders = await db("commerce.order").whereIn("cart_id", createdCarts).pluck("id");
	await db("commerce.payment_collection").whereIn("cart_id", createdCarts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", createdCarts).delete();
	const race = db("commerce.promotion").where("code", "SMOKERACE").select("id");
	const raceCampaign = db("commerce.campaign").where("identifier", "smoke-race").select("id");
	await db("commerce.promotion_application_method").whereIn("promotion_id", race).delete();
	await db("commerce.promotion").where("code", "SMOKERACE").delete();
	await db("commerce.campaign_budget").whereIn("campaign_id", raceCampaign).delete();
	await db("commerce.campaign").where("identifier", "smoke-race").delete();
}

withoutSeededProcesses(() => withSampleStock(run))
	.catch((error) => {
		failed++;
		console.error(error);
	})
	.finally(async () => {
		await cleanup();
		await db.destroy();
		console.log(failed ? `\n${failed} FAILED` : "\nall passed");
		process.exit(failed ? 1 : 0);
	});
