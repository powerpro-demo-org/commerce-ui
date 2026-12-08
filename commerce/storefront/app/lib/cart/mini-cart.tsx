import { createContext, useContext } from "react";

/** Lets a page open the market layout's mini-cart drawer (after a successful add). */
const OpenMiniCartContext = createContext<(() => void) | null>(null);

export const OpenMiniCartProvider = OpenMiniCartContext.Provider;

export function useOpenMiniCart(): () => void {
	const open = useContext(OpenMiniCartContext);
	if (!open) throw new Error("useOpenMiniCart must be used under the market layout");
	return open;
}
