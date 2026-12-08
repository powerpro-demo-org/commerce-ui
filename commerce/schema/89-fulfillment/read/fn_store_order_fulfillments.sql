--
-- commerce.store_order_fulfillments: an order's parcels as the shopper sees them (StoreOrder.fulfillments), oldest
-- first; canceled ones (rerouted, or the order canceled) are left out. Where it ships from stays internal.
--   [{id, status, carrier, trackingNumber, trackingUrl, shippedAt, deliveredAt, items: [{lineItemId, title, quantity}]}]
--
CREATE OR REPLACE FUNCTION "commerce"."store_order_fulfillments"("p_order_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id,
    'status', f.status,
    'carrier', f.carrier,
    'trackingNumber', f.tracking_number,
    'trackingUrl', f.tracking_url,
    'shippedAt', to_char(f.shipped_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'deliveredAt', to_char(f.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'items', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('lineItemId', li.id, 'title', li.product_title, 'quantity', fi.quantity)
                      ORDER BY li.created_at, li.id), '[]'::jsonb)
      FROM commerce.fulfillment_item fi
      JOIN commerce.order_line_item li ON li.id = fi.order_line_item_id
      WHERE fi.fulfillment_id = f.id
    )
  ) ORDER BY f.created_at, f.id), '[]'::jsonb)
  FROM commerce.fulfillment f
  WHERE f.order_id = p_order_id AND f.status <> 'canceled'
$$;
