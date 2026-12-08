import { randomUUID } from "node:crypto";
import { currentOrg } from "./org.server";

/*
 * The org's public door (`{data}/data/public/*`, the platform's: tools/supabase/apps/platform/managed/skills/
 * app-publishing/references/customer-ui.md): the only way the storefront reaches commerce. Server side only (.server):
 * the browser talks to the storefront, never to the door. No secret: a call carries the shopper's realm session token
 * (lib/session), or none for what anyone may use (browsing).
 *
 * Which org: the one served on the request's hostname (org.server.ts; locally WORKOS_ORG_DATA_URL, your own).
 */

const dataUrl = (): string => currentOrg().data.replace(/\/$/, "");

/** A call the shopper can fail (400/401/403/404/409/429): the door's message for them, or the value. */
export type DoorResult<T> = { ok: true; value: T } | { ok: false; status: number; message: string };

const FALLBACK = "Something went wrong. Please try again.";

/** POST (or DELETE) to the door; a 5xx throws, anything else is a result. */
export async function doorCall<T>(path: string, token: string | null, body: unknown, method = "POST"): Promise<DoorResult<T>> {
	const headers: Record<string, string> = { "content-type": "application/json" };
	if (token) headers.authorization = `Bearer ${token}`;
	const response = await fetch(`${dataUrl()}/data/public/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
	const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
	if (response.ok) return { ok: true, value: payload as T };
	if (response.status >= 500) throw new Error(`the door's ${path} failed with ${response.status}: ${String(payload.error ?? "")}`);
	return { ok: false, status: response.status, message: typeof payload.error === "string" ? payload.error : FALLBACK };
}

/** The status a commerce refusal carries in a GraphQL error's words: there is no HTTP status on them. */
const NOT_FOUND = /not found/i;

/**
 * A saved query, by id. commerce's storefront queries each call one function (`{ store_site }`): the answer is that
 * field's JSON. A function's refusal comes back as a GraphQL error: 404 for "... not found", else 400.
 */
export async function doorQuery<T>(token: string | null, queryId: string, field: string, variables: Record<string, unknown> = {}): Promise<DoorResult<T>> {
	const answered = await doorCall<{ data?: Record<string, unknown> | null; errors?: { message: string }[] }>("query", token, { query: queryId, variables });
	if (!answered.ok) return answered;
	const error = answered.value.errors?.[0]?.message;
	if (error) return { ok: false, status: NOT_FOUND.test(error) ? 404 : 400, message: error };
	const raw = answered.value.data?.[field];
	return { ok: true, value: (typeof raw === "string" ? JSON.parse(raw) : (raw ?? null)) as T };
}

/** An action, by id, answered now. `requestId`: the same on a retry, so a retried payment step isn't taken twice. */
export async function doorAction<T>(token: string | null, actionId: string, args: Record<string, unknown> = {}, requestId: string = randomUUID()): Promise<DoorResult<T>> {
	const answered = await doorCall<{ data: T }>("action", token, { action: actionId, args, requestId });
	return answered.ok ? { ok: true, value: answered.value.data } : answered;
}

/** A form button's declared write: save (rowId: update that row, else add one) or delete. */
export async function doorForm(token: string, form: { id: string; button: string; rowId?: string; fields?: Record<string, unknown> }): Promise<DoorResult<unknown>> {
	return doorCall("form-submit", token, { formId: form.id, buttonId: form.button, rowId: form.rowId, fields: form.fields ?? {} });
}

/** For values a page can't do without (the site): a failure throws. */
export function valueOf<T>(result: DoorResult<T>, what: string): T {
	if (!result.ok) throw new Error(`${what}: ${result.status} ${result.message}`);
	return result.value;
}
