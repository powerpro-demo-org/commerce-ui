import { db } from "@commerce/dev";

/**
 * The org's Stripe connection (physical_id `stripe`, what commerce names it by) from the workspace .env's test keys:
 * STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_SECRET_KEY_DRY_RUN. An org sets it in App Builder › Connections;
 * locally the demo writes it so checkout and voids work after a reset. Without STRIPE_SECRET_KEY it leaves it as it is.
 * The secret goes in through the row and lands in the vault (public.handle_meta_connection_change).
 */
export async function writeStripeConnection(): Promise<void> {
	const apiKey = process.env.STRIPE_SECRET_KEY;
	if (!apiKey) {
		console.log("demo: no STRIPE_SECRET_KEY in .env, the stripe connection is left as it is");
		return;
	}
	const config = { apiKey, webhookSigningSecret: process.env.STRIPE_WEBHOOK_SECRET, dryRunApiKey: process.env.STRIPE_SECRET_KEY_DRY_RUN };
	const secret = JSON.stringify(config);
	const row = { physical_id: "stripe", name: "Stripe", connector: "stripe", url: "https://api.stripe.com", secret };
	await db("public.meta_connection").insert(row).onConflict("physical_id").merge(["secret"]);
	console.log("demo: the stripe connection holds the .env's Stripe keys");
}

/**
 * The org's Google Maps connection (physical_id `google_maps`) from the workspace .env's GOOGLE_MAPS_API_KEY, like the
 * Stripe one: address checks and suggestions work after a reset. Without the key it leaves it as it is.
 */
export async function writeGoogleMapsConnection(): Promise<void> {
	const apiKey = process.env.GOOGLE_MAPS_API_KEY;
	if (!apiKey) {
		console.log("demo: no GOOGLE_MAPS_API_KEY in .env, the google_maps connection is left as it is");
		return;
	}
	const row = { physical_id: "google_maps", name: "Google Maps", connector: "google_maps", url: "https://maps.googleapis.com", secret: JSON.stringify({ apiKey }) };
	await db("public.meta_connection").insert(row).onConflict("physical_id").merge(["secret"]);
	console.log("demo: the google_maps connection holds the .env's Google Maps key");
}
