import { data } from "react-router";
import type { StoreCart } from "@commerce/lib";
import type { StorefrontMarket } from "@commerce/storefront-ui";
import { withSession } from "../session/session.server";
import { cartApi, type CartResult } from "./cart-api.server";

/*
 * Every cart change posts here (the /:market/cart route's action) with an `intent`. The answer is
 * always { cart, error } so the fetchers read one shape; the loaders revalidate after it. The cart is the shopper's
 * session's: the first add starts the session (its cookie set here) and the cart.
 */

export type CartActionData = { cart: StoreCart | null; error: string | null };

function text(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === "string" ? value.trim() : "";
}

function integer(form: FormData, name: string): number {
	const n = Number(text(form, name));
	return Number.isInteger(n) ? n : Number.NaN;
}

/** Adds to the session's cart, starting one for the market's country when it has none (or it was placed meanwhile). */
async function add(token: string, market: StorefrontMarket, form: FormData): Promise<CartResult> {
	const variantId = text(form, "variantId");
	const quantity = integer(form, "quantity");
	const result = await cartApi.addLineItem(token, variantId, quantity);
	// "Cart not found": no open cart -- none yet, or completed by the payment webhook. Start one.
	if (result.ok || result.status !== 404 || !/cart/i.test(result.message)) return result;
	const created = await cartApi.create(token, market.country);
	return created.ok ? cartApi.addLineItem(token, variantId, quantity) : created;
}

const intents: Record<string, (token: string, market: StorefrontMarket, form: FormData) => Promise<CartResult>> = {
	add,
	quantity: (token, _market, form) => cartApi.updateLineItem(token, text(form, "lineId"), integer(form, "quantity")),
	"promo-add": (token, _market, form) => cartApi.addPromotion(token, text(form, "code")),
	"promo-remove": (token, _market, form) => cartApi.removePromotion(token, text(form, "code")),
};

export async function cartAction(request: Request, market: StorefrontMarket) {
	const form = await request.formData();
	const handler = intents[text(form, "intent")];
	if (!handler) return data<CartActionData>({ cart: null, error: "Unknown cart action." }, { status: 400 });

	const { result, setCookie } = await withSession(request, (token) => handler(token, market, form));
	const headers = setCookie ? { "Set-Cookie": setCookie } : undefined;
	return result.ok
		? data<CartActionData>({ cart: result.value, error: null }, { headers })
		: data<CartActionData>({ cart: null, error: result.message }, { status: result.status, headers });
}
