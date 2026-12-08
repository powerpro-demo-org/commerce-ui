--
-- commerce.fulfillment_reroute: ship a fulfillment's lines from another location instead -- staff's choice when its
-- provider couldn't ship it ('failed'), or before it was submitted ('requested'). One transaction: a new
-- fulfillment ('requested', the new location's provider) with the same lines, the reservations moved to it and to
-- the new location, the old one 'canceled' with rerouted_to_id. If the order was already released the new one is
-- released as it is inserted (its formula released: the row fact 'fulfillment.released' -> its own fulfillment process).
-- The reroute's own policy: another location, with every line in stock (a backorder is fine when placing an order, not
-- when staff move one). The rules every writer has are on the rows: the new fulfillment's location is one the order's
-- channel ships from, the old one may only be canceled from requested / failed (its state machine), the stock is held
-- where it ships (reservation_guard). A single-writer procedure: no rule of its own beyond that policy.
-- returns {fulfillment: fulfillment_admin of the new one}.  CM404, CM409 / RR409 (wrong status / location / not in stock).
--
CREATE OR REPLACE FUNCTION "commerce"."fulfillment_reroute"("p_fulfillment_id" uuid, "p_location_id" uuid) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_old commerce.fulfillment := commerce.fulfillment_lock(p_fulfillment_id);
  v_new_id uuid;
  v_item record;
  v_new_item_id uuid;
  v_missing text;
BEGIN
  IF p_location_id = v_old.location_id THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'This fulfillment already ships from that location';
  END IF;

  PERFORM 1 FROM commerce.inventory_level l
  WHERE l.location_id IN (v_old.location_id, p_location_id)
    AND l.inventory_item_id IN (
      SELECT held.inventory_item_id FROM commerce.reservation r
      JOIN commerce.inventory_level held ON held.id = r.inventory_level_id
      JOIN commerce.fulfillment_item fi ON fi.id = r.fulfillment_item_id
      WHERE fi.fulfillment_id = v_old.id)
  ORDER BY l.id
  FOR UPDATE;

  v_missing := commerce.fulfillment_location_shortfall(v_old.id, p_location_id);
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = format('That location doesn''t have enough of: %s', v_missing);
  END IF;

  INSERT INTO commerce.fulfillment (order_id, location_id, provider_id)
  SELECT v_old.order_id, sl.id, sl.fulfillment_provider_id FROM commerce.stock_location sl WHERE sl.id = p_location_id
  RETURNING id INTO v_new_id;

  FOR v_item IN SELECT fi.id, fi.order_line_item_id, fi.quantity FROM commerce.fulfillment_item fi WHERE fi.fulfillment_id = v_old.id ORDER BY fi.id LOOP
    INSERT INTO commerce.fulfillment_item (fulfillment_id, order_line_item_id, quantity)
    VALUES (v_new_id, v_item.order_line_item_id, v_item.quantity)
    RETURNING id INTO v_new_item_id;
    INSERT INTO commerce.inventory_level (inventory_item_id, location_id)
    SELECT held.inventory_item_id, p_location_id FROM commerce.reservation r
    JOIN commerce.inventory_level held ON held.id = r.inventory_level_id
    WHERE r.fulfillment_item_id = v_item.id
    ON CONFLICT (inventory_item_id, location_id) DO NOTHING;
    UPDATE commerce.reservation r SET inventory_level_id = target.id, fulfillment_item_id = v_new_item_id
    FROM commerce.inventory_level held
    JOIN commerce.inventory_level target ON target.inventory_item_id = held.inventory_item_id AND target.location_id = p_location_id
    WHERE r.fulfillment_item_id = v_item.id AND held.id = r.inventory_level_id;
  END LOOP;

  UPDATE commerce.fulfillment SET status = 'canceled', canceled_at = now(), rerouted_to_id = v_new_id WHERE id = v_old.id;

  RETURN jsonb_build_object('fulfillment', commerce.fulfillment_admin(v_new_id));
END;
$$;
