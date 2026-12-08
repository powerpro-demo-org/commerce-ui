--
-- commerce.cart_add_line_item: add a variant; one already in the cart gets its quantity raised
-- (ON CONFLICT on (cart_id, variant_id)). CM404 for a variant that can't be bought, CM409 when it has no
-- price in the cart's region at the resulting quantity or not enough stock for it.
--
-- p_input: {variantId, quantity? (default 1)}
--
CREATE OR REPLACE FUNCTION "commerce"."cart_add_line_item"("p_cart_id" uuid, "p_input" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart := commerce.cart_lock_open(p_cart_id);
  v_variant_id uuid := commerce.input_uuid(p_input -> 'variantId', 'variantId');
  v_quantity integer := CASE WHEN coalesce(jsonb_typeof(p_input -> 'quantity'), 'null') = 'null' THEN 1
                             ELSE commerce.input_quantity(p_input -> 'quantity', 1) END;
  v_total integer;
BEGIN
  IF v_variant_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'variantId is required';
  END IF;
  IF NOT commerce.variant_sellable(v_variant_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Variant not found';
  END IF;

  v_total := v_quantity + coalesce((SELECT quantity FROM commerce.cart_line_item WHERE cart_id = v_cart.id AND variant_id = v_variant_id), 0);
  IF v_total > 10000 THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'quantity must not exceed 10000';
  END IF;
  IF commerce.select_price(commerce.price_candidates(v_variant_id, v_cart.currency_id), commerce.currency_code(v_cart.currency_id), v_total,
                           jsonb_build_object('region_id', v_cart.region_id)) IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'This item is not sold in your region';
  END IF;
  PERFORM commerce.require_variant_stock(v_variant_id, v_total);

  -- unit_price / is_tax_inclusive are placeholders; cart_recompute sets both.
  INSERT INTO commerce.cart_line_item (cart_id, variant_id, quantity, unit_price, is_tax_inclusive)
  VALUES (v_cart.id, v_variant_id, v_quantity, 0, false)
  ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = commerce.cart_line_item.quantity + EXCLUDED.quantity;

  PERFORM commerce.cart_recompute(v_cart.id);
  RETURN commerce.store_cart(v_cart.id);
END;
$$;
