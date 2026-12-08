--
-- commerce.channel_input_money: a non-negative amount from an import body -- a decimal string ("12.50"), as every
-- money field in the API -- with no more decimals than the currency has (marketplaces report charged amounts).
-- JSON null or missing -> p_default. CM400 otherwise.
--
CREATE OR REPLACE FUNCTION "commerce"."channel_input_money"("p_value" jsonb, "p_field" text, "p_digits" integer, "p_default" numeric) RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_text text := commerce.input_text(p_value, p_field, 30);
BEGIN
  IF v_text IS NULL THEN
    RETURN p_default;
  END IF;
  IF v_text !~ '^\d+(\.\d+)?$' OR coalesce(length(split_part(v_text, '.', 2)), 0) > p_digits THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s must be a non-negative decimal string with at most %s decimals, e.g. "12.50"', p_field, p_digits);
  END IF;
  RETURN v_text::numeric;
END;
$$;
