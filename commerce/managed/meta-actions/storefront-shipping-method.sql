-- commerce.storefront_shipping_method (A5.5, the storefront on the public door): args {optionId}: commerce.cart_set_shipping_method. Answers StoreCart.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_set_shipping_method(commerce.session_cart(), ctx -> 'args');
end
