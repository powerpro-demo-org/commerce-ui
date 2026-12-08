--
-- commerce.cart_promotion_context: a cart as promotion_actions sees it -- its lines priced WITHOUT any
-- discount (with their current tax lines), plus the cart-level attributes eligibility rules match on.
-- order_total = items only, tax-inclusive, before discounts: what "spend 50, get free shipping" means
-- to a shopper.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_promotion_context"("p_cart_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  WITH items AS (
    SELECT li.created_at, li.id AS item_id,
           commerce.to_promotion_line(
             li.id, li.quantity, li.raw_subtotal, li.raw_original_total,
             jsonb_strip_nulls(jsonb_build_object('product_id', p.id, 'product_type_id', p.type_id, 'variant_id', li.variant_id)),
             li.is_discountable
           ) AS line
    FROM commerce.cart_line_item li
    JOIN commerce.product_variant v ON v.id = li.variant_id
    JOIN commerce.product p ON p.id = v.product_id
    WHERE li.cart_id = p_cart_id
  ),
  shipping AS (
    SELECT sm.created_at, sm.id AS method_id,
           commerce.to_promotion_line(
             sm.id, 1, sm.raw_subtotal, sm.raw_original_total, jsonb_build_object('shipping_option_id', sm.shipping_option_id)
           ) AS line
    FROM commerce.cart_shipping_method sm
    WHERE sm.cart_id = p_cart_id
  )
  SELECT jsonb_build_object(
    'currencyCode', commerce.currency_code(c.currency_id),
    'attributes', jsonb_strip_nulls(jsonb_build_object(
      'region_id', c.region_id,
      'currency_code', commerce.currency_code(c.currency_id),
      'country_code', c.shipping_address ->> 'country_code',
      'customer_id', c.customer_id,
      'order_total', (SELECT coalesce(sum((line ->> 'originalTotal')::numeric), 0) FROM items)
    )),
    'items', coalesce((SELECT jsonb_agg(line ORDER BY created_at, item_id) FROM items), '[]'::jsonb),
    'shippingMethods', coalesce((SELECT jsonb_agg(line ORDER BY created_at, method_id) FROM shipping), '[]'::jsonb)
  )
  FROM commerce.cart c
  WHERE c.id = p_cart_id
$$;
