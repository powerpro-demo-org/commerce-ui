import type { TemplateEmails } from "#email";
import { signInCodeEmail } from "./sign-in-code";

export const botanicalEmails: TemplateEmails = {
	signInCode: signInCodeEmail,
};
