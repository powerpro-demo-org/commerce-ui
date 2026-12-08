import type { StoreCustomer } from "@commerce/lib";
import { useEffect } from "react";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import type { CheckoutActions } from "@template";
import { CheckoutSection } from "./checkout-section";
import { Field } from "./field";

export function ContactSection({ email, customer, actions }: { email: string | null; customer: StoreCustomer | null; actions: CheckoutActions }) {
	const href = useMarketHref();
	if (customer) return <SignedInContact email={email} customer={customer} actions={actions} />;
	const saveEmail = (input: unknown) => {
		if (!(input instanceof HTMLInputElement) || !input.checkValidity()) return;
		const value = input.value.trim();
		if (value && value !== email) actions.setEmail(value);
	};
	return (
		<CheckoutSection step={1} title="Contact" done={!!email}>
			<p className="text-muted-foreground -mt-2 mb-4 text-sm">
				Have an account?{" "}
				<StorefrontLink href={href("/account?returnTo=/checkout")} className="text-foreground font-medium underline underline-offset-4">
					Sign in
				</StorefrontLink>
			</p>
			{/* Saved when the shopper leaves the field (or presses Enter), once it is a valid, changed email. */}
			<form
				onSubmit={(event) => {
					event.preventDefault();
					saveEmail(event.currentTarget.elements.namedItem("email"));
				}}
			>
				<Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={email ?? ""} onBlur={(event) => saveEmail(event.currentTarget)} />
			</form>
		</CheckoutSection>
	);
}

/**
 * Signed in: the account's email is the contact, no form. A cart started while signed in, or attached at
 * sign-in, already carries an email; a cart without one (started before that rule) takes the account's.
 */
function SignedInContact({ email, customer, actions }: { email: string | null; customer: StoreCustomer; actions: CheckoutActions }) {
	const missing = !email;
	useEffect(() => {
		if (missing) actions.setEmail(customer.email);
		// Once per cart without an email; actions is a new object every render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [missing, customer.email]);
	return (
		<CheckoutSection step={1} title="Contact" done={!!email}>
			<p className="text-muted-foreground text-sm">
				Signed in as <span className="text-foreground font-medium">{customer.email}</span>
				{email && email !== customer.email ? (
					<>
						{" "}
						· order updates go to <span className="text-foreground font-medium">{email}</span>
					</>
				) : null}
			</p>
		</CheckoutSection>
	);
}
