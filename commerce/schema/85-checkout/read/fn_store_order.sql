--
-- commerce.store_order: an order as the API returns it (StoreOrder), or NULL. Totals are the order's own columns.
--
CREATE OR REPLACE FUNCTION "commerce"."store_order"("p_order_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', o.id,
    'displayId', o.display_id,
    'status', o.status,
    'channel', commerce.store_sales_channel(o.sales_channel_id, o.external_id),
    'externalId', o.external_id,
    'region', commerce.store_region(o.region_id),
    'locale', o.locale,
    'email', o.email,
    'shippingAddress', commerce.cart_address_to_api(o.shipping_address),
    'billingAddress', commerce.cart_address_to_api(o.billing_address),
    'promotionCodes', coalesce((
      SELECT jsonb_agg(DISTINCT a.code ORDER BY a.code)
      FROM (
        SELECT la.code FROM commerce.order_line_item_adjustment la JOIN commerce.order_line_item li ON li.id = la.item_id WHERE li.order_id = o.id
        UNION
        SELECT sa.code FROM commerce.order_shipping_method_adjustment sa JOIN commerce.order_shipping_method sm ON sm.id = sa.shipping_method_id WHERE sm.order_id = o.id
      ) a
    ), '[]'::jsonb),
    'items', commerce.store_order_items(o.id, cur.decimal_digits),
    'shippingMethods', commerce.store_order_shipping_methods(o.id, cur.decimal_digits),
    'totals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(o), ''), cur.decimal_digits),
    'itemsTotals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(o), 'items_'), cur.decimal_digits),
    'shippingTotals', commerce.format_breakdown(commerce.row_amounts(to_jsonb(o), 'shipping_'), cur.decimal_digits),
    'itemCount', (SELECT coalesce(sum(li.quantity), 0) FROM commerce.order_line_item li WHERE li.order_id = o.id),
    'payment', commerce.store_order_payment(o.id),
    'fulfillments', commerce.store_order_fulfillments(o.id),
    'cancelable', commerce.order_cancelable(o.id),
    'cancelRequestedAt', to_char(o.cancel_requested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'cancelReason', o.cancel_reason,
    'canceledAt', to_char(o.canceled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'createdAt', to_char(o.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'placedAt', to_char(o.placed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  )
  FROM commerce."order" o
  JOIN commerce.currency cur ON cur.id = o.currency_id
  WHERE o.id = p_order_id
$$;
