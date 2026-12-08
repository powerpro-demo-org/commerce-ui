// One-off runner for the theme and market samples. Not part of any tsconfig.
//   pnpm tsx commerce/storefront-ui/run-samples.ts
// Imports the modules under test directly: the package index pulls in shadcn components that only resolve under Vite.
import type { StoreAmounts, StoreCart, StoreCartLineItem } from "@commerce/lib";
import { cartSummary, isZeroAmount, linePrice } from "./src/core/cart-summary";
import { checkoutProgress, isCompleteAddress } from "./src/core/checkout-progress";
import { marketHref, parseMarket } from "./src/core/market";
import { botanicalTheme } from "./src/templates/botanical/theme";
import { resolveTheme, THEME_TOKENS } from "./src/theme";

const botanical = { theme: botanicalTheme };

const results: { name: string; ok: boolean }[] = [];
const check = (name: string, ok: boolean) => results.push({ name, ok });

const site = (theme: Record<string, unknown>, fontStylesheets: string[] = []) => ({ theme: theme as Record<string, string>, fontStylesheets });
const declares = (css: string, token: string, value: string) => css.includes(`--${token}:${value};`) || css.endsWith(`--${token}:${value}}`);

// Theme: template defaults + site overrides (R5), values that could escape the <style> dropped.
const plain = resolveTheme(botanical.theme, site({}));
check("no overrides: template defaults", declares(plain.css, "primary", "#23493A") && declares(plain.css, "radius", "16px"));
check("css declares every contract token exactly once", THEME_TOKENS.every((t) => plain.css.split(`--${t}:`).length === 2));
check("css is a single :root rule", plain.css.startsWith(":root{") && plain.css.endsWith("}") && plain.css.indexOf("}") === plain.css.length - 1);

const custom = resolveTheme(botanical.theme, site({ primary: "#0B1726", radius: "0px", "font-display": "'Archivo', sans-serif" }));
check("override of a contract token applies", declares(custom.css, "primary", "#0B1726") && declares(custom.css, "radius", "0px"));
check("font-family override keeps quotes and commas", declares(custom.css, "font-display", "'Archivo', sans-serif"));
check("untouched tokens keep the template's value", declares(custom.css, "highlight", "#A9481F"));

const hostile = resolveTheme(
	botanical.theme,
	site({
		primary: "red}</style><script>alert(1)</script>",
		secondary: "red; background: url(x)",
		muted: "{",
		accent: "a\\62 c",
		border: "",
		input: "   ",
		ring: 42,
		heading: "x".repeat(201),
		"not-a-token": "#000000",
	}),
);
check("unsafe values are dropped, defaults kept", ["primary", "secondary", "muted", "accent", "border", "input", "ring", "heading"].every((t) => declares(hostile.css, t, (botanical.theme.tokens as Record<string, string>)[t])));
check("no angle brackets can reach the <style>", !/[<>]/.test(hostile.css));
check("unknown keys are dropped", !hostile.css.includes("not-a-token"));

check("no site fonts: template's stylesheets", plain.fontStylesheets.join() === botanical.theme.fontStylesheets.join());
const fonts = resolveTheme(botanical.theme, site({}, ["https://fonts.example/a.css", "http://insecure/b.css", "javascript:alert(1)", "not a url"]));
check("site fonts: only https URLs, replacing the template's", fonts.fontStylesheets.join() === "https://fonts.example/a.css");
check("site fonts all invalid: template's stylesheets", resolveTheme(botanical.theme, site({}, ["http://insecure/b.css"])).fontStylesheets.join() === botanical.theme.fontStylesheets.join());

// Market segment and hrefs.
check("parseMarket: en-us", JSON.stringify(parseMarket("en-us")) === JSON.stringify({ lang: "en", country: "us" }));
check("parseMarket: rejects uppercase, missing parts, extra parts", [parseMarket("EN-US"), parseMarket("en"), parseMarket("en-us-x"), parseMarket("eng-us"), parseMarket(undefined)].every((m) => m === null));
const us = { lang: "en", country: "us" };
check("marketHref: '/' -> prefix only", marketHref(us, "/") === "/en-us");
check("marketHref: path gets the prefix", marketHref(us, "/products/tee") === "/en-us/products/tee");
check("marketHref: external URL unchanged", marketHref(us, "https://example.com/x") === "https://example.com/x");

