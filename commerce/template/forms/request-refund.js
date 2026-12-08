// thisRow = the order (from "Orders") plus the dialog's fields. Writes the request (its guard checks the amount against
// what is left to refund); its Refund Process starts on the row fact refund.requested.
const { id, refund_amount, refund_reason, refund_note } = context.thisRow;
await context.api.db.row.insert({
	table: "commerce.refund_request",
	data: { order_id: id, amount: refund_amount, reason: refund_reason, note: refund_note, requested_by: context.currentUser?.id },
});
