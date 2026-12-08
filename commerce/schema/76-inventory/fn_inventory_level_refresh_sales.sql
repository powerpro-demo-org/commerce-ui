--
-- commerce.inventory_level_refresh_sales: every level's avg_daily_sales = units of its item shipping from its location for
-- orders placed in the last 28 days, / 28 (a variant's line counts required_quantity of each item it is made of; a
-- canceled fulfillment doesn't count -- its reroute does). A sliding window isn't incremental, so it runs nightly: the
-- schedule fact inventory.sales_refresh_due and its sql action (managed/). Writes only the rows whose value changed. Returns how many it changed.
--
CREATE OR REPLACE FUNCTION "commerce"."inventory_level_refresh_sales"() RETURNS integer
    LANGUAGE "sql"
    AS $$
  WITH sold AS (
    SELECT pvii.inventory_item_id, f.location_id, sum(fi.quantity * pvii.required_quantity) AS units
    FROM commerce.fulfillment f
    JOIN commerce."order" o ON o.id = f.order_id
    JOIN commerce.fulfillment_item fi ON fi.fulfillment_id = f.id
    JOIN commerce.order_line_item li ON li.id = fi.order_line_item_id
    JOIN commerce.product_variant_inventory_item pvii ON pvii.variant_id = li.variant_id
    WHERE o.placed_at >= now() - interval '28 days' AND f.status <> 'canceled'
    GROUP BY pvii.inventory_item_id, f.location_id
  ), changed AS (
    UPDATE commerce.inventory_level l
       SET avg_daily_sales = round(coalesce(s.units, 0) / 28.0, 2)
      FROM commerce.inventory_level l2
      LEFT JOIN sold s ON s.inventory_item_id = l2.inventory_item_id AND s.location_id = l2.location_id
     WHERE l.id = l2.id AND l.avg_daily_sales IS DISTINCT FROM round(coalesce(s.units, 0) / 28.0, 2)
    RETURNING 1
  )
  SELECT count(*)::integer FROM changed
$$;
