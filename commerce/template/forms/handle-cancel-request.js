// thisRow = the order (commerce.order row) plus the chosen action. Resume or retry: the order's process receives the
// request kept for it (fact order.cancel_requested, kept 7 days), cancels the order and mails the shopper. Cancel: no
// process will act (none was started, or it ended), so the order is canceled directly -- its own consequences release the
// authorization and free the stock -- and no email goes out. The action comes from the request, so only these run.
const { id, cancel_action: action } = context.thisRow;
if (action !== "resume" && action !== "retry" && action !== "cancel") throw new Error("Choose an action.");
const instance = await context.api.bpmn.findInstance("order-process", { table: "commerce.order", id });
if (action === "cancel") {
	if (instance && ["Running", "Pause", "Error"].includes(instance.status)) {
		throw new Error(`This order's process is ${instance.status}: retry or resume it instead, so the process cancels the order and mails the shopper.`);
	}
	await context.api.db.row.update({ table: "commerce.order", id, data: { status: "canceled", cancel_reason: "customer_request" } });
} else if (action === "resume") {
	if (instance?.status !== "Pause") throw new Error(instance ? `This order's process is ${instance.status}; only a paused one can be resumed.` : "This order has no order process.");
	await context.api.bpmn.resume(instance.id);
} else {
	if (instance?.status !== "Error") throw new Error(instance ? `This order's process is ${instance.status}; only a failed (Error) one can be retried.` : "This order has no order process.");
	await context.api.bpmn.retry(instance.id);
}
