--
-- commerce.allocation_line_needs: what each order line takes from stock -- one row per line x inventory item of a
-- variant that manages inventory (quantity x required_quantity). Lines that manage nothing have no rows.
--
CREATE OR REPLACE FUNCTION "commerce"."allocation_line_needs"("p_order_id" uuid)
    RETURNS TABLE ("line_id" uuid, "inventory_item_id" uuid, "need" integer, "allow_backorder" boolean)
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT li.id, link.inventory_item_id, li.quantity * link.required_quantity, v.allow_backorder
  FROM commerce.order_line_item li
  JOIN commerce.product_variant v ON v.id = li.variant_id AND v.manage_inventory
  JOIN commerce.product_variant_inventory_item link ON link.variant_id = v.id
  WHERE li.order_id = p_order_id
$$;
