import { callAction } from "@commerce/dev";
import type { AdminFulfillment, AdminOrderPayment, AdminRefundRequest } from "@commerce/lib";

/**
 * Commerce's actions as its processes call them (api.actions.call, run in the local workflows service: callAction):
 * staff's capture, refunds and fulfillment are commerce actions (TASK-99.3), sql or js. Refusals throw a RowRuleError
 * (`code`, `status`).
 */
export const action = <T>(name: string, ctx: Record<string, unknown>): Promise<T> => callAction<T>(name, ctx);

export const orderPayment = (orderId: string) => action<AdminOrderPayment>("commerce.order_payment", { orderId });
export const captureOrder = (orderId: string) => action<AdminOrderPayment>("commerce.payment_capture", { orderId });
export const refundRequestOf = (refundRequestId: string) => action<AdminRefundRequest>("commerce.refund_request", { refundRequestId });
export const executeRefundRequest = (refundRequestId: string) =>
	action<{ refunded: boolean; refundRequest: AdminRefundRequest; payment: AdminOrderPayment }>("commerce.refund_request_execute", { refundRequestId });
export const submitFulfillment = (fulfillmentId: string) => action<AdminFulfillment>("commerce.fulfillment_submit", { fulfillmentId });
export const rerouteFulfillment = (fulfillmentId: string, locationId: string) => action<AdminFulfillment>("commerce.fulfillment_reroute", { fulfillmentId, locationId });
