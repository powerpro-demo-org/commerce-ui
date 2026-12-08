/*
 * The "./emails" entry: the templates' shopper emails, for commerce (which renders and sends them) and the
 * storefront's preview route. Only React, React Email and theme tokens behind it -- no pages, shadcn or CSS.
 */
import { render, toPlainText } from "@react-email/render";
import { createElement, type ComponentType } from "react";
import { emailSamples, type EmailInput, type EmailKind, type EmailPropsByKind, type RenderedEmail, type TemplateEmails } from "#email";
import type { StoreEmailSite } from "@commerce/lib";
import { mergeTokens, type TemplateTheme } from "#theme";
import { botanicalEmails } from "./templates/botanical/emails";
import { botanicalTheme } from "./templates/botanical/theme";

export { type EmailInput, type EmailKind, type RenderedEmail, type TemplateEmails } from "#email";

/** Every template's emails and theme, by commerce.site.template. Adding a template = one entry here. */
const emailTemplates: Readonly<Record<string, { theme: TemplateTheme; emails: TemplateEmails }>> = {
	botanical: { theme: botanicalTheme, emails: botanicalEmails },
};

/** The email of this kind in the site's template, in its theme (with the site's overrides): subject, HTML and text. */
export async function renderEmail<K extends EmailKind>(kind: K, input: EmailInput<K>): Promise<RenderedEmail> {
	const template = emailTemplates[input.site.template];
	if (!template) {
		throw new Error(`commerce.site.template "${input.site.template}" is not a template with emails (${Object.keys(emailTemplates).join(", ")})`);
	}
	const props = { ...input, tokens: mergeTokens(template.theme.tokens, input.site.theme) } as EmailPropsByKind[K];
	const email: TemplateEmails[K] = template.emails[kind];
	const html = await render(createElement(email.Body as ComponentType<EmailPropsByKind[K]>, props));
	return { subject: email.subject(props), html, text: toPlainText(html, PLAIN_TEXT) };
}

/** The email of this kind rendered from made-up data (core/email/samples) on this site: for previews only. */
export function renderEmailSample<K extends EmailKind>(kind: K, site: StoreEmailSite): Promise<RenderedEmail> {
	const samples: { [Kind in EmailKind]: EmailInput<Kind> } = emailSamples(site);
	return renderEmail(kind, samples[kind]);
}

/** Headings as written (not upper-cased), and each table cell on its own line (React Email lays everything out in tables). */
const PLAIN_TEXT = {
	selectors: [
		{ selector: "h1", options: { uppercase: false } },
		{ selector: "td", format: "block", options: { leadingLineBreaks: 1, trailingLineBreaks: 1 } },
	],
};
