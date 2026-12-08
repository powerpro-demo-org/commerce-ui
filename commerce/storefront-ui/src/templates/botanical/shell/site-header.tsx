"use memo";

import type { StoreSite } from "@commerce/lib";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import { AccountButton } from "./account-button";
import { CartButton } from "./cart-button";

export function SiteHeader({ site, cartCount, onCartClick }: { site: StoreSite; cartCount: number; onCartClick: () => void }) {
	const href = useMarketHref();
	return (
		<header className="border-border border-b">
			<div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-4 px-4 py-5 md:grid-cols-3 md:px-16 md:py-7">
				<nav aria-label="Primary" className="order-2 flex flex-wrap justify-center gap-x-8 gap-y-2 md:order-1 md:justify-start">
					{site.nav.map((link) => (
						<StorefrontLink key={`${link.href}|${link.label}`} href={href(link.href)} className="py-1.5 text-[15px] font-medium underline-offset-4 hover:underline">
							{link.label}
						</StorefrontLink>
					))}
				</nav>
				<StorefrontLink href={href("/")} className="order-1 flex items-center justify-center gap-2.5 md:order-2">
					{site.logoUrl ? <img src={site.logoUrl} alt="" className="h-8 w-auto" /> : null}
					<span className="font-display text-heading text-3xl">{site.name}</span>
				</StorefrontLink>
				<div className="absolute top-3 right-2 flex md:static md:order-3 md:justify-end">
					<AccountButton />
					<CartButton count={cartCount} onClick={onCartClick} />
				</div>
			</div>
		</header>
	);
}
