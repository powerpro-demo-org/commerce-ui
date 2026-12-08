import type { ComponentType } from "react";
import type { StoreEmailSite } from "@commerce/lib";
import type { ThemeTokens } from "#theme";

/*
 * A template's shopper emails: the sign-in code, until the storefront signs in by its realm (A5.5); the order emails
 * are commerce's subscriptions (A5.4). Commerce renders and sends them; email clients take neither CSS
 * variables nor stylesheets, so every component gets the theme as literal token values and styles inline.
 */

export interface EmailProps {
	/** The template's tokens with the site's overrides (mergeTokens), as literal values. */
	tokens: ThemeTokens;
	site: StoreEmailSite;
}

export interface SignInCodeEmailProps extends EmailProps {
	code: string;
	expiresInMinutes: number;
}

/** One email: its body, and its subject line from the same props. */
export interface Email<P extends EmailProps> {
	Body: ComponentType<P>;
	subject(props: P): string;
}

/** What each kind of email renders from, by the kind commerce sends. */
export interface EmailPropsByKind {
	signInCode: SignInCodeEmailProps;
}

export type EmailKind = keyof EmailPropsByKind;

/** Every email a template must have. */
export type TemplateEmails = { [K in EmailKind]: Email<EmailPropsByKind[K]> };

/** What the caller passes: the tokens come from the site's template. */
export type EmailInput<K extends EmailKind> = Omit<EmailPropsByKind[K], "tokens">;

export interface RenderedEmail {
	subject: string;
	html: string;
	/** Plain-text alternative, derived from the HTML. */
	text: string;
}
