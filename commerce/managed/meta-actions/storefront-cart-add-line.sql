-- commerce.storefront_cart_add_line (A5.5, the storefront on the public door): args {variantId, quantity?}: commerce.cart_add_line_item. Answers StoreCart.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_add_line_item(commerce.session_cart(), ctx -> 'args');
end
