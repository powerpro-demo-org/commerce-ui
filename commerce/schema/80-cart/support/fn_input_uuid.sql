--
-- commerce.input_uuid: an optional id field of a request body -- missing, JSON null or '' give NULL. Anything but
-- a string holding a uuid is a CM400 (not a 22P02 from comparing it with an id column).
--
CREATE OR REPLACE FUNCTION "commerce"."input_uuid"("p_value" jsonb, "p_field" text) RETURNS uuid
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_text text := commerce.input_text(p_value, p_field, 36);
BEGIN
  RETURN v_text::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s must be an id', p_field);
END;
$$;
