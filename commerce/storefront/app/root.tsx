import { Links, Meta, Outlet, redirect, Scripts, ScrollRestoration, useRouteLoaderData, type LinksFunction, type ShouldRevalidateFunction } from "react-router";
import type { PropsWithChildren } from "react";
import { marketHref, parseMarket, resolveTheme, StorefrontLinkProvider } from "@commerce/storefront-ui";
import styles from "./app.css?url";
import type { Route } from "./+types/root";
import { commerceApi } from "./lib/commerce-api.server";
import { orgScope } from "./lib/door/org.server";
import { ErrorMessage } from "./lib/error-message";
import { RouterLink } from "./lib/router-link";
import { templateFor } from "./lib/templates";

export const links: LinksFunction = () => [{ rel: "stylesheet", href: styles }];

/** Every request is for the org served on its hostname: the door client calls that org (lib/door/org.server.ts). */
export const unstable_middleware: Route.unstable_MiddlewareFunction[] = [({ request }, next) => orgScope(request, next)];

/**
 * Site settings, the resolved theme and the URL market, in one API call. Every page lives under
 * /{lang}-{country}: "/" goes to the site's default market, a language the site doesn't serve is
 * swapped for its default, anything that isn't a market segment is a 404.
 */
export async function loader({ params, request }: Route.LoaderArgs) {
	const site = await commerceApi.getSite();
	const theme = resolveTheme(templateFor(site.template).theme, site);

	if (!params.market) throw redirect(marketHref({ lang: site.defaultLanguage, country: site.defaultCountry }, "/"));
	const market = parseMarket(params.market);
	if (!market) throw new Response("Page not found", { status: 404 });
	if (market.lang !== site.defaultLanguage) {
		const url = new URL(request.url);
		const rest = url.pathname.slice(`/${params.market}`.length) || "/";
		throw redirect(marketHref({ lang: site.defaultLanguage, country: market.country }, rest) + url.search);
	}
	return { site, market, theme };
}

/** Site settings don't change while browsing (no invalidation by design, R11): reload only when the market does. */
export const shouldRevalidate: ShouldRevalidateFunction = ({ currentParams, nextParams, defaultShouldRevalidate }) =>
	currentParams.market !== nextParams.market && defaultShouldRevalidate;

export const meta: Route.MetaFunction = ({ data }) => [{ title: data?.site.name ?? "Store" }];

export function Layout({ children }: PropsWithChildren) {
	const data = useRouteLoaderData<typeof loader>("root");
	return (
		<html lang={data?.market.lang ?? "en"}>
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<Meta />
				<Links />
				{data?.theme.fontStylesheets.map((href) => <link key={href} rel="stylesheet" href={href} />)}
				{/* After the stylesheet so the theme wins over global.css defaults; values are sanitized by resolveTheme. */}
				{data ? <style dangerouslySetInnerHTML={{ __html: data.theme.css }} /> : null}
			</head>
			<body className="min-h-screen antialiased">
				{children}
				<ScrollRestoration />
				<Scripts />
			</body>
		</html>
	);
}

export default function App() {
	return (
		<StorefrontLinkProvider component={RouterLink}>
			<Outlet />
		</StorefrontLinkProvider>
	);
}

/** Root-level failures only (no site, bad market segment): there is no theme or shell to render with. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
	return <ErrorMessage error={error} homeHref="/" />;
}
