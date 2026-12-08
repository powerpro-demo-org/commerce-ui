import type { StoreAddress, StoreCart } from "@commerce/lib";

/*
 * Which checkout steps a cart has done -- the same requirements commerce.checkout_require_payable
 * enforces when the order is placed (this is for showing progress; the database has the final say).
 */

const REQUIRED_ADDRESS_FIELDS = ["firstName", "lastName", "address1", "city", "postalCode", "countryCode"] as const satisfies readonly (keyof StoreAddress)[];

export function isCompleteAddress(address: StoreAddress | null): boolean {
	return !!address && REQUIRED_ADDRESS_FIELDS.every((field) => !!address[field]);
}

export interface CheckoutProgress {
	contact: boolean;
	address: boolean;
	shipping: boolean;
	/**
	 * A payment session for exactly the current total (a cart change after choosing needs a new one). It need
	 * not be authorized yet: a provider like Stripe authorizes on its own page, after "Place order".
	 */
	payment: boolean;
	/** The shopper chose how to pay, but the total changed since. */
	paymentOutdated: boolean;
	/** Every step but the address, which is saved with the order (the form checks it is complete). */
	ready: boolean;
}

export function checkoutProgress(cart: StoreCart): CheckoutProgress {
	const session = cart.paymentSession; // the live one: canceled sessions never reach the storefront
	const payment = !!session && session.amount === cart.totals.total;
	const progress = {
		contact: !!cart.email,
		address: isCompleteAddress(cart.shippingAddress),
		shipping: cart.shippingMethods.length > 0,
		payment,
		paymentOutdated: !!session && !payment,
	};
	return { ...progress, ready: cart.items.length > 0 && progress.contact && progress.shipping && payment };
}
