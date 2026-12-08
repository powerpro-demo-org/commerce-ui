--
-- commerce.allocation_candidates: the stock locations an order may ship from, best first (position 1, 2, ...).
-- Only the order's channel's sales_channel_location, not deleted; a channel with none listed sells from every
-- location. Ordered by location_priority: a row for the order's region first, then a row for all regions
-- (region_id NULL), then locations without a row; rank ascending, then id.
--
CREATE OR REPLACE FUNCTION "commerce"."allocation_candidates"("p_order_id" uuid)
    RETURNS TABLE ("location_id" uuid, "position" integer)
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT sl.id,
         (row_number() OVER (ORDER BY
            CASE WHEN pr.rank IS NOT NULL THEN 0 WHEN pa.rank IS NOT NULL THEN 1 ELSE 2 END,
            coalesce(pr.rank, pa.rank),
            sl.id))::integer
  FROM commerce."order" o
  JOIN commerce.stock_location sl ON sl.deleted_at IS NULL
  LEFT JOIN commerce.location_priority pr
    ON pr.sales_channel_id = o.sales_channel_id AND pr.region_id = o.region_id AND pr.location_id = sl.id
  LEFT JOIN commerce.location_priority pa
    ON pa.sales_channel_id = o.sales_channel_id AND pa.region_id IS NULL AND pa.location_id = sl.id
  WHERE o.id = p_order_id
    AND (
      EXISTS (SELECT 1 FROM commerce.sales_channel_location scl WHERE scl.sales_channel_id = o.sales_channel_id AND scl.location_id = sl.id)
      OR NOT EXISTS (SELECT 1 FROM commerce.sales_channel_location scl WHERE scl.sales_channel_id = o.sales_channel_id)
    )
$$;
