--
-- commerce.promotion_rule_matches: does one promotion rule hold for a set of attributes?
--   eq / in   the attribute is one of the values
--   ne        the attribute is none of the values
--   gt/gte/lt/lte  numeric comparison against values[0]; a non-numeric side never matches
-- A missing attribute (NULL or '') never matches.
--
-- p_rule:       {attribute, operator, values: [text]}
-- p_attributes: {region_id: "...", order_total: 42, product_id: "...", ...}
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_rule_matches"("p_rule" jsonb, "p_attributes" jsonb) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN actual IS NULL OR actual = '' THEN false
    WHEN operator IN ('eq', 'in') THEN actual = ANY (vals)
    WHEN operator = 'ne' THEN NOT (actual = ANY (vals))
    WHEN bound IS NULL OR bound !~ '^-?\d+(\.\d+)?$' OR actual !~ '^-?\d+(\.\d+)?$' THEN false
    WHEN operator = 'gt' THEN actual::numeric > bound::numeric
    WHEN operator = 'gte' THEN actual::numeric >= bound::numeric
    WHEN operator = 'lt' THEN actual::numeric < bound::numeric
    WHEN operator = 'lte' THEN actual::numeric <= bound::numeric
    ELSE false
  END
  FROM (
    SELECT coalesce(p_attributes, '{}'::jsonb) ->> (p_rule ->> 'attribute') AS actual,
           p_rule ->> 'operator' AS operator,
           ARRAY(SELECT jsonb_array_elements_text(coalesce(p_rule -> 'values', '[]'::jsonb))) AS vals,
           p_rule -> 'values' ->> 0 AS bound
  ) AS r
$$;
