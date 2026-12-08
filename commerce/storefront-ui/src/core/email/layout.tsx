/** @jsxRuntime automatic */
import type { PropsWithChildren } from "react";
import { Body } from "@react-email/body";
import { Container } from "@react-email/container";
import { Head } from "@react-email/head";
import { Html } from "@react-email/html";
import { Img } from "@react-email/img";
import { Preview } from "@react-email/preview";
import { Section } from "@react-email/section";
import { Text } from "@react-email/text";
import { displayText } from "./styles";
import type { EmailProps } from "./types";

export interface EmailLayoutProps extends EmailProps {
	/** The inbox's preview line, after the subject. */
	preview: string;
}

/** The page every shopper email sits on: the brand on top, a card in the theme's colors, the email inside. */
export function EmailLayout({ tokens, site, preview, children }: PropsWithChildren<EmailLayoutProps>) {
	return (
		<Html lang="en">
			<Head />
			<Preview>{preview}</Preview>
			<Body style={{ margin: 0, padding: "24px 12px", backgroundColor: tokens.background, fontFamily: tokens["font-body"], color: tokens.foreground }}>
				<Container style={{ maxWidth: "560px", backgroundColor: tokens.card, border: `1px solid ${tokens.border}`, borderRadius: tokens.radius, padding: "28px" }}>
					<Section style={{ paddingBottom: "20px" }}>
						<Brand {...{ tokens, site }} />
					</Section>
					{children}
				</Container>
			</Body>
		</Html>
	);
}

function Brand({ tokens, site }: EmailProps) {
	if (site.logoUrl) return <Img src={site.logoUrl} alt={site.name} height="32" />;
	return <Text style={{ ...displayText(tokens), fontSize: "20px", margin: 0 }}>{site.name}</Text>;
}
