import type { LoaderFunctionArgs } from "react-router";
import { isPreviewKind, renderPreview } from "../lib/dev/email-preview.server";

/**
 * Dev only (routes.ts): one email rendered from sample data in the site's template, as the shopper's inbox gets it.
 * ?format=text: its plain-text part.
 */
export async function loader({ params, request }: LoaderFunctionArgs) {
	if (!isPreviewKind(params.kind)) throw new Response(`There is no "${params.kind}" email`, { status: 404 });
	const email = await renderPreview(params.kind, request);
	const asText = new URL(request.url).searchParams.get("format") === "text";
	return new Response(asText ? email.text : email.html, { headers: { "content-type": `${asText ? "text/plain" : "text/html"}; charset=utf-8` } });
}
