import type { StoreCart, StorePaymentProvider } from "@commerce/lib";
import type { CheckoutProgress } from "@core/checkout-progress";
import type { CheckoutActions } from "@template";
import { CheckoutSection } from "./checkout-section";
import { ChoiceList } from "./choice-list";

type PaymentSectionProps = { cart: StoreCart; providers: readonly StorePaymentProvider[]; progress: CheckoutProgress; actions: CheckoutActions };

export function PaymentSection({ cart, providers, progress, actions }: PaymentSectionProps) {
	const selected = progress.payment ? (cart.paymentSession?.providerId ?? null) : null;
	return (
		<CheckoutSection step={4} title="Payment" done={progress.payment}>
			{progress.paymentOutdated ? (
				<p role="status" className="border-highlight mb-4 rounded-sm border px-4 py-3 text-[15px]">
					Your total changed. Choose how to pay again to confirm the new amount.
				</p>
			) : null}
			{providers.length === 0 ? (
				<p className="text-muted-foreground">No payment method is available right now.</p>
			) : (
				<ChoiceList
					legend="Payment method"
					choices={providers.map((provider) => ({ id: provider.id, label: provider.name }))}
					selected={selected}
					disabled={actions.busy || !progress.shipping}
					onSelect={actions.selectPaymentProvider}
				/>
			)}
			{!progress.shipping ? <p className="text-muted-foreground mt-3 text-sm">Choose shipping first: it is part of the total you pay.</p> : null}
		</CheckoutSection>
	);
}
