/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test for the storefront on the platform's public door (A5.5): what commerce/storefront does, over HTTP, with no
// secret -- the catalog as anyone, a guest's cart and checkout on a realm session, signing in (a code from Mailpit), the
// account's orders, profile and address book (commerce's forms under RLS), a cancel request, Stripe's Checkout page
// (and a new one when the email changes), address suggestions and checks (Google).
// Needs nitric running (the data and workflows services), Mailpit, the sample data and the org's `stripe` connection:
//   pnpm tsx --env-file=.env commerce/smokes/smoke-storefront-door.ts
// Everything it creates (carts, orders, the two shoppers and their sessions) is removed at the end.
import { stripeAccount } from "@commerce/dev";
import { db } from "@commerce/dev";
import { ACTION, FORM, QUERY, action, door, form, query, signIn, startSession } from "./support/door";
import { withoutSeededProcesses } from "./support/processes";
import { loadSample, sample } from "./support/sample";

let failed = 0;
const PREFIX = `door-${Date.now().toString(36)}`;
const EMAIL_A = `${PREFIX}-a@example.com`;
const EMAIL_B = `${PREFIX}-b@example.com`;
const URLS = { returnUrl: "http://localhost:4203/en-us/checkout/stripe", cancelUrl: "http://localhost:4203/en-us/checkout" };
const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };
const STORED = { first_name: "Ada", last_name: "Lovelace", address_1: "2 Pine St", city: "Oakland", postal_code: "94607", province_code: "ca", country_code: "us" };
const createdCarts: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

/** An action's data; a refusal fails the smoke. */
async function data(token: string, id: string, args: Record<string, unknown> = {}): Promise<any> {
	const answered = await action(token, id, args);
	if (answered.status !== 200) throw new Error(`action ${id}: ${answered.status} ${JSON.stringify(answered.body)}`);
	return answered.body.data;
}

/** A US cart on `token`'s session, ready to place with `providerId`. */
async function readyCart(token: string, email: string, providerId: string) {
	const cart = await data(token, ACTION.cartCreate, { countryCode: "us" });
	createdCarts.push(cart.id);
	await data(token, ACTION.cartAddLine, { variantId: sample.variant.tote, quantity: 1 });
	await data(token, ACTION.cartUpdate, { email, shippingAddress: ADDRESS });
	await data(token, ACTION.shippingMethod, { optionId: sample.shippingOption.usStd });
	await data(token, ACTION.paymentProvider, { providerId });
	return cart.id as string;
}

const sql = async (call: string) => (await db.raw(`select ${call} as v`)).rows[0].v;

