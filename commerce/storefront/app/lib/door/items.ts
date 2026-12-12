/*
 * What the storefront uses on the org's public door: commerce's managed queries, actions and forms (tools/supabase/apps/
 * commerce/managed/{queries,meta-actions,forms}), by id -- the same in every org that installs commerce. The roles that
 * grant them: Storefront: anyone (browsing, no session), the realm storefront's guest role (every session) and account
 * role (signed in).
 */

export const REALM = "commerce.storefront";

export const QUERY = {
	site: "5a3f0a8e-0007-4c6e-9a51-000000000300",
	regions: "5a3f0a8e-0007-4c6e-9a51-000000000301",
	products: "5a3f0a8e-0007-4c6e-9a51-000000000302",
	product: "5a3f0a8e-0007-4c6e-9a51-000000000303",
	me: "5a3f0a8e-0007-4c6e-9a51-000000000304",
	myOrders: "5a3f0a8e-0007-4c6e-9a51-000000000305",
	order: "5a3f0a8e-0007-4c6e-9a51-000000000306",
} as const;

export const ACTION = {
	cartGet: "5a3f0a8e-0011-4c6e-9a51-00000000001e",
	cartCreate: "5a3f0a8e-0011-4c6e-9a51-00000000001f",
	cartUpdate: "5a3f0a8e-0011-4c6e-9a51-000000000020",
	cartAddLine: "5a3f0a8e-0011-4c6e-9a51-000000000021",
	cartUpdateLine: "5a3f0a8e-0011-4c6e-9a51-000000000022",
	cartAddPromotion: "5a3f0a8e-0011-4c6e-9a51-000000000023",
	cartRemovePromotion: "5a3f0a8e-0011-4c6e-9a51-000000000024",
	checkoutOptions: "5a3f0a8e-0011-4c6e-9a51-000000000025",
	shippingMethod: "5a3f0a8e-0011-4c6e-9a51-000000000026",
	paymentProvider: "5a3f0a8e-0011-4c6e-9a51-000000000027",
	checkoutStart: "5a3f0a8e-0011-4c6e-9a51-00000000002a",
	checkoutReturn: "5a3f0a8e-0011-4c6e-9a51-00000000002b",
	orderCancel: "5a3f0a8e-0011-4c6e-9a51-00000000002c",
	addressCheck: "5a3f0a8e-0011-4c6e-9a51-00000000002d",
	addressSuggest: "5a3f0a8e-0011-4c6e-9a51-00000000002e",
	addressPlace: "5a3f0a8e-0011-4c6e-9a51-00000000002f",
} as const;

export const FORM = {
	address: { id: "5a3f0a8e-000a-4c6e-9a51-000000000020", save: "5a3f0a8e-000b-4c6e-9a51-0000000000c3", remove: "5a3f0a8e-000b-4c6e-9a51-0000000000c4" },
	profile: { id: "5a3f0a8e-000a-4c6e-9a51-000000000021", save: "5a3f0a8e-000b-4c6e-9a51-0000000000c9" },
} as const;
