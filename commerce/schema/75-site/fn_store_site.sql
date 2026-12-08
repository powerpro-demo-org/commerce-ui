--
-- commerce.store_site: the storefront's site settings as StoreSite. Entry point: one call = one round trip.
--   {name, logoUrl, template, theme, fontStylesheets, nav, footer, announcements, defaultCountry, defaultLanguage}
--   CM404 when the site row has not been created.
--
CREATE OR REPLACE FUNCTION "commerce"."store_site"() RETURNS jsonb
    LANGUAGE "plpgsql" STABLE PARALLEL SAFE
    AS $$
DECLARE
  v_site jsonb;
BEGIN
  SELECT jsonb_build_object(
    'name', s.name,
    'logoUrl', s.logo_url,
    'template', s.template,
    'theme', s.theme,
    'fontStylesheets', to_jsonb(s.font_stylesheets),
    'nav', s.nav,
    'footer', s.footer,
    'announcements', to_jsonb(s.announcements),
    'defaultCountry', s.default_country_code,
    'defaultLanguage', s.default_language
  ) INTO v_site
  FROM commerce.site s;
  IF v_site IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Site is not configured';
  END IF;
  RETURN v_site;
END;
$$;
