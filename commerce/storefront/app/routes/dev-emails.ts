import type { LoaderFunctionArgs } from "react-router";
import { PREVIEW_KINDS, renderPreview } from "../lib/dev/email-preview.server";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Dev only (routes.ts): every shopper email of the site's template side by side, each with its subject and text part. */
export async function loader({ request }: LoaderFunctionArgs) {
	const sections = await Promise.all(
		PREVIEW_KINDS.map(async (kind) => {
			const { subject } = await renderPreview(kind, request);
			return `<section>
<h2>${kind} <small>${escapeHtml(subject)}</small></h2>
<p><a href="/_emails/${kind}">HTML</a> · <a href="/_emails/${kind}?format=text">Text</a></p>
<iframe src="/_emails/${kind}" title="${kind}"></iframe>
</section>`;
		}),
	);
	const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Emails</title><style>
body{margin:0;padding:24px;font:14px system-ui,sans-serif;background:#eee}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(620px,1fr));gap:24px}
h2{margin:0 0 4px;font-size:16px}small{font-weight:400;color:#555}p{margin:0 0 8px}
iframe{width:100%;height:900px;border:1px solid #ccc;background:#fff}
</style></head><body><h1>Shopper emails (sample data, this site's template and theme)</h1><main>${sections.join("")}</main></body></html>`;
	return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
}
