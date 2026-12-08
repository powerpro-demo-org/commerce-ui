// thisRow = the task (bpmn_user_task_inbox row) plus the dialog's fields. The process submits it again, or does the
// reroute (commerce.fulfillment_reroute), so a location that ran out meanwhile fails there, visibly. The decision
// comes from the request, so only the two listed here complete the task.
const { bpmn_instance_step_id: stepId, decision, reroute_location_id: locationId } = context.thisRow;
const decidedAt = new Date().toISOString();
if (decision === "retry") {
	await context.api.bpmn.completeTask(stepId, { decision, decidedAt });
} else if (decision === "reroute") {
	if (!locationId) throw new Error("Choose the location to ship from.");
	await context.api.bpmn.completeTask(stepId, { decision, rerouteTo: locationId, decidedAt });
} else {
	throw new Error("Choose retry or reroute.");
}
