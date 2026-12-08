--
-- commerce.fulfillment_admin: a fulfillment as staff (and the fulfillment process) see it, or NULL.
--   {id, orderId, displayId, status, location: {id, name}, provider: {id, name}, externalId, carrier, trackingNumber,
--    trackingUrl, failureReason, reroutedToId, submittedAt, shippedAt, deliveredAt, canceledAt, failedAt, createdAt,
--    items: [{lineItemId, productTitle, variantTitle, sku, quantity}]}
--
CREATE OR REPLACE FUNCTION "commerce"."fulfillment_admin"("p_fulfillment_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', f.id,
    'orderId', f.order_id,
    'displayId', o.display_id,
    'status', f.status,
    'location', jsonb_build_object('id', sl.id, 'name', sl.name),
    'provider', jsonb_build_object('id', fp.id, 'code', fp.code, 'name', fp.name),
    'externalId', f.external_id,
    'carrier', f.carrier,
    'trackingNumber', f.tracking_number,
    'trackingUrl', f.tracking_url,
    'failureReason', f.failure_reason,
    'reroutedToId', f.rerouted_to_id,
    'submittedAt', to_char(f.submitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'shippedAt', to_char(f.shipped_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'deliveredAt', to_char(f.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'canceledAt', to_char(f.canceled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'failedAt', to_char(f.failed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'createdAt', to_char(f.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'items', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'lineItemId', li.id, 'productTitle', li.product_title, 'variantTitle', li.variant_title, 'sku', li.sku, 'quantity', fi.quantity
             ) ORDER BY li.created_at, li.id), '[]'::jsonb)
      FROM commerce.fulfillment_item fi
      JOIN commerce.order_line_item li ON li.id = fi.order_line_item_id
      WHERE fi.fulfillment_id = f.id
    )
  )
  FROM commerce.fulfillment f
  JOIN commerce."order" o ON o.id = f.order_id
  JOIN commerce.stock_location sl ON sl.id = f.location_id
  JOIN commerce.fulfillment_provider fp ON fp.id = f.provider_id
  WHERE f.id = p_fulfillment_id
$$;
