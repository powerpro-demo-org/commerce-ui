--
-- commerce.select_price: the winning price among a variant's candidates, or NULL.
--
-- A candidate APPLIES when its currency matches (case-insensitive), the quantity lies in
-- [minQuantity, maxQuantity] (NULL = open end), and EVERY rule matches the context.
-- Among applicable candidates the winner is:
--   1. the most specific (most rules) -- a region price beats the base price even when higher;
--   2. then the lowest amount;
--   3. then the lowest id (byte order), so the choice is deterministic.
--
-- p_candidates: [{id, currencyCode, amount, minQuantity, maxQuantity, rules: [{attribute, operator, value}]}]
-- p_context:    {region_id: "...", customer_group: "...", ...}  (open-ended keys)
--
CREATE OR REPLACE FUNCTION "commerce"."select_price"(
    "p_candidates" jsonb,
    "p_currency_code" text,
    "p_quantity" integer DEFAULT 1,
    "p_context" jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 THEN
    RAISE EXCEPTION 'quantity must be a positive integer (got %)', p_quantity USING ERRCODE = '22023';
  END IF;

  RETURN (
    SELECT c.candidate
    FROM jsonb_array_elements(coalesce(p_candidates, '[]'::jsonb)) AS c(candidate)
    CROSS JOIN LATERAL (SELECT coalesce(c.candidate -> 'rules', '[]'::jsonb) AS rules) r
    WHERE lower(c.candidate ->> 'currencyCode') = lower(p_currency_code)
      AND p_quantity >= coalesce((c.candidate ->> 'minQuantity')::integer, p_quantity)
      AND p_quantity <= coalesce((c.candidate ->> 'maxQuantity')::integer, p_quantity)
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(r.rules) AS rule
        WHERE NOT commerce.price_rule_matches(rule ->> 'operator', rule ->> 'value', coalesce(p_context, '{}'::jsonb) ->> (rule ->> 'attribute'))
      )
    ORDER BY jsonb_array_length(r.rules) DESC, (c.candidate ->> 'amount')::numeric, c.candidate ->> 'id' COLLATE "C"
    LIMIT 1
  );
END;
$$;
