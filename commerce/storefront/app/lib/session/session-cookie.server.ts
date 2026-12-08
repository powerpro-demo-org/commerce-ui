import { createCookie } from "react-router";

/**
 * The shopper's realm session token (the platform's realm storefront: anonymous, then signed in -- the same session,
 * with a new token). httpOnly: page scripts never see it; this server sends it to the door, which only stores its hash.
 * 30 days, like the session. The cart hangs on the session, so this is the cart's cookie too.
 */
const sessionCookie = createCookie("session", {
	httpOnly: true,
	sameSite: "lax",
	secure: process.env.NODE_ENV === "production",
	path: "/",
	maxAge: 60 * 60 * 24 * 30,
});

export async function readSessionToken(request: Request): Promise<string | null> {
	const value: unknown = await sessionCookie.parse(request.headers.get("Cookie"));
	return typeof value === "string" && value !== "" ? value : null;
}

export function sessionTokenCookie(token: string): Promise<string> {
	return sessionCookie.serialize(token);
}

/** Signed out: the next thing the shopper does starts a new (anonymous) session. */
export function clearSessionTokenCookie(): Promise<string> {
	return sessionCookie.serialize("", { maxAge: 0 });
}
