import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";

/** The account icon: signs in, or opens the account when signed in (the page decides). */
export function AccountButton() {
	const href = useMarketHref();
	return (
		<StorefrontLink href={href("/account")} aria-label="Account" className="flex items-center p-2.5">
			<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
				<circle cx="12" cy="8" r="4" />
				<path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
			</svg>
		</StorefrontLink>
	);
}
