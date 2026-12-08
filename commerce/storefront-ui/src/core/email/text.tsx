/** @jsxRuntime automatic */
import type { PropsWithChildren } from "react";
import { Heading } from "@react-email/heading";
import { Text } from "@react-email/text";
import type { ThemeTokens } from "#theme";
import { bodyText, displayText, mutedText } from "./styles";

type Tokens = { tokens: ThemeTokens };

/** The email's headline. */
export function EmailHeading({ tokens, children }: PropsWithChildren<Tokens>) {
	return (
		<Heading as="h1" style={{ ...displayText(tokens), fontSize: "24px", lineHeight: "30px", margin: "0 0 8px" }}>
			{children}
		</Heading>
	);
}

/** A paragraph; `muted` for the secondary ones. */
export function EmailParagraph({ tokens, muted, children }: PropsWithChildren<Tokens & { muted?: boolean }>) {
	return <Text style={{ ...(muted ? mutedText(tokens) : bodyText(tokens)), margin: "0 0 12px" }}>{children}</Text>;
}
