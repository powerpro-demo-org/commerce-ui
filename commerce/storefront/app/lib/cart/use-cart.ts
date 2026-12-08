import { useEffect, useRef } from "react";
import { useFetcher, useRouteLoaderData } from "react-router";
import { marketHref, type AddToCart, type CartActions } from "@commerce/storefront-ui";
import type { StoreCart } from "@commerce/lib";
import type { loader as marketLoader } from "@routes/market";
import { useStorefront } from "../use-storefront";
import type { CartActionData } from "./cart-action.server";

/*
 * The app's side of the template cart contract: fetchers posting to the /:market/cart action.
 * Keyed fetchers, so every component using one sees the same in-flight state.
 */

/** The cart the market layout loaded (mini-cart and cart page); null when the shopper has none. */
export function useMarketCart(): StoreCart | null {
	return useRouteLoaderData<typeof marketLoader>("routes/market")?.cart ?? null;
}

function useCartSubmit(key: string) {
	const { market } = useStorefront();
	const fetcher = useFetcher<CartActionData>({ key });
	const submit = (fields: Record<string, string>) => fetcher.submit(fields, { method: "post", action: marketHref(market, "/cart") });
	return { fetcher, submit };
}

export function useCartActions(): CartActions {
	const { fetcher, submit } = useCartSubmit("cart");
	return {
		busy: fetcher.state !== "idle",
		error: fetcher.data?.error ?? null,
		updateQuantity: (lineId, quantity) => submit({ intent: "quantity", lineId, quantity: String(quantity) }),
		addPromotionCode: (code) => submit({ intent: "promo-add", code }),
		removePromotionCode: (code) => submit({ intent: "promo-remove", code }),
	};
}

/** `onAdded` runs once per successful add (the market layout opens the mini-cart with it). */
export function useAddToCart(onAdded: () => void): AddToCart {
	const { fetcher, submit } = useCartSubmit("add-to-cart");
	const handled = useRef<CartActionData | undefined>(undefined);
	useEffect(() => {
		if (fetcher.state !== "idle" || !fetcher.data || fetcher.data === handled.current) return;
		handled.current = fetcher.data;
		if (fetcher.data.cart) onAdded();
	}, [fetcher.state, fetcher.data, onAdded]);
	return {
		busy: fetcher.state !== "idle",
		error: fetcher.data?.error ?? null,
		add: (variantId, quantity) => submit({ intent: "add", variantId, quantity: String(quantity) }),
	};
}
