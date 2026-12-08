// commerce.storefront_address_check (A5.5: before an address is saved; args {address: StoreAddress}): what the shopper
// has to settle first, from Google's Address Validation (google_maps) -- answers {review: StoreAddressReview | null},
// null = save it as entered. Never in the shopper's way: no street line, no google_maps connection, or Google failing
// answers null too.
//   FIX -> unverified (not found) | CONFIRM_ADD_SUBPREMISES without a unit -> unverified (missing unit) |
//   ACCEPT or CONFIRM with an address that really differs -> a suggestion (ACCEPT can carry a corrected street:
//   "Lighthus" -> "Lighthouse"). Differences of case, spacing, punctuation or a ZIP+4 suffix don't count.
const { api, args } = context;
const entered = args.address;
if (!entered || typeof entered !== "object" || typeof entered.countryCode !== "string" || !entered.countryCode) {
	throw Object.assign(new Error("address with a countryCode is required"), { name: "RowRuleError", code: "CM400" });
}
if (!entered.address1) return { review: null };
let validation;
try {
	validation = await api.connections.google_maps.validateAddress({
		address: {
			regionCode: entered.countryCode.toUpperCase(),
			addressLines: [entered.address1, entered.address2].filter(Boolean),
			locality: entered.city ?? undefined,
			postalCode: entered.postalCode ?? undefined,
			administrativeArea: entered.provinceCode?.toUpperCase() ?? undefined,
		},
		enableUspsCass: ["us", "pr"].includes(entered.countryCode.toLowerCase()),
	});
} catch (error) {
	api.log("warn", `address check skipped: ${error.message}`);
	return { review: null };
}
const action = validation.verdict?.possibleNextAction;
if (action === "FIX") return { review: { kind: "unverified", entered, issue: "not-found" } };
if (action === "CONFIRM_ADD_SUBPREMISES" && !entered.address2) return { review: { kind: "unverified", entered, issue: "missing-unit" } };
if ((action !== "ACCEPT" && action !== "CONFIRM") || !validation.address?.postalAddress) return { review: null };

const subpremise = validation.address.addressComponents?.find((component) => component.componentType === "subpremise")?.componentName?.text ?? null;
const place = await api.actions.call("commerce.google_address", { postalAddress: validation.address.postalAddress, subpremise, countryCode: entered.countryCode });
// Google's parts; a second line or province Google had nothing for stays as typed.
const suggested = { ...entered, ...place, address2: place.address2 ?? entered.address2 ?? null, provinceCode: place.provinceCode ?? entered.provinceCode ?? null };
const loose = (value) => (value ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const samePostalCode = (a, b) => loose(a).startsWith(loose(b)) || loose(b).startsWith(loose(a));
const differs = ["address1", "address2", "city", "provinceCode"].some((part) => loose(entered[part]) !== loose(suggested[part])) || !samePostalCode(entered.postalCode, suggested.postalCode);
return { review: differs ? { kind: "suggestion", entered, suggested } : null };
