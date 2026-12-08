/** @jsxRuntime automatic */
import { EmailHeading, EmailLayout, EmailParagraph, displayText, type Email, type SignInCodeEmailProps } from "#email";

/** The passwordless sign-in code. One job: the code, big, and how long it lasts. */
function SignInCode({ tokens, site, code, expiresInMinutes }: SignInCodeEmailProps) {
	return (
		<EmailLayout tokens={tokens} site={site} preview={`Your ${site.name} sign-in code is ${code}.`}>
			<EmailHeading tokens={tokens}>Your sign-in code</EmailHeading>
			<EmailParagraph tokens={tokens}>
				<span style={{ ...displayText(tokens), fontSize: "32px", letterSpacing: "6px" }}>{code}</span>
			</EmailParagraph>
			<EmailParagraph tokens={tokens} muted>
				It expires in {expiresInMinutes} minutes. If you didn't ask for it, you can ignore this email.
			</EmailParagraph>
		</EmailLayout>
	);
}

export const signInCodeEmail: Email<SignInCodeEmailProps> = {
	Body: SignInCode,
	subject: ({ site, code }) => `${code} is your ${site.name} sign-in code`,
};
