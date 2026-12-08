-- An order was canceled (its state machine allowed it): its fulfillments still waiting are canceled (each frees its
-- stock: fulfillment-on-canceled), and a payment nothing captured is released -- canceled_at (we gave the authorization
-- up) and a pending payment_void, which tells the provider after commit (payment_void.requested). Locks in the one
-- order: the order (written already), then its fulfillments, then its payment.
declare
  v_order_id uuid := (ctx #>> '{payload,id}')::uuid;
  v_payment_id uuid;
begin
  update commerce.fulfillment set status = 'canceled' where order_id = v_order_id and status = 'requested';
  update commerce.payment p set canceled_at = now()
   where p.order_id = v_order_id and p.canceled_at is null
     and not exists (select 1 from commerce.payment_capture c where c.payment_id = p.id and c.status <> 'failed')
  returning p.id into v_payment_id;
  if v_payment_id is not null then
    insert into commerce.payment_void (payment_id) values (v_payment_id);
  end if;
  return null;
end
