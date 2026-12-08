-- commerce.order_payment: an order's money for staff (ctx.args {orderId}) -- store_payment_admin: {status, authorized,
-- captured, refunded, refundable, currencyCode, provider, ...}. CM404 for an unknown order.
begin
  return commerce.order_payment_get((ctx -> 'args' ->> 'orderId')::uuid) -> 'payment';
end
