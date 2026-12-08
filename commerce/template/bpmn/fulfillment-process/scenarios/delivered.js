// The carrier reports the parcel delivered (fact fulfillment.delivered).
const { id } = context.vars.fulfillment;
await context.api.db.row.update({ table: "commerce.fulfillment", id, data: { status: "delivered" } });
return { table: "commerce.fulfillment", id };
