--
-- commerce.variant_available_quantity: how many units of a variant can still be sold across all
-- locations -- for each linked item, floor(available / required_quantity), the smallest wins.
-- NULL = unlimited (inventory not managed, or backorders allowed). A managed variant with no
-- linked inventory item is stocked nowhere: 0.
--
CREATE OR REPLACE FUNCTION "commerce"."variant_available_quantity"("p_variant_id" uuid) RETURNS integer
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN NOT v.manage_inventory OR v.allow_backorder THEN NULL
    ELSE coalesce((
      SELECT min(floor(greatest(coalesce(a.available, 0), 0)::numeric / link.required_quantity))::integer
      FROM commerce.product_variant_inventory_item link
      LEFT JOIN LATERAL (
        SELECT sum(il.available_quantity) AS available
        FROM commerce.v_inventory_level il
        JOIN commerce.stock_location sl ON sl.id = il.location_id AND sl.deleted_at IS NULL
        WHERE il.inventory_item_id = link.inventory_item_id
      ) a ON true
      WHERE link.variant_id = v.id
    ), 0)
  END
  FROM commerce.product_variant v
  WHERE v.id = p_variant_id
$$;
