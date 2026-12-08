// thisRow = the stock level (commerce.inventory_level, read by the server) plus the dialog's fields. The level's own
// rules refuse negatives.
const row = context.thisRow;
const whole = (value, what) => {
	const number = Number(value);
	if (!Number.isInteger(number)) throw new Error(`${what} must be a whole number.`);
	return number;
};
const empty = (value) => value === undefined || value === null || String(value).trim() === "";
await context.api.db.row.update({
	table: "commerce.inventory_level",
	id: row.id,
	data: {
		stocked_quantity: whole(row.stocked_quantity, "Stocked"),
		incoming_quantity: whole(row.incoming_quantity, "Incoming"),
		reorder_point: empty(row.reorder_point) ? null : whole(row.reorder_point, "Reorder point"),
	},
});
