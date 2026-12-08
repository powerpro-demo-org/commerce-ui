// thisRow = the task (bpmn_user_task_inbox row) plus the decision: the process goes back to "Capture payment", or
// cancels the order. Only the two listed here complete the task.
const { bpmn_instance_step_id: stepId, decision } = context.thisRow;
if (decision !== "retry" && decision !== "cancel") throw new Error("Choose retry or cancel.");
await context.api.bpmn.completeTask(stepId, { decision, decidedAt: new Date().toISOString() });
