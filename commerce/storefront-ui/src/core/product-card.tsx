"use memo";

import { lowestPrice, type StoreProduct } from "@commerce/lib";
import { cn } from "#ui";
import { PriceTag } from "./price-tag";
import { StorefrontLink } from "./storefront-link";

type ProductCardProps = Omit<React.ComponentProps<"div">, "children"> & {
	product: StoreProduct;
	href: string;
};

export function ProductCard({ product, href, className, ...props }: ProductCardProps) {
	const from = lowestPrice(product.variants);
	return (
		<div className={cn("group", className)} {...props}>
			<StorefrontLink href={href} className="block">
				<div className="bg-muted aspect-square overflow-hidden rounded-lg">
					{product.thumbnail ? <img src={product.thumbnail} alt={product.title} className="h-full w-full object-cover" /> : null}
				</div>
				<h2 className="font-display mt-3.5 text-xl leading-tight group-hover:underline">{product.title}</h2>
				<PriceTag price={from} prefix={product.variants.length > 1 ? "From " : undefined} className="text-muted-foreground mt-1.5 block text-sm" />
			</StorefrontLink>
		</div>
	);
}
