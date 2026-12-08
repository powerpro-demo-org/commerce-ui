import { db } from "@commerce/dev";
import { CUSTOMERS, random } from "./plan";

const FIRST_NAMES = ["Ada", "Grace", "Alan", "Edsger", "Barbara", "Donald", "Katherine", "Linus", "Margaret", "Tim", "Radia", "Ken"];
const LAST_NAMES = ["Lovelace", "Hopper", "Turing", "Dijkstra", "Liskov", "Knuth", "Johnson", "Torvalds", "Hamilton", "Berners", "Perlman", "Thompson"];
const ADDRESSES = [
	{ address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca" },
	{ address1: "1 Ocean Ave", city: "Los Angeles", postalCode: "90001", provinceCode: "ca" },
	{ address1: "200 Broadway", city: "New York", postalCode: "10038", provinceCode: "ny" },
	{ address1: "500 Congress Ave", city: "Austin", postalCode: "78701", provinceCode: "tx" },
	{ address1: "100 Pike St", city: "Seattle", postalCode: "98101", provinceCode: "wa" },
];

export interface Customer {
	/** The account (commerce.customer, the realm storefront's accounts). */
	id: string;
	email: string;
	address: { firstName: string; lastName: string; address1: string; city: string; postalCode: string; provinceCode: string; countryCode: string };
}

/**
 * Each customer's account: the row a shopper's first sign-in on the public door adds (the realm storefront's account
 * table), written here directly, so no sign-in mail goes out; the same on a second run.
 */
export async function signInCustomers(): Promise<Customer[]> {
	const rng = random(7);
	const customers: Customer[] = [];
	for (let index = 0; index < CUSTOMERS; index++) {
		const firstName = rng.pick(FIRST_NAMES);
		const lastName = rng.pick(LAST_NAMES);
		const address = rng.pick(ADDRESSES);
		// Resend's test inbox: it refuses example.com, and accepts a label per customer (user's choice, TASK-42).
		const email = `delivered+${firstName}.${lastName}.${index}@resend.dev`.toLowerCase();
		const [{ id }] = await db("commerce.customer")
			.insert({ email, first_name: firstName, last_name: lastName })
			.onConflict("email")
			.merge(["first_name", "last_name"])
			.returning("id");
		customers.push({ id, email, address: { firstName, lastName, ...address, countryCode: "us" } });
	}
	return customers;
}
