/*
 * Commerce's Amazon scripts, run in the local workflows service against a stubbed Amazon. The connector itself (the
 * declarative amazon_sp_api: LWA, schemas, 401 / 429 / 400) is the platform's and its smokes check it; what is
 * commerce's is what its scripts ask of the connection and do with the answer. So a script runs as stored (the service's
 * /dynamic-script/execute, through @commerce/dev's runScript) inside a wrapper that gives it the real api.db, api.actions
 * and api.log, but an api.connections that answers from the fixture below without leaving the service, and an
 * api.facts.emit that collects instead of queueing. Nothing calls Amazon, and nothing it emits runs.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { db, runScript } from "@commerce/dev";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** A file of the commerce app, e.g. managed/meta-actions/amazon-orders-pull.js. */
export const appScript = (path: string) => readFileSync(join(APP, path), "utf8");

export const MARKETPLACE = { US: "ATVPDKIKX0DER", CA: "A2EUQ1WTGCTBG2", UK: "A1F83G8C2ARO7P" } as const;

export const money = (amount: string) => ({ amount, currencyCode: "USD" });

/**
 * What the stubbed Amazon knows, per connection (physical id): its orders by id (getOrder), and what searchOrders
 * answers per marketplace as pages of order ids. A connection not named here is not the smoke's: any call on it fails.
 */
export type AmazonState = Record<string, { orders: Record<string, unknown>; search?: Record<string, string[][]> }>;

export type Emit = { name: string; payload: any };
export type ConnectionCall = { connection: string; call: string; params: any };
export type ScriptRun = { calls: ConnectionCall[]; emits: Emit[]; error?: { name: string; message: string } };

/** Runs `source` (a commerce script) with `context` (event, vars) in the workflows service, Amazon stubbed by `state`. */
export async function runWithAmazon(source: string, context: { event?: unknown; vars?: Record<string, unknown> }, state: AmazonState): Promise<ScriptRun> {
	const { status, json } = await runScript(withStubbedAmazon(source, context, state));
	if (status !== 200) throw new Error(`the workflows service answered ${status} ${JSON.stringify(json)}`);
	return json.result as ScriptRun;
}

/** The script the service runs: `source` inside a wrapper that stubs api.connections and api.facts.emit. */
export function withStubbedAmazon(source: string, context: { event?: unknown; vars?: Record<string, unknown> }, state: AmazonState): string {
	return `
const __state = ${JSON.stringify(state)};
const __calls = [];
const __emits = [];
const __refusal = (message) => Object.assign(new Error(message), { name: "ConnectorRefusal" });
const __connection = (connection) => new Proxy({}, {
	get: (_calls, call) => async (params = {}) => {
		__calls.push({ connection, call, params: JSON.parse(JSON.stringify(params)) });
		const account = __state[connection];
		if (!account) throw Object.assign(new Error(connection + " is not one of the smoke's connections"), { name: "SmokeForeignConnection" });
		if (call === "searchOrders") {
			const pages = (account.search ?? {})[params.marketplaceIds?.[0]] ?? [[]];
			const page = params.paginationToken ? Number(params.paginationToken) : 0;
			const ids = pages[page] ?? [];
			return { orders: ids.map((id) => account.orders[id]), ...(page + 1 < pages.length ? { pagination: { nextToken: String(page + 1) } } : {}) };
		}
		if (call === "getOrder") {
			const order = account.orders[params.orderId];
			if (!order) throw __refusal("NotFound: " + params.orderId);
			return { order };
		}
		if (call === "confirmShipment") return {};
		throw __refusal("the stub has no " + call);
	},
});
const __outer = context;
const __api = {
	db: __outer.api.db,
	actions: __outer.api.actions,
	log: (...args) => __outer.api.log(...args),
	connections: new Proxy({}, { get: (_all, connection) => __connection(connection) }),
	facts: { emit: async (name, payload) => { __emits.push({ name, payload: JSON.parse(JSON.stringify(payload ?? null)) }); } },
};
let __error;
try {
	await (async (context) => {
${source}
	})({ api: __api, event: ${JSON.stringify(context.event ?? {})}, vars: ${JSON.stringify(context.vars ?? {})}, fact: { id: "smoke", name: "smoke" }, dispatch: { id: "smoke", attempt: 1 } });
} catch (error) {
	__error = { name: error?.name, message: error?.message };
}
return JSON.parse(JSON.stringify({ calls: __calls, emits: __emits, error: __error }));
`;
}

/** An Amazon connection of the smoke's own (no real credentials: nothing it runs reaches Amazon). */
export async function smokeConnection(physicalId: string, name: string, { url = "https://sellingpartnerapi-na.amazon.com", push }: { url?: string; push?: { header: string; secret: string } } = {}): Promise<string> {
	const settings = { clientId: "amzn1.application-oa2-client.smoke", ...(push ? { pushHeader: push.header } : {}) };
	const secret = { clientSecret: "smoke-secret", refreshToken: "Atzr|smoke", ...(push ? { pushSecret: push.secret } : {}) };
	const [row] = await db("public.meta_connection")
		.insert({ physical_id: physicalId, name, connector: "amazon_sp_api", url, settings: JSON.stringify(settings), secret: JSON.stringify(secret) })
		.returning("id");
	return row.id as string;
}

/** An active Amazon channel in the United States region selling in `marketplaceId` through `connection`. */
export async function smokeChannel(name: string, marketplaceId: string, connection: string): Promise<string> {
	const { id: regionId, currency_id: currencyId } = await db("commerce.region").where({ name: "United States" }).first("id", "currency_id");
	const [channel] = await db("commerce.sales_channel")
		.insert({ kind: "amazon", name, region_id: regionId, currency_id: currencyId, config: { marketplaceId }, connection_physical_id: connection })
		.returning("id");
	return channel.id as string;
}

/** The channels off and unlinked (the real hourly pull never sees them); the connections go, with their receipts. */
export async function removeSmokeAmazon(channelIds: string[], connections: string[]) {
	if (channelIds.length) await db("commerce.sales_channel").whereIn("id", channelIds).update({ is_active: false, connection_physical_id: null });
	if (connections.length) await db("public.meta_connection").whereIn("physical_id", connections).delete();
}
