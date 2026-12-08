-- cancel_requested_at: the shopper's ask, set once while the order may still be asked to cancel (order_cancelable: we
-- manage it, pending, nothing handed over, the payment not released). Asking again is the writer's to skip. An order its
-- channel manages is canceled there: order_require_merchant_managed says so (CM409, naming the channel).
begin
  perform commerce.order_require_merchant_managed((ctx #>> '{old,id}')::uuid);
  return ctx #>> '{old,cancel_requested_at}' is null and commerce.order_cancelable((ctx #>> '{old,id}')::uuid);
end
