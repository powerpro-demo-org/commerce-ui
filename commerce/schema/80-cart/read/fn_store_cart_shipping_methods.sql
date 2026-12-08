--
-- commerce.store_cart_shipping_methods: a cart's shipping methods as StoreCartShippingMethod[].
--
CREATE OR REPLACE FUNCTION "commerce"."store_cart_shipping_methods"("p_cart_id" uuid, "p_digits" integer) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', sm.id,
    'shippingOptionId', sm.shipping_option_id,
    'name', o.name,
    'amount', commerce.format_money(sm.amount, p_digits),
    'isTaxInclusive', sm.is_tax_inclusive,
    'adjustments', coalesce((
      SELECT jsonb_agg(jsonb_build_object('code', a.code, 'amount', commerce.format_money(a.amount, p_digits)) ORDER BY a.code, a.id)
      FROM commerce.cart_shipping_method_adjustment a WHERE a.shipping_method_id = sm.id
    ), '[]'::jsonb),
    'totals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(sm), ''), p_digits)
  ) ORDER BY sm.created_at, sm.id), '[]'::jsonb)
  FROM commerce.cart_shipping_method sm
  JOIN commerce.shipping_option o ON o.id = sm.shipping_option_id
  WHERE sm.cart_id = p_cart_id
$$;
