-- commerce.storefront_cart_get (A5.5, the storefront on the public door): the session's open cart as StoreCart (commerce.cart_get: recomputed, current prices), or null when it has none.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_get(commerce.session_cart());
end
