--
-- commerce.cart_add_promotion: enter a promotion code (case-insensitive). CM404 when no active promotion
-- inside its campaign window has that code, CM409 when it is fully redeemed. Entering a code twice is a no-op.
--
-- p_input: {code}
--
CREATE OR REPLACE FUNCTION "commerce"."cart_add_promotion"("p_cart_id" uuid, "p_input" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart := commerce.cart_lock_open(p_cart_id);
  v_code text := commerce.input_text(p_input -> 'code', 'code', 100);
  v_promotion commerce.promotion;
BEGIN
  IF v_code IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'code is required';
  END IF;

  SELECT * INTO v_promotion FROM commerce.promotion
  WHERE lower(code) = lower(v_code) AND deleted_at IS NULL AND status = 'active';
  IF NOT FOUND OR NOT commerce.in_campaign_window(v_promotion.campaign_id, now()) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'This code is not valid';
  END IF;
  IF v_promotion."limit" IS NOT NULL AND v_promotion.used >= v_promotion."limit" THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'This code has been fully redeemed';
  END IF;

  INSERT INTO commerce.cart_promotion (cart_id, promotion_id) VALUES (v_cart.id, v_promotion.id)
  ON CONFLICT (cart_id, promotion_id) DO NOTHING;

  PERFORM commerce.cart_recompute(v_cart.id);
  RETURN commerce.store_cart(v_cart.id);
END;
$$;
