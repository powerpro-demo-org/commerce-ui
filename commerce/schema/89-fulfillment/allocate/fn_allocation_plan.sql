--
-- commerce.allocation_plan: which location each line of a new order ships from (one row per line; a whole line,
-- bundle items included, always ships from one location). Pure: reads stock, writes nothing -- the caller holds
-- the inventory level locks (order_reserve_inventory).
--   1. the first candidate (allocation_candidates) that has every line in stock -> the whole order ships from it;
--   2. otherwise each line, in order, from the first candidate that has the whole line in stock (lines planned
--      before it count against the same item at the same location);
--   3. a line no candidate has: backorderable (or p_oversell, an imported order that already happened) -> the first
--      candidate, stock going below zero; otherwise CM409 (the checkout rolls back).
-- Lines that manage no inventory ship with the first location planned, or the first candidate. With no candidate
-- at all they get no row (nothing to ship them from -- e.g. a store without stock locations), and neither do an
-- imported order's stocked lines; a storefront order's stocked lines get CM409.
--
CREATE OR REPLACE FUNCTION "commerce"."allocation_plan"("p_order_id" uuid, "p_oversell" boolean)
    RETURNS TABLE ("line_id" uuid, "location_id" uuid)
    LANGUAGE "plpgsql" STABLE
    AS $$
#variable_conflict use_column
DECLARE
  v_candidates uuid[];
  v_whole uuid;
  v_line record;
  v_candidate uuid;
  v_chosen uuid;
  v_first uuid;
  v_used jsonb := '{}'::jsonb;
  v_unmanaged uuid[] := '{}';
BEGIN
  v_candidates := ARRAY(SELECT c.location_id FROM commerce.allocation_candidates(p_order_id) c ORDER BY c.position);

  SELECT c.loc INTO v_whole
  FROM unnest(v_candidates) WITH ORDINALITY AS c(loc, pos)
  WHERE NOT EXISTS (
    SELECT 1
    FROM (SELECT n.inventory_item_id, sum(n.need) AS need FROM commerce.allocation_line_needs(p_order_id) n GROUP BY n.inventory_item_id) n
    LEFT JOIN commerce.v_inventory_level il ON il.inventory_item_id = n.inventory_item_id AND il.location_id = c.loc
    WHERE coalesce(il.available_quantity, 0) < n.need
  )
  ORDER BY c.pos
  LIMIT 1;
  IF v_whole IS NOT NULL THEN
    RETURN QUERY SELECT li.id, v_whole FROM commerce.order_line_item li WHERE li.order_id = p_order_id;
    RETURN;
  END IF;

  FOR v_line IN
    SELECT li.id, bool_or(n.allow_backorder) AS allow_backorder, count(n.inventory_item_id) > 0 AS managed
    FROM commerce.order_line_item li
    LEFT JOIN commerce.allocation_line_needs(p_order_id) n ON n.line_id = li.id
    WHERE li.order_id = p_order_id
    GROUP BY li.id, li.created_at
    ORDER BY li.created_at, li.id
  LOOP
    IF NOT v_line.managed THEN
      v_unmanaged := v_unmanaged || v_line.id;
      CONTINUE;
    END IF;

    v_chosen := NULL;
    FOREACH v_candidate IN ARRAY v_candidates LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM commerce.allocation_line_needs(p_order_id) n
        LEFT JOIN commerce.v_inventory_level il ON il.inventory_item_id = n.inventory_item_id AND il.location_id = v_candidate
        WHERE n.line_id = v_line.id
          AND coalesce(il.available_quantity, 0) - coalesce((v_used ->> (n.inventory_item_id || '@' || v_candidate))::integer, 0) < n.need
      ) THEN
        v_chosen := v_candidate;
        EXIT;
      END IF;
    END LOOP;

    IF v_chosen IS NULL THEN
      IF (v_line.allow_backorder OR p_oversell) AND cardinality(v_candidates) > 0 THEN
        v_chosen := v_candidates[1];
      ELSIF p_oversell THEN
        CONTINUE;
      ELSE
        RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Some items in your cart are no longer in stock';
      END IF;
    END IF;

    SELECT v_used || coalesce(jsonb_object_agg(
             n.inventory_item_id || '@' || v_chosen,
             coalesce((v_used ->> (n.inventory_item_id || '@' || v_chosen))::integer, 0) + n.need), '{}'::jsonb)
    INTO v_used
    FROM commerce.allocation_line_needs(p_order_id) n
    WHERE n.line_id = v_line.id;

    v_first := coalesce(v_first, v_chosen);
    line_id := v_line.id;
    location_id := v_chosen;
    RETURN NEXT;
  END LOOP;

  v_first := coalesce(v_first, v_candidates[1]);
  IF v_first IS NOT NULL THEN
    RETURN QUERY SELECT u.id, v_first FROM unnest(v_unmanaged) AS u(id);
  END IF;
END;
$$;
