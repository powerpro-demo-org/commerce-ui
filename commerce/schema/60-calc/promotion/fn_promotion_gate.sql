--
-- commerce.promotion_gate: may this promotion try to discount the cart at all?
--   'apply'                   go on and allocate
--   'skip'                    silently not applicable (other currency, eligibility rules fail)
--   'promotionLimitExceeded'  redemptions used up        -- reported to the caller
--   'campaignBudgetExceeded'  usage budget used up       -- reported to the caller
-- (A spend budget can only be checked per allocation, see promotion_apply.)
--
-- p_context: {currencyCode, attributes, items, shippingMethods}
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_gate"("p_promotion" jsonb, "p_context" jsonb) RETURNS text
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN p_promotion ->> 'limit' IS NOT NULL AND (p_promotion ->> 'used')::numeric >= (p_promotion ->> 'limit')::numeric
      THEN 'promotionLimitExceeded'
    WHEN p_promotion -> 'method' ->> 'currencyCode' IS NOT NULL
         AND lower(p_promotion -> 'method' ->> 'currencyCode') <> lower(p_context ->> 'currencyCode')
      THEN 'skip'
    WHEN NOT commerce.promotion_rules_match(p_promotion -> 'rules', p_context -> 'attributes')
      THEN 'skip'
    WHEN p_promotion -> 'budget' ->> 'type' = 'usage'
         AND (p_promotion -> 'budget' ->> 'used')::numeric >= (p_promotion -> 'budget' ->> 'limit')::numeric
      THEN 'campaignBudgetExceeded'
    ELSE 'apply'
  END
$$;
