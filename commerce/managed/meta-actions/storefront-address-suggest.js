// commerce.storefront_address_suggest (A5.5, the storefront's street-line autocomplete; args {text, countryCode,
// languageCode, sessionToken}): Places Autocomplete (google_maps) within one country, street-level only. Answers
// StoreAddressSuggestion[] {placeId, mainText, secondaryText}. A nice-to-have: under 3 characters, without a google_maps
// connection, or when Google fails, it answers [] and the shopper just types. `sessionToken` (one per address typed)
// groups the keystrokes with the address_place call that ends them -- what Google bills.
const { api, args } = context;
const text = typeof args.text === "string" ? args.text.trim() : "";
if (text.length < 3 || text.length > 200 || typeof args.countryCode !== "string" || typeof args.sessionToken !== "string") return [];
try {
	const answer = await api.connections.google_maps.autocomplete({
		input: text,
		sessionToken: args.sessionToken,
		includedRegionCodes: [args.countryCode.toLowerCase()],
		includedPrimaryTypes: ["street_address", "premise", "subpremise", "route"],
		languageCode: typeof args.languageCode === "string" ? args.languageCode : undefined,
	});
	return (answer.suggestions ?? []).flatMap(({ placePrediction: prediction }) =>
		prediction?.placeId && prediction.structuredFormat?.mainText?.text
			? [{ placeId: prediction.placeId, mainText: prediction.structuredFormat.mainText.text, secondaryText: prediction.structuredFormat.secondaryText?.text ?? null }]
			: [],
	);
} catch (error) {
	api.log("warn", `address suggestions skipped: ${error.message}`);
	return [];
}
