import { useEffect, useState } from "react";
import { useFetcher, useSearchParams } from "react-router";
import { marketHref, type AccountActions, type AccountOrderActions, type AddressBookActions, type SignInActions } from "@commerce/storefront-ui";
import { useAddressReview } from "../address/use-address-review";
import { useStorefront } from "../use-storefront";
import type { AccountActionData } from "./account-action.server";

/** One keyed fetcher posting JSON to /:market/account (keeping ?returnTo, which the action reads). */
function useAccountFetcher() {
	const { market } = useStorefront();
	const [searchParams] = useSearchParams();
	const fetcher = useFetcher<AccountActionData>({ key: "account" });
	const returnTo = searchParams.get("returnTo");
	const action = marketHref(market, "/account") + (returnTo ? `?${new URLSearchParams({ returnTo })}` : "");
	const submit = (body: Parameters<typeof fetcher.submit>[0]) => fetcher.submit(body, { method: "post", action, encType: "application/json" });
	return { fetcher, submit };
}

/** The sign-in page's contract: the code step shows once a code went out, until "use another email". */
export function useSignInActions(): SignInActions {
	const { fetcher, submit } = useAccountFetcher();
	const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
	const sentTo = fetcher.data?.codeSentTo;
	useEffect(() => {
		if (sentTo) setCodeSentTo(sentTo);
	}, [sentTo, fetcher.data]);
	return {
		busy: fetcher.state !== "idle",
		error: fetcher.data?.error ?? null,
		codeSentTo,
		sendCode: (email) => submit({ intent: "send-code", email }),
		verify: (code) => submit({ intent: "verify", email: codeSentTo ?? "", code }),
		useAnotherEmail: () => setCodeSentTo(null),
	};
}

export function useAccountActions(): AccountActions {
	const { fetcher, submit } = useAccountFetcher();
	return {
		busy: fetcher.state !== "idle",
		error: fetcher.data?.error ?? null,
		saved: fetcher.data?.saved === true,
		updateProfile: (profile) => submit({ intent: "profile", ...profile }),
		signOut: () => submit({ intent: "sign-out" }),
	};
}

export function useAddressBookActions(): AddressBookActions {
	const { fetcher, submit } = useAccountFetcher();
	return {
		...useAddressReview(fetcher.data),
		busy: fetcher.state !== "idle",
		error: fetcher.data?.error ?? null,
		saved: fetcher.data?.saved === true,
		// Spread: an interface isn't a JSON object type to TypeScript, a plain object literal is.
		save: (address, options) => submit({ intent: "address-save", address: { ...address }, id: options.id ?? null, isDefault: options.isDefault === true, confirmed: options.confirmed === true }),
		remove: (id) => submit({ intent: "address-delete", id }),
	};
}

/** An order page's actions: post to the order's own route (its action), which then reloads the order. */
export function useAccountOrderActions(): AccountOrderActions {
	const fetcher = useFetcher<{ error: string | null }>({ key: "account-order" });
	return {
		busy: fetcher.state !== "idle",
		error: fetcher.data?.error ?? null,
		requestCancel: () => fetcher.submit({ intent: "cancel" }, { method: "post", encType: "application/json" }),
	};
}
