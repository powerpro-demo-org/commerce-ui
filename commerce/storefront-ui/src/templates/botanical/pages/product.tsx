"use memo";

import { useState } from "react";
import { findVariantByOptions } from "@commerce/lib";
import { useMarketHref } from "@core/market";
import { OptionPicker } from "@core/option-picker";
import { PriceTag } from "@core/price-tag";
import { StorefrontLink } from "@core/storefront-link";
import type { ProductPageProps } from "@template";

/** Selection is local state: the app must key this page by product id so it resets between products. */
export function BotanicalProduct({ product, addToCart }: ProductPageProps) {
	const href = useMarketHref();
	const [selection, setSelection] = useState<Record<string, string>>(() => ({ ...product.variants[0]?.options }));
	const variant = findVariantByOptions(product.variants, selection);

	return (
		<div className="mx-auto max-w-7xl px-4 py-10 md:px-16">
			<StorefrontLink href={href("/")} className="text-muted-foreground text-sm hover:underline">
				← All products
			</StorefrontLink>
			<div className="mt-6 grid gap-10 md:grid-cols-2 md:gap-16">
				<div className="bg-muted aspect-square overflow-hidden rounded-2xl">
					{product.thumbnail ? <img src={product.thumbnail} alt={product.title} className="h-full w-full object-cover" /> : null}
				</div>
				<div>
					<h1 className="font-display text-heading text-4xl md:text-5xl">{product.title}</h1>
					<p className="mt-4 text-xl">
						<PriceTag price={variant?.price} unavailableLabel={variant ? "Not available in your region" : "This combination is unavailable"} />
					</p>
					{product.description ? <p className="text-muted-foreground mt-4 leading-relaxed">{product.description}</p> : null}

					{product.options.map((picker) => (
						<div key={picker.title} className="mt-6">
							<OptionPicker picker={picker} value={selection[picker.title]} onChange={(value) => setSelection((current) => ({ ...current, [picker.title]: value }))} />
						</div>
					))}

					<button
						type="button"
						disabled={!variant?.price || addToCart.busy}
						onClick={() => variant && addToCart.add(variant.id, 1)}
						className="bg-primary text-primary-foreground rounded-pill mt-8 flex h-14 w-full items-center justify-center text-[17px] font-semibold disabled:opacity-50 md:max-w-sm"
					>
						{addToCart.busy ? "Adding…" : "Add to cart"}
					</button>
					{addToCart.error ? (
						<p role="alert" className="border-highlight mt-4 rounded-sm border px-4 py-3 text-[15px] md:max-w-sm">
							{addToCart.error}
						</p>
					) : null}
				</div>
			</div>
		</div>
	);
}
