--
-- commerce.fulfillment_lock: a fulfillment, locked FOR UPDATE together with its order (order first, waiting at most
-- 3 seconds) -- every change to an order's fulfillments goes through here, so moving a reroute's stock never races
-- another fulfillment of the same order (the order's fulfillment_status, a sync formula, has the platform lock the
-- order before a fulfillment is written too: aggregator_lock_master). CM404 unknown id.
--
CREATE OR REPLACE FUNCTION "commerce"."fulfillment_lock"("p_fulfillment_id" uuid) RETURNS "commerce"."fulfillment"
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_order_id uuid;
  v_fulfillment commerce.fulfillment;
BEGIN
  SELECT order_id INTO v_order_id FROM commerce.fulfillment WHERE id = p_fulfillment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Fulfillment not found';
  END IF;
  PERFORM commerce.order_lock(v_order_id);
  SELECT * INTO v_fulfillment FROM commerce.fulfillment WHERE id = p_fulfillment_id FOR UPDATE;
  RETURN v_fulfillment;
END;
$$;
