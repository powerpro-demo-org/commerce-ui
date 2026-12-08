const MAILPIT = "http://127.0.0.1:54324/api/v1";

/**
 * The first order's mail has to be in Mailpit. A nitric started before .env was changed still mails through Resend:
 * stop after one email, not 250.
 */
export async function assertMailedLocally(to: string, since: number): Promise<void> {
	const res = await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:${to}`)}`);
	if (!res.ok) throw new Error(`Mailpit: ${res.status}`);
	const { messages } = (await res.json()) as { messages: { Created: string }[] };
	if (!messages.some((message) => new Date(message.Created).getTime() >= since - 1000)) throw new Error(`The confirmation to ${to} isn't in Mailpit: the running nitric mails elsewhere. Restart it`);
}
