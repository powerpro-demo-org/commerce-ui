--
-- commerce.promotion_apply: allocate ONE promotion that passed promotion_gate, and turn the allocations
-- into actions. Enforces a spend budget per allocation (a line that no longer fits is skipped, reported
-- once) and records each discount pre-tax in `applied` so later promotions only see what is left.
--
-- p_applied: {lineId: pre-tax discount so far}
-- returns {actions: [PromotionAction], applied: {...updated}}
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_apply"("p_promotion" jsonb, "p_context" jsonb, "p_applied" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_method jsonb := p_promotion -> 'method';
  v_code text := p_promotion ->> 'code';
  v_inclusive boolean := coalesce((p_promotion ->> 'isTaxInclusive')::boolean, false);
  v_is_shipping boolean := v_method ->> 'target' = 'shipping_methods';
  v_lines jsonb := p_context -> CASE WHEN v_is_shipping THEN 'shippingMethods' ELSE 'items' END;
  v_spend_left numeric;
  v_reported boolean := false;
  v_actions jsonb := '[]'::jsonb;
  v_applied jsonb := coalesce(p_applied, '{}'::jsonb);
  v_allocation jsonb;
  v_amount numeric;
  v_line jsonb;
  v_pre_tax numeric;
BEGIN
  IF p_promotion -> 'budget' ->> 'type' = 'spend' THEN
    v_spend_left := (p_promotion -> 'budget' ->> 'limit')::numeric - (p_promotion -> 'budget' ->> 'used')::numeric;
  END IF;

  FOR v_allocation IN
    SELECT a FROM jsonb_array_elements(commerce.promotion_allocate(v_method, commerce.promotion_eligible_lines(p_promotion, v_lines, v_applied))) AS a
  LOOP
    v_amount := (v_allocation ->> 'amount')::numeric;
    IF v_spend_left IS NOT NULL AND v_amount > v_spend_left THEN
      IF NOT v_reported THEN
        v_actions := v_actions || jsonb_build_object('action', 'campaignBudgetExceeded', 'code', v_code);
        v_reported := true;
      END IF;
      CONTINUE;
    END IF;
    v_spend_left := v_spend_left - v_amount;

    SELECT l INTO v_line FROM jsonb_array_elements(v_lines) AS l WHERE l ->> 'id' = v_allocation ->> 'lineId';
    v_pre_tax := CASE WHEN v_inclusive
                      THEN v_amount / ((v_line ->> 'originalTotal')::numeric / (v_line ->> 'subtotal')::numeric)
                      ELSE v_amount END;
    v_applied := jsonb_set(v_applied, ARRAY[v_line ->> 'id'], to_jsonb(coalesce((v_applied ->> (v_line ->> 'id'))::numeric, 0) + v_pre_tax));

    v_actions := v_actions || CASE WHEN v_is_shipping
      THEN jsonb_build_object('action', 'addShippingAdjustment', 'shippingMethodId', v_line ->> 'id', 'amount', v_amount, 'code', v_code, 'isTaxInclusive', v_inclusive)
      ELSE jsonb_build_object('action', 'addItemAdjustment', 'itemId', v_line ->> 'id', 'amount', v_amount, 'code', v_code, 'isTaxInclusive', v_inclusive)
    END;
  END LOOP;

  RETURN jsonb_build_object('actions', v_actions, 'applied', v_applied);
END;
$$;
