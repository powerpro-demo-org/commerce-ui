// commerce.google_address (called by the storefront's address actions; no role is granted it; args {postalAddress,
// subpremise, countryCode}): Google's google.type.PostalAddress in the storefront's address shape (StorePlaceAddress:
// address1, address2, city, postalCode, provinceCode, countryCode). `subpremise` is the unit Google recognised
// ("Apt 2B"), which it folds into the street line: it goes back on the second line. The country stays the one asked
// about; a subdivision that isn't a code ("Bayern", not "BY") is left out -- only codes drive provincial tax.
const { postalAddress: postal, subpremise, countryCode } = context.args;
const clean = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);
const [first = "", ...rest] = postal.addressLines ?? [];
let address1 = first;
let address2 = clean(rest.join(", "));
if (subpremise && !address2 && first.includes(subpremise)) {
	address1 = first
		.replace(subpremise, "")
		.replace(/[\s,#]+$/, "")
		.replace(/\s{2,}/g, " ");
	address2 = subpremise;
}
const area = clean(postal.administrativeArea);
return {
	address1: clean(address1),
	address2,
	city: clean(postal.locality),
	postalCode: clean(postal.postalCode),
	provinceCode: area && /^[A-Za-z0-9]{1,3}$/.test(area) ? area.toLowerCase() : null,
	countryCode,
};
