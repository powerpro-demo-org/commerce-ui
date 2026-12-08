import type { TemplateTheme } from "@theme";

/** Botani Brews on the design canvas ("Theme tokens" artboard, Botani column). Sites override any of these via commerce.site.theme. */
export const botanicalTheme: TemplateTheme = {
	tokens: {
		background: "#F5F0E6",
		foreground: "#1D2A22",
		card: "#FBF8F2",
		"card-foreground": "#1D2A22",
		primary: "#23493A",
		"primary-foreground": "#F5F0E6",
		secondary: "#E4EBD9",
		"secondary-foreground": "#23493A",
		muted: "#E7DFCB",
		"muted-foreground": "#4F5B53",
		accent: "#EEF2E8",
		"accent-foreground": "#1D2A22",
		border: "#DDD5C4",
		input: "#C9BFA8",
		ring: "#23493A",
		highlight: "#A9481F",
		"highlight-foreground": "#FFFFFF",
		heading: "#23493A",
		radius: "16px",
		"radius-pill": "999px",
		"font-display": "'Fraunces', Georgia, serif",
		"font-body": "'Instrument Sans', system-ui, sans-serif",
		"display-weight": "500",
		"display-tracking": "-0.02em",
		"display-transform": "none",
	},
	fontStylesheets: [
		"https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Instrument+Sans:wght@400;500;600&display=swap",
	],
};
