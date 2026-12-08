// The approver's answer (completed "Approve refund": vars.decision approve | reject, decisionNote, decidedBy) recorded on
// the request row (its guard: only a requested one is decided). Deciding the same way again changes nothing, so a retry
// is safe.
const { refundRequest, decision, decisionNote, decidedBy } = context.vars;
await context.api.db.row.update({
	table: "commerce.refund_request",
	id: refundRequest.id,
	data: { status: decision === "approve" ? "approved" : "rejected", decision_note: decisionNote, decided_by: decidedBy },
});
