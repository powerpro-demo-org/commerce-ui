--
-- commerce.cart_recompute: rewrite a cart's priced state. The caller holds the cart row lock.
--
--   reprice lines -> check shipping -> tax lines -> promotions -> adjustments (+ release exhausted codes)
--
-- Tax lines come BEFORE promotions: a promotion line's tax-inclusive total (what tax-inclusive promotions
-- discount) needs its tax rates, and tax rates never depend on discounts. Every phase writes only what
-- changed, so recomputing an unchanged cart writes nothing (updated_at moves only on a real change).
-- The amounts follow by themselves: they are formulas, computed as each phase writes. Returns whether anything changed.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_recompute"("p_cart_id" uuid) RETURNS boolean
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_changes integer := 0;
  v_actions jsonb;
BEGIN
  v_changes := v_changes + commerce.cart_reprice_lines(p_cart_id);
  v_changes := v_changes + commerce.cart_check_shipping(p_cart_id);
  v_changes := v_changes + commerce.cart_replace_item_tax_lines(p_cart_id);
  v_changes := v_changes + commerce.cart_replace_shipping_tax_lines(p_cart_id);

  v_actions := commerce.promotion_actions(commerce.cart_promotion_candidates(p_cart_id), commerce.cart_promotion_context(p_cart_id));
  v_changes := v_changes + commerce.cart_replace_item_adjustments(p_cart_id, v_actions);
  v_changes := v_changes + commerce.cart_replace_shipping_adjustments(p_cart_id, v_actions);
  v_changes := v_changes + commerce.cart_release_exhausted_codes(p_cart_id, v_actions);

  IF v_changes > 0 THEN
    UPDATE commerce.cart SET updated_at = now() WHERE id = p_cart_id;
  END IF;
  RETURN v_changes > 0;
END;
$$;
