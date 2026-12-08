import { mailTo } from "./mail";

/*
 * The storefront's way in, for the smokes: the platform's public door over HTTP (the data service, nitric start) with a
 * realm storefront session -- what commerce/storefront's server does (app/lib/door). Sign-in codes come from Mailpit.
 */

const dataApi = () => process.env.VITE_DATA_API_URL!;

export type DoorAnswer = { status: number; body: any };

export async function door(path: string, token: string | null, body?: unknown, method = "POST"): Promise<DoorAnswer> {
	const headers: Record<string, string> = { "content-type": "application/json" };
	if (token) headers.authorization = `Bearer ${token}`;
	const res = await fetch(`${dataApi()}/data/public/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
	const text = await res.text();
	try {
		return { status: res.status, body: JSON.parse(text) };
	} catch {
		return { status: res.status, body: text };
	}
}

/** A new anonymous storefront session's token. */
export async function startSession(): Promise<string> {
	const started = await door("session", null, { realm: "storefront" });
	if (started.status !== 200) throw new Error(`no storefront session: ${started.status} ${JSON.stringify(started.body)}`);
	return started.body.token;
}

/** `token`'s session signed in as `email` (the code from Mailpit): the new token. */
export async function signIn(token: string, email: string): Promise<string> {
	const since = Date.now();
	const asked = await door("sign-in/code", token, { email });
	if (asked.status !== 200) throw new Error(`no sign-in code: ${asked.status} ${JSON.stringify(asked.body)}`);
	const mail = await mailTo(email, "sign-in code", { since });
	const code = mail && /\b(\d{6})\b/.exec(mail.text)?.[1];
	if (!code) throw new Error(`no sign-in code mailed to ${email}`);
	const signedIn = await door("sign-in", token, { email, code });
	if (signedIn.status !== 200) throw new Error(`sign-in refused: ${signedIn.status} ${JSON.stringify(signedIn.body)}`);
	return signedIn.body.token;
}

/** An action by id: {status, body: {data} | {error}}. */
export const action = (token: string | null, id: string, args: Record<string, unknown> = {}, requestId?: string) => door("action", token, { action: id, args, requestId });

/** A door refusal: the answer's status and words (a guard's CM409 is a 409). */
export class DoorError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

/** An action's answer (`data`), or a DoorError. */
export async function call<T = any>(token: string | null, id: string, args: Record<string, unknown> = {}): Promise<T> {
	const answered = await action(token, id, args);
	if (answered.status !== 200) throw new DoorError(answered.status, answered.body?.error ?? JSON.stringify(answered.body));
	return answered.body.data as T;
}

/** A shopper signed in as `email` on a new session: the token. */
export const shopperSession = async (email: string) => signIn(await startSession(), email);

/** A query calling one function: {status, value, error} -- the function's JSON, or the GraphQL error's words. */
export async function query(token: string | null, id: string, field: string, variables: Record<string, unknown> = {}) {
	const answered = await door("query", token, { query: id, variables });
	const raw = answered.body?.data?.[field];
	return { status: answered.status, value: typeof raw === "string" ? JSON.parse(raw) : (raw ?? null), error: answered.body?.errors?.[0]?.message ?? answered.body?.error ?? null };
}

export const form = (token: string, input: { formId: string; buttonId: string; rowId?: string; fields?: Record<string, unknown> }) =>
	door("form-submit", token, { ...input, fields: input.fields ?? {} });

/** What the storefront uses (commerce/managed): the same ids as commerce/storefront/app/lib/door/items.ts. */
export const QUERY = {
	site: "5a3f0a8e-0007-4c6e-9a51-000000000300",
	regions: "5a3f0a8e-0007-4c6e-9a51-000000000301",
	products: "5a3f0a8e-0007-4c6e-9a51-000000000302",
	product: "5a3f0a8e-0007-4c6e-9a51-000000000303",
	me: "5a3f0a8e-0007-4c6e-9a51-000000000304",
	myOrders: "5a3f0a8e-0007-4c6e-9a51-000000000305",
	order: "5a3f0a8e-0007-4c6e-9a51-000000000306",
} as const;
export const ACTION = {
	cartGet: "5a3f0a8e-0011-4c6e-9a51-00000000001e",
	cartCreate: "5a3f0a8e-0011-4c6e-9a51-00000000001f",
	cartUpdate: "5a3f0a8e-0011-4c6e-9a51-000000000020",
	cartAddLine: "5a3f0a8e-0011-4c6e-9a51-000000000021",
	cartUpdateLine: "5a3f0a8e-0011-4c6e-9a51-000000000022",
	cartAddPromotion: "5a3f0a8e-0011-4c6e-9a51-000000000023",
	cartRemovePromotion: "5a3f0a8e-0011-4c6e-9a51-000000000024",
	checkoutOptions: "5a3f0a8e-0011-4c6e-9a51-000000000025",
	shippingMethod: "5a3f0a8e-0011-4c6e-9a51-000000000026",
	paymentProvider: "5a3f0a8e-0011-4c6e-9a51-000000000027",
	checkoutPlace: "5a3f0a8e-0011-4c6e-9a51-000000000028",
	checkoutStart: "5a3f0a8e-0011-4c6e-9a51-00000000002a",
	checkoutReturn: "5a3f0a8e-0011-4c6e-9a51-00000000002b",
	orderCancel: "5a3f0a8e-0011-4c6e-9a51-00000000002c",
	addressCheck: "5a3f0a8e-0011-4c6e-9a51-00000000002d",
	addressSuggest: "5a3f0a8e-0011-4c6e-9a51-00000000002e",
	addressPlace: "5a3f0a8e-0011-4c6e-9a51-00000000002f",
} as const;
export const FORM = {
	address: { id: "5a3f0a8e-000a-4c6e-9a51-000000000020", save: "5a3f0a8e-000b-4c6e-9a51-0000000000c3", remove: "5a3f0a8e-000b-4c6e-9a51-0000000000c4" },
	profile: { id: "5a3f0a8e-000a-4c6e-9a51-000000000021", save: "5a3f0a8e-000b-4c6e-9a51-0000000000c9" },
} as const;
