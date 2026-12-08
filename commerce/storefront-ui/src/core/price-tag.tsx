"use memo";

import type { StorePrice } from "@commerce/lib";
import { cn } from "#ui";
import { formatPrice, taxLabel } from "./format";

type PriceTagProps = React.ComponentProps<"span"> & {
	price: StorePrice | null | undefined;
	/** Shown before the amount, e.g. "From ". */
	prefix?: string;
	/** Shown when there is no price for the shopper's region. */
	unavailableLabel?: string;
};

export function PriceTag({ price, prefix, unavailableLabel = "Not available in your region", className, ...props }: PriceTagProps) {
	if (!price) {
		return (
			<span className={cn("text-muted-foreground", className)} {...props}>
				{unavailableLabel}
			</span>
		);
	}
	return (
		<span className={className} {...props}>
			{prefix}
			{formatPrice(price)} <span className="text-muted-foreground text-xs">{taxLabel(price)}</span>
		</span>
	);
}
