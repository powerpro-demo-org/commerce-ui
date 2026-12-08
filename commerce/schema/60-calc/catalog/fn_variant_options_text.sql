--
-- commerce.variant_options_text: a variant's options object with every value as text
-- ({"Size": "M", "Pack": "3"}), as the API shows it.
--
CREATE OR REPLACE FUNCTION "commerce"."variant_options_text"("p_options" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_object_agg(o.key, o.value #>> '{}'), '{}'::jsonb)
  FROM jsonb_each(coalesce(p_options, '{}'::jsonb)) AS o
$$;
