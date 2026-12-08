// thisRow = the task (bpmn_user_task_inbox row) plus the dialog's fields. The process records the decision, then refunds
// or ends. The decision comes from the request, so only the two listed here complete the task.
const { bpmn_instance_step_id: stepId, decision, decision_note: note } = context.thisRow;
if (decision !== "approve" && decision !== "reject") throw new Error("Choose approve or reject.");
await context.api.bpmn.completeTask(stepId, { decision, decisionNote: note || undefined, decidedBy: context.currentUser?.id });
