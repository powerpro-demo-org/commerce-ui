import type { StoreEmailSite } from "@commerce/lib";
import type { EmailInput, EmailKind } from "./types";

/*
 * Made-up inputs for previewing a template's emails (the storefront's dev route /_emails). Previews only -- never sent.
 * The order emails are commerce's subscriptions now (A5.4), framed by the storefront realm's email layout.
 */
export function emailSamples(site: StoreEmailSite): { [K in EmailKind]: EmailInput<K> } {
	return {
		signInCode: { site, code: "482916", expiresInMinutes: 10 },
	};
}
