// Hourly (amazon.orders_pull_due): for each active Amazon channel with a connection, list the orders Amazon updated
// since the channel's cursor and emit amazon.order_changed {source: "pull"} for those commerce doesn't have yet -- the
// import (meta-actions/amazon-order-import) does the rest. Amazon's push (TASK-93.6) is the main way in; this catches
// what it missed, and so checks it: on a channel whose connection has push set up (see pushSetUp), every
// order the pull had to bring in is one push missed -- amazon.notifications_missed {channelId, channel, count} tells
// admins. Without push the pull is the only way in, and nothing is missed.
// The window ends a few minutes ago (Amazon wants lastUpdatedBefore at least 2 minutes back, a pushed order has been
// imported by then, and an order still settling shows up next hour); the cursor moves to its end only once every page of it was handled, so a
// failure halfway reads the same window again (harmless: emitting for an order twice imports it once).
// One channel failing doesn't stop the others; the run then throws its first failure (retried, or dead-lettered at
// once when the authorization was refused).
const { api } = context;
const WINDOW_END_MS = 5 * 60 * 1000;
const FIRST_PULL_MS = 24 * 60 * 60 * 1000;

const channels = await api.db.query.commerce.sales_channel.findMany({ where: { kind: "amazon", is_active: true, connection_physical_id: { not: null } } });

/** Push is set up on a connection once its Configuration JSON has a pushSecret (the admin's last step of the setup). */
async function pushSetUp(physicalId) {
	const connection = await api.db.query.public.meta_connection.findFirst({ where: { physical_id: physicalId }, select: { secret_keys: true } });
	return Boolean(connection?.secret_keys?.includes("pushSecret"));
}

const until = new Date(Date.now() - WINDOW_END_MS).toISOString();
const failures = [];

for (const channel of channels) {
	const marketplaceId = channel.config?.marketplaceId;
	if (!marketplaceId) {
		api.log("warn", `${channel.name}: config.marketplaceId is not set, nothing pulled`);
		continue;
	}
	const since = channel.orders_pulled_until ? new Date(channel.orders_pulled_until).toISOString() : new Date(Date.now() - FIRST_PULL_MS).toISOString();
	if (since >= until) continue;
	try {
		const amazon = api.connections[channel.connection_physical_id];
		let emitted = 0;
		let paginationToken;
		do {
			const page = await amazon.searchOrders({
				marketplaceIds: [marketplaceId],
				lastUpdatedAfter: since,
				lastUpdatedBefore: until,
				fulfillmentStatuses: ["UNSHIPPED", "PARTIALLY_SHIPPED", "SHIPPED"],
				paginationToken,
			});
			const ids = page.orders.map((order) => order.orderId);
			const known = ids.length
				? await api.db.query.commerce.order.findMany({ where: { sales_channel_id: channel.id, external_id: { in: ids } }, select: { external_id: true } })
				: [];
			const have = new Set(known.map((order) => order.external_id));
			for (const orderId of ids) {
				if (have.has(orderId)) continue;
				await api.facts.emit("amazon.order_changed", { channelId: channel.id, orderId, source: "pull" });
				emitted += 1;
			}
			paginationToken = page.pagination?.nextToken;
		} while (paginationToken);
		await api.db.row.update({ table: "commerce.sales_channel", id: channel.id, data: { orders_pulled_until: until } });
		if (emitted) {
			api.log("info", `${channel.name}: ${emitted} Amazon order(s) not in commerce yet, importing`);
			if (await pushSetUp(channel.connection_physical_id)) await api.facts.emit("amazon.notifications_missed", { channelId: channel.id, channel: channel.name, count: emitted });
		}
	} catch (error) {
		api.log("error", `${channel.name}: pulling Amazon orders failed: ${error.message}`);
		failures.push(error);
	}
}

if (failures.length) throw failures.find((error) => error.name === "ConnectorAuthorizationFailed") ?? failures[0];
