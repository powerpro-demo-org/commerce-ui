import { db } from "@commerce/dev";
import type { Placed } from "./place";
import { type Fate, random } from "./plan";

/*
 * The real entries only write "now". This moves each order to when it is meant to have happened, with the triggers off
 * for this one transaction (session_replication_role = replica): it changes no fact, only when it happened, so no fact
 * fires and no frozen-document guard objects. Local only (guard.ts).
 * A process's steps move together with their instance, so inside one instance they stay seconds apart.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Still running on real timers: their cancel window closes an hour from now, so they stay where they are. */
const STAYS_NOW: Fate[] = ["in_window", "cancel_requested"];
const REFUND_FATES: Fate[] = ["refund_review", "refund_rejected", "refund_partial", "refund_full", "refund_failed"];
const DECIDED_FATES: Fate[] = ["refund_rejected", "refund_partial", "refund_full", "refund_failed"];
const SHIPPED_FATES: Fate[] = ["partly_shipped", "shipped", "delivered", ...REFUND_FATES];

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

function timelineOf({ plan, orderId }: Placed, now: number) {
	const rng = random(2000 + plan.ref);
	const latest = now - 5 * MINUTE;
	const after = (from: number, ms: number) => Math.min(from + ms, latest);
	const placed = plan.daysAgo === 0 ? now - rng.between(5, 120) * MINUTE : now - plan.daysAgo * DAY - rng.between(0, 720) * MINUTE;
	const released = after(placed, plan.channel === "storefront" ? 60 * MINUTE : MINUTE);
	// Most parcels leave within their channel's promise (ship-by: the end of the next working day); a few are late.
	const shipped = after(placed, rng.between(4, 44) * 60 * MINUTE);
	const delivered = after(shipped, rng.between(2, 5) * DAY);
	const asked = after(delivered, rng.between(1, 3) * DAY);
	const decided = after(asked, rng.between(2, 24) * 60 * MINUTE);
	const isRefund = REFUND_FATES.includes(plan.fate);
	const isDecided = DECIDED_FATES.includes(plan.fate);
	const canceled = plan.fate === "canceled" ? after(placed, 20 * MINUTE) : null;
	const events = [placed, canceled, SHIPPED_FATES.includes(plan.fate) || plan.fate === "ship_failed" ? shipped : null, plan.fate === "delivered" || isRefund ? delivered : null, isRefund ? asked : null, isDecided ? decided : null];
	return {
		order_id: orderId,
		placed: iso(placed),
		released: iso(released),
		shipped: iso(shipped),
		delivered: iso(delivered),
		refund_asked: iso(isRefund ? asked : null),
		refund_decided: iso(isDecided ? decided : null),
		canceled: iso(canceled),
		last: iso(Math.max(...events.filter((event): event is number => event !== null))),
	};
}

/** `col` keeps being unset where the real entries left it unset. */
const moved = (col: string, to: string) => `${col} = case when ${col} is not null then ${to} end`;

