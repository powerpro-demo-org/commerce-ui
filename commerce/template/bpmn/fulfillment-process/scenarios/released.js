// A storefront order, released at once (in live the Order Process does it after the cancel window): its first
// fulfillment row is the fact fulfillment.released (once the recompute queue carries the release to it).
const order = await context.api.actions.call("commerce.test_order", { items: [{ sku: "TEE-M" }] });
await context.api.db.row.update({ table: "commerce.order", id: order.id, data: { fulfillment_released_at: new Date().toISOString() } });
const fulfillment = await context.api.db.query.commerce.fulfillment.findFirst({ where: { order_id: order.id } });
return { table: "commerce.fulfillment", id: fulfillment.id };
