"use memo";

import type { StoreSite } from "@commerce/lib";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";

export function SiteFooter({ site }: { site: StoreSite }) {
	const href = useMarketHref();
	const columns = site.footer.columns ?? [];
	return (
		<footer className="bg-primary text-primary-foreground">
			<div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-[2fr_repeat(4,minmax(0,1fr))] md:px-16">
				<div className="max-w-xs">
					<div className="font-display text-2xl">{site.name}</div>
					{site.footer.tagline ? <p className="text-on-primary-muted mt-2.5 text-sm leading-relaxed">{site.footer.tagline}</p> : null}
				</div>
				{columns.map((column) => (
					<div key={column.title}>
						<h2 className="text-on-primary-muted text-[13px] font-semibold tracking-[0.12em] uppercase">{column.title}</h2>
						<ul className="mt-3.5 flex flex-col gap-2.5">
							{column.links.map((link) => (
								<li key={`${link.href}|${link.label}`}>
									<StorefrontLink href={href(link.href)} className="text-[15px] underline-offset-4 hover:underline">
										{link.label}
									</StorefrontLink>
								</li>
							))}
						</ul>
					</div>
				))}
			</div>
			<div className="border-on-primary border-t">
				<p className="text-on-primary-muted mx-auto max-w-7xl px-4 py-6 text-[13px] md:px-16">© {site.name}</p>
			</div>
		</footer>
	);
}
