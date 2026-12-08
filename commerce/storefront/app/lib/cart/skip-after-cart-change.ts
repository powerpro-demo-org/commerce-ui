import type { ShouldRevalidateFunction } from "react-router";

/** For pages whose data a cart change can't affect (catalog, checkout options): skip reloading them after a post to /:market/cart or /:market/checkout. */
export const skipAfterCartChange: ShouldRevalidateFunction = ({ formAction, defaultShouldRevalidate }) =>
	formAction?.endsWith("/cart") || formAction?.endsWith("/checkout") ? false : defaultShouldRevalidate;
