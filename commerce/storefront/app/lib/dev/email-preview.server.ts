import { renderEmailSample, type EmailKind, type RenderedEmail } from "@commerce/storefront-ui/emails";
import { commerceApi } from "../commerce-api.server";

/** The emails the preview shows, in the order it lists them. */
export const PREVIEW_KINDS: readonly EmailKind[] = ["signInCode"];

export function isPreviewKind(kind: string | undefined): kind is EmailKind {
	return PREVIEW_KINDS.includes(kind as EmailKind);
}

/** The email of this kind rendered from sample data, in this site's template and theme (as commerce would send it). */
export async function renderPreview(kind: EmailKind, request: Request): Promise<RenderedEmail> {
	const site = await commerceApi.getSite();
	return renderEmailSample(kind, { name: site.name, logoUrl: site.logoUrl, url: new URL(request.url).origin, template: site.template, theme: site.theme });
}
