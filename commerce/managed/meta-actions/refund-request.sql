-- commerce.refund_request: a refund request for staff (ctx.args {refundRequestId}) -- store_refund_request: {id, orderId,
-- amount, status, reason, refund, lastFailure, ...}. CM404 for an unknown one.
declare
  v_request jsonb := commerce.store_refund_request((ctx -> 'args' ->> 'refundRequestId')::uuid);
begin
  if v_request is null then
    raise exception using errcode = 'CM404', message = 'Refund request not found';
  end if;
  return v_request;
end
