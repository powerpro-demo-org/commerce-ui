import type { ChannelOrderImportResult, StoreCart, StoreOrder } from "@commerce/lib";
import { db } from "@commerce/dev";
import type { Customer } from "./customers";
import type { Line, PlannedOrder } from "./plan";
import { sample } from "./sample";

const MARKETPLACE_PRICE: Record<string, number> = { "TEE-S": 25, "TEE-M": 25, "TOTE-1": 18, "HOOD-BLK": 54, "HOOD-GRY": 54 };
const MARKETPLACE_TAX = 0.08;
const MARKETPLACE_FEE = 0.15;
/** Marketplaces pay out about a week after the order. */
const SETTLES_AFTER_DAYS = 7;
const BUYER = { firstName: "Marketplace", lastName: "Buyer", address1: "1 Ocean Ave", city: "Los Angeles", postalCode: "90001", provinceCode: "ca", countryCode: "us" };

export interface Placed {
	plan: PlannedOrder;
	orderId: string;
	/** Signed in, for what only the shopper can do. Null: a marketplace buyer. */
	customer: Customer | null;
}

/** `select <call> as v`: one commerce SQL call. */
const callJson = async <T>(call: string, bindings: unknown[]): Promise<T> => (await db.raw<{ rows: { v: T }[] }>(`select ${call} as v`, bindings as never[])).rows[0].v;

/** One step of the cart by its id (schema/80-cart, 85-checkout): what the storefront's door actions call for its session's cart. */
const cartStep = (fn: string, cartId: string, input: Record<string, unknown>) => callJson<StoreCart>(`commerce.${fn}(?::uuid, ?::jsonb)`, [cartId, JSON.stringify(input)]);

/** The shopper's checkout, in SQL; checkout finds the customer by the order's email. */
async function storefrontOrder(plan: PlannedOrder, customer: Customer): Promise<string> {
	const cart = await callJson<StoreCart>("commerce.cart_create(?::jsonb)", [JSON.stringify({ countryCode: "us" })]);
	for (const line of plan.lines) await cartStep("cart_add_line_item", cart.id, { variantId: sample.variantBySku[line.sku], quantity: line.quantity });
	await cartStep("cart_update", cart.id, { email: customer.email, shippingAddress: customer.address, attribution: plan.source });
	await cartStep("cart_set_shipping_method", cart.id, { optionId: sample.usStandardShipping });
	await cartStep("cart_payment_session_init", cart.id, { providerId: sample.testProvider });
	const result = await callJson<{ order?: StoreOrder }>("commerce.cart_complete(?::uuid, null)", [cart.id]);
	if (!result.order) throw new Error(`Order ${plan.ref}: the test provider should place the order right away`);
	return result.order.id;
}

const marketplaceItem = ({ sku, quantity }: Line) => {
	const unitPrice = MARKETPLACE_PRICE[sku];
	return { sku, quantity, unitPrice: unitPrice.toFixed(2), taxes: [{ code: "US", name: "Sales tax", amount: (unitPrice * quantity * MARKETPLACE_TAX).toFixed(2) }] };
};

async function marketplaceOrder(plan: PlannedOrder, customer: Customer | null): Promise<string> {
	// The marketplace adapter's import: the sql action commerce.channel_order_import.
	const { orderId, order } = await callJson<ChannelOrderImportResult>("public.meta_action_call('commerce.channel_order_import', ?::jsonb)", [JSON.stringify({ channelId: sample.marketplace, input: {
		externalId: `DEMO-${plan.ref}`,
		currencyCode: "usd",
		email: customer?.email,
		shippingAddress: customer?.address ?? BUYER,
		fulfilledByChannel: plan.fate === "by_channel",
		items: plan.lines.map(marketplaceItem),
		shippingMethods: [{ name: "Standard", amount: "4.99" }],
	} })]);
	if (plan.daysAgo >= SETTLES_AFTER_DAYS) {
		const total = Number(order.totals.total);
		const transactions = [
			{ kind: "settlement", amount: total.toFixed(2), externalId: `DEMO-SET-${plan.ref}` },
			{ kind: "channel_fee", amount: (total * MARKETPLACE_FEE).toFixed(2), externalId: `DEMO-FEE-${plan.ref}`, note: "Referral fee" },
		];
		await callJson("commerce.channel_order_transactions_record(?::uuid, ?::jsonb)", [orderId, JSON.stringify(transactions)]);
	}
	return orderId;
}

export async function place(plan: PlannedOrder, customers: Customer[]): Promise<Placed> {
	const customer = plan.customer === null ? null : customers[plan.customer];
	if (plan.channel === "marketplace") return { plan, customer, orderId: await marketplaceOrder(plan, customer) };
	if (!customer) throw new Error(`Order ${plan.ref}: a storefront order needs a customer`);
	return { plan, customer, orderId: await storefrontOrder(plan, customer) };
}
