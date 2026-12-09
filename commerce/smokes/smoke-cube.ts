// Smoke test for commerce's Cube models (managed/cube) through the org's connection (TASK-44, TASK-46.1, TASK-47, TASK-48;
// moved from the platform's smoke-cube in TASK-96.6): the Sales overview charts' numbers, their drill-downs, the order
// funnel and every commerce board's Stat numbers equal SQL over the same rows; an app builder's own text counts what SQL
// counts; cube_reader reads none of commerce's private columns and writes nothing. The platform's smoke-cube keeps the
// access, token and connection rules. Needs the platform running (nitric start, Cube: pnpm nx run cubejs:dev) and commerce
// installed with its demo orders. Makes temporary auth users (admin API: VITE_SUPABASE_URL, SUPABASE_SECRET_KEY from the
// platform's .env) and roles, removed after.
//   pnpm tsx --env-file=.env commerce/smokes/smoke-cube.ts
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "@commerce/dev";

const checks: string[] = [];
const check = (ok: boolean, what: string, got?: unknown) => checks.push(`${ok ? "PASS" : "FAIL"} ${what}${ok || got === undefined ? "" : `: ${JSON.stringify(got)}`}`);

const CONNECTION = "cube";
const QUERY_PER_DAY = "5a3f0a8e-0007-4c6e-9a51-000000000184";
const QUERY_SHARE = "5a3f0a8e-0007-4c6e-9a51-000000000186";
// What clicking a chart opens (TASK-47): the orders behind a day's bar, and behind a channel's slice.
const QUERY_DAY_ORDERS = "5a3f0a8e-0007-4c6e-9a51-000000000183";
const QUERY_CHANNEL_ORDERS = "5a3f0a8e-0007-4c6e-9a51-000000000185";
const QUERY_FUNNEL = "5a3f0a8e-0007-4c6e-9a51-000000000210";
const LAST_30_DAYS = "day >= (now() at time zone 'UTC')::date - 29 and currency_code = 'usd'";
const LAST_14_DAYS = "day >= (now() at time zone 'UTC')::date - 13 and currency_code = 'usd'";
const UTC_TODAY = "(now() at time zone 'UTC')::date";
// Each active channel's rates against its limits, as cube channel_health defines them (Channel health's limits).
const CHANNEL_RATES = `with r as (
  select c.id, c.late_ship_limit, c.valid_tracking_min, c.seller_cancel_limit,
    (select count(*) filter (where x.first > x.ship_by)::numeric / nullif(count(*), 0) from (select o.ship_by, min(f.shipped_at) as first from commerce."order" o join commerce.fulfillment f on f.order_id = o.id where o.sales_channel_id = c.id and f.shipped_at is not null group by o.id, o.ship_by) x where x.first >= now() - interval '30 days') as late,
    (select count(*) filter (where f.has_tracking)::numeric / nullif(count(*), 0) from commerce.fulfillment f join commerce."order" o on o.id = f.order_id where o.sales_channel_id = c.id and f.shipped_at >= now() - interval '30 days') as tracked,
    (select count(*) filter (where o.canceled_at is not null and o.cancel_reason in ('staff_request', 'authorization_expiring'))::numeric / nullif(count(*), 0) from commerce."order" o where o.sales_channel_id = c.id and o.status <> 'draft' and o.placed_at >= now() - interval '7 days') as canceled
  from commerce.sales_channel c where c.is_active)
select *, coalesce(late > late_ship_limit, false) or coalesce(tracked < valid_tracking_min, false) or coalesce(canceled > seller_cancel_limit, false) as over,
  coalesce(late between late_ship_limit * 0.8 and late_ship_limit, false) or coalesce(tracked between valid_tracking_min and valid_tracking_min * 1.005, false) or coalesce(canceled between seller_cancel_limit * 0.8 and seller_cancel_limit, false) as close
from r`;
// Customers' orders and per-customer counts, as cubes customer_orders and customer_stats define them.
const CUSTOMER_ORDERS = `select o.customer_id, o.placed_at, s.gross, row_number() over (partition by o.customer_id order by o.placed_at, o.id) as nth
  from commerce."order" o join commerce.v_order_sales s on s.id = o.id where o.customer_id is not null`;
