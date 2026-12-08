import { data, redirect } from "react-router";
import { marketHref } from "@commerce/storefront-ui";
import type { Route } from "./+types/account-order";
import { customerApi } from "../lib/customer/customer-api.server";
import { readSessionToken } from "../lib/session/session-cookie.server";
import { useAccountOrderActions } from "../lib/customer/use-account-actions";
import { requireMarket } from "../lib/require-market";
import { useStorefront } from "../lib/use-storefront";

export const meta: Route.MetaFunction = ({ data, matches }) => {
	const siteName = matches[0].data?.site.name;
	const title = data ? `Order #${data.order.displayId}` : "Order";
	return [{ title: siteName ? `${title} · ${siteName}` : title }];
};

/** One of the customer's orders; not one of this session's and signed out -> sign in and come back. */
export async function loader({ params, request }: Route.LoaderArgs) {
	const market = requireMarket(params.market);
	const token = await readSessionToken(request);
	const back = `/account?${new URLSearchParams({ returnTo: `/account/orders/${params.id}` })}`;
	if (!token) throw redirect(marketHref(market, back));
	const order = await customerApi.order(token, params.id);
	if (order.ok) return { order: order.value };
	if (!(await customerApi.get(token))) throw redirect(marketHref(market, back));
	throw new Response("We couldn't find that order.", { status: 404 });
}

/** {intent: "cancel"}: asks to cancel the order; the loader then shows it as it now stands. */
export async function action({ params, request }: Route.ActionArgs) {
	const token = await readSessionToken(request);
	if (!token) return data({ error: "Please sign in" }, { status: 401 });
	const requested = await customerApi.requestCancel(token, params.id);
	return requested.ok ? data({ error: null }) : data({ error: requested.message }, { status: requested.status });
}

export default function AccountOrder({ loaderData }: Route.ComponentProps) {
	const { template } = useStorefront();
	return <template.pages.AccountOrder order={loaderData.order} actions={useAccountOrderActions()} />;
}
