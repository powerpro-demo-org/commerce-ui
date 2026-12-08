import { addressApi } from "../lib/address/address-api.server";
import { requireMarket } from "../lib/require-market";
import { readSessionToken } from "../lib/session/session-cookie.server";
import type { Route } from "./+types/address-lookup";

/**
 * Street-line autocomplete for the address forms (lib/address/use-address-lookup.ts): a resource route,
 * no page. ?input&country&session -> { suggestions }; ?placeId&session -> { address }. Answers in the market's language.
 * `session` is Google's autocomplete session (one per address typed), not the shopper's: theirs is the cookie -- the
 * lookups are the door's actions for a session (every form that has one is on a page that started it: checkout, the
 * address book). No session: no suggestions; the shopper just types.
 */
export async function loader({ params, request }: Route.LoaderArgs) {
	const market = requireMarket(params.market);
	const query = new URL(request.url).searchParams;
	const sessionToken = query.get("session") ?? "";
	const placeId = query.get("placeId");
	if (!sessionToken) return Response.json({ error: "session is required" }, { status: 400 });
	const token = await readSessionToken(request);
	if (placeId) return Response.json({ address: token ? await addressApi.place(token, { placeId, languageCode: market.lang, sessionToken }) : null });
	if (!token) return Response.json({ suggestions: [] });
	const suggestions = await addressApi.suggestions(token, { text: query.get("input") ?? "", countryCode: query.get("country") || market.country, languageCode: market.lang, sessionToken });
	return Response.json({ suggestions });
}
