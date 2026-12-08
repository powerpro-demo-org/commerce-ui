-- commerce.storefront_payment_provider (A5.5, the storefront on the public door): args {providerId}: commerce.cart_payment_session_init (the cart's payment session for that provider). Answers StoreCart.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_payment_session_init(commerce.session_cart(), ctx -> 'args');
end
