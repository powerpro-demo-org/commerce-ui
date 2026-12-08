import { doorCall, type DoorResult } from "../door/door.server";
import { REALM } from "../door/items";
import { readSessionToken, sessionTokenCookie } from "./session-cookie.server";

/*
 * The shopper's realm session. Browsing needs none (the catalog is anyone's); one is started the first time the
 * shopper does something that is theirs -- a cart, signing in -- so a visit that only looks spends nothing of the door's
 * per-address session limit. A token the door no longer knows (expired, signed out elsewhere) answers 401: the caller
 * starts a new session and tries once more.
 */

export type Session = { token: string; setCookie?: string };

async function start(): Promise<DoorResult<Session>> {
	const started = await doorCall<{ token: string }>("session", null, { realm: REALM });
	if (!started.ok) return started;
	return { ok: true, value: { token: started.value.token, setCookie: await sessionTokenCookie(started.value.token) } };
}

/** The request's session, or a new one (its cookie in setCookie). */
export async function ensureSession(request: Request): Promise<DoorResult<Session>> {
	const token = await readSessionToken(request);
	return token ? { ok: true, value: { token } } : start();
}

/**
 * Runs `call` with the shopper's session, starting one when there is none or the door no longer knows it (401). The
 * answer carries the new session's cookie, if one was started.
 */
export async function withSession<T>(request: Request, call: (token: string) => Promise<DoorResult<T>>): Promise<{ result: DoorResult<T>; setCookie?: string }> {
	const session = await ensureSession(request);
	if (!session.ok) return { result: session };
	const result = await call(session.value.token);
	if (result.ok || result.status !== 401 || session.value.setCookie) return { result, setCookie: session.value.setCookie };
	const fresh = await start();
	if (!fresh.ok) return { result: fresh };
	return { result: await call(fresh.value.token), setCookie: fresh.value.setCookie };
}
