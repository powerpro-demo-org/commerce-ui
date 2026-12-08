import type { StoreSite } from "@commerce/lib";
import { THEME_TOKENS, type TemplateTheme, type ThemeTokens } from "./tokens";

export interface ResolvedTheme {
	/** `:root{…}` declaring every contract token; safe to inline in a <style> element. */
	css: string;
	fontStylesheets: string[];
}

const MAX_VALUE_LENGTH = 200;
/** Characters that could end the declaration, the rule or the <style> element. */
const UNSAFE_VALUE = /[<>{};\\]/;

function isSafeValue(value: unknown): value is string {
	return typeof value === "string" && value.trim() !== "" && value.length <= MAX_VALUE_LENGTH && !UNSAFE_VALUE.test(value);
}

function isStylesheetUrl(value: unknown): value is string {
	if (typeof value !== "string") return false;
	try {
		return new URL(value).protocol === "https:";
	} catch {
		return false;
	}
}

/** The template's defaults with the site's overrides applied (R5): contract tokens with safe values only, the rest dropped. */
export function mergeTokens(defaults: ThemeTokens, overrides: Readonly<Record<string, unknown>>): ThemeTokens {
	const merged = { ...defaults };
	for (const token of THEME_TOKENS) {
		const value = overrides[token];
		if (isSafeValue(value)) merged[token] = value;
	}
	return merged;
}

export function themeCss(tokens: ThemeTokens): string {
	return `:root{${THEME_TOKENS.map((token) => `--${token}:${tokens[token]}`).join(";")}}`;
}

/** Site settings over the template's theme. The site's font stylesheets replace the template's only when it lists any valid ones. */
export function resolveTheme(template: TemplateTheme, site: Pick<StoreSite, "theme" | "fontStylesheets">): ResolvedTheme {
	const siteFonts = site.fontStylesheets.filter(isStylesheetUrl);
	return {
		css: themeCss(mergeTokens(template.tokens, site.theme)),
		fontStylesheets: siteFonts.length > 0 ? siteFonts : [...template.fontStylesheets],
	};
}
