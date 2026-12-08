--
-- commerce.store_order_shipping_methods: an order's shipping methods as StoreCartShippingMethod[], from the snapshot and
-- their stored amounts.
--
CREATE OR REPLACE FUNCTION "commerce"."store_order_shipping_methods"("p_order_id" uuid, "p_digits" integer) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', sm.id,
    'shippingOptionId', sm.shipping_option_id,
    'name', sm.name,
    'amount', commerce.format_money(sm.amount, p_digits),
    'isTaxInclusive', sm.is_tax_inclusive,
    'adjustments', coalesce((
      SELECT jsonb_agg(jsonb_build_object('code', a.code, 'amount', commerce.format_money(a.amount, p_digits)) ORDER BY a.code, a.id)
      FROM commerce.order_shipping_method_adjustment a WHERE a.shipping_method_id = sm.id
    ), '[]'::jsonb),
    'totals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(sm), ''), p_digits)
  ) ORDER BY sm.created_at, sm.id), '[]'::jsonb)
  FROM commerce.order_shipping_method sm
  WHERE sm.order_id = p_order_id
$$;
