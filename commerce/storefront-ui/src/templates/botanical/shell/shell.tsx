import type { PropsWithChildren } from "react";
import type { ShellProps } from "@template";
import { AnnouncementBar } from "./announcement-bar";
import { MiniCart } from "./mini-cart";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

export function BotanicalShell({ site, cart, miniCart, children }: PropsWithChildren<ShellProps>) {
	return (
		<div className="flex min-h-screen flex-col">
			<AnnouncementBar messages={site.announcements} />
			<SiteHeader site={site} cartCount={cart?.itemCount ?? 0} onCartClick={() => miniCart.onOpenChange(true)} />
			<main className="flex-1">{children}</main>
			<SiteFooter site={site} />
			<MiniCart cart={cart} open={miniCart.open} onOpenChange={miniCart.onOpenChange} />
		</div>
	);
}
