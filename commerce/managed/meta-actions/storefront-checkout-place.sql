-- commerce.storefront_checkout_place (A5.5): called by commerce.storefront_checkout_start with the shopper's session,
-- not granted on the door. commerce.cart_complete of the session's cart with no authorization: {order, authorizationUsed}
-- (a provider that authorizes at once) or {paymentRequired}. With no open cart, the session's last placed one: it
-- answers its order, so placing again (a double click, a retried request) sees the first order.
begin
  return commerce.cart_complete(coalesce(
    commerce.session_cart(),
    (select c.id from commerce.cart c
      where c.realm_session_id = public.realm_session_id() and c.completed_at is not null and c.deleted_at is null
      order by c.completed_at desc limit 1)), null);
end
