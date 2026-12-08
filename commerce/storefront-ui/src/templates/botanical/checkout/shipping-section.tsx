import type { StoreCart, StoreShippingOption } from "@commerce/lib";
import { formatMoney } from "@core/format";
import type { CheckoutActions } from "@template";
import { CheckoutSection } from "./checkout-section";
import { ChoiceList } from "./choice-list";

type ShippingSectionProps = { cart: StoreCart; options: readonly StoreShippingOption[]; actions: CheckoutActions };

export function ShippingSection({ cart, options, actions }: ShippingSectionProps) {
	const selected = cart.shippingMethods[0]?.shippingOptionId ?? null;
	return (
		<CheckoutSection step={3} title="Shipping" done={selected !== null}>
			{options.length === 0 ? (
				<p className="text-muted-foreground">We don't ship to this country yet.</p>
			) : (
				<ChoiceList
					legend="Shipping method"
					choices={options.map((option) => ({ id: option.id, label: option.name, detail: formatMoney(option.amount, cart.region.currencyCode) }))}
					selected={selected}
					disabled={actions.busy}
					onSelect={actions.setShippingMethod}
				/>
			)}
		</CheckoutSection>
	);
}