const STATEMENTS = [
	// ship_by follows placed_at: the channel's promise from when the order was placed (shipping 1-3 days later, some are late).
	`update commerce."order" o set placed_at = t.placed, created_at = t.placed, updated_at = t.last, ship_by = commerce.order_ship_by(o.sales_channel_id, t.placed),
	   ${moved("fulfillment_released_at", "t.released")}, ${moved("cancel_requested_at", "t.canceled - interval '1 minute'")}, ${moved("canceled_at", "t.canceled")}
	 from demo_time t where t.order_id = o.id`,
	`update commerce.order_line_item x set created_at = t.placed from demo_time t where t.order_id = x.order_id`,
	`update commerce.order_transaction x set created_at = t.last from demo_time t where t.order_id = x.order_id`,
	`update commerce.fulfillment f set created_at = t.placed, updated_at = t.last,
	   ${moved("submitted_at", "t.released")}, ${moved("shipped_at", "t.shipped")}, ${moved("delivered_at", "t.delivered")},
	   ${moved("failed_at", "t.shipped")}, ${moved("canceled_at", "t.canceled")}
	 from demo_time t where t.order_id = f.order_id`,
	`update commerce.payment p set created_at = t.placed, updated_at = t.last, ${moved("captured_at", "t.placed + interval '1 minute'")}, ${moved("canceled_at", "t.canceled")}
	 from demo_time t where t.order_id = p.order_id`,
	`update commerce.payment_capture c set created_at = t.placed + interval '1 minute', ${moved("succeeded_at", "t.placed + interval '1 minute'")}, ${moved("failed_at", "t.placed + interval '1 minute'")}
	 from commerce.payment p join demo_time t on t.order_id = p.order_id where p.id = c.payment_id`,
	`update commerce.payment_refund r set created_at = coalesce(t.refund_decided, t.canceled, t.last), ${moved("succeeded_at", "coalesce(t.refund_decided, t.canceled, t.last)")}, ${moved("failed_at", "coalesce(t.refund_decided, t.last)")}
	 from commerce.payment p join demo_time t on t.order_id = p.order_id where p.id = r.payment_id`,
	`update commerce.refund_request r set created_at = coalesce(t.refund_asked, t.canceled, t.last), updated_at = t.last, ${moved("decided_at", "coalesce(t.refund_decided, t.canceled, t.last)")}
	 from demo_time t where t.order_id = r.order_id`,
	// Who first ordered when; a customer with no order joined some time in the 60 days.
	`update commerce.customer c set created_at = m.first_order - interval '1 day', updated_at = m.first_order - interval '1 day'
	 from (select o.customer_id, min(t.placed) as first_order from commerce."order" o join demo_time t on t.order_id = o.id group by 1) m
	 where m.customer_id = c.id`,
	`update commerce.customer c set created_at = now() - (abs(hashtext(c.id::text)) % 60) * interval '1 day', updated_at = now() - (abs(hashtext(c.id::text)) % 60) * interval '1 day'
	 where not exists (select 1 from commerce."order" o where o.customer_id = c.id)`,
	// Each instance moves whole, to when its subject began.
	`create temp table demo_shift on commit drop as
	 select i.id, i.created_at - s.began as shift from public.bpmn_instance i join (
	   select t.order_id as row_id, t.placed as began from demo_time t
	   union all select f.id, t.released from commerce.fulfillment f join demo_time t on t.order_id = f.order_id
	   union all select r.id, coalesce(t.refund_asked, t.canceled, t.last) from commerce.refund_request r join demo_time t on t.order_id = r.order_id
	 ) s on s.row_id = i.row_id`,
	`update public.bpmn_instance i set created_at = i.created_at - s.shift, updated_at = i.updated_at - s.shift from demo_shift s where s.id = i.id`,
	`update public.bpmn_instance_step x set created_at = x.created_at - s.shift, updated_at = x.updated_at - s.shift, completed_at = x.completed_at - s.shift from demo_shift s where s.id = x.bpmn_instance_id`,
	`update public.bpmn_user_task_inbox x set created_at = x.created_at - s.shift, updated_at = x.updated_at - s.shift, due_date = x.due_date - s.shift from demo_shift s where s.id = x.bpmn_instance_id`,
];

export async function backdate(orders: Placed[]): Promise<void> {
	const now = Date.now();
	const timelines = orders.filter((order) => !STAYS_NOW.includes(order.plan.fate)).map((order) => timelineOf(order, now));
	await db.transaction(async (trx) => {
		await trx.raw("set local session_replication_role = replica");
		await trx.raw(
			`create temp table demo_time on commit drop as
			 select * from jsonb_to_recordset(?::jsonb) as t(order_id uuid, placed timestamptz, released timestamptz, shipped timestamptz, delivered timestamptz, refund_asked timestamptz, refund_decided timestamptz, canceled timestamptz, last timestamptz)`,
			[JSON.stringify(timelines)],
		);
		for (const statement of STATEMENTS) await trx.raw(statement);
	});
}
