/**
 * Staff asking to give money back on an order (commerce.refund_request). The Refund Process decides it and carries it
 * out; `status` is that human lifecycle only -- whether the money moved is `refund` (the payment refund doing it).
 */
export type RefundRequestStatus = "requested" | "approved" | "rejected" | "canceled";

export interface AdminRefundRequest {
  id: string;
  orderId: string;
  /** The order's number, as staff and shoppers see it (#65). */
  orderDisplayId: number;
  status: RefundRequestStatus;
  /** Money string in the order's currency. */
  amount: string;
  currencyCode: string;
  reason: string | null;
  note: string | null;
  requestedBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** Why the provider refused the latest attempt, while that is the latest (the request stays approved: retry or cancel it). */
  lastFailure: string | null;
  failedAt: string | null;
  createdAt: string;
  /** The latest refund carrying it out -- pending: the provider is on it; succeeded: done; failed: refused. Null until it is carried out. */
  refund: { id: string; status: "pending" | "succeeded" | "failed"; reference: string | null; succeededAt: string | null; failure: string | null } | null;
}
