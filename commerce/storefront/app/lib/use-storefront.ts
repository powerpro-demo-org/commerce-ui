import { useRouteLoaderData } from "react-router";
import type { loader as rootLoader } from "../root";
import { templateFor } from "./templates";

/** Site, market and template from the root loader. Only for routes under /:market (the root loader has run and succeeded). */
export function useStorefront() {
	const data = useRouteLoaderData<typeof rootLoader>("root");
	if (!data) throw new Error("useStorefront needs the root loader's data");
	return { site: data.site, market: data.market, template: templateFor(data.site.template) };
}
