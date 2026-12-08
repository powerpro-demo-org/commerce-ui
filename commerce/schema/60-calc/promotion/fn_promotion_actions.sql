--
-- commerce.promotion_actions: which adjustments the candidate promotions put on a cart.
--
-- Decides, never mutates. Candidates are the codes the shopper entered plus the automatic promotions
-- (choosing them is the caller's job); lines are priced WITHOUT any discount. The caller replaces ALL
-- existing adjustments with the result, so recomputing is idempotent.
--
-- Promotions apply in descending order of value (ties by code); a later promotion only discounts what
-- earlier ones left on each line. Nothing is rounded (decision D4). Buy-get is not supported yet.
--
--   per promotion:  promotion_validate -> promotion_gate -> promotion_apply
--
-- p_promotions: [{id, code, isTaxInclusive, limit, used, rules, budget: {type, limit, used} | null,
--                 method: {type, value, target, allocation, maxQuantity, currencyCode, targetRules}}]
-- p_context:    {currencyCode, attributes, items: [PromotionLine], shippingMethods: [PromotionLine]}
-- returns [PromotionAction]:
--   {action: addItemAdjustment, itemId, amount, code, isTaxInclusive}
--   {action: addShippingAdjustment, shippingMethodId, amount, code, isTaxInclusive}
--   {action: campaignBudgetExceeded | promotionLimitExceeded, code}
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_actions"("p_promotions" jsonb, "p_context" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_promotion jsonb;
  v_gate text;
  v_result jsonb;
  v_actions jsonb := '[]'::jsonb;
  v_applied jsonb := '{}'::jsonb;
BEGIN
  FOR v_promotion IN
    SELECT p FROM jsonb_array_elements(coalesce(p_promotions, '[]'::jsonb)) AS p
    ORDER BY (p -> 'method' ->> 'value')::numeric DESC, p ->> 'code' COLLATE "C"
  LOOP
    PERFORM commerce.promotion_validate(v_promotion);
    v_gate := commerce.promotion_gate(v_promotion, p_context);
    IF v_gate = 'skip' THEN
      CONTINUE;
    ELSIF v_gate <> 'apply' THEN
      v_actions := v_actions || jsonb_build_object('action', v_gate, 'code', v_promotion ->> 'code');
      CONTINUE;
    END IF;

    v_result := commerce.promotion_apply(v_promotion, p_context, v_applied);
    v_actions := v_actions || (v_result -> 'actions');
    v_applied := v_result -> 'applied';
  END LOOP;
  RETURN v_actions;
END;
$$;
