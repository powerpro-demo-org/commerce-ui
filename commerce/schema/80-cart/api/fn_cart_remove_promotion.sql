--
-- commerce.cart_remove_promotion: take an entered code (case-insensitive) off the cart. Unknown codes are a no-op.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_remove_promotion"("p_cart_id" uuid, "p_code" text) RETURNS jsonb
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_cart commerce.cart := commerce.cart_lock_open(p_cart_id);
BEGIN
  DELETE FROM commerce.cart_promotion cp
  USING commerce.promotion p
  WHERE cp.cart_id = v_cart.id AND cp.promotion_id = p.id AND lower(p.code) = lower(p_code);

  PERFORM commerce.cart_recompute(v_cart.id);
  RETURN commerce.store_cart(v_cart.id);
END;
$$;
