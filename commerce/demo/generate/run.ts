// The demo orders (TASK-42): about 200 orders and 60 customers over 60 days, made through the real checkout and
// channel-order entries and carried by the real, published processes. app.json names it, so `install.mjs commerce --demo`
// runs it; without --demo no demo data is installed. Local only. No smoke may run alongside it. Needs nitric running and
// mail going to the local Mailpit (a run sends about 250 emails); otherwise it says why and skips the orders.
//   pnpm tsx --env-file=.env commerce/demo/generate/run.ts [--verify]
import { db } from "@commerce/dev";
import { backdate } from "./backdate";
import { type Customer, signInCustomers } from "./customers";
import { assertLocal, whyNotGenerate } from "./guard";
import { instanceOf, queueSettled, reached } from "./instances";
import { assertMailedLocally } from "./mail";
import { place, type Placed } from "./place";
import { buildPlan, type PlannedOrder } from "./plan";
import { SEED_PROCESSES } from "./processes";
import { publishProcesses } from "./publish";
import { loadSample } from "./sample";
import { leaveSomeLow, stockUp } from "./stock";
import { writeGoogleMapsConnection, writeStripeConnection } from "./connections";
import { report } from "./verify";
import { walk } from "./walk";

/** Low: each order mails, and a mail provider limits how fast (a refused mail stops the run). */
const AT_ONCE = 2;

/** One order, alone: its confirmation proves the mail stays local before the other 199 send any. */
async function firstOrder(plan: PlannedOrder, customers: Customer[]): Promise<Placed> {
	const since = Date.now();
	const placed = await place(plan, customers);
	await reached(await instanceOf(SEED_PROCESSES.order, placed.orderId), "Send order confirmation:Completed");
	await assertMailedLocally(placed.customer?.email as string, since);
	await walk(placed);
	return placed;
}

async function placeAndWalk(plan: PlannedOrder, customers: Customer[]): Promise<Placed> {
	const placed = await place(plan, customers);
	await walk(placed);
	return placed;
}

/** Takes orders from the list until it is empty or one failed; a failure stops the others taking more. */
async function inPool(plans: PlannedOrder[], customers: Customer[]): Promise<Placed[]> {
	const done: Placed[] = [];
	const left = [...plans];
	let failure: unknown = null;
	const worker = async () => {
		while (left.length > 0 && !failure) {
			const plan = left.shift() as PlannedOrder;
			try {
				done.push(await placeAndWalk(plan, customers));
				if (done.length % 10 === 0) console.log(`${done.length} of ${plans.length}`);
			} catch (error) {
				failure = error;
				console.error(`Order ${plan.ref} (${plan.channel}, ${plan.fate}) failed`);
			}
		}
	};
	await Promise.all(Array.from({ length: AT_ONCE }, worker));
	if (failure) throw failure;
	return done;
}

async function generate() {
	const reason = await whyNotGenerate();
	if (reason) {
		console.log(`Demo orders skipped: ${reason}. Then run commerce/demo/generate/run.ts (the command is in its first lines).`);
		return;
	}
	await publishProcesses();
	await stockUp();
	const customers = await signInCustomers();
	const [first, ...others] = buildPlan();
	const placed = [await firstOrder(first, customers), ...(await inPool(others, customers))];
	await leaveSomeLow();
	await queueSettled();
	await backdate(placed);
	// Days of cover read the last 28 days' sales: pg_cron refreshes them nightly, the backdated orders need them now.
	await db.raw("select commerce.inventory_level_refresh_sales()");
	await report();
}

async function main() {
	assertLocal();
	await writeStripeConnection();
	await writeGoogleMapsConnection();
	await loadSample();
	await (process.argv.includes("--verify") ? report() : generate());
}

main()
	.then(() => process.exit(0))
	.catch((error) => {
		console.error(error);
		process.exit(1);
	});
