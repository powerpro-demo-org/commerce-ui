// The provider ships the process's fulfillment (fact fulfillment.shipped), as staff's "Mark shipped" would.
const { id } = context.vars.fulfillment;
await context.api.db.row.update({ table: "commerce.fulfillment", id, data: { status: "shipped", carrier: "UPS", tracking_number: "1Z999AA10123456784" } });
return { table: "commerce.fulfillment", id };
