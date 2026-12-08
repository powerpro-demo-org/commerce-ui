"use memo";

import type { SignInPageProps } from "@template";
import { Field, submitButton } from "../checkout/field";

/** Passwordless: an email, then the 6-digit code mailed to it. The first sign-in creates the account. */
export function BotanicalSignIn({ actions }: SignInPageProps) {
	const sentTo = actions.codeSentTo;
	return (
		<div className="mx-auto max-w-md px-4 py-16">
			<h1 className="font-display text-heading text-4xl">Sign in</h1>
			{sentTo ? (
				<>
					<p className="text-muted-foreground mt-4 leading-relaxed">
						We sent a 6-digit code to <span className="text-foreground font-medium">{sentTo}</span>. It expires in 10 minutes.
					</p>
					{/* Keyed: same tree position as the email form, so React would otherwise reuse its <input> and keep the email. */}
					<form
						key="code"
						className="mt-8 flex flex-col gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							const code = new FormData(event.currentTarget).get("code");
							if (typeof code === "string" && code.trim()) actions.verify(code.trim());
						}}
					>
						<Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} placeholder="000000" required autoFocus className="text-center" />
						<button type="submit" disabled={actions.busy} className={submitButton}>
							{actions.busy ? "Signing in…" : "Sign in"}
						</button>
					</form>
					<div className="text-muted-foreground mt-6 flex gap-6 text-sm">
						<button type="button" disabled={actions.busy} onClick={() => actions.sendCode(sentTo)} className="underline-offset-4 hover:underline">
							Send a new code
						</button>
						<button type="button" disabled={actions.busy} onClick={actions.useAnotherEmail} className="underline-offset-4 hover:underline">
							Use another email
						</button>
					</div>
				</>
			) : (
				<>
					<p className="text-muted-foreground mt-4 leading-relaxed">Enter your email and we'll send you a code. No password needed — new here? This creates your account.</p>
					<form
						key="email"
						className="mt-8 flex flex-col gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							const email = new FormData(event.currentTarget).get("email");
							if (typeof email === "string" && email.trim()) actions.sendCode(email.trim());
						}}
					>
						<Field label="Email" name="email" type="email" autoComplete="email" required autoFocus />
						<button type="submit" disabled={actions.busy} className={submitButton}>
							{actions.busy ? "Sending…" : "Send code"}
						</button>
					</form>
				</>
			)}
			{actions.error ? (
				<p role="alert" className="border-highlight mt-6 rounded-sm border px-4 py-3 text-[15px]">
					{actions.error}
				</p>
			) : null}
		</div>
	);
}
