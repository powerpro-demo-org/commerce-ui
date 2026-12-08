-- A new request is at most what is still refundable (payment_refundable: open requests count as spent, like refunds in
-- flight), under the payment's lock -- which also refuses an imported order (CM409: refunded on its marketplace). The
-- message names the amount, so this raises it itself. An idempotency_key already used on the order is a duplicate the
-- unique key answers (ON CONFLICT), not a second request to check.
declare
  v_row jsonb := ctx -> 'row';
  v_order_id uuid := (v_row ->> 'order_id')::uuid;
  v_payment commerce.payment := commerce.payment_lock_for_order(v_order_id);
  v_left numeric;
begin
  if v_row ->> 'idempotency_key' is not null and exists (
    select 1 from commerce.refund_request where order_id = v_order_id and idempotency_key = v_row ->> 'idempotency_key'
  ) then
    return true;
  end if;
  v_left := commerce.payment_refundable(v_payment.id, null);
  if (v_row ->> 'amount')::numeric > v_left then
    raise exception using errcode = 'RR409', message = format('At most %s can be refunded',
      commerce.format_money(greatest(v_left, 0), (select decimal_digits from commerce.currency where id = v_payment.currency_id)));
  end if;
  return true;
end
