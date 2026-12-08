"use memo";

import { checkoutProgress } from "@core/checkout-progress";
import { formatMoney } from "@core/format";
import { useMarketHref } from "@core/market";
import { StorefrontLink } from "@core/storefront-link";
import type { CheckoutPageProps } from "@template";
import { AddressSection } from "../checkout/address-section";
import { ContactSection } from "../checkout/contact-section";
import { OrderReview } from "../checkout/order-review";
import { PaymentSection } from "../checkout/payment-section";
import { ShippingSection } from "../checkout/shipping-section";
import { addressFromForm } from "../address/address-fields";
import { useRef } from "react";

/**
 * One page, four sections. Contact, shipping and payment save as they are picked (the summary follows: the
 * database recomputes); the address is read from its form and saved with the order.
 */
export function BotanicalCheckout({ cart, customer, options, actions, addressLookup }: CheckoutPageProps) {
	const href = useMarketHref();
	const progress = checkoutProgress(cart);
	const addressForm = useRef<HTMLFormElement>(null);
	const placeOrder = () => {
		const form = addressForm.current;
		// The browser points at the first missing field.
		if (!form || !form.reportValidity()) return;
		actions.placeOrder(addressFromForm(new FormData(form), cart.shippingAddress?.countryCode ?? ""));
	};
	return (
		<div className="mx-auto max-w-7xl px-4 py-12 md:px-16">
			<StorefrontLink href={href("/cart")} className="text-muted-foreground text-sm hover:underline">
				← Back to cart
			</StorefrontLink>
			<h1 className="font-display text-heading mt-4 text-4xl md:text-5xl">Checkout</h1>
			{actions.error ? (
				<p role="alert" className="border-highlight mt-6 rounded-sm border px-4 py-3 text-[15px]">
					{actions.error}
				</p>
			) : null}
			<div className="mt-10 grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_400px]">
				<div>
					<ContactSection email={cart.email} customer={customer} actions={actions} />
					<AddressSection address={cart.shippingAddress} customer={customer} actions={actions} addressLookup={addressLookup} formRef={addressForm} />
					<ShippingSection cart={cart} options={options.shippingOptions} actions={actions} />
					<PaymentSection cart={cart} providers={options.paymentProviders} progress={progress} actions={actions} />
					<button
						type="button"
						disabled={!progress.ready || actions.busy}
						onClick={placeOrder}
						className="bg-primary text-primary-foreground rounded-pill mt-8 flex h-14 w-full items-center justify-center text-[17px] font-semibold disabled:opacity-50"
					>
						{actions.busy ? "Working…" : `Place order · ${formatMoney(cart.totals.total, cart.region.currencyCode)}`}
					</button>
					{!progress.ready ? <p className="text-muted-foreground mt-3 text-center text-sm">Complete contact, shipping and payment to place your order.</p> : null}
				</div>
				<aside aria-label="Order summary" className="bg-card border-border rounded-lg border p-6 lg:sticky lg:top-6">
					<h2 className="font-display text-heading text-2xl">Summary</h2>
					<div className="mt-2">
						<OrderReview source={cart} items={cart.items} />
					</div>
				</aside>
			</div>
		</div>
	);
}
