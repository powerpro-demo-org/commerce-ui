--
-- commerce.order_register_promotion_usage: count a new order against its promotions' limits and their
-- campaigns' budgets (order_promotion_usage / order_budget_usage). Each counter moves only through a
-- conditional UPDATE, so two orders racing for the last redemption can't both win: the loser gets
-- CM409 and its whole completion rolls back.
--
CREATE OR REPLACE FUNCTION "commerce"."order_register_promotion_usage"("p_order_id" uuid) RETURNS void
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_expected integer;
  v_updated integer;
BEGIN
  SELECT count(*) INTO v_expected FROM commerce.order_promotion_usage(p_order_id);
  UPDATE commerce.promotion p SET used = p.used + 1
  FROM commerce.order_promotion_usage(p_order_id) u
  WHERE p.id = u.promotion_id AND (p."limit" IS NULL OR p.used < p."limit");
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated < v_expected THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A promotion in your cart is no longer available';
  END IF;

  SELECT count(*) INTO v_expected FROM commerce.order_budget_usage(p_order_id);
  UPDATE commerce.campaign_budget b SET used = b.used + u.amount
  FROM commerce.order_budget_usage(p_order_id) u
  WHERE b.id = u.budget_id AND (b."limit" IS NULL OR b.used + u.amount <= b."limit");
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated < v_expected THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'A promotion in your cart is no longer available';
  END IF;
END;
$$;
