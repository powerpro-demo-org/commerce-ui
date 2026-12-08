// commerce.storefront_address_place (A5.5: the shopper picked a suggestion; args {placeId, languageCode, sessionToken}):
// the place's address (Place Details, google_maps; ends the autocomplete session) as StorePlaceAddress
// (commerce.google_address), or null when it has none, there is no google_maps connection or Google failed -- the form
// stays as typed.
const { api, args } = context;
if (typeof args.placeId !== "string" || !args.placeId || args.placeId.length > 500) return null;
try {
	const place = await api.connections.google_maps.placeDetails({
		placeId: args.placeId,
		sessionToken: typeof args.sessionToken === "string" ? args.sessionToken : undefined,
		languageCode: typeof args.languageCode === "string" ? args.languageCode : undefined,
	});
	if (!place.postalAddress?.regionCode) return null;
	const subpremise = place.addressComponents?.find((component) => component.types?.includes("subpremise"))?.longText ?? null;
	return api.actions.call("commerce.google_address", { postalAddress: place.postalAddress, subpremise, countryCode: place.postalAddress.regionCode.toLowerCase() });
} catch (error) {
	api.log("warn", `address lookup skipped: ${error.message}`);
	return null;
}
