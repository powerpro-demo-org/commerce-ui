--
-- commerce.fulfillment_location_shortfall: whether another location could ship all of a fulfillment's lines -- NULL
-- when it has every one in stock, else the lines it lacks ("Zip Hoodie / Black, Canvas Tote"). Stock this
-- fulfillment already holds elsewhere doesn't count against the location (it would move with it).
--
CREATE OR REPLACE FUNCTION "commerce"."fulfillment_location_shortfall"("p_fulfillment_id" uuid, "p_location_id" uuid) RETURNS text
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT string_agg(DISTINCT li.product_title || ' / ' || li.variant_title, ', ')
  FROM commerce.fulfillment_item fi
  JOIN commerce.order_line_item li ON li.id = fi.order_line_item_id
  JOIN commerce.allocation_line_needs(li.order_id) n ON n.line_id = li.id
  LEFT JOIN commerce.v_inventory_level il ON il.inventory_item_id = n.inventory_item_id AND il.location_id = p_location_id
  WHERE fi.fulfillment_id = p_fulfillment_id
    AND coalesce(il.available_quantity, 0) < n.need
$$;
