// thisRow = the fulfillment (commerce.fulfillment, read by the server) plus the dialog's fields. Only fulfillments staff
// ship themselves are reported here: the provider is read from the database, not from the request. The status comes
// from the dialog, so only the ones listed here are written; a blank reason is the fulfillment's own rule to refuse
// (failed needs a failure_reason).
const row = context.thisRow;
const changes = {
	shipped: { status: "shipped", carrier: row.ship_carrier, tracking_number: row.ship_tracking_number, tracking_url: row.ship_tracking_url },
	delivered: { status: "delivered" },
	failed: { status: "failed", failure_reason: row.fail_reason },
};
if (!Object.hasOwn(changes, row.new_status)) throw new Error("Choose a status.");
const provider = await context.api.db.query.commerce.fulfillment_provider.findFirst({ where: { id: row.provider_id } });
if (provider?.code !== "manual") throw new Error(`${provider?.name ?? "Its provider"} reports this fulfillment itself.`);
await context.api.db.row.update({ table: "commerce.fulfillment", id: row.id, data: changes[row.new_status] });
