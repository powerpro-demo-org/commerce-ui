--
-- commerce.cart_checkout_options: what the checkout page offers for this cart, in one call.
--   {shippingOptions: StoreShippingOption[], paymentProviders: [{id, name}]}   CM404 when there is no such cart.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_checkout_options"("p_cart_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE
    AS $$
  SELECT jsonb_build_object(
    'shippingOptions', commerce.cart_shipping_options(p_cart_id),
    'paymentProviders', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', pp.id, 'code', pp.code, 'name', pp.name) ORDER BY pp.rank, pp.code)
      FROM commerce.payment_provider pp WHERE pp.is_enabled
    ), '[]'::jsonb)
  )
$$;
