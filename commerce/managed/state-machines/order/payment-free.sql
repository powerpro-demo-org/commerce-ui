-- pending -> canceled: the payment is free -- nothing captured, or captured and refunded in full with nothing in flight.
-- Under the payment's lock (payment_lock_for_order), so a capture can't slip in. An imported order has no payment of
-- ours: payment_lock_for_order refuses it itself (CM409, canceled on its marketplace).
declare
  v_order_id uuid := (ctx #>> '{row,id}')::uuid;
  v_payment commerce.payment := commerce.payment_lock_for_order(v_order_id);
begin
  return not exists (select 1 from commerce.payment_capture c where c.payment_id = v_payment.id and c.status <> 'failed')
      or exists (
        select 1 from commerce.v_order_payment p
         where p.order_id = v_order_id and p.captured > 0 and p.refunded >= p.captured and p.refund_pending = 0
           and not exists (select 1 from commerce.payment_capture c where c.payment_id = v_payment.id and c.status = 'pending')
      );
end
