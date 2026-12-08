--
-- commerce.attribution_text: one attribution field, leniently -- a trimmed string cut to p_max characters, or NULL
-- for anything else. Attribution is a nice-to-have from an unsigned cookie: it never fails a checkout.
--
CREATE OR REPLACE FUNCTION "commerce"."attribution_text"("p_value" jsonb, "p_max" integer) RETURNS text
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE WHEN jsonb_typeof(p_value) = 'string' THEN nullif(left(btrim(p_value #>> '{}'), p_max), '') END
$$;
