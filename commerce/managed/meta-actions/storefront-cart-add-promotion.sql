-- commerce.storefront_cart_add_promotion (A5.5, the storefront on the public door): args {code}: commerce.cart_add_promotion. Answers StoreCart.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_add_promotion(commerce.session_cart(), ctx -> 'args');
end
