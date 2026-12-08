import { useFetcher, useSearchParams } from "react-router";
import { marketHref, type CheckoutActions } from "@commerce/storefront-ui";
import { useAddressReview } from "../address/use-address-review";
import { useStorefront } from "../use-storefront";
import type { CheckoutActionData } from "./checkout-action.server";
import { PAYMENT_ERROR_PARAM } from "./payment-error";

/** The app's side of the template's checkout contract: one keyed fetcher posting JSON to /:market/checkout. */
export function useCheckoutActions(): CheckoutActions {
	const { market } = useStorefront();
	const fetcher = useFetcher<CheckoutActionData>({ key: "checkout" });
	const [searchParams] = useSearchParams();
	const submit = (body: Parameters<typeof fetcher.submit>[0]) => fetcher.submit(body, { method: "post", action: marketHref(market, "/checkout"), encType: "application/json" });
	return {
		...useAddressReview(fetcher.data),
		busy: fetcher.state !== "idle",
		// Until the next step answers, a refusal brought back from the payment provider's page.
		error: fetcher.data ? fetcher.data.error : searchParams.get(PAYMENT_ERROR_PARAM),
		setEmail: (email) => submit({ intent: "contact", email }),
		// Spread: an interface isn't a JSON object type to TypeScript, a plain object literal is.
		verifyAddress: (address) => submit({ intent: "verify-address", address: { ...address } }),
		addressVerified: fetcher.data?.addressVerified === true,
		setShippingMethod: (optionId) => submit({ intent: "shipping", optionId }),
		selectPaymentProvider: (providerId) => submit({ intent: "payment", providerId }),
		placeOrder: (shippingAddress) => submit({ intent: "complete", shippingAddress: { ...shippingAddress } }),
	};
}
