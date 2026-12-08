// The provider can't ship it (fact fulfillment.failed), as staff's "Can't ship" would.
const { id } = context.vars.fulfillment;
await context.api.db.row.update({ table: "commerce.fulfillment", id, data: { status: "failed", failure_reason: "Out of stock at the location" } });
return { table: "commerce.fulfillment", id };
