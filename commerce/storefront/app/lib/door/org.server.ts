import { AsyncLocalStorage } from "node:async_hooks";

/*
 * Which org a request is for (the platform's app-publishing skill, references/customer-ui.md). One build of the
 * storefront serves every org that installed commerce: the hostname it was served on says which, and the marketplace
 * that published it answers for it (its action marketplace.ui_org, anyone may call it on its door). Asked once per
 * hostname, kept for the process. The root route's middleware puts the answer around each request (orgScope), so the
 * door client (door.server.ts) reads it without every loader passing it along.
 *
 * Local development: WORKOS_ORG_DATA_URL is your own org; the marketplace is not asked.
 */

/** An org's public addresses, as marketplace.ui_org answers them. */
export type Org = { url: string; data: string; apikey: string };

const UI_ORG = "8b2d4f60-0011-4c6f-9a51-000000000002"; // marketplace.ui_org
const orgs = new Map<string, Promise<Org>>();
const scope = new AsyncLocalStorage<Org>();

function ask(hostname: string): Promise<Org> {
	const marketplace = process.env.WORKOS_MARKETPLACE_DATA_URL;
	if (!marketplace) throw new Error("WORKOS_MARKETPLACE_DATA_URL (the marketplace's data API) or, locally, WORKOS_ORG_DATA_URL must be set");
	return fetch(`${marketplace.replace(/\/$/, "")}/data/public/action`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ action: UI_ORG, args: { hostname } }),
	}).then(async (response) => {
		if (!response.ok) throw new Response(`No store is served on ${hostname}`, { status: 404 });
		return ((await response.json()) as { data: Org }).data;
	});
}

/** The org served on `hostname`. */
export function orgOf(hostname: string): Promise<Org> {
	const local = process.env.WORKOS_ORG_DATA_URL;
	if (local) return Promise.resolve({ url: process.env.WORKOS_ORG_URL ?? "", data: local, apikey: process.env.WORKOS_ORG_APIKEY ?? "" });
	let org = orgs.get(hostname);
	if (!org) {
		org = ask(hostname);
		org.catch(() => orgs.delete(hostname));
		orgs.set(hostname, org);
	}
	return org;
}

/** Runs `next` (the request's loaders and actions) for the org served on its hostname. */
export async function orgScope<T>(request: Request, next: () => T | Promise<T>): Promise<T> {
	return scope.run(await orgOf(new URL(request.url).hostname), async () => next());
}

/** The org of the request being answered. */
export function currentOrg(): Org {
	const org = scope.getStore();
	if (!org) throw new Error("No org for this request: the root route's middleware (orgScope) didn't run");
	return org;
}
