-- commerce.storefront_checkout_attach (A5.5, the storefront on the public door): called by commerce.storefront_checkout_start
-- (api.actions.call: ctx.args = {paymentSessionId, data}), not granted on the door:
-- commerce.cart_payment_session_attach, so placing the order again reuses the page.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return to_jsonb(commerce.cart_payment_session_attach(commerce.session_cart(), ctx -> 'args'));
end
