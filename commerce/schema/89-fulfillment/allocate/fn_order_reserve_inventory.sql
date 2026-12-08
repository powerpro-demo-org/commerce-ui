--
-- commerce.order_reserve_inventory: choose where a new order ships from and hold its stock, in the transaction that
-- places it (the sql meta_action commerce.reserve_on_placed, on the row fact order.placed). allocation_plan picks a location per line; this writes one
-- fulfillment ('requested') per location used, one fulfillment_item per line, and one reservation per line x
-- inventory item (qty x required_quantity) at that line's location. Not enough stock -> CM409 and the whole
-- completion rolls back, unless the variant allows backorders (available then goes below zero).
-- An order its channel manages (sales_channel.order_managed_by) already happened, so it never fails for stock -- every
-- shortfall is reserved anyway, like a backorder.
--
-- Concurrency: every inventory level of the order's items is locked FOR UPDATE first, in id order, so two orders
-- competing for the last units run one after another and never deadlock.
--
CREATE OR REPLACE FUNCTION "commerce"."order_reserve_inventory"("p_order_id" uuid) RETURNS void
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_oversell boolean;
  v_plan record;
  v_fulfillment_id uuid;
  v_item_id uuid;
BEGIN
  v_oversell := EXISTS (
    SELECT 1 FROM commerce."order" o JOIN commerce.sales_channel c ON c.id = o.sales_channel_id
    WHERE o.id = p_order_id AND c.order_managed_by = 'channel'
  );

  -- A managed variant with no inventory item is stocked nowhere (variant_available_quantity = 0).
  IF NOT v_oversell AND EXISTS (
    SELECT 1 FROM commerce.order_line_item li
    JOIN commerce.product_variant v ON v.id = li.variant_id AND v.manage_inventory AND NOT v.allow_backorder
    WHERE li.order_id = p_order_id
      AND NOT EXISTS (SELECT 1 FROM commerce.product_variant_inventory_item link WHERE link.variant_id = v.id)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Some items in your cart are no longer in stock';
  END IF;

  PERFORM 1 FROM commerce.inventory_level l
  WHERE l.inventory_item_id IN (SELECT n.inventory_item_id FROM commerce.allocation_line_needs(p_order_id) n)
  ORDER BY l.id
  FOR UPDATE;

  FOR v_plan IN SELECT p.line_id, p.location_id FROM commerce.allocation_plan(p_order_id, v_oversell) p LOOP
    SELECT f.id INTO v_fulfillment_id FROM commerce.fulfillment f WHERE f.order_id = p_order_id AND f.location_id = v_plan.location_id;
    IF NOT FOUND THEN
      INSERT INTO commerce.fulfillment (order_id, location_id, provider_id)
      SELECT p_order_id, sl.id, sl.fulfillment_provider_id FROM commerce.stock_location sl WHERE sl.id = v_plan.location_id
      RETURNING id INTO v_fulfillment_id;
    END IF;

    INSERT INTO commerce.fulfillment_item (fulfillment_id, order_line_item_id, quantity)
    SELECT v_fulfillment_id, li.id, li.quantity FROM commerce.order_line_item li WHERE li.id = v_plan.line_id
    RETURNING id INTO v_item_id;

    -- A backordered / oversold line may draw from a location that never stocked the item: give it a level to hold.
    INSERT INTO commerce.inventory_level (inventory_item_id, location_id)
    SELECT n.inventory_item_id, v_plan.location_id FROM commerce.allocation_line_needs(p_order_id) n WHERE n.line_id = v_plan.line_id
    ON CONFLICT (inventory_item_id, location_id) DO NOTHING;

    INSERT INTO commerce.reservation (inventory_level_id, order_line_item_id, quantity, fulfillment_item_id)
    SELECT l.id, n.line_id, n.need, v_item_id
    FROM commerce.allocation_line_needs(p_order_id) n
    JOIN commerce.inventory_level l ON l.inventory_item_id = n.inventory_item_id AND l.location_id = v_plan.location_id
    WHERE n.line_id = v_plan.line_id;
  END LOOP;
END;
$$;
