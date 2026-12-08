-- commerce.storefront_cart_update_line (A5.5, the storefront on the public door): args {lineId, quantity}: commerce.cart_update_line_item. Answers StoreCart.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_update_line_item(commerce.session_cart(), commerce.input_uuid(ctx -> 'args' -> 'lineId', 'lineId'), ctx -> 'args');
end
