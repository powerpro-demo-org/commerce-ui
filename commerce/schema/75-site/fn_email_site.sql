--
-- commerce.email_site: what a shopper email needs of the site -- its template (which emails render it), the theme
-- overrides (over that template's own tokens), and the brand shown in the email.
--   {name, logoUrl, url, template, theme}
--   CM404 when the site row has not been created.
--
CREATE OR REPLACE FUNCTION "commerce"."email_site"() RETURNS jsonb
    LANGUAGE "plpgsql" STABLE PARALLEL SAFE
    AS $$
DECLARE
  v_site jsonb;
BEGIN
  SELECT jsonb_build_object('name', s.name, 'logoUrl', s.logo_url, 'url', s.url, 'template', s.template, 'theme', s.theme)
  INTO v_site
  FROM commerce.site s;
  IF v_site IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Site is not configured';
  END IF;
  RETURN v_site;
END;
$$;
