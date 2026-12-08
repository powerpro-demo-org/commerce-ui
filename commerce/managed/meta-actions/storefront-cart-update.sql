-- commerce.storefront_cart_update (A5.5, the storefront on the public door): args {email?, locale?, shippingAddress?, billingAddress?, attribution?}: only the keys present change (commerce.cart_update). Answers StoreCart.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_update(commerce.session_cart(), ctx -> 'args');
end
