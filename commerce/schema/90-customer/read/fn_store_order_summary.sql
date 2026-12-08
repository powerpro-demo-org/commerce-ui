--
-- commerce.store_order_summary: an order as a line of the account's order list (StoreOrderSummary), or NULL.
--   {id, displayId, status, channel: StoreSalesChannel, createdAt, placedAt, currencyCode, total, itemCount,
--    items: [{title, variantTitle, thumbnail, quantity}]}
--   items: the first three lines, for a preview.
--
CREATE OR REPLACE FUNCTION "commerce"."store_order_summary"("p_order_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', o.id,
    'displayId', o.display_id,
    'status', o.status,
    'channel', commerce.store_sales_channel(o.sales_channel_id, o.external_id),
    'createdAt', to_char(o.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'placedAt', to_char(o.placed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'currencyCode', commerce.currency_code(o.currency_id),
    'total', commerce.format_money(o.total, cur.decimal_digits),
    'itemCount', (SELECT coalesce(sum(li.quantity), 0) FROM commerce.order_line_item li WHERE li.order_id = o.id),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object('title', li.product_title, 'variantTitle', li.variant_title, 'thumbnail', li.thumbnail, 'quantity', li.quantity)
                       ORDER BY li.created_at, li.id)
      FROM (SELECT * FROM commerce.order_line_item WHERE order_id = o.id ORDER BY created_at, id LIMIT 3) li
    ), '[]'::jsonb)
  )
  FROM commerce."order" o
  JOIN commerce.currency cur ON cur.id = o.currency_id
  WHERE o.id = p_order_id
$$;
