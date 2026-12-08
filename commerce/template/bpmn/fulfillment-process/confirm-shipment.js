// The channel manages this order: tell it the parcel shipped, with its carrier and tracking. Amazon (a channel of kind
// amazon with a connection): confirmShipment through the channel's connection, naming Amazon's order lines
// (order_line_item.external_id, the import's orderItemId). An order Amazon ships itself (FBA) has nothing to confirm.
// Another channel has no adapter yet (TikTok Shop: OMS O5): logged.
// A retry of this step may confirm twice; Amazon refusing that is fine when it already has the order shipped.
const { api } = context;
const shipped = context.vars.shipped;
const order = await api.db.query.commerce.order.findFirst({ where: { id: shipped.order_id } });
const channel = await api.db.query.commerce.sales_channel.findFirst({ where: { id: order.sales_channel_id } });

if (channel.kind !== "amazon" || !channel.connection_physical_id) {
	api.log("info", `Fulfillment ${shipped.id}: shipped; ${channel.name} has no channel adapter to tell`);
	return;
}
if (order.fulfilled_by_channel) return;

const items = await api.db.query.commerce.fulfillment_item.findMany({ where: { fulfillment_id: shipped.id } });
const lines = await api.db.query.commerce.order_line_item.findMany({ where: { id: { in: items.map((item) => item.order_line_item_id) } } });
const orderItemId = new Map(lines.map((line) => [line.id, line.external_id]));
// Amazon numbers an order's packages (a positive number): this fulfillment's place among the order's, the same on a retry.
const parcels = await api.db.query.commerce.fulfillment.findMany({ where: { order_id: order.id }, orderBy: [{ created_at: "asc" }, { id: "asc" }], select: { id: true } });
const packageNumber = parcels.findIndex((parcel) => parcel.id === shipped.id) + 1;

// Amazon's own carrier codes; any other carrier goes as "Other" with its name.
const CARRIERS = { ups: "UPS", usps: "USPS", fedex: "FedEx", dhl: "DHL", ontrac: "OnTrac", "amazon shipping": "Amazon Shipping" };
const carrierCode = CARRIERS[(shipped.carrier ?? "").trim().toLowerCase()] ?? "Other";

const amazon = api.connections[channel.connection_physical_id];
try {
	await amazon.confirmShipment({
		orderId: order.external_id,
		marketplaceId: channel.config.marketplaceId,
		packageDetail: {
			packageReferenceId: String(packageNumber),
			carrierCode,
			carrierName: carrierCode === "Other" ? shipped.carrier ?? "Other" : undefined,
			trackingNumber: shipped.tracking_number,
			shipDate: new Date(shipped.shipped_at ?? Date.now()).toISOString(),
			orderItems: items.map((item) => ({ orderItemId: orderItemId.get(item.order_line_item_id), quantity: item.quantity })),
		},
	});
} catch (error) {
	if (error.name !== "ConnectorRefusal") throw error;
	const { order: now } = await amazon.getOrder({ orderId: order.external_id, includedData: ["FULFILLMENT"] });
	if (now.fulfillment?.fulfillmentStatus !== "SHIPPED") throw error;
}
context.vars.channelConfirmedAt = new Date().toISOString();
