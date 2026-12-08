import { index, route, type RouteConfig } from "@react-router/dev/routes";

/*
 * Every page lives under the market prefix /{lang}-{country} (architecture doc §7, R1).
 * "/" only exists so the root loader can redirect it to the site's default market.
 */
/** Shopper email previews (sample data): resource routes, so no market and no shell; never in a production build. */
const devRoutes = process.env.NODE_ENV === "production" ? [] : [route("_emails", "routes/dev-emails.ts"), route("_emails/:kind", "routes/dev-email.ts")];

export default [
	index("routes/default-market.tsx"),
	...devRoutes,
	route(":market", "routes/market.tsx", [
		index("routes/home.tsx"),
		route("products/:handle", "routes/product.tsx"),
		route("cart", "routes/cart.tsx"),
		route("checkout", "routes/checkout.tsx"),
		route("checkout/stripe", "routes/checkout-stripe.tsx"),
		route("orders/:id", "routes/order.tsx"),
		route("account", "routes/account.tsx"),
		route("account/orders/:id", "routes/account-order.tsx"),
		route("account/addresses", "routes/account-addresses.tsx"),
		// Resource route (no page): the address forms' street-line suggestions.
		route("address-lookup", "routes/address-lookup.tsx"),
	]),
] satisfies RouteConfig;
