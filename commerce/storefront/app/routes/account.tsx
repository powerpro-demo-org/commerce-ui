import type { AccountPageProps } from "@commerce/storefront-ui";
import type { Route } from "./+types/account";
import { accountAction } from "../lib/customer/account-action.server";
import { customerApi } from "../lib/customer/customer-api.server";
import { readSessionToken } from "../lib/session/session-cookie.server";
import { useAccountActions, useSignInActions } from "../lib/customer/use-account-actions";
import { requireMarket } from "../lib/require-market";
import { useStorefront } from "../lib/use-storefront";

const ORDERS_PER_PAGE = 10;

export const meta: Route.MetaFunction = ({ data, matches }) => {
	const siteName = matches[0].data?.site.name;
	const title = data?.customer ? "Your account" : "Sign in";
	return [{ title: siteName ? `${title} · ${siteName}` : title }];
};

/** Signed in: the account (profile + a page of orders). Signed out: the sign-in page (?returnTo= after it). */
export async function loader({ request }: Route.LoaderArgs) {
	const token = await readSessionToken(request);
	const customer = await customerApi.get(token);
	if (!customer || !token) return { customer: null, orders: null, page: 1 };
	const page = Math.max(1, Number.parseInt(new URL(request.url).searchParams.get("page") ?? "1", 10) || 1);
	const orders = await customerApi.orders(token, { limit: ORDERS_PER_PAGE, offset: (page - 1) * ORDERS_PER_PAGE });
	return { customer, orders: orders.ok ? orders.value : { orders: [], hasMore: false }, page };
}

/** Sign in / out and profile saves; see lib/customer/account-action.server.ts. */
export async function action({ params, request }: Route.ActionArgs) {
	return accountAction(request, requireMarket(params.market));
}

export default function Account({ loaderData }: Route.ComponentProps) {
	const { customer, orders, page } = loaderData;
	return customer && orders ? <AccountPage customer={customer} orders={orders} page={page} /> : <SignInPage />;
}

function SignInPage() {
	const { template } = useStorefront();
	return <template.pages.SignIn actions={useSignInActions()} />;
}

function AccountPage(props: Omit<AccountPageProps, "actions">) {
	const { template } = useStorefront();
	return <template.pages.Account {...props} actions={useAccountActions()} />;
}
