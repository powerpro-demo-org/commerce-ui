--
-- reservation's rule, for every writer (placing an order, a reroute moving stock, a form, a script): held stock is at
-- the location that ships it -- the reservation's inventory level is at its fulfillment's location. CM409 otherwise.
--
CREATE OR REPLACE FUNCTION "commerce"."reservation_guard"() RETURNS trigger
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM commerce.fulfillment_item fi
    JOIN commerce.fulfillment f ON f.id = fi.fulfillment_id
    JOIN commerce.inventory_level l ON l.id = NEW.inventory_level_id
    WHERE fi.id = NEW.fulfillment_item_id AND l.location_id = f.location_id
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Stock is held where its fulfillment ships from';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION "commerce"."reservation_guard"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "reservation_guard" ON "commerce"."reservation";
CREATE TRIGGER "reservation_guard" BEFORE INSERT OR UPDATE OF "inventory_level_id", "fulfillment_item_id" ON "commerce"."reservation"
    FOR EACH ROW EXECUTE FUNCTION "commerce"."reservation_guard"();
