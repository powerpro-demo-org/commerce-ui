--
-- commerce.promotion_eligible_lines: the lines a promotion may still discount, with what is left on each.
--
-- A line is eligible when it is discountable, has a positive subtotal, matches the promotion's
-- target rules, and still has something left after earlier promotions (p_applied).
-- Tax-inclusive promotions work in tax-inclusive amounts (originalTotal), others in the pre-tax
-- subtotal. p_applied is tracked pre-tax so both kinds can stack on one line.
--
-- p_lines:   [PromotionLine]  -- see to_promotion_line
-- p_applied: {lineId: pre-tax discount applied so far}
-- returns [{id, quantity, unit, remaining, appliedBase}] in the lines' order, all in the promotion's base.
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_eligible_lines"("p_promotion" jsonb, "p_lines" jsonb, "p_applied" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', id,
           'quantity', quantity,
           'unit', base / quantity,
           'remaining', base - applied_base,
           'appliedBase', applied_base
         ) ORDER BY position), '[]'::jsonb)
  FROM (
    SELECT l ->> 'id' AS id,
           position,
           (l ->> 'quantity')::numeric AS quantity,
           CASE WHEN inclusive THEN (l ->> 'originalTotal')::numeric ELSE (l ->> 'subtotal')::numeric END AS base,
           coalesce((coalesce(p_applied, '{}'::jsonb) ->> (l ->> 'id'))::numeric, 0)
             * CASE WHEN inclusive THEN (l ->> 'originalTotal')::numeric / (l ->> 'subtotal')::numeric ELSE 1 END AS applied_base
    FROM jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) WITH ORDINALITY AS x(l, position),
         (SELECT coalesce((p_promotion ->> 'isTaxInclusive')::boolean, false) AS inclusive) AS i
    WHERE coalesce((l ->> 'isDiscountable')::boolean, true)
      AND (l ->> 'subtotal')::numeric > 0
      AND (l ->> 'quantity')::numeric > 0
      AND commerce.promotion_rules_match(p_promotion -> 'method' -> 'targetRules', l -> 'attributes')
  ) AS lines
  WHERE base - applied_base > 1e-9
$$;
