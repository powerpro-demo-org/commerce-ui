import type { StoreCustomer } from "@commerce/lib";
import type { AccountActions } from "@template";
import { Field, submitButton } from "../checkout/field";

const text = (form: FormData, key: string) => {
	const value = form.get(key);
	return typeof value === "string" ? value.trim() : "";
};

export function ProfileForm({ customer, actions }: { customer: StoreCustomer; actions: AccountActions }) {
	return (
		<form
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				const form = new FormData(event.currentTarget);
				actions.updateProfile({ firstName: text(form, "firstName"), lastName: text(form, "lastName"), phone: text(form, "phone") });
			}}
		>
			<div className="grid gap-4 sm:grid-cols-2">
				<Field label="First name" name="firstName" autoComplete="given-name" defaultValue={customer.firstName ?? ""} />
				<Field label="Last name" name="lastName" autoComplete="family-name" defaultValue={customer.lastName ?? ""} />
			</div>
			<Field label="Phone (optional)" name="phone" type="tel" autoComplete="tel" defaultValue={customer.phone ?? ""} />
			<p className="text-muted-foreground text-sm">
				Email: <span className="text-foreground">{customer.email}</span> (you sign in with it)
			</p>
			<div className="flex items-center gap-4">
				<button type="submit" disabled={actions.busy} className={submitButton}>
					Save
				</button>
				{actions.saved && !actions.busy ? (
					<span role="status" className="text-muted-foreground text-sm">
						Saved
					</span>
				) : null}
			</div>
		</form>
	);
}
