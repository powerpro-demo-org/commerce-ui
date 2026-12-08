import { db } from "@commerce/dev";

// The shopper's emails, as Mailpit (local SMTP) got them: commerce's subscriptions to the storefront realm's accounts
// (template/subscriptions/shopper-*.json, A5.4), sent by the workflows service's meta-dispatch after the fact's commit.

const MAILPIT = "http://127.0.0.1:54324/api/v1";

type Found = { subject: string; text: string; html: string };

/** The newest email to `to` whose subject includes `subject` (and its text `text`; sent at or after `since`, ms), waiting
 *  up to `ms` for it; null if none came. */
export async function mailTo(to: string, subject: string, { text, ms = 15_000, since = 0 }: { text?: string; ms?: number; since?: number } = {}): Promise<Found | null> {
	const until = Date.now() + ms;
	while (Date.now() < until) {
		const search = (await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: { ID: string; Subject: string; Created: string }[] };
		const hits = search.messages.filter((message) => message.Subject.includes(subject) && Date.parse(message.Created) >= since - 1000);
		for (const hit of hits) {
			const message = (await (await fetch(`${MAILPIT}/message/${hit.ID}`)).json()) as { HTML: string; Text: string };
			if (!text || message.Text.includes(text)) return { subject: hit.Subject, text: message.Text, html: message.HTML };
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	return null;
}

/** An order's number, as its emails say it. */
export async function displayIdOf(orderId: string): Promise<number> {
	return (await db("commerce.order").where({ id: orderId }).first("display_id")).display_id;
}

/** What the realm recorded sending for these rows' facts (public.realm_notification), by subscription name; with
 *  `waitMs`, waiting that long for at least one. */
export async function sentFor(rowIds: string[], waitMs = 0): Promise<string[]> {
	const until = Date.now() + waitMs;
	for (;;) {
		const names = await recorded(rowIds);
		if (names.length > 0 || Date.now() >= until) return names;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

async function recorded(rowIds: string[]): Promise<string[]> {
	const rows = await db("public.realm_notification as n")
		.join("public.meta_subscription as s", "s.id", "n.subscription_id")
		.whereIn("n.row_id", rowIds)
		.orderBy("n.sent_at")
		.select("s.name");
	return rows.map((row: { name: string }) => row.name);
}
