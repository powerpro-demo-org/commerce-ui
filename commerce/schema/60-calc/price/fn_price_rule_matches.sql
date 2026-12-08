--
-- commerce.price_rule_matches: does one price rule hold for the request context value?
--   eq            text equality
--   gt/gte/lt/lte numeric comparison; a non-numeric side never matches
-- A context without the attribute (NULL or '') never matches: a price with a rule the
-- request can't answer does not apply.
--
CREATE OR REPLACE FUNCTION "commerce"."price_rule_matches"("p_operator" text, "p_value" text, "p_actual" text) RETURNS boolean
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN p_actual IS NULL OR p_actual = '' THEN false
    WHEN p_operator = 'eq' THEN p_actual = p_value
    WHEN btrim(p_actual) !~ '^-?\d+(\.\d+)?$' OR btrim(p_value) !~ '^-?\d+(\.\d+)?$' THEN false
    WHEN p_operator = 'gt' THEN btrim(p_actual)::numeric > btrim(p_value)::numeric
    WHEN p_operator = 'gte' THEN btrim(p_actual)::numeric >= btrim(p_value)::numeric
    WHEN p_operator = 'lt' THEN btrim(p_actual)::numeric < btrim(p_value)::numeric
    WHEN p_operator = 'lte' THEN btrim(p_actual)::numeric <= btrim(p_value)::numeric
    ELSE false
  END
$$;
