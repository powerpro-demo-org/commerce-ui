import type { ComponentType, PropsWithChildren } from "react";
import type {
	StoreAddress,
	StoreAddressReview,
	StoreAddressSuggestion,
	StoreCart,
	StoreCheckoutOptions,
	StoreCustomer,
	StoreCustomerOrders,
	StoreOrder,
	StorePlaceAddress,
	StoreProduct,
	StoreSite,
} from "@commerce/lib";
import type { TemplateEmails } from "#email";
import type { TemplateTheme } from "./theme";

/*
 * A template = page-level components + its own theme defaults. The app's routes only load data (DTOs)
 * and hand it to the current template; templates never fetch, route or read the URL. Internal links
 * go through useMarketHref(), and the app wraps pages in MarketProvider + StorefrontLinkProvider.
 * Pages join this interface as they are built (collection and content in later phases).
 */

/**
 * Changes are the app's job (it owns the router, the cookies and the API); templates get callbacks and
 * render `busy` / `error`.
 */
export interface ActionState {
	/** A change is in flight: disable the controls it would conflict with. */
	busy: boolean;
	/** The last change's failure, in words for the shopper. */
	error: string | null;
}

/** Each cart change replaces the cart shown everywhere once it lands. */
export type CartChange = ActionState;

export interface CartActions extends CartChange {
	/** 0 removes the line. */
	updateQuantity(lineId: string, quantity: number): void;
	addPromotionCode(code: string): void;
	removePromotionCode(code: string): void;
}

/**
 * A typed address is checked before it is saved. When the check finds something, the save waits for the
 * shopper: they pick the suggestion or keep theirs (saving that one again with `confirmed`), or edit.
 */
export interface AddressReviewState {
	review: StoreAddressReview | null;
	/** Back to the form (to edit what they typed). */
	dismissReview(): void;
}

/** Options for saving an address. */
export interface AddressSaveOptions {
	/** The shopper already settled this address (picked from the review, or a saved one): skip the check. */
	confirmed?: boolean;
}

/**
 * Street-line autocomplete. The app keeps the lookup session (one per picked suggestion, as the provider
 * bills it); the template shows the suggestions and fills the form with the picked address.
 */
export interface AddressLookup {
	/** Empty when there is nothing to suggest (or lookup is unavailable). Rejects with an AbortError when `signal` aborts. */
	suggest(input: string, countryCode: string, signal?: AbortSignal): Promise<StoreAddressSuggestion[]>;
	/** The picked suggestion's address parts; null: leave the form as typed. */
	pick(placeId: string): Promise<StorePlaceAddress | null>;
	/** Who provides the suggestions, shown with them (their terms require it). */
	attribution: string;
}

/**
 * Contact, shipping and payment save as the shopper picks them. The shipping address is only checked on
 * request (verifyAddress: a review, or `addressVerified`) and saved with the order, checked or not.
 */
export interface CheckoutActions extends CartChange, AddressReviewState {
	setEmail(email: string): void;
	verifyAddress(address: StoreAddress): void;
	/** The last check found nothing to settle. */
	addressVerified: boolean;
	setShippingMethod(optionId: string): void;
	selectPaymentProvider(providerId: string): void;
	/** Saves the shipping address, then places the order. On success the app navigates to the order confirmation. */
	placeOrder(shippingAddress: StoreAddress): void;
}

export interface AddToCart extends CartChange {
	add(variantId: string, quantity: number): void;
}

/** Passwordless sign-in: email -> mailed 6-digit code. On success the app navigates on (account or back to checkout). */
export interface SignInActions extends ActionState {
	/** The email a code was just sent to: show the code step. null: show the email step. */
	codeSentTo: string | null;
	sendCode(email: string): void;
	verify(code: string): void;
	/** Back to the email step (typo, or another address). */
	useAnotherEmail(): void;
}

export interface AccountActions extends ActionState {
	/** The last profile save landed. */
	saved: boolean;
	updateProfile(profile: { firstName: string; lastName: string; phone: string }): void;
	signOut(): void;
}

/** One of the shopper's orders. `requestCancel` asks to cancel it (offer it while order.cancelable); the store decides. */
export interface AccountOrderActions extends ActionState {
	requestCancel(): void;
}

/** The account's address book. `saved`: the last save or removal landed (close the form). */
export interface AddressBookActions extends ActionState, AddressReviewState {
	saved: boolean;
	/** Adds an address, or edits the one with `id`; `isDefault` makes it the default. */
	save(address: StoreAddress, options: AddressSaveOptions & { id?: string; isDefault?: boolean }): void;
	remove(id: string): void;
}

export interface ShellProps {
	site: StoreSite;
	/** null until the shopper adds something. */
	cart: StoreCart | null;
	/** The mini-cart drawer; the app opens it after a successful add. */
	miniCart: { open: boolean; onOpenChange(open: boolean): void };
}

export interface HomePageProps {
	products: StoreProduct[];
}

export interface ProductPageProps {
	product: StoreProduct;
	addToCart: AddToCart;
}

export interface CartPageProps {
	cart: StoreCart | null;
	actions: CartActions;
}

export interface CheckoutPageProps {
	cart: StoreCart;
	/** The signed-in customer, or null: the contact step offers to sign in. */
	customer: StoreCustomer | null;
	options: StoreCheckoutOptions;
	actions: CheckoutActions;
	addressLookup: AddressLookup;
}

export interface OrderPageProps {
	order: StoreOrder;
}

export interface SignInPageProps {
	actions: SignInActions;
}

export interface AccountPageProps {
	customer: StoreCustomer;
	/** One page of their orders, newest first (guest orders with their email included). */
	orders: StoreCustomerOrders;
	/** 1-based; other pages are at /account?page=N. */
	page: number;
	actions: AccountActions;
}

export interface AccountAddressesPageProps {
	/** Their book is customer.addresses. */
	customer: StoreCustomer;
	/** Lowercase ISO codes the store ships to (its regions'): the address form's country choices. */
	countries: string[];
	actions: AddressBookActions;
	addressLookup: AddressLookup;
}

/** One of the customer's orders, seen from their account (not the just-placed confirmation). */
export interface AccountOrderPageProps {
	order: StoreOrder;
	actions: AccountOrderActions;
}

export interface StorefrontTemplate {
	/** Matches commerce.site.template. */
	id: string;
	theme: TemplateTheme;
	/** Its shopper emails (commerce renders and sends them through the "./emails" entry). */
	emails: TemplateEmails;
	/** Announcement bar, header and footer around every page; `children` is the page. */
	Shell: ComponentType<PropsWithChildren<ShellProps>>;
	pages: {
		Home: ComponentType<HomePageProps>;
		Product: ComponentType<ProductPageProps>;
		Cart: ComponentType<CartPageProps>;
		Checkout: ComponentType<CheckoutPageProps>;
		Order: ComponentType<OrderPageProps>;
		SignIn: ComponentType<SignInPageProps>;
		Account: ComponentType<AccountPageProps>;
		AccountOrder: ComponentType<AccountOrderPageProps>;
		AccountAddresses: ComponentType<AccountAddressesPageProps>;
	};
}
