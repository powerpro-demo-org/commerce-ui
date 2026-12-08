--
-- commerce.input_quantity: a quantity from a request body -- a JSON integer in [p_min, 10000], else CM400.
-- (Nested checks on purpose: SQL does not promise to evaluate OR operands in order, so the numeric
-- cast must not share a condition with the type check.)
--
CREATE OR REPLACE FUNCTION "commerce"."input_quantity"("p_value" jsonb, "p_min" integer) RETURNS integer
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_number numeric;
BEGIN
  IF p_value IS NOT NULL AND jsonb_typeof(p_value) = 'number' THEN
    v_number := (p_value #>> '{}')::numeric;
    IF v_number = trunc(v_number) AND v_number BETWEEN p_min AND 10000 THEN
      RETURN v_number::integer;
    END IF;
  END IF;
  RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('quantity must be an integer between %s and 10000', p_min);
END;
$$;
