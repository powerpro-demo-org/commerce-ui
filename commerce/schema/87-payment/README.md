# 87-payment — after the order: capture, refund, provider webhooks

```
api/      order_payment_get. Canceling an order is a row write (managed/state-machines/order.json + managed/meta-actions/order-on-canceled:
          fulfillments canceled, stock freed, the payment released (canceled_at) with a pending payment_void).
guard/    the rules on the rows, for every writer (BEFORE INSERT OR UPDATE): payment_capture_guard, payment_refund_guard,
          payment_void_guard -- what may be written, and pending -> succeeded | failed (provider_call_transition).
          refund_request's rules are declarations: managed/state-machines/refund-request.json (amount vs what is
          refundable, requested -> approved | rejected, -> canceled) and the CHECKs in 59-refund-request.sql.
          What a capture or refund succeeding sets off is a sql meta_action (A2c): managed/meta-actions/capture-on-succeeded
          (captured_at + ledger +), refund-on-succeeded (ledger -). A void asked for is the row fact
          payment_void.requested; its js action payment-void-on-requested calls the provider (api.connections, A4).
webhook/  what provider events write on the rows: payment_record_external_capture / _refund / _canceled (done in the
          provider's dashboard, or ours whose answer we lost). Stripe's events arrive as received facts on the managed
          endpoint stripe/events (A4 E2): stripe.payment_intent and stripe.refund run sql actions calling these;
          stripe.checkout_completed a js action (commerce.stripe_checkout_session_complete). The platform dedupes.
read/     v_order_payment (authorized, captured, refunded, paid, pending_difference, status -- computed on read),
          store_order_payment (in StoreOrder.payment), store_payment_admin (staff view with the ledger),
          payment_provider_call (what an adapter needs to carry out a capture / refund row).
relationships/  _order_payment: pg_graphql computed relationship order -> v_order_payment (after read/: it returns the view's type);
          _refund: refund_request -> its refund (the one not failed, else the latest failed).
refund-request/  staff refunds: a request is a row (born 'requested' = row fact refund.requested -> BPMN refund-process; decided and
          given up by writing its status); payment_refundable, store_refund_request. Carrying one out = a payment_refund row.
support/  payment_lock_for_order (lock_timeout 3s), payment_provider_code, provider_call_transition,
          order_cancelable (may the shopper still ask to cancel -- 90-customer's customer_order_cancel_request).
```

Captures, refunds and voids are rows with one state machine, `pending -> succeeded | failed` (design:
backlog/docs/designs/2026-10-30-commerce-rules-on-rows-design.html). The pending row is the intent and the provider call's
idempotency key; the guard checks it under the payment's row lock (authorization still there, at most what is
refundable, the request approved, ...). A js action calls the provider outside any transaction (`api.connections`) and
writes the answer back on the row (commerce.payment_call_settle): succeeded (the ledger follows, on/) or failed with the provider's reason (the row stays: why, when; trying again
writes a new row). An unknown outcome leaves it pending: the next attempt resumes the same row, or the webhook settles it.
The no-charge test provider (code `system`) has nothing to call: its rows succeed as they are written.

Who drives the call: a caller who waits for the answer calls the js action by name (capture: commerce.payment_capture,
a refund request's refund: commerce.refund_request_execute -- managed/meta-actions); a call nobody waits for (the void canceling writes) is a row fact whose js
meta_action calls the provider through `api.connections` after commit (meta_dispatch: retries with the same idempotency
key, then Monitor › Dead letters with the void still pending). A refusal for good writes it failed.

Capture is once per payment, in full (v1). Checkout only authorizes; *when* to capture is the order process's
call (BPMN order-process, `api.actions.call("commerce.payment_capture", { orderId })`), drawn in the process
itself: captured right after the order is placed, or once staff approve a user task placed before "Capture payment".
