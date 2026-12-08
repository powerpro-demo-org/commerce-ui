import type { CSSProperties } from "react";
import type { ThemeTokens } from "#theme";

/** Inline styles from the theme's tokens, shared by the email blocks. */

export const bodyText = (tokens: ThemeTokens): CSSProperties => ({ fontFamily: tokens["font-body"], fontSize: "15px", lineHeight: "22px", color: tokens.foreground });

export const mutedText = (tokens: ThemeTokens): CSSProperties => ({ ...bodyText(tokens), color: tokens["muted-foreground"] });

export const displayText = (tokens: ThemeTokens): CSSProperties => ({
	fontFamily: tokens["font-display"],
	fontWeight: tokens["display-weight"],
	letterSpacing: tokens["display-tracking"],
	textTransform: tokens["display-transform"] as CSSProperties["textTransform"],
	color: tokens.heading,
});
