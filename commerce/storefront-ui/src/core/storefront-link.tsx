"use memo";

import * as React from "react";

/** Router-agnostic link contract: the app supplies its router's link, packages never import a router. */
export type StorefrontLinkComponent = React.ComponentType<React.ComponentProps<"a"> & { href: string }>;

const DefaultLink: StorefrontLinkComponent = (props) => <a {...props} />;

const StorefrontLinkContext = React.createContext<StorefrontLinkComponent>(DefaultLink);

/** `component` must be a stable (module-level) reference. */
export function StorefrontLinkProvider({ component, children }: React.PropsWithChildren<{ component: StorefrontLinkComponent }>) {
	return <StorefrontLinkContext.Provider value={component}>{children}</StorefrontLinkContext.Provider>;
}

export function StorefrontLink(props: React.ComponentProps<"a"> & { href: string }) {
	const Link = React.useContext(StorefrontLinkContext);
	return <Link {...props} />;
}
