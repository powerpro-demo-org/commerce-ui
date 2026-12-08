import { data, redirect } from "react-router";
import type { StoreAddress, StoreAddressReview } from "@commerce/lib";
import { marketHref, type StorefrontMarket } from "@commerce/storefront-ui";
import { reviewBeforeSave } from "../address/review-before-save.server";
import { clearSessionTokenCookie, readSessionToken, sessionTokenCookie } from "../session/session-cookie.server";
import { withSession } from "../session/session.server";
import { customerApi } from "./customer-api.server";
import { safeReturnTo } from "./return-to";

/*
 * Everything the account pages post (JSON, with an `intent`): signing in (send-code, verify), signing out,
 * saving the profile, the address book (address-save, address-delete). Signing in is the platform's: the shopper's
 * session (started here if they have none) becomes their account's, with a new token in the cookie -- their cart stays --
 * then ?returnTo (checkout) or the account. A typed address the check sends back answers { addressReview } instead of
 * saving (see lib/address).
 */

export type AccountActionData = { error: string | null; codeSentTo?: string; saved?: boolean; addressReview?: StoreAddressReview | null };

type Body = Record<string, unknown>;

const text = (body: Body, key: string) => (typeof body[key] === "string" ? (body[key] as string).trim() : "");

const failure = (message: string, status: number, extra: Partial<AccountActionData> = {}, headers?: HeadersInit) =>
	data<AccountActionData>({ error: message, ...extra }, { status, headers });

export async function accountAction(request: Request, market: StorefrontMarket) {
	const body = (await request.json().catch(() => ({}))) as Body;
	const intent = text(body, "intent");

	if (intent === "send-code") {
		const email = text(body, "email");
		const { result, setCookie } = await withSession(request, (token) => customerApi.sendCode(token, email));
		const headers = setCookie ? { "Set-Cookie": setCookie } : undefined;
		return result.ok ? data<AccountActionData>({ error: null, codeSentTo: email }, { headers }) : failure(result.message, result.status, {}, headers);
	}

	const token = await readSessionToken(request);

	if (intent === "verify") {
		const email = text(body, "email");
		// Stay on the code step: the shopper retries or asks for a new code.
		if (!token) return failure("Ask for a new code.", 401, { codeSentTo: email });
		const signedIn = await customerApi.signIn(token, email, text(body, "code"));
		if (!signedIn.ok) return failure(signedIn.message, signedIn.status, { codeSentTo: email });
		const returnTo = safeReturnTo(new URL(request.url).searchParams.get("returnTo"));
		return redirect(marketHref(market, returnTo), { headers: { "Set-Cookie": await sessionTokenCookie(signedIn.value.token) } });
	}

	if (intent === "sign-out") {
		if (token) await customerApi.signOut(token);
		return redirect(marketHref(market, "/account"), { headers: { "Set-Cookie": await clearSessionTokenCookie() } });
	}

	const customer = await customerApi.get(token);
	if (!token || !customer) return failure("Please sign in", 401);

	if (intent === "profile") {
		const saved = await customerApi.update(token, customer.id, { firstName: text(body, "firstName"), lastName: text(body, "lastName"), phone: text(body, "phone") });
		return saved.ok ? data<AccountActionData>({ error: null, saved: true }) : failure(saved.message, saved.status);
	}

	if (intent === "address-save" || intent === "address-delete") {
		const id = text(body, "id") || undefined;
		if (intent === "address-save") {
			const addressReview = await reviewBeforeSave(token, body.address as StoreAddress, body.confirmed === true);
			if (addressReview) return data<AccountActionData>({ error: null, addressReview });
		}
		const done =
			intent === "address-save"
				? await customerApi.saveAddress(token, { id, address: body.address as StoreAddress, isDefault: body.isDefault === true })
				: await customerApi.deleteAddress(token, id ?? "");
		return done.ok ? data<AccountActionData>({ error: null, saved: true }) : failure(done.message, done.status);
	}

	return failure("Unknown account action.", 400);
}
