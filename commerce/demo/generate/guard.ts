import { db } from "@commerce/dev";
import { connectionConfiguration } from "@commerce/dev";

const LOCAL_HOSTS = ["127.0.0.1", "localhost"];

function assertHostIsLocal(name: string) {
	const value = process.env[name];
	if (!value) throw new Error(`${name} must be set`);
	const { hostname } = new URL(value);
	if (!LOCAL_HOSTS.includes(hostname)) throw new Error(`Demo data is local only: ${name} points at ${hostname}`);
}

/** Before anything touches a database: demo data never runs against a cloud database or service. */
export function assertLocal() {
	assertHostIsLocal("DB_URL");
	assertHostIsLocal("VITE_WORKFLOWS_API_URL");
}

const hasOrders = async () => Number((await db("commerce.order").count("* as n"))[0].n) > 0;

async function workflowsAnswer(): Promise<boolean> {
	try {
		await fetch(process.env.VITE_WORKFLOWS_API_URL as string, { signal: AbortSignal.timeout(3000) });
		return true;
	} catch {
		return false;
	}
}

/** Why the orders can't be generated now, or null. Only proceed when mail will be caught locally. */
export async function whyNotGenerate(): Promise<string | null> {
	const email = (await connectionConfiguration("email").catch(() => null)) as { smtpUrl?: string; resendApiKey?: string } | null;
	if (!email?.smtpUrl || email.resendApiKey) return "configure the Email connection to use local Mailpit";
	const smtp = new URL(email.smtpUrl);
	if (!LOCAL_HOSTS.includes(smtp.hostname) || smtp.port !== "54325") return "the Email connection does not point at local Mailpit";
	if (!(await workflowsAnswer())) return "the workflows service isn't running. Start nitric";
	if (await hasOrders()) return "the store already has orders";
	return null;
}
