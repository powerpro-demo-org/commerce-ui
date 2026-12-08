import type { StoreAddress, StoreCustomer, StoreCustomerOrders, StoreOrder } from "@commerce/lib";
import { doorCall, doorForm, doorQuery, doorAction, type DoorResult } from "../door/door.server";
import { ACTION, FORM, QUERY } from "../door/items";

/*
 * The shopper's account on the door, with their session token: signing in is the platform's (a code mailed to them;
 * the same session becomes the account's, with a new token), reads are commerce's queries, the profile and address book
 * commerce's forms (whose rows are theirs is the tables' RLS).
 */

/** StoreAddress as commerce keeps it (customer_address.address, cart.shipping_address): snake_case. */
const storedAddress = (address: StoreAddress) => ({
	first_name: address.firstName ?? null,
	last_name: address.lastName ?? null,
	company: address.company ?? null,
	address_1: address.address1 ?? null,
	address_2: address.address2 ?? null,
	city: address.city ?? null,
	postal_code: address.postalCode ?? null,
	province_code: address.provinceCode ?? null,
	country_code: address.countryCode,
	phone: address.phone ?? null,
});

export const customerApi = {
	/** Mails a 6-digit code. */
	sendCode: (token: string, email: string) => doorCall<{ sent: true }>("sign-in/code", token, { email }),
	/** Signs the session in: the same session (its cart stays), a new token. */
	signIn: (token: string, email: string, code: string) => doorCall<{ token: string }>("sign-in", token, { email, code }),
	signOut: (token: string) => doorCall("session", token, undefined, "DELETE"),
	/** null when signed out (no session, an anonymous one, or one the door no longer knows). */
	get: async (token: string | null): Promise<StoreCustomer | null> => {
		if (!token) return null;
		const result = await doorQuery<StoreCustomer | null>(token, QUERY.me, "customer_get");
		return result.ok ? result.value : null;
	},
	update: (token: string, customerId: string, profile: { firstName: string; lastName: string; phone: string }) =>
		doorForm(token, {
			id: FORM.profile.id,
			button: FORM.profile.save,
			rowId: customerId,
			fields: { first_name: profile.firstName || null, last_name: profile.lastName || null, phone: profile.phone || null },
		}),
	orders: (token: string, page: { limit: number; offset: number }): Promise<DoorResult<StoreCustomerOrders>> => doorQuery(token, QUERY.myOrders, "customer_orders", page),
	/** Adds (no id) or edits an address. */
	saveAddress: (token: string, input: { id?: string; address: StoreAddress; isDefault?: boolean }) =>
		doorForm(token, { id: FORM.address.id, button: FORM.address.save, rowId: input.id, fields: { address: storedAddress(input.address), is_default: input.isDefault === true } }),
	deleteAddress: (token: string, addressId: string) => doorForm(token, { id: FORM.address.id, button: FORM.address.remove, rowId: addressId }),
	/** One order this session placed, or the signed-in account's. */
	order: (token: string, orderId: string): Promise<DoorResult<StoreOrder>> => doorQuery(token, QUERY.order, "customer_order", { orderId }),
	/** Asks to cancel one of their orders (the store's order process decides); answers the order as it now stands. */
	requestCancel: async (token: string, orderId: string): Promise<DoorResult<StoreOrder>> => {
		const result = await doorAction<{ order: StoreOrder }>(token, ACTION.orderCancel, { orderId });
		return result.ok ? { ok: true, value: result.value.order } : result;
	},
};
