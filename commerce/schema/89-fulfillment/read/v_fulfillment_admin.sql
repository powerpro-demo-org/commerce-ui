--
-- commerce.v_fulfillment_admin: one row per fulfillment for staff (sidebar Commerce -> "Fulfillments"): its order,
-- channel, location, provider, what's in it and where it stands. released: the order process handed it over
-- (until then it waits out the shopper's cancel window). due_by_next_cutoff: in the location's next batch
-- (next_cutoff_at, its stock_location.cutoff_time in its timezone). New columns go last: CREATE OR REPLACE VIEW can only append.
--
CREATE OR REPLACE VIEW "commerce"."v_fulfillment_admin" AS
SELECT
  f.id,
  f.order_id,
  o.display_id,
  o.sales_channel_id,
  sc.name AS channel_name,
  f.location_id,
  sl.name AS location_name,
  f.provider_id,
  fp.name AS provider_name,
  f.status,
  o.fulfillment_released_at IS NOT NULL AS released,
  (SELECT coalesce(sum(fi.quantity), 0) FROM commerce.fulfillment_item fi WHERE fi.fulfillment_id = f.id)::integer AS item_count,
  (SELECT string_agg(fi.quantity || ' x ' || li.product_title || ' / ' || li.variant_title, ', ' ORDER BY li.created_at, li.id)
   FROM commerce.fulfillment_item fi JOIN commerce.order_line_item li ON li.id = fi.order_line_item_id
   WHERE fi.fulfillment_id = f.id) AS items_summary,
  f.external_id,
  f.carrier,
  f.tracking_number,
  f.tracking_url,
  f.failure_reason,
  f.rerouted_to_id,
  f.created_at,
  f.submitted_at,
  f.shipped_at,
  f.delivered_at,
  fp.code AS provider_code,
  o.ship_by,
  sl.cutoff_time AS location_cutoff_time,
  c.next_cutoff_at,
  -- The next batch (Fulfillment desk): released, not shipped yet, and its order must ship before the cut-off after the
  -- next one -- miss the next and it is late.
  coalesce(o.fulfillment_released_at IS NOT NULL AND f.status IN ('requested', 'submitted') AND o.ship_by < c.next_cutoff_at + interval '1 day', false) AS due_by_next_cutoff,
  -- Shipped after its order's ship_by: late on the channel (Channel health).
  coalesce(f.shipped_at > o.ship_by, false) AS shipped_late
FROM commerce.fulfillment f
JOIN commerce."order" o ON o.id = f.order_id
JOIN commerce.sales_channel sc ON sc.id = o.sales_channel_id
JOIN commerce.stock_location sl ON sl.id = f.location_id
JOIN commerce.fulfillment_provider fp ON fp.id = f.provider_id
-- The location's next carrier hand-over, in its own zone: today's cut-off until it passes, then tomorrow's; without one,
-- the end of its day.
CROSS JOIN LATERAL (SELECT coalesce(sl.timezone, 'UTC') AS zone) z
CROSS JOIN LATERAL (
  SELECT (CASE
            WHEN sl.cutoff_time IS NULL THEN date_trunc('day', now() AT TIME ZONE z.zone) + interval '1 day'
            WHEN (now() AT TIME ZONE z.zone)::time < sl.cutoff_time THEN date_trunc('day', now() AT TIME ZONE z.zone) + sl.cutoff_time
            ELSE date_trunc('day', now() AT TIME ZONE z.zone) + interval '1 day' + sl.cutoff_time
          END) AT TIME ZONE z.zone AS next_cutoff_at
) c;

COMMENT ON VIEW "commerce"."v_fulfillment_admin" IS '@graphql({"primary_key_columns": ["id"]})';
