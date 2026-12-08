import { redirect } from "react-router";
import { marketHref } from "@commerce/storefront-ui";
import type { Route } from "./+types/account-addresses";
import { useAddressLookup } from "../lib/address/use-address-lookup";
import { commerceApi } from "../lib/commerce-api.server";
import { customerApi } from "../lib/customer/customer-api.server";
import { readSessionToken } from "../lib/session/session-cookie.server";
import { useAddressBookActions } from "../lib/customer/use-account-actions";
import { requireMarket } from "../lib/require-market";
import { useStorefront } from "../lib/use-storefront";

export const meta: Route.MetaFunction = ({ matches }) => {
	const siteName = matches[0].data?.site.name;
	return [{ title: siteName ? `Addresses · ${siteName}` : "Addresses" }];
};

/**
 * The signed-in customer's address book (it rides on the customer) and the countries the store ships to.
 * Its forms post to /:market/account, the one action for the whole account.
 */
export async function loader({ params, request }: Route.LoaderArgs) {
	const market = requireMarket(params.market);
	const [customer, regions] = await Promise.all([readSessionToken(request).then(customerApi.get), commerceApi.listRegions()]);
	if (!customer) throw redirect(marketHref(market, `/account?${new URLSearchParams({ returnTo: "/account/addresses" })}`));
	const countries = [...new Set(regions.flatMap((region) => region.countries))].sort();
	return { customer, countries };
}

export default function AccountAddresses({ loaderData }: Route.ComponentProps) {
	const { template } = useStorefront();
	return <template.pages.AccountAddresses customer={loaderData.customer} countries={loaderData.countries} actions={useAddressBookActions()} addressLookup={useAddressLookup()} />;
}
