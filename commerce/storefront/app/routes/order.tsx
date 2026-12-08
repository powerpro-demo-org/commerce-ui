import type { Route } from "./+types/order";
import { customerApi } from "../lib/customer/customer-api.server";
import { readSessionToken } from "../lib/session/session-cookie.server";
import { useStorefront } from "../lib/use-storefront";

export const meta: Route.MetaFunction = ({ data, matches }) => {
	const siteName = matches[0].data?.site.name;
	const title = data ? `Order #${data.order.displayId}` : "Order";
	return [{ title: siteName ? `${title} · ${siteName}` : title }];
};

/** The order confirmation: an order the shopper's session placed (or their account's) -- nobody else's, whatever the id. */
export async function loader({ params, request }: Route.LoaderArgs) {
	const token = await readSessionToken(request);
	const order = token ? await customerApi.order(token, params.id) : null;
	if (!order?.ok) throw new Response("We couldn't find that order.", { status: 404 });
	return { order: order.value };
}

export default function Order({ loaderData }: Route.ComponentProps) {
	const { template } = useStorefront();
	return <template.pages.Order order={loaderData.order} />;
}
