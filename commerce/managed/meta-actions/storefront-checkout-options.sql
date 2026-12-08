-- commerce.storefront_checkout_options (A5.5, the storefront on the public door): commerce.cart_checkout_options of the session's cart: {shippingOptions, paymentProviders}.
-- The session's cart is commerce.session_cart() (public.realm_session_id()): a request never names a cart.
begin
  return commerce.cart_checkout_options(commerce.session_cart());
end
