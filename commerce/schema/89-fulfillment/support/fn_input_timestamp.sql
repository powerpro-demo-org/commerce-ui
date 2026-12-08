--
-- commerce.input_timestamp: an optional ISO timestamp from API input; NULL when absent. CM400 names the field.
--
CREATE OR REPLACE FUNCTION "commerce"."input_timestamp"("p_value" jsonb, "p_field" text) RETURNS timestamp with time zone
    LANGUAGE "plpgsql" STABLE
    AS $$
BEGIN
  RETURN commerce.input_text(p_value, p_field, 40)::timestamptz;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_text_representation THEN
  RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s must be an ISO timestamp', p_field);
END;
$$;
