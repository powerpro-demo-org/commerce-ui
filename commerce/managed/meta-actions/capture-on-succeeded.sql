-- A capture succeeded (written succeeded, or pending -> succeeded): the payment is captured and the ledger gets its +
-- transaction. ON CONFLICT: a capture is recorded once.
declare
  v_capture jsonb := ctx -> 'payload';
  v_payment commerce.payment;
begin
  update commerce.payment set captured_at = coalesce(captured_at, (v_capture ->> 'succeeded_at')::timestamptz)
   where id = (v_capture ->> 'payment_id')::uuid
  returning * into v_payment;
  insert into commerce.order_transaction (order_id, amount, currency_id, kind, capture_id)
  values (v_payment.order_id, (v_capture ->> 'amount')::numeric, v_payment.currency_id, 'capture', (v_capture ->> 'id')::uuid)
  on conflict (capture_id) do nothing;
  return null;
end
