-- commerce.payment_capture_start: the order's capture (ctx.args {orderId}) -- a pending one written now (the whole
-- authorized amount; payment_capture_guard checks the authorization is still there), or the one already under way /
-- done (a failed one is tried again with a new row). Locks the payment first, as every payment write does.
-- returns payment_provider_call: {id, status, orderId, providerCode, reference, amountMinor, currencyCode}. The test
-- provider's (system) capture succeeds as it is written. CM404 no payment, CM409 the channel manages it / the guard's.
declare
  v_capture_id uuid;
begin
  insert into commerce.payment_capture (payment_id)
  select (commerce.payment_lock_for_order((ctx -> 'args' ->> 'orderId')::uuid)).id
  on conflict (payment_id) where status <> 'failed' do update set payment_id = excluded.payment_id
  returning id into v_capture_id;
  return commerce.payment_provider_call('payment_capture', v_capture_id);
end
