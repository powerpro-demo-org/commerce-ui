--
-- commerce.input_text: an optional text field of a request body -- trimmed; missing, JSON null or ''
-- give NULL. Anything but a string of at most p_max characters is a CM400.
--
CREATE OR REPLACE FUNCTION "commerce"."input_text"("p_value" jsonb, "p_field" text, "p_max" integer) RETURNS text
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' OR p_value = '""'::jsonb THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_value) <> 'string' OR length(p_value #>> '{}') > p_max THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s must be a string of at most %s characters', p_field, p_max);
  END IF;
  RETURN nullif(btrim(p_value #>> '{}'), '');
END;
$$;