async function run() {
	await loadSample();

	// ---- the catalog: anyone's, no session ---------------------------------------------------------------
	check("site: the same as commerce.store_site()", (await query(null, QUERY.site, "store_site")).value, await sql("commerce.store_site()"));
	check("regions: the same as commerce.store_regions()", (await query(null, QUERY.regions, "store_regions")).value, await sql("commerce.store_regions()"));
	const products = await query(null, QUERY.products, "store_products", { countryCode: "de", limit: 2, offset: 0 });
	check("products: a page for the country", products.value, await sql("commerce.store_products(null, 'de', 2, 0)"));
	const tee = await query(null, QUERY.product, "store_product", { handle: "classic-tee", regionId: sample.region.us });
	check("product by handle", tee.value?.product?.handle, "classic-tee");
	check("an unknown handle: the function's not-found", /not found/i.test((await query(null, QUERY.product, "store_product", { handle: "nope", countryCode: "us" })).error ?? ""), true);
	check("an anonymous caller can't use the cart", (await action(null, ACTION.cartGet)).status, 403);

	// ---- a guest: the cart is the session's ----------------------------------------------------------------
	const guest = await startSession();
	check("a new session has no cart", await data(guest, ACTION.cartGet), null);
	const guestCart = await readyCart(guest, EMAIL_A.toUpperCase(), sample.provider.system);
	check("the cart hangs on the session", (await db("commerce.cart").where({ id: guestCart }).first()).realm_session_id !== null, true);
	check("cart_get answers the session's cart", (await data(guest, ACTION.cartGet))?.id, guestCart);
	const other = await startSession();
	check("another session doesn't see it", await data(other, ACTION.cartGet), null);
	const options = await data(guest, ACTION.checkoutOptions);
	check("checkout options: shipping and providers", [options.shippingOptions.length > 0, options.paymentProviders.map((p: { code: string }) => p.code).sort()], [true, ["stripe", "system"]]);
	const placed = await data(guest, ACTION.checkoutStart, URLS);
	check("place order (test provider): an order id", typeof placed.orderId, "string");
	check("placing again answers the same order", (await data(guest, ACTION.checkoutStart, URLS)).orderId, placed.orderId);
	check("the session's cart is done", await data(guest, ACTION.cartGet), null);
	const guestOrder = await query(guest, QUERY.order, "customer_order", { orderId: placed.orderId });
	check("the guest sees the order they placed", guestOrder.value?.id, placed.orderId);
	check("another session doesn't", [(await query(other, QUERY.order, "customer_order", { orderId: placed.orderId })).value, /not found/i.test((await query(other, QUERY.order, "customer_order", { orderId: placed.orderId })).error ?? "")], [null, true]);
	check("checkout set the order's customer (by its email, any case)", (await db("commerce.customer").where({ id: (await db("commerce.order").where({ id: placed.orderId }).first()).customer_id }).first())?.email, EMAIL_A);
	check("a guest can't read an account's orders", (await query(guest, QUERY.myOrders, "customer_orders", { limit: 10, offset: 0 })).status, 403);

	// ---- signing in: the same session, its cart stays --------------------------------------------------------
	const shopper = await startSession();
	const signedInCart = await data(shopper, ACTION.cartCreate, { countryCode: "us" });
	createdCarts.push(signedInCart.id);
	const a = await signIn(shopper, EMAIL_A);
	check("signed in: a new token, the same cart", (await data(a, ACTION.cartGet))?.id, signedInCart.id);
	const me = (await query(a, QUERY.me, "customer_get")).value;
	check("me: the account checkout made, no address yet", [me?.email, me?.addresses], [EMAIL_A, []]);
	check("my orders: the guest order with my email", (await query(a, QUERY.myOrders, "customer_orders", { limit: 10, offset: 0 })).value?.orders.map((o: { id: string }) => o.id), [placed.orderId]);
	await readyCart(a, EMAIL_A, sample.provider.system);
	const second = await data(a, ACTION.checkoutStart, URLS);
	check("an order of the signed-in session is the account's", (await db("commerce.order").where({ id: second.orderId }).first()).customer_id, me.id);
	const page = (await query(a, QUERY.myOrders, "customer_orders", { limit: 1, offset: 0 })).value;
	check("my orders: newest first, paged", [page.orders.map((o: { id: string }) => o.id), page.hasMore], [[second.orderId], true]);
	const book = async (token: string) => ((await query(token, QUERY.me, "customer_get")).value?.addresses ?? []).map((x: any) => [x.isDefault, x.address.city]);
	check("the signed-in order's address was kept as the default", await book(a), [[true, "San Francisco"]]);

	// ---- profile and address book: commerce's forms, the account's rows only ----------------------------
	check("profile saved", (await form(a, { formId: FORM.profile.id, buttonId: FORM.profile.save, rowId: me.id, fields: { first_name: "Ada", last_name: null, phone: "+1 555 0100" } })).status, 200);
	check("...and read back", ((v) => [v.firstName, v.phone])((await query(a, QUERY.me, "customer_get")).value), ["Ada", "+1 555 0100"]);
	check("a profile field too long: refused", (await form(a, { formId: FORM.profile.id, buttonId: FORM.profile.save, rowId: me.id, fields: { first_name: "x".repeat(300) } })).status === 200, false);
	check("an address added", (await form(a, { formId: FORM.address.id, buttonId: FORM.address.save, fields: { address: STORED, is_default: false } })).status, 200);
	check("...not the default (there is one)", await book(a), [[true, "San Francisco"], [false, "Oakland"]]);
	const oakland = (await query(a, QUERY.me, "customer_get")).value.addresses[1].id;
	await form(a, { formId: FORM.address.id, buttonId: FORM.address.save, rowId: oakland, fields: { address: { ...STORED, address_2: "Unit 5" }, is_default: true } });
	check("edited and made the default: the old one steps down", await book(a), [[true, "Oakland"], [false, "San Francisco"]]);
	check("an incomplete address: refused", (await form(a, { formId: FORM.address.id, buttonId: FORM.address.save, fields: { address: { country_code: "us", city: "X" } } })).status === 200, false);

	const b = await signIn(await startSession(), EMAIL_B);
	createdCarts.push((await data(b, ACTION.cartCreate, { countryCode: "us" })).id); // the account row (signing in adds it)
	check("another account can't read my order", (await query(b, QUERY.order, "customer_order", { orderId: placed.orderId })).value, null);
	check("...nor see my orders", (await query(b, QUERY.myOrders, "customer_orders", { limit: 10, offset: 0 })).value?.orders, []);
	await form(b, { formId: FORM.address.id, buttonId: FORM.address.save, rowId: oakland, fields: { address: { ...STORED, city: "Hacked" } } });
	await form(b, { formId: FORM.address.id, buttonId: FORM.address.remove, rowId: oakland });
	check("...nor change or delete my address", await book(a), [[true, "Oakland"], [false, "San Francisco"]]);
	check("...nor ask to cancel my order", (await action(b, ACTION.orderCancel, { orderId: placed.orderId })).status, 404);
	await form(a, { formId: FORM.address.id, buttonId: FORM.address.remove, rowId: oakland });
	check("deleting the default promotes the other", await book(a), [[true, "San Francisco"]]);

	// ---- a cancel request: the order process decides -------------------------------------------------------
	const asked = await action(a, ACTION.orderCancel, { orderId: placed.orderId });
	check("cancel request: recorded on the order", [asked.status, !!asked.body?.data?.order?.cancelRequestedAt], [200, true]);

	// ---- Stripe: the shopper is sent to pay; the same page again; not paid -> no order ------------------
	const payer = await startSession();
	await readyCart(payer, EMAIL_B, sample.provider.stripe);
	const pay = await data(payer, ACTION.checkoutStart, URLS);
	check("Stripe: a Checkout page to go to", /^https:\/\/checkout\.stripe\.com\//.test(pay.redirectUrl ?? ""), true);
	check("asking again: the same open page", (await data(payer, ACTION.checkoutStart, URLS)).redirectUrl, pay.redirectUrl);
	const openSessionId = async () =>
		(await db("commerce.payment_session as s").join("commerce.payment_collection as c", "c.id", "s.collection_id").where("c.cart_id", createdCarts.at(-1)).where("s.status", "pending").first("s.data")).data?.checkoutSessionId;
	const firstPage = await openSessionId();
	await data(payer, ACTION.cartUpdate, { email: `${PREFIX}-b2@example.com` });
	const repriced = await data(payer, ACTION.checkoutStart, URLS);
	check("a changed email: a new page", [/^https:\/\/checkout\.stripe\.com\//.test(repriced.redirectUrl ?? ""), repriced.redirectUrl !== pay.redirectUrl], [true, true]);
	check("...and the old one expired at Stripe", (await (await stripeAccount()).client.checkout.sessions.retrieve(firstPage)).status, "expired");
	check("back without paying: no order", await data(payer, ACTION.checkoutReturn, { checkoutSessionId: await openSessionId() }), { orderId: null });

	// ---- addresses: Google (the google_maps connection) behind commerce's actions ---------------------------
	// The actions answer []/null when Google fails, so each check asks for a real answer, not just a 200.
	const sessionToken = crypto.randomUUID();
	const suggestions = await data(payer, ACTION.addressSuggest, { text: "1 Market St San Fr", countryCode: "us", languageCode: "en", sessionToken });
	check("address suggestions from Google", suggestions.length > 0 && suggestions.every((x: any) => x.placeId && x.mainText), true);
	const picked = await data(payer, ACTION.addressPlace, { placeId: suggestions[0]?.placeId, languageCode: "en", sessionToken });
	check("a picked suggestion: its address parts", [picked?.countryCode, !!picked?.address1, !!picked?.city], ["us", true, true]);
	// Google's verdict on a real building varies between calls (ACCEPT, or CONFIRM_ADD_SUBPREMISES: it has units), never "not found".
	const real = (await data(payer, ACTION.addressCheck, { address: ADDRESS })).review;
	check("a real address: found (nothing to review, or at most a unit to add)", real === null || real.issue === "missing-unit" || real.kind === "suggestion", true);
	const nowhere = await data(payer, ACTION.addressCheck, { address: { ...ADDRESS, address1: "98765 Qqzzx Vrrbl Rd", postalCode: "94105" } });
	check("a made-up street: for the shopper to review", !!nowhere.review?.kind, true);

	// ---- signing out ----------------------------------------------------------------------------------------
	check("sign out", (await door("session", a, undefined, "DELETE")).status, 200);
	check("the old token is gone", (await query(a, QUERY.me, "customer_get")).status, 401);
}

async function cleanup() {
	const customers = await db("commerce.customer").whereIn("email", [EMAIL_A, EMAIL_B]).pluck("id");
	const orders = await db("commerce.order").whereIn("cart_id", createdCarts).orWhereIn("customer_id", customers).pluck("id");
	const carts = [...createdCarts, ...(await db("commerce.order").whereIn("id", orders).pluck("cart_id"))];
	await db("commerce.payment_collection").whereIn("cart_id", carts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", carts).delete();
	await db("public.realm_session").whereIn("account_id", customers).delete();
	await db("commerce.customer").whereIn("id", customers).delete();
}

withoutSeededProcesses(run)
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
