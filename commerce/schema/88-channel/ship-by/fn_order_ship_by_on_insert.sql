--
-- commerce.order_ship_by_on_insert: an order inserted without a ship_by (its channel sent none) gets the one its channel
-- promises (order_ship_by). The one place it is computed, whichever path placed the order.
--
CREATE OR REPLACE FUNCTION "commerce"."order_ship_by_on_insert"() RETURNS trigger
    LANGUAGE "plpgsql"
    AS $$
begin
  NEW.ship_by := coalesce(NEW.ship_by, commerce.order_ship_by(NEW.sales_channel_id, NEW.placed_at));
  return NEW;
end;
$$;

DROP TRIGGER IF EXISTS "order_ship_by_on_insert" ON "commerce"."order";
CREATE TRIGGER "order_ship_by_on_insert" BEFORE INSERT ON "commerce"."order"
    FOR EACH ROW EXECUTE FUNCTION "commerce"."order_ship_by_on_insert"();
