--
-- commerce.cart_update_line_item: set a line's quantity; 0 removes the line. CM404 for a line not in this cart,
-- CM409 when there isn't enough stock for the new quantity (lowering it is always allowed).
--
-- p_input: {quantity}
--
CREATE OR REPLACE FUNCTION "commerce"."cart_update_line_item"("p_cart_id" uuid, "p_item_id" uuid, "p_input" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart := commerce.cart_lock_open(p_cart_id);
  v_quantity integer := commerce.input_quantity(p_input -> 'quantity', 0);
  v_line commerce.cart_line_item;
BEGIN
  SELECT * INTO v_line FROM commerce.cart_line_item WHERE id = p_item_id AND cart_id = v_cart.id;
  IF FOUND AND v_quantity > v_line.quantity THEN
    PERFORM commerce.require_variant_stock(v_line.variant_id, v_quantity);
  END IF;

  IF v_quantity = 0 THEN
    DELETE FROM commerce.cart_line_item WHERE id = p_item_id AND cart_id = v_cart.id;
  ELSE
    UPDATE commerce.cart_line_item SET quantity = v_quantity WHERE id = p_item_id AND cart_id = v_cart.id;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Line item not found';
  END IF;

  PERFORM commerce.cart_recompute(v_cart.id);
  RETURN commerce.store_cart(v_cart.id);
END;
$$;
