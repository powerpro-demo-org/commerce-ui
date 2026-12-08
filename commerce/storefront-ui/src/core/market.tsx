"use memo";

import * as React from "react";

/** The URL market, /{lang}-{country}: `country` picks region, currency and tax; `lang` picks translations. */
export interface StorefrontMarket {
	lang: string;
	country: string;
}

const MARKET_SEGMENT = /^([a-z]{2})-([a-z]{2})$/;

/** "en-us" -> {lang: "en", country: "us"}; anything else (uppercase included) -> null. */
export function parseMarket(segment: string | undefined): StorefrontMarket | null {
	const match = segment ? MARKET_SEGMENT.exec(segment) : null;
	return match ? { lang: match[1], country: match[2] } : null;
}

/**
 * A market-relative path under the market prefix: "/products/x" -> "/en-us/products/x", "/" -> "/en-us".
 * Anything not starting with "/" (an external URL from site settings) is returned unchanged.
 */
export function marketHref(market: StorefrontMarket, path: string): string {
	if (!path.startsWith("/")) return path;
	const prefix = `/${market.lang}-${market.country}`;
	return path === "/" ? prefix : `${prefix}${path}`;
}

const MarketContext = React.createContext<StorefrontMarket | null>(null);

export function MarketProvider({ market, children }: React.PropsWithChildren<{ market: StorefrontMarket }>) {
	return <MarketContext.Provider value={market}>{children}</MarketContext.Provider>;
}

/** Templates build every internal link through this, so none of them hardcodes the market prefix. */
export function useMarketHref(): (path: string) => string {
	const market = React.useContext(MarketContext);
	if (!market) throw new Error("useMarketHref must be used inside a MarketProvider");
	return (path) => marketHref(market, path);
}
