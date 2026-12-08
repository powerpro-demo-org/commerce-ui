-- A refund succeeded (written succeeded, or pending -> succeeded): the ledger gets its - transaction. ON CONFLICT: a
-- refund is recorded once.
begin
  insert into commerce.order_transaction (order_id, amount, currency_id, kind, refund_id)
  select p.order_id, -(ctx #>> '{payload,amount}')::numeric, p.currency_id, 'refund', (ctx #>> '{payload,id}')::uuid
    from commerce.payment p
   where p.id = (ctx #>> '{payload,payment_id}')::uuid
  on conflict (refund_id) do nothing;
  return null;
end