// Cart summary: picks the region's convention from computed totals (no arithmetic), so the rows add up.
const amounts = (a: Partial<StoreAmounts>): StoreAmounts => ({ subtotal: "0.00", discountSubtotal: "0.00", discountTaxTotal: "0.00", discountTotal: "0.00", taxTotal: "0.00", originalTaxTotal: "0.00", total: "0.00", originalTotal: "0.00", ...a });
const cartOf = (isTaxInclusive: boolean, totals: StoreAmounts, shipping: boolean) =>
	({
		region: { currencyCode: "eur", isTaxInclusive },
		itemsTotals: amounts({ subtotal: "40.00", originalTotal: "48.00" }),
		shippingTotals: amounts({ subtotal: "5.00", originalTotal: "6.00" }),
		shippingMethods: shipping ? [{}] : [],
		totals,
	}) as unknown as StoreCart;
const net = cartSummary(cartOf(false, amounts({ discountSubtotal: "4.00", discountTotal: "4.80", taxTotal: "8.20", total: "49.20" }), true));
check("net region: pre-tax items/shipping, pre-tax discount, tax on top", [net.items, net.shipping, net.discount, net.tax, net.total].join() === "40.00,5.00,4.00,8.20,49.20");
const gross = cartSummary(cartOf(true, amounts({ discountSubtotal: "4.00", discountTotal: "4.80", taxTotal: "8.20", total: "49.20" }), false));
check("gross region: tax-inclusive items, inclusive discount, no shipping yet", [gross.items, gross.shipping, gross.discount].join() === "48.00,,4.80");
check("zero discount -> null", cartSummary(cartOf(false, amounts({ total: "45.00" }), true)).discount === null);
check("isZeroAmount", ["0", "0.00", "-0.000"].every(isZeroAmount) && !["0.01", "10", "-1.00"].some(isZeroAmount));
const line = (isTaxInclusive: boolean) => ({ isTaxInclusive, totals: amounts({ subtotal: "20.00", originalTotal: "24.00" }) }) as unknown as StoreCartLineItem;
check("linePrice: net -> subtotal, gross -> originalTotal", linePrice(line(false)) === "20.00" && linePrice(line(true)) === "24.00");

// Checkout progress mirrors commerce.checkout_require_payable (for display; the database decides).
const address = { firstName: "Ada", lastName: "L", address1: "1 Main", city: "SF", postalCode: "94105", countryCode: "us" };
check("address: complete / missing a required field", isCompleteAddress(address) && !isCompleteAddress({ ...address, city: null }) && !isCompleteAddress(null));
const readyish = (session: StoreCart["paymentSession"], total = "53.63") =>
	({ email: "a@b.c", shippingAddress: address, shippingMethods: [{}], items: [{}], totals: amounts({ total }), paymentSession: session }) as unknown as StoreCart;
const authorized = (amount: string) => ({ id: "s", providerId: "p", providerCode: "system", status: "authorized" as const, amount });
check("ready: every step done, payment for exactly the total", checkoutProgress(readyish(authorized("53.63"))).ready);
const outdated = checkoutProgress(readyish(authorized("50.00")));
check("total changed after paying: not ready, payment outdated", !outdated.ready && !outdated.payment && outdated.paymentOutdated);
const pending = checkoutProgress(readyish({ ...authorized("53.63"), status: "pending" }));
check("pending session (Stripe authorizes after Place order): payment step done, ready", pending.payment && !pending.paymentOutdated && pending.ready);
const pendingOutdated = checkoutProgress(readyish({ ...authorized("50.00"), status: "pending" }));
check("pending session for an old total: payment outdated, not ready", !pendingOutdated.payment && pendingOutdated.paymentOutdated && !pendingOutdated.ready);

for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
