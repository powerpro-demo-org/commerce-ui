/**
 * The frozen theme token contract (backlog/docs/designs/2026-09-29-storefront-template-architecture.zh.md §5).
 * Each name is a CSS custom property without its leading "--". A new token needs both brands on the
 * design canvas first. Radius steps, card surfaces and text on dark bands are derived in theme.css, not tokens.
 */
export const THEME_TOKENS = [
	// shadcn semantic colors, so the shadcn primitives (src/ui) pick the theme up unchanged
	"background",
	"foreground",
	"card",
	"card-foreground",
	"primary",
	"primary-foreground",
	"secondary",
	"secondary-foreground",
	"muted",
	"muted-foreground",
	"accent",
	"accent-foreground",
	"border",
	"input",
	"ring",
	// storefront colors
	"highlight",
	"highlight-foreground",
	"heading",
	// shape
	"radius",
	"radius-pill",
	// type
	"font-display",
	"font-body",
	"display-weight",
	"display-tracking",
	"display-transform",
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];

export type ThemeTokens = Record<ThemeToken, string>;

/** A template's own look: a value for every contract token, and the stylesheets that load its fonts. */
export interface TemplateTheme {
	tokens: ThemeTokens;
	fontStylesheets: readonly string[];
}
