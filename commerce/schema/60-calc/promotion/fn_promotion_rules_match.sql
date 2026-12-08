--
-- commerce.promotion_rules_match: ALL rules hold (no rules => true).
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_rules_match"("p_rules" jsonb, "p_attributes" jsonb) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(p_rules, '[]'::jsonb)) AS rule
    WHERE NOT commerce.promotion_rule_matches(rule, p_attributes)
  )
$$;
