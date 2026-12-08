-- commerce.refund_request_start: the refund carrying a refund request out (ctx.args {refundRequestId}) -- a pending one
-- written now (payment_refund_guard: the request is approved, at most what is refundable), or the one under way / done
-- (a failed one is tried again with a new row). Locks the payment first.
-- returns payment_provider_call: {id, status, orderId, providerCode, reference, amountMinor, currencyCode}.
-- CM404 unknown request; CM409 the guard's (not approved, more than is left).
declare
  v_refund_id uuid;
begin
  insert into commerce.payment_refund (payment_id, refund_request_id)
  select (commerce.payment_lock_for_order(rr.order_id)).id, rr.id from commerce.refund_request rr where rr.id = (ctx -> 'args' ->> 'refundRequestId')::uuid
  on conflict (refund_request_id) where status <> 'failed' do update set refund_request_id = excluded.refund_request_id
  returning id into v_refund_id;
  if v_refund_id is null then
    raise exception using errcode = 'CM404', message = 'Refund request not found';
  end if;
  return commerce.payment_provider_call('payment_refund', v_refund_id);
end
