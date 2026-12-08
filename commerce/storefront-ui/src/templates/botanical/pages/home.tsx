"use memo";

import { useMarketHref } from "@core/market";
import { ProductCard } from "@core/product-card";
import { ProductGrid } from "@core/product-grid";
import type { HomePageProps } from "@template";

/** Until landing-page sections land (P2d), home is the product grid. */
export function BotanicalHome({ products }: HomePageProps) {
	const href = useMarketHref();
	return (
		<div className="mx-auto max-w-7xl px-4 py-12 md:px-16 md:py-16">
			<h1 className="font-display text-heading text-4xl md:text-5xl">All products</h1>
			{products.length === 0 ? (
				<p className="text-muted-foreground mt-8">Nothing here yet.</p>
			) : (
				<ProductGrid className="mt-10">
					{products.map((product) => (
						<li key={product.id}>
							<ProductCard product={product} href={href(`/products/${product.handle}`)} />
						</li>
					))}
				</ProductGrid>
			)}
		</div>
	);
}
