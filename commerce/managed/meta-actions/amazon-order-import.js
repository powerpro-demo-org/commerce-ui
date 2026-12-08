// An Amazon order is new or changed (amazon.order_changed, from the hourly pull or Amazon's push): read it from the
// channel's connection and import it (commerce.channel_order_import -- idempotent on the order id, so a repeat answers
// the order already there and writes nothing). Only orders Amazon released to ship are imported: one still PENDING
// (payment not through) or canceled before we saw it is skipped -- when it becomes unshipped it changes again, and the
// next pull or push brings it. Later changes of an imported order (cancel, ship) are other facts, not re-imports.
// Amazon's failures: 429 / 5xx are thrown on (the run is retried), a refusal for good too (it lands in the dead letters
// with Amazon's words), and a refused authorization dead-letters at once (admins are told to authorize again).
const { api } = context;
const { channelId, orderId } = context.event;

const channel = await api.db.query.commerce.sales_channel.findFirst({ where: { id: channelId } });
if (!channel) throw new Error(`There is no sales channel ${channelId}`);
const already = await api.db.query.commerce.order.findFirst({ where: { sales_channel_id: channelId, external_id: orderId }, select: { id: true } });
if (already) return;
if (!channel.connection_physical_id) throw new Error(`${channel.name} has no connection to read Amazon orders through`);

// Who, where to, how it ships, what it brought in (lines come always).
const { order } = await api.connections[channel.connection_physical_id].getOrder({ orderId, includedData: ["BUYER", "RECIPIENT", "FULFILLMENT", "PROCEEDS"] });
const status = order.fulfillment?.fulfillmentStatus;
if (!["UNSHIPPED", "PARTIALLY_SHIPPED", "SHIPPED"].includes(status)) {
	api.log("info", `Amazon order ${orderId} is ${status}: not imported until Amazon releases it`);
	return;
}

// Money as Amazon sends it, decimal strings, added up without floats (6 decimals is more than any currency has).
const SCALE = 1000000n;
const micros = (amount) => {
	const [whole, fraction = ""] = String(amount ?? "0").replace("-", "").split(".");
	return BigInt(whole || "0") * SCALE + BigInt((fraction + "000000").slice(0, 6));
};
const decimal = (value) => {
	const fraction = (value % SCALE).toString().padStart(6, "0").replace(/0+$/, "");
	return `${value / SCALE}${fraction ? `.${fraction}` : ""}`;
};
// A line's breakdowns of one type, by subtype (a TAX or DISCOUNT split into ITEM and SHIPPING); undivided = ITEM.
const part = (item, type, subtype) => {
	let total = 0n;
	for (const breakdown of item.proceeds?.breakdowns ?? []) {
		if (breakdown.type !== type) continue;
		const details = breakdown.detailedBreakdowns ?? [];
		if (!details.length) total += subtype === "ITEM" ? micros(breakdown.subtotal?.amount) : 0n;
		for (const detail of details) if (detail.subtype === subtype) total += micros(detail.value?.amount);
	}
	return total;
};
const taxLines = (amount) => (amount > 0n ? [{ code: "amazon", name: "Tax", amount: decimal(amount) }] : []);

const isTaxInclusive = channel.config?.pricesIncludeTax === true;
let shipping = 0n;
let shippingDiscount = 0n;
let shippingTax = 0n;
const items = order.orderItems.map((item) => {
	shipping += part(item, "SHIPPING", "ITEM");
	shippingDiscount += part(item, "DISCOUNT", "SHIPPING");
	shippingTax += part(item, "TAX", "SHIPPING");
	return {
		externalId: item.orderItemId,
		sku: item.product?.sellerSku,
		title: item.product?.title,
		quantity: item.quantityOrdered,
		unitPrice: decimal(micros(item.product?.price?.unitPrice?.amount)),
		isTaxInclusive,
		discount: decimal(part(item, "DISCOUNT", "ITEM")),
		taxes: taxLines(part(item, "TAX", "ITEM")),
	};
});
const shippingMethods =
	shipping > 0n
		? [{ name: `Amazon ${(order.fulfillment?.fulfillmentServiceLevel ?? "standard").toLowerCase()}`, amount: decimal(shipping), isTaxInclusive, discount: decimal(shippingDiscount), taxes: taxLines(shippingTax) }]
		: [];

// commerce keeps a province as a code; a state Amazon spells out (Ontario, Bayern) stays in the metadata.
const address = order.recipient?.deliveryAddress;
const state = address?.stateOrRegion?.trim();
const stateIsCode = state && /^[A-Za-z0-9-]{1,10}$/.test(state);
const names = (address?.name ?? "").trim().split(/\s+/).filter(Boolean);
const shippingAddress = address?.countryCode
	? {
			firstName: names.slice(0, -1).join(" ") || names[0],
			lastName: names.length > 1 ? names[names.length - 1] : undefined,
			company: address.companyName,
			address1: address.addressLine1,
			address2: [address.addressLine2, address.addressLine3].filter(Boolean).join(", ") || undefined,
			city: address.city,
			postalCode: address.postalCode,
			provinceCode: stateIsCode ? state : undefined,
			countryCode: address.countryCode,
			phone: address.phone,
		}
	: undefined;

const currencyCode = order.proceeds?.grandTotal?.currencyCode ?? order.orderItems[0]?.product?.price?.unitPrice?.currencyCode;
await api.actions.call("commerce.channel_order_import", {
	channelId,
	input: {
		externalId: order.orderId,
		currencyCode,
		placedAt: order.createdTime,
		shipBy: order.fulfillment?.shipByWindow?.latestDateTime,
		email: order.buyer?.buyerEmail,
		shippingAddress,
		fulfilledByChannel: order.fulfillment?.fulfilledBy === "AMAZON",
		items,
		shippingMethods,
		metadata: {
			amazon: {
				marketplaceId: order.salesChannel?.marketplaceId,
				programs: order.programs ?? [],
				fulfillmentServiceLevel: order.fulfillment?.fulfillmentServiceLevel,
				buyerName: order.buyer?.buyerName,
				stateOrRegion: stateIsCode ? undefined : state,
			},
		},
	},
});
