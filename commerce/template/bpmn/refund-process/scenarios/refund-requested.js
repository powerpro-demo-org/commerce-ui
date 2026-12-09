// A captured storefront order and staff's request to refund part of it: the request row is the fact refund.requested.
const order = await context.api.actions.call("commerce.test_order", { items: [{ sku: "TEE-M" }] });
await context.api.actions.call("commerce.payment_capture", { orderId: order.id });
const { data } = await context.api.db.row.insert({ table: "commerce.refund_request", data: { order_id: order.id, amount: 10, reason: "damaged", note: "Damaged in transit" } });
return { table: "commerce.refund_request", id: data[0].id };
