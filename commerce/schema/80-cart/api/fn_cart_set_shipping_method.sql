--
-- commerce.cart_set_shipping_method: choose a shipping option. v1 has one shipping method per cart, so
-- this replaces the current one. CM404 when the option is not a live option of the cart's region.
--
-- p_input: {optionId}
--
CREATE OR REPLACE FUNCTION "commerce"."cart_set_shipping_method"("p_cart_id" uuid, "p_input" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart := commerce.cart_lock_open(p_cart_id);
  v_option_id uuid := commerce.input_uuid(p_input -> 'optionId', 'optionId');
  v_option commerce.shipping_option;
BEGIN
  IF v_option_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'optionId is required';
  END IF;
  SELECT * INTO v_option FROM commerce.shipping_option
  WHERE id = v_option_id AND region_id = v_cart.region_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Shipping option not available for this cart';
  END IF;

  DELETE FROM commerce.cart_shipping_method WHERE cart_id = v_cart.id;
  -- amount / is_tax_inclusive are placeholders; cart_recompute sets both.
  INSERT INTO commerce.cart_shipping_method (cart_id, shipping_option_id, amount, is_tax_inclusive)
  VALUES (v_cart.id, v_option.id, v_option.amount, false);

  PERFORM commerce.cart_recompute(v_cart.id);
  RETURN commerce.store_cart(v_cart.id);
END;
$$;
