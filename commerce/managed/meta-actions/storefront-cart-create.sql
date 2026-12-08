-- commerce.storefront_cart_create (A5.5, the storefront on the public door): args {countryCode, locale?}: a new cart for the session (commerce.cart_create: an open one it had is dropped; signed in, the account's). Answers StoreCart.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_create(ctx -> 'args');
end
