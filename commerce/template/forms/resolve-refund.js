// thisRow = the task (bpmn_user_task_inbox row) plus the decision: the process goes back to "Refund", or cancels the
// request and ends. The decision comes from the request, so only the two listed here complete the task.
const { bpmn_instance_step_id: stepId, decision } = context.thisRow;
if (decision !== "retry" && decision !== "give_up") throw new Error("Choose retry or give up.");
await context.api.bpmn.completeTask(stepId, { decision, decidedAt: new Date().toISOString() });
