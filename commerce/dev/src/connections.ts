import Stripe from "stripe";
import { db } from "./db";

/**
 * A connection's Configuration JSON as its connector reads it: its plain settings and its vault secret together
 * (public.meta_connection; the platform's connectionConfiguration). For a smoke that talks to the same account.
 */
export async function connectionConfiguration(physicalId: string): Promise<Record<string, unknown>> {
	const row = await db("public.meta_connection as c")
		.leftJoin("vault.decrypted_secrets as s", "s.id", "c.secret_id")
		.where("c.physical_id", physicalId)
		.first<{ settings: Record<string, unknown>; secret: string | null } | undefined>("c.settings", "s.decrypted_secret as secret");
	if (!row) throw new Error(`There is no connection "${physicalId}"`);
	return { ...row.settings, ...(row.secret ? (JSON.parse(row.secret) as Record<string, unknown>) : {}) };
}

/** The org's Stripe account (its connection stripe), as commerce's actions reach it. */
export async function stripeAccount(): Promise<{ client: Stripe; webhookSigningSecret?: string }> {
	const config = await connectionConfiguration("stripe");
	return { client: new Stripe(String(config.apiKey)), webhookSigningSecret: config.webhookSigningSecret as string | undefined };
}