const CUSTOMER_STATS = `select o.customer_id, count(*) filter (where o.placed_at >= now() - interval '90 days') as orders_90d,
  (select count(*) from commerce.refund_request r join commerce."order" ro on ro.id = r.order_id where ro.customer_id = o.customer_id and r.created_at >= now() - interval '90 days') as refunds_90d
  from commerce."order" o where o.customer_id is not null and o.status not in ('draft', 'canceled') group by o.customer_id`;

// Every commerce board's numbers up top (decision-29), each card's SQL over the same rows.
const STATS: Record<string, { board: string; cards: Record<string, string> }> = {
	"5a3f0a8e-0007-4c6e-9a51-000000000182": {
		board: "Sales overview",
		cards: {
			sales: `select coalesce(sum(gross), 0) as count from commerce.v_order_sales where currency_code = 'usd' and day = ${UTC_TODAY}`,
			orders: `select count(*) from commerce.v_order_sales where currency_code = 'usd' and day = ${UTC_TODAY}`,
			refund_rate: `select sum(refunded) / nullif(sum(gross), 0) as count from commerce.v_order_sales where ${LAST_30_DAYS}`,
			cancel_rate: `select count(*) filter (where status = 'canceled')::numeric / nullif(count(*), 0) as count from commerce."order" where status <> 'draft' and (placed_at at time zone 'UTC')::date >= ${UTC_TODAY} - 29`,
		},
	},
	"5a3f0a8e-0007-4c6e-9a51-0000000001ca": {
		board: "Channel health",
		cards: {
			over: `select count(*) from (${CHANNEL_RATES}) t where over`,
			close: `select count(*) from (${CHANNEL_RATES}) t where close and not over`,
			seller: `select count(*) from commerce."order" o join commerce.sales_channel c on c.id = o.sales_channel_id where c.is_active and o.status <> 'draft' and o.placed_at >= now() - interval '7 days' and o.canceled_at is not null and o.cancel_reason in ('staff_request', 'authorization_expiring')`,
		},
	},
	"5a3f0a8e-0007-4c6e-9a51-000000000205": {
		board: "Customers",
		cards: {
			new: `select count(*) from (${CUSTOMER_ORDERS}) t where nth = 1 and (placed_at at time zone 'UTC')::date >= ${UTC_TODAY} - 29`,
			repeat: `select count(*) filter (where orders_90d >= 2)::numeric / nullif(count(*) filter (where orders_90d >= 1), 0) as count from (${CUSTOMER_STATS}) t`,
			returning: `select sum(gross) filter (where nth > 1) / nullif(sum(gross), 0) as count from (${CUSTOMER_ORDERS}) t where (placed_at at time zone 'UTC')::date >= ${UTC_TODAY} - 29`,
			high_refund: `select count(*) from (${CUSTOMER_STATS}) t where refunds_90d >= 3`,
		},
	},
};

/** The boards commerce ships (template/dockviews), by name: the ones whose Stat panels are commerce's to check. */
const BOARDS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "template", "dockviews");
const COMMERCE_BOARDS = readdirSync(BOARDS_DIR)
	.filter((name) => name.endsWith(".json"))
	.map((name) => (JSON.parse(readFileSync(join(BOARDS_DIR, name), "utf8")) as { name: string }).name);

const money = (value: unknown) => Number(value).toFixed(2);
const byKey = (rows: Record<string, unknown>[]) => Object.fromEntries(rows.map(({ key, ...values }) => [String(key), Object.values(values).map(money)]));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type Cube = (body: Record<string, unknown>) => Promise<{ status: number; body: any }>;

