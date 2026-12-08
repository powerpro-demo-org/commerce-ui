--
-- commerce.cart_attribution_from_api: the storefront's attribution payload in one stored shape. The storefront only
-- passes what it saw on the landing request (utm_* and an outside referrer); deciding the source from a bare
-- referrer happens here (attribution_source_from_host), so every order reports alike.
--
-- Lenient on purpose: the payload comes from an unsigned cookie and is only for reports, so nothing in it can fail
-- the cart update (and with it the checkout). Over-long values are cut, wrong types and bad timestamps dropped.
--
-- p_value: {source?, medium?, campaign?, content?, term?, referrer?, landingPath?, touchedAt?} | anything
-- returns {source, medium?, campaign?, content?, term?, referrer?, landingPath?, touchedAt}, or NULL when nothing
-- names a source (a direct visit) or the payload isn't an object.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_attribution_from_api"("p_value" jsonb) RETURNS jsonb
    LANGUAGE "plpgsql" STABLE PARALLEL SAFE
    AS $$
DECLARE
  v_referrer text;
  v_source text;
  v_medium text;
  v_touched timestamptz;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'object' THEN
    RETURN NULL;
  END IF;

  v_referrer := commerce.attribution_text(p_value -> 'referrer', 2000);
  v_source := lower(commerce.attribution_text(p_value -> 'source', 100));
  v_medium := lower(commerce.attribution_text(p_value -> 'medium', 100));
  IF v_source IS NULL AND v_referrer IS NOT NULL THEN
    v_source := left(commerce.attribution_source_from_host(substring(v_referrer FROM '^[a-zA-Z][a-zA-Z0-9+.-]*://([^/:?#]+)')), 100);
    v_medium := coalesce(v_medium, 'referral');
  END IF;
  IF v_source IS NULL THEN
    RETURN NULL;
  END IF;

  BEGIN
    v_touched := commerce.attribution_text(p_value -> 'touchedAt', 40)::timestamptz;
  EXCEPTION WHEN others THEN
    v_touched := NULL;
  END;

  RETURN jsonb_strip_nulls(jsonb_build_object(
    'source', v_source,
    'medium', v_medium,
    'campaign', commerce.attribution_text(p_value -> 'campaign', 200),
    'content', commerce.attribution_text(p_value -> 'content', 200),
    'term', commerce.attribution_text(p_value -> 'term', 200),
    'referrer', v_referrer,
    'landingPath', commerce.attribution_text(p_value -> 'landingPath', 2000),
    'touchedAt', to_char(coalesce(v_touched, now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ));
END;
$$;
