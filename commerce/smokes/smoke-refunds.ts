/* eslint-disable @typescript-eslint/no-explicit-any */
// Smoke test for staff refunds (O6a, backlog/docs/plans/2026-10-26-oms-o6a-orders-page-plan.zh.md): refund requests
// (commerce/schema/87-payment/refund-request) and the Refund Process v1 -- approved, rejected, and
// refused then given up. Against the real local database and the RUNNING commerce and workflows services (nitric start).
//   pnpm tsx --env-file=.env commerce/smokes/smoke-refunds.ts
// The seeded processes are paused while it runs; a throwaway copy of the Refund Process is published instead, and each
// request's refund.requested fact starts it. Reminders only leave a mark; the shopper's refund email is a subscription
// (A5.4), read back from Mailpit. Everything it creates is removed at the end.
import { db, RowRuleError } from "@commerce/dev";
import { addLineItem, createCart, initPaymentSession, placeOrder, setShippingMethod, updateCart } from "./support/shop";
import { captureOrder, orderPayment, refundRequestOf } from "./support/actions";
import { createRefundRequest } from "./support/rows";
import { downCopy, instanceFor, type ProcessCopy, publishCopy, removeProcess, SEED_PROCESSES, withoutSeededProcesses } from "./support/processes";
import { refund } from "./support/refund";
import { loadSample, sample } from "./support/sample";
import { withStoredScript } from "@commerce/dev";
import { mailTo, sentFor } from "./support/mail";

const API = process.env.VITE_WORKFLOWS_API_URL;
const TOKEN = process.env.WORKFLOWS_API_TOKEN;
const ADDRESS = { firstName: "Ada", lastName: "Lovelace", address1: "1 Market St", city: "San Francisco", postalCode: "94105", provinceCode: "ca", countryCode: "us" };
const EMAIL = "smoke-refunds@example.com";
const MAILING = ["Remind approvers"];
const COPY = { name: "Smoke Refund Process", slug: "smoke-refund-process" };

let failed = 0;
const createdCarts: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`}`);
}

async function outcome(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
		return "resolved";
	} catch (error) {
		return error instanceof RowRuleError || error instanceof RowRuleError ? `${error.status} ${error.message}` : String(error);
	}
}

