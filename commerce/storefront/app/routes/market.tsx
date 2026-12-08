import { useCallback, useState, type PropsWithChildren } from "react";
import { data, Outlet, type ShouldRevalidateFunction } from "react-router";
import { marketHref, MarketProvider } from "@commerce/storefront-ui";
import type { Route } from "./+types/market";
import { attributionCookieFor } from "../lib/attribution/attribution-cookie.server";
import { loadCart } from "../lib/cart/load-cart.server";
import { OpenMiniCartProvider } from "../lib/cart/mini-cart";
import { useMarketCart } from "../lib/cart/use-cart";
import { ErrorMessage } from "../lib/error-message";
import { requireMarket } from "../lib/require-market";
import { useStorefront } from "../lib/use-storefront";

/** The shopper's cart, for the shell's mini-cart and the cart page; remembers where they came from (landing pages). */
export async function loader({ params, request }: Route.LoaderArgs) {
	const [cart, attribution] = await Promise.all([loadCart(request, requireMarket(params.market)), attributionCookieFor(request)]);
	return data({ cart }, attribution ? { headers: { "Set-Cookie": attribution } } : undefined);
}

const FRESH_CART_PAGES = ["/cart", "/checkout"];

/** Re-read the cart after a change, on a market switch, and when opening the cart or checkout (fresh prices); not on plain browsing. */
export const shouldRevalidate: ShouldRevalidateFunction = ({ formMethod, currentParams, nextParams, nextUrl, defaultShouldRevalidate }) =>
	defaultShouldRevalidate &&
	(formMethod !== undefined || currentParams.market !== nextParams.market || FRESH_CART_PAGES.some((page) => nextUrl.pathname.endsWith(page)));

/** The market's pages inside the template's shell. Site and market come from the root loader. */
function MarketShell({ children }: PropsWithChildren) {
	const { site, market, template } = useStorefront();
	const cart = useMarketCart();
	const [miniCartOpen, setMiniCartOpen] = useState(false);
	const openMiniCart = useCallback(() => setMiniCartOpen(true), []);
	return (
		<MarketProvider market={market}>
			<OpenMiniCartProvider value={openMiniCart}>
				<template.Shell site={site} cart={cart} miniCart={{ open: miniCartOpen, onOpenChange: setMiniCartOpen }}>
					{children}
				</template.Shell>
			</OpenMiniCartProvider>
		</MarketProvider>
	);
}

export default function Market() {
	return (
		<MarketShell>
			<Outlet />
		</MarketShell>
	);
}

/** Page-level failures (unknown product, a country no region sells to) keep the shell. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
	const { market } = useStorefront();
	return (
		<MarketShell>
			<ErrorMessage error={error} homeHref={marketHref(market, "/")} />
		</MarketShell>
	);
}