async function numbers(analyst: Cube, builder: Cube) {
	const stored = await db("public.dockview_query").whereIn("id", [QUERY_PER_DAY, QUERY_SHARE]).select("id", "query", "connection_physical_id");
	check(stored.length === 2 && stored.every((q) => q.connection_physical_id === CONNECTION && q.query.engine_type === "Cube"), "the charts' queries are Cube queries on the connection cube", stored);

	// One row per day and channel (the bars stack by channel): added up per day.
	const perDay = await analyst({ query_id: QUERY_PER_DAY });
	const days = new Map<string, { date: string; gross: number }>();
	for (const { sales } of perDay.body.data?.cube ?? []) {
		const day = days.get(sales.date) ?? { date: sales.date, gross: 0 };
		days.set(sales.date, { ...day, gross: day.gross + Number(sales.gross) });
	}
	const fromCube = byKey([...days.values()].map(({ date, gross }) => ({ key: date, gross })));
	const { rows: daySql } = await db.raw(`select day::text as key, sum(gross) as gross from commerce.v_sales_by_channel where ${LAST_14_DAYS} group by 1`);
	const sqlDays = byKey(daySql);
	check(Object.keys(fromCube).length > 0, "per day: the query answers rows", perDay);
	check(same(Object.keys(fromCube).sort().map((k) => [k, fromCube[k]]), Object.keys(sqlDays).sort().map((k) => [k, sqlDays[k]])), "per day: gross equals SQL", { cube: fromCube, sql: sqlDays });

	const share = await analyst({ query_id: QUERY_SHARE });
	const shareCube = byKey((share.body.data?.cube ?? []).map(({ sales }: any) => ({ key: sales.channel_name, gross: sales.gross })));
	const { rows: shareSql } = await db.raw(`select channel_name as key, sum(gross) as gross from commerce.v_sales_by_channel where ${LAST_30_DAYS} group by 1`);
	check(Object.keys(shareCube).length > 0 && same(Object.entries(shareCube).sort(), Object.entries(byKey(shareSql)).sort()), "by channel: gross equals SQL", { cube: shareCube, sql: byKey(shareSql) });

	// The source of these numbers, not just the view that reports them: total of every order placed, not canceled.
	const { rows: direct } = await db.raw(`select sum(p.total) as gross from commerce."order" o join commerce.v_order_payment p on p.order_id = o.id join commerce.currency c on c.id = o.currency_id
		where o.status <> 'canceled' and c.code = 'usd' and (o.placed_at at time zone 'UTC')::date >= (now() at time zone 'UTC')::date - 29`);
	const sum = Object.values(shareCube).reduce((total, [gross]) => total + Number(gross), 0);
	check(sum.toFixed(2) === money(direct[0].gross), "by channel adds up to the orders themselves", { cube: sum, sql: direct[0].gross });

	// The measures say what they open to (drill_members), so the editor can offer it.
	const drill = perDay.body.extensions?.annotation?.measures?.["sales.gross"]?.drillMembers ?? [];
	check(drill.includes("sales.display_id"), "sales.gross declares the orders it opens to (drillMembers)", drill);

	// Clicking a bar's segment (the bars stack by channel): the orders of that day and channel in usd, which add up to it.
	const bar = (perDay.body.data?.cube ?? []).map(({ sales }: any) => sales).at(-1) as { date: string; channel_name: string; gross: number } | undefined;
	const dayOrders = await analyst({ query_id: QUERY_DAY_ORDERS, variables: { date: bar?.date, channel: bar?.channel_name } });
	const dayRows = (dayOrders.body.data?.cube ?? []).map(({ sales }: any) => sales);
	// No bar (Cube answered nothing): the per-day check above already failed; reading the day's orders would only throw.
	const { rows: daySqlOrders } = bar
		? await db.raw("select display_id from commerce.v_order_sales where day = ?::date and channel_name = ? and currency_code = 'usd' order by display_id", [bar.date, bar.channel_name])
		: { rows: [] };
	check(
		dayRows.length > 0 && same(dayRows.map((row: any) => row.display_id).sort((a: number, b: number) => a - b), daySqlOrders.map((row: any) => row.display_id)),
		"a day's bar segment opens to exactly its orders",
		{ cube: dayRows.map((row: any) => row.display_id), sql: daySqlOrders },
	);
	check(money(dayRows.reduce((total: number, row: any) => total + Number(row.order_gross), 0)) === money(bar?.gross), "those orders add up to the segment", { bar: bar?.gross });

	// Clicking a slice: the channel's orders of the last 30 days in usd, which add up to the slice.
	const [channel, [slice] = []] = Object.entries(shareCube)[0] ?? [];
	const channelOrders = await analyst({ query_id: QUERY_CHANNEL_ORDERS, variables: { channel } });
	const channelRows = (channelOrders.body.data?.cube ?? []).map(({ sales }: any) => sales);
	check(channelRows.length > 0 && channelRows.every((row: any) => row.channel_name === channel && row.currency_code === "usd"), "a slice opens to its channel's orders in usd", channelOrders.body);
	check(money(channelRows.reduce((total: number, row: any) => total + Number(row.order_gross), 0)) === money(slice), "those orders add up to the slice", { slice });

	// The order funnel (Sales overview): each stage holds the one before, as the orders cube defines them.
	const funnel = (await analyst({ query_id: QUERY_FUNNEL })).body.data?.cube?.[0]?.orders ?? {};
	const { rows: funnelSql } = await db.raw(`
		with o as (
			select coalesce(p.captured, 0) > 0 as paid, o.fulfillment_released_at is not null as released, o.fulfillment_status = 'fulfilled' as shipped,
			       exists (select 1 from commerce.fulfillment f where f.order_id = o.id and f.status = 'delivered')
			         and not exists (select 1 from commerce.fulfillment f where f.order_id = o.id and f.status not in ('delivered', 'canceled')) as delivered
			from commerce."order" o left join commerce.v_order_payment p on p.order_id = o.id
			where o.status <> 'draft' and (o.placed_at at time zone 'UTC')::date >= ${UTC_TODAY} - 29
		)
		select count(*) as count, count(*) filter (where paid) as paid, count(*) filter (where paid and released) as released,
		       count(*) filter (where paid and released and shipped) as shipped, count(*) filter (where paid and released and shipped and delivered) as delivered
		from o`);
	const stages = ["count", "paid", "released", "shipped", "delivered"];
	check(
		stages.every((stage) => Number(funnel[stage]) === Number(funnelSql[0][stage])) && stages.every((stage, i) => i === 0 || Number(funnel[stage]) <= Number(funnel[stages[i - 1]])),
		"the order funnel equals SQL, each stage no more than the one before",
		{ cube: funnel, sql: funnelSql[0] },
	);

	// An app builder's own text, as the Meta Manager sends it.
	for (const [cubeName, measure, sql] of [
		["orders", "count", `select count(*) as n from commerce."order"`],
		["order_items", "count", "select count(*) as n from commerce.order_line_item"],
		["fulfillments", "count", "select count(*) as n from commerce.fulfillment"],
		["refunds", "count", "select count(*) as n from commerce.refund_request"],
	]) {
		const answer = await builder({ connection: CONNECTION, query: `query { cube { ${cubeName} { ${measure} } } }` });
		const { rows } = await db.raw(sql);
		check(Number(answer.body.data?.cube?.[0]?.[cubeName]?.[measure]) === Number(rows[0].n), `${cubeName}: an app builder's own text, count equals SQL`, { cube: answer.body, sql: rows[0].n });
	}
}

