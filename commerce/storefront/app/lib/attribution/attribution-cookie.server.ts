import { createCookie } from "react-router";
import type { StoreAttributionInput } from "@commerce/lib";

/*
 * Where the shopper came from, for sales-by-source reports: the last non-direct visit within 30 days (GA's default).
 * A page request tagged with utm_* or arriving from another site replaces it; a direct visit (or a click inside the
 * shop) leaves it alone. Checkout pages never do: the shopper comes back to them from the payment provider (Stripe
 * Checkout), which is a hop of the purchase, not a source -- nor is any payment provider's host elsewhere. Checkout
 * puts it on the cart, which hands it to the order. Commerce derives the source from a bare referrer
 * (l.facebook.com -> facebook), so only the raw values travel; it also cuts and drops what doesn't fit.
 */

const MAX_AGE = 60 * 60 * 24 * 30;
const UTM = { source: "utm_source", medium: "utm_medium", campaign: "utm_campaign", content: "utm_content", term: "utm_term" } as const;
/** Hosts that send shoppers back mid-purchase (payment providers): never a traffic source. */
const NOT_A_SOURCE = /(^|\.)(stripe\.com|paypal\.com)$/;
const isCheckoutPage = (pathname: string) => /\/checkout(\/|$)/.test(pathname);

const attributionCookie = createCookie("attribution", {
	httpOnly: true,
	sameSite: "lax",
	secure: process.env.NODE_ENV === "production",
	path: "/",
	maxAge: MAX_AGE,
});

/** The visit's own attribution: its utm_* tags, or the outside page that linked here. null for a direct visit. */
function visitAttribution(request: Request): StoreAttributionInput | null {
	const url = new URL(request.url);
	if (isCheckoutPage(url.pathname)) return null;
	const tags = Object.fromEntries(
		Object.entries(UTM).flatMap(([key, param]) => {
			const value = url.searchParams.get(param)?.trim();
			return value ? [[key, value.slice(0, 200)]] : [];
		}),
	);
	const outsideReferrer = outsideReferrerOf(request.headers.get("Referer"), url.host);
	if (!tags.source && !outsideReferrer) return null;
	return { ...tags, referrer: outsideReferrer, landingPath: url.pathname, touchedAt: new Date().toISOString() };
}

/** The referring page when it is another site and not a payment provider, else null. */
function outsideReferrerOf(referrer: string | null, ownHost: string): string | null {
	if (!referrer || !URL.canParse(referrer)) return null;
	const { host, hostname } = new URL(referrer);
	if (host === ownHost || NOT_A_SOURCE.test(hostname)) return null;
	return referrer.slice(0, 2000);
}

/** The Set-Cookie for a page request that carries a source, else null (the cookie stays as it is). */
export async function attributionCookieFor(request: Request): Promise<string | null> {
	const visit = visitAttribution(request);
	return visit ? attributionCookie.serialize(visit) : null;
}

/** The shopper's remembered attribution, or null (direct, or more than 30 days ago). */
export async function readAttribution(request: Request): Promise<StoreAttributionInput | null> {
	const value: unknown = await attributionCookie.parse(request.headers.get("Cookie"));
	return value && typeof value === "object" && !Array.isArray(value) ? (value as StoreAttributionInput) : null;
}
