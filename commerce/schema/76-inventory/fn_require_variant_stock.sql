--
-- commerce.require_variant_stock: CM409 when p_quantity units of the variant are more than can be sold.
-- A check, not a hold: stock is reserved only when the order is placed (order_reserve_inventory).
--
CREATE OR REPLACE FUNCTION "commerce"."require_variant_stock"("p_variant_id" uuid, "p_quantity" integer) RETURNS void
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
  v_available integer := commerce.variant_available_quantity(p_variant_id);
BEGIN
  IF v_available IS NULL OR p_quantity <= v_available THEN
    RETURN;
  END IF;
  IF v_available = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'This item is out of stock';
  END IF;
  RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = format('Only %s left in stock', v_available);
END;
$$;