/** Each commerce board's Stat panel: a saved Cube query, run by id as a panel runs it; every card's number equals its SQL. */
async function stats(analyst: Cube) {
	const now = new Date();
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
	const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
	const panels = await db("public.dockview_panel as p")
		.join("public.dockview as d", "d.id", "p.dockview_id")
		.join("public.dockview_query as q", "q.id", "p.query_id")
		.whereRaw("q.default_view_config->>'componentKey' = 'Stat'")
		.whereIn("d.name", COMMERCE_BOARDS)
		.select("d.name as board", "q.id as query_id", "q.connection_physical_id as connection", "q.query", "q.default_view_config as view");
	// Boards BI-first, engine by freshness (decision-36): analysis on Cube, what must be live (queues, "mine") on Platform.
	const onCube = panels.filter((panel) => panel.connection === CONNECTION);
	check(
		onCube.length === Object.keys(STATS).length && onCube.every((panel) => panel.query.engine_type === "Cube" && STATS[panel.query_id]),
		"commerce's Cube Stat panels are the ones listed here, on the connection cube",
		onCube.map(({ board, query_id }) => [board, query_id]),
	);

	for (const panel of onCube) {
		const expected = STATS[panel.query_id];
		if (!expected) continue;
		const answer = await analyst({ query_id: panel.query_id, variables: { today, monthStart } });
		const result = answer.body.data;
		for (const card of panel.view.stats as { id: string; value: string }[]) {
			const sql = expected.cards[card.id];
			const { rows } = await db.raw(sql ?? "select null as count");
			const fromCube = card.value
				.split(/[.[\]]+/)
				.filter(Boolean)
				.reduce<any>((at, key) => at?.[key], result);
			check(sql !== undefined && fromCube !== undefined && Math.abs(Number(fromCube) - Number(rows[0].count)) < 1e-9, `${expected.board}: ${card.id} equals SQL`, { cube: fromCube, sql: rows[0].count, answer: answer.body });
		}
	}
}

