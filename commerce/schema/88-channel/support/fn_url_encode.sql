--
-- commerce.url_encode: percent-encode a value for one URL path or query component (RFC 3986: everything but
-- A-Z a-z 0-9 - . _ ~ as UTF-8 %XX). For ids from outside (marketplace order ids) filled into link templates.
--
CREATE OR REPLACE FUNCTION "commerce"."url_encode"("p_value" text) RETURNS text
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT string_agg(
    CASE WHEN c ~ '^[A-Za-z0-9._~-]$' THEN c ELSE upper(regexp_replace(encode(convert_to(c, 'UTF8'), 'hex'), '(..)', '%\1', 'g')) END,
    '' ORDER BY n
  )
  FROM regexp_split_to_table(p_value, '') WITH ORDINALITY AS x(c, n)
$$;
