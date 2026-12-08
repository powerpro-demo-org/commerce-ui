-- commerce.checkout_session_complete: place the order of the cart payment session ctx.args.paymentSessionId belongs to,
-- with ctx.args.authorization {paymentSessionId, reference, amountMinor, currencyCode, data} -- what the provider holds,
-- read from it by the caller (payment_session_authorize checks it is for this cart, exactly this amount). The cart is
-- locked first: the shopper coming back and the provider's webhook serialize, and the second sees the same order.
-- returns cart_complete's answer: {order: StoreOrder, authorizationUsed} (false: the cart was paid another way, so
-- this authorization is not needed). CM404 unknown session, CM409 refused (the cart changed after paying, ...).
begin
  return commerce.payment_session_complete_cart((ctx -> 'args' ->> 'paymentSessionId')::uuid, ctx -> 'args' -> 'authorization');
end
