--
-- commerce.store_cart: a cart as the API returns it (StoreCart), or NULL. Amounts are the rows' own
-- columns (their formulas keep them); display fields come from the catalog.
--
CREATE OR REPLACE FUNCTION "commerce"."store_cart"("p_cart_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', c.id,
    'region', commerce.store_region(c.region_id),
    'locale', c.locale,
    'email', c.email,
    'shippingAddress', commerce.cart_address_to_api(c.shipping_address),
    'billingAddress', commerce.cart_address_to_api(c.billing_address),
    'promotionCodes', coalesce((
      SELECT jsonb_agg(p.code ORDER BY cp.created_at, p.code)
      FROM commerce.cart_promotion cp JOIN commerce.promotion p ON p.id = cp.promotion_id
      WHERE cp.cart_id = c.id
    ), '[]'::jsonb),
    'items', commerce.store_cart_items(c.id, c.digits),
    'shippingMethods', commerce.store_cart_shipping_methods(c.id, c.digits),
    'totals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(c), ''), c.digits),
    'itemsTotals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(c), 'items_'), c.digits),
    'shippingTotals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(c), 'shipping_'), c.digits),
    'itemCount', (SELECT coalesce(sum(li.quantity), 0) FROM commerce.cart_line_item li WHERE li.cart_id = c.id),
    'paymentSession', commerce.store_payment_session(c.id),
    'completedAt', to_char(c.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  )
  FROM commerce.cart c
  WHERE c.id = p_cart_id AND c.deleted_at IS NULL
$$;
