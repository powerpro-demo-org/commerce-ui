// thisRow = the channel (commerce.sales_channel, read by the server) plus the dialog's fields. Empty means none; the
// channel's own rules refuse what doesn't fit (handling days 0 to 10, limits fractions between 0 and 1).
const row = context.thisRow;
const orNull = (value) => (value === undefined || value === null || String(value).trim() === "" ? null : String(value).trim());
const ACTIVE = { true: true, false: false };
if (!Object.hasOwn(ACTIVE, String(row.is_active))) throw new Error("Choose active or paused.");
await context.api.db.row.update({
	table: "commerce.sales_channel",
	id: row.id,
	data: {
		handling_days: orNull(row.handling_days) ?? 1,
		order_cutoff_time: orNull(row.order_cutoff_time),
		timezone: orNull(row.timezone),
		late_ship_limit: orNull(row.late_ship_limit),
		valid_tracking_min: orNull(row.valid_tracking_min),
		seller_cancel_limit: orNull(row.seller_cancel_limit),
		is_active: ACTIVE[String(row.is_active)],
	},
});
