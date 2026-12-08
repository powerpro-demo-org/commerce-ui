// thisRow = the task (bpmn_user_task_inbox row) plus the dialog's fields. The decision goes on the application first (its
// state machine refuses deciding your own, or approving someone who no longer holds the required roles: the refusal
// shows here), then the task completes and the process grants the role or ends. Deciding the same way again changes
// nothing, so submitting twice is safe.
const { bpmn_instance_id: instanceId, bpmn_instance_step_id: stepId, decision, decision_note: note } = context.thisRow;
if (decision !== "approve" && decision !== "reject") throw new Error("Choose approve or reject.");
const instance = await context.api.db.query.public.bpmn_instance.findFirst({ where: { id: instanceId } });
if (!instance?.row_id) throw new Error("This task's application is gone.");
await context.api.db.row.update({
	table: "hr.role_application",
	id: instance.row_id,
	data: { status: decision === "approve" ? "approved" : "rejected", decided_by: context.currentUser?.id, decision_note: note || null },
});
await context.api.bpmn.completeTask(stepId, { decision });
