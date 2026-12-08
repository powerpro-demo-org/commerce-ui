import { executeRefundRequest } from "./actions";
import { createRefundRequest, decideRefundRequest } from "./rows";

/**
 * A staff refund the way the Refund Process carries it out -- request, approve (row writes), execute -- minus the process (smokes
 * run with "Start refund process" paused, see withoutOrderProcess). Refusals come from the request (create).
 */
export async function refund(orderId: string, input: { amount: string; reason?: string }) {
	const { refundRequest } = await createRefundRequest(orderId, input);
	await decideRefundRequest(refundRequest.id, { approve: true });
	return executeRefundRequest(refundRequest.id);
}
