--
-- commerce.promotion_validate: reject a malformed promotion (negative value, percentage over 100).
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_validate"("p_promotion" jsonb) RETURNS void
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_value numeric := (p_promotion -> 'method' ->> 'value')::numeric;
BEGIN
  IF v_value < 0 THEN
    RAISE EXCEPTION 'promotion %: value must not be negative', p_promotion ->> 'code' USING ERRCODE = '22023';
  END IF;
  IF p_promotion -> 'method' ->> 'type' = 'percentage' AND v_value > 100 THEN
    RAISE EXCEPTION 'promotion %: percentage must be between 0 and 100', p_promotion ->> 'code' USING ERRCODE = '22023';
  END IF;
END;
$$;