/** cube_reader (the role Cube reads as) on commerce's tables: totals yes, people's details no, writes never. */
async function reader() {
	const can = async (table: string, column: string) => (await db.raw("select has_column_privilege('cube_reader', ?, ?, 'select') as v", [table, column])).rows[0].v as boolean;
	check(await can("commerce.order", "total"), "cube_reader reads an order's total");
	for (const [table, column] of [
		["commerce.order", "email"],
		["commerce.order", "shipping_address"],
		["commerce.order", "billing_address"],
		["commerce.order", "metadata"],
		["commerce.fulfillment", "tracking_number"],
		["commerce.refund_request", "note"],
		["commerce.customer", "email"],
		["commerce.customer", "first_name"],
		["commerce.customer", "phone"],
	]) {
		check(!(await can(table, column)), `cube_reader doesn't read ${table}.${column}`);
	}
	const { rows } = await db.raw(
		"select has_table_privilege('cube_reader', 'commerce.customer', 'select') as customer, has_table_privilege('cube_reader', 'commerce.order', 'insert') as writes",
	);
	check(!rows[0].customer && !rows[0].writes, "cube_reader has no whole customer row and no writes", rows[0]);
}

async function main() {
	const dataApi = process.env.VITE_DATA_API_URL;
	const auth = process.env.VITE_SUPABASE_URL;
	const key = process.env.SUPABASE_SECRET_KEY;
	if (!dataApi || !auth || !key) throw new Error("Set VITE_DATA_API_URL, VITE_SUPABASE_URL and SUPABASE_SECRET_KEY in .env (from the platform's .env)");
	const admin = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
	const stamp = Date.now();
	const made: string[] = [];
	const roles: string[] = [];

	const signUp = async (name: string) => {
		const email = `smoke-commerce-cube-${name}-${stamp}@example.com`;
		const password = crypto.randomUUID();
		const created = await fetch(`${auth}/auth/v1/admin/users`, { method: "POST", headers: admin, body: JSON.stringify({ email, password, email_confirm: true }) });
		const id = ((await created.json()) as { id: string }).id;
		made.push(id);
		const session = await fetch(`${auth}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
		const { access_token: token } = (await session.json()) as { access_token: string };
		return { id, token };
	};
	/** A role of its own for `userId`: these portals, and these boards granted (a board opens its panels' queries). */
	const grant = async (userId: string, name: string, { portals = [], boards = [] }: { portals?: string[]; boards?: string[] }) => {
		const [role] = await db("public.role").insert({ name: `smoke-commerce-cube ${name} ${stamp}`, portals: `{${portals.join(",")}}` }).returning("id");
		roles.push(role.id);
		await db("public.user_role").insert({ user_id: userId, role_id: role.id, status: "active" });
		if (boards.length) await db("public.role_permission_dockview").insert(boards.map((dockview_id) => ({ dockview_id, role_id: role.id })));
	};
	const cubeAs =
		(token: string): Cube =>
		async (body) => {
			const response = await fetch(`${dataApi}/data/graphql-query/Cube`, {
				method: "POST",
				headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
				body: JSON.stringify({ queryType: "Cube", variables: {}, ...body }),
			});
			return { status: response.status, body: await response.json() };
		};

	try {
		const analyst = await signUp("analyst");
		const builder = await signUp("builder");
		// The analyst is granted commerce's boards: their queries open to them.
		const boards = await db("public.dockview").whereIn("name", COMMERCE_BOARDS).pluck("id");
		await grant(analyst.id, "analyst", { boards });
		await grant(builder.id, "builder", { portals: ["app_builder"] });

		await numbers(cubeAs(analyst.token), cubeAs(builder.token));
		await stats(cubeAs(analyst.token));
		await reader();
	} finally {
		if (roles.length) await db("public.role").whereIn("id", roles).del();
		for (const id of made) await fetch(`${auth}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: admin });
		await db.destroy();
	}

	const failed = checks.filter((line) => line.startsWith("FAIL"));
	console.log(checks.join("\n"));
	console.log(failed.length ? `${failed.length} of ${checks.length} failed` : `${checks.length} checks passed`);
	process.exitCode = failed.length ? 1 : 0;
}

main().catch(async (error) => {
	console.error(error);
	process.exitCode = 1;
	await db.destroy().catch(() => {});
});
