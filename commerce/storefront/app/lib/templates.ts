import { botanical, type StorefrontTemplate } from "@commerce/storefront-ui";

/** Every template this app can render, by commerce.site.template. Adding one = one entry here. */
const templates: Readonly<Record<string, StorefrontTemplate>> = { [botanical.id]: botanical };

export function templateFor(id: string): StorefrontTemplate {
	const template = templates[id];
	if (!template) throw new Error(`commerce.site.template "${id}" is not a template this storefront knows (${Object.keys(templates).join(", ")})`);
	return template;
}