async function post(path: string, body: unknown): Promise<{ status: number; json: any }> {
	const res = await fetch(`${API}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
		body: JSON.stringify(body),
	});
	return { status: res.status, json: await res.json().catch(() => null) };
}

async function runScript(script: string): Promise<any> {
	const res = await withStoredScript(script, (scriptSha256) => post("/dynamic-script/execute", { scriptSha256, context: {} }));
	if (res.status !== 200 || res.json?.error) throw new Error(`script failed: ${JSON.stringify(res.json)}`);
	return res.json?.result;
}

async function waitFor<T>(what: string, read: () => Promise<T | undefined | null | false>, timeoutMs = 30_000): Promise<T> {
	const until = Date.now() + timeoutMs;
	for (;;) {
		const value = await read();
		if (value) return value;
		if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 250));
	}
}

/** A storefront order paid with the test provider, captured (what the order process does). */
async function capturedOrder(): Promise<string> {
	const { cartId, cart } = await createCart({ countryCode: "us" });
	createdCarts.push(cart.id);
	await addLineItem(cartId, { variantId: sample.variant.teeM, quantity: 2 });
	await updateCart(cartId, { email: EMAIL, shippingAddress: ADDRESS });
	await setShippingMethod(cartId, { optionId: sample.shippingOption.usStd });
	await initPaymentSession(cartId, { providerId: sample.provider.system });
	const result = await placeOrder(cartId);
	if (!("order" in result)) throw new Error("the test provider should place the order right away");
	await captureOrder(result.order.id);
	return result.order.id;
}

/** A refund made in the provider's dashboard, as payment_record_external_refund records it from the webhook. */
async function dashboardRefund(orderId: string, amount: string) {
	const payment = await db("commerce.payment").where({ order_id: orderId }).first();
	await db("commerce.payment_refund").insert({ payment_id: payment.id, amount, reason: "provider", status: "succeeded", reference: `smoke-dashboard-${crypto.randomUUID()}` });
}

const money = async (orderId: string) => {
	const payment = await orderPayment(orderId);
	return [payment.status, payment.refunded];
};

// ---- the process -------------------------------------------------------------------------------------------

const stepsOf = async (instanceId: string) => (await db("bpmn_instance_step").where({ bpmn_instance_id: instanceId }).orderBy("created_at").select("name", "status")).map((s) => `${s.name}:${s.status}`);
const instance = (instanceId: string) => db("bpmn_instance").where({ id: instanceId }).first();

async function waitingAt(instanceId: string, stepName: string) {
	try {
		await waitFor(`"${stepName}" to wait`, async () => {
			const row = await instance(instanceId);
			if (row?.status === "Error") throw new Error(`instance ${instanceId} failed`);
			return (await stepsOf(instanceId)).includes(`${stepName}:Waiting`);
		});
	} catch (error) {
		throw new Error(`${(error as Error).message}; its steps: ${JSON.stringify(await stepsOf(instanceId))}`);
	}
}

async function finished(instanceId: string) {
	return waitFor(`instance ${instanceId} to finish`, async () => {
		const row = await instance(instanceId);
		return row && ["Completed", "Error"].includes(row.status) ? row : null;
	});
}

/** What the task forms do (Approve / Reject / Retry / Give up): complete the instance's waiting task. */
async function completeTask(instanceId: string, stepName: string, variables: Record<string, unknown>) {
	await waitingAt(instanceId, stepName);
	const task = await waitFor("the user task", () => db("bpmn_user_task_inbox").where({ bpmn_instance_id: instanceId, name: stepName }).first());
	await runScript(`await context.api.bpmn.completeTask(${JSON.stringify(task.bpmn_instance_step_id)}, ${JSON.stringify(variables)});`);
}

const endedAt = async (instanceId: string) => {
	const row = await finished(instanceId);
	const steps = await stepsOf(instanceId);
	return [row.status, steps[steps.length - 1]];
};

async function run() {
	// Published first: a request starts the copy through its fact, so one created before would start nothing.
	const copy: ProcessCopy | null = API && TOKEN ? await publishCopy(SEED_PROCESSES.refund, COPY.name, { stub: MAILING }) : null;
	const orderId = await capturedOrder();
	const payment = await orderPayment(orderId);
	const total = payment.captured;

	// ---- requests: no money moves; refusals come from here --------------------------------------------------
	check("more than captured -> 409", await outcome(createRefundRequest(orderId, { amount: "999.00" })), `409 At most ${total} can be refunded`);
	check("bad amount -> 400", await outcome(createRefundRequest(orderId, { amount: "-1" })), '400 amount must be more than zero');
	const approved = (await createRefundRequest(orderId, { amount: "5.00", reason: "damaged" })).refundRequest;
	check("requested: nothing refunded yet, a fact for the Refund Process", [approved.status, approved.refund, await money(orderId)], ["requested", null, ["captured", "0.00"]]);
	const rest = (Number(total) - 5).toFixed(2);
	check("an open request counts as spent", await outcome(createRefundRequest(orderId, { amount: (Number(rest) + 0.01).toFixed(2) })), `409 At most ${rest} can be refunded`);

	if (!copy) {
		console.log("SKIP  the Refund Process (VITE_WORKFLOWS_API_URL / WORKFLOWS_API_TOKEN not set)");
		return;
	}

	// ---- approved: refund, shopper mailed ---------------------------------------------------------------------
	const a = await instanceFor(copy, approved.id);
	await completeTask(a, "Approve refund", { decision: "approve", decisionNote: "ok" });
	check("approved: refunded", await endedAt(a), ["Completed", "Refunded:Completed"]);
	const afterA = (await refundRequestOf(approved.id));
	check("...the request: approved, its refund succeeded", [afterA.status, afterA.decisionNote, afterA.refund?.status], ["approved", "ok", "succeeded"]);
	check("...the money", await money(orderId), ["partially_refunded", "5.00"]);
	const sent = await sentFor([afterA.refund?.id ?? ""], 15_000);
	const refunded = await mailTo(EMAIL, "Your refund", { text: "We refunded **5.00**" });
	check("...the shopper's email (subscription through the payment's order), the amount as money", [sent, !!refunded], [["Shopper: refunded"], true]);

	// ---- rejected: nothing moves ------------------------------------------------------------------------------
	const rejected = (await createRefundRequest(orderId, { amount: "1.00" })).refundRequest;
	const r = await instanceFor(copy, rejected.id);
	await completeTask(r, "Approve refund", { decision: "reject", decisionNote: "not damaged" });
	check("rejected: ends there", await endedAt(r), ["Completed", "Rejected:Completed"]);
	check("...the request: rejected, no refund", [(await refundRequestOf(rejected.id)).status, (await refundRequestOf(rejected.id)).refund], ["rejected", null]);
	check("...the money unchanged", await money(orderId), ["partially_refunded", "5.00"]);

	// ---- refused, then given up: the request asks for more than is left by the time it runs --------------------
	// Requests reserve what they ask for, so only a refund made in the provider's dashboard (recorded from its
	// webhook, no request) can take the money from under one.
	const late = (await createRefundRequest(orderId, { amount: "2.00" })).refundRequest;
	check("requests can't take a request's share", await outcome(refund(orderId, { amount: rest })), `409 At most ${(Number(rest) - 2).toFixed(2)} can be refunded`);
	const l = await instanceFor(copy, late.id);
	await dashboardRefund(orderId, (Number(rest) - 1.99).toFixed(2)); // leaves 1.99
	await completeTask(l, "Approve refund", { decision: "approve" });
	await waitingAt(l, "Refund failed");
	check("...the reason is on the process", (await instance(l)).context?.refund?.failure, "At most 1.99 can be refunded");
	await completeTask(l, "Refund failed", { decision: "give_up" });
	check("given up: ends there", await endedAt(l), ["Completed", "Given up:Completed"]);
	check("...the request: canceled, no refund", [(await refundRequestOf(late.id)).status, (await refundRequestOf(late.id)).refund], ["canceled", null]);
	await downCopy(copy);
}

async function cleanup() {
	await removeProcess(COPY.slug);
	const orders = await db("commerce.order").whereIn("cart_id", createdCarts).pluck("id");
	await db("commerce.payment").whereIn("order_id", orders).delete();
	await db("commerce.payment_collection").whereIn("cart_id", createdCarts).delete();
	await db("commerce.order").whereIn("id", orders).delete();
	await db("commerce.cart").whereIn("id", createdCarts).delete();
	await db("commerce.customer").where({ email: EMAIL }).delete();
}

(async () => {
	await loadSample();
	await removeProcess(COPY.slug);
	try {
		await withoutSeededProcesses(run);
	} catch (error) {
		failed++;
		console.error(error);
	} finally {
		await cleanup();
		await db.destroy();
	}
	console.log(failed ? `\n${failed} FAILED` : "\nall passed");
	process.exit(failed ? 1 : 0);
})();
