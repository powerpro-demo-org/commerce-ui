--
-- commerce.require_region: the StoreRegion a storefront request prices for, picked by id or by
-- the shopper's country. CM400 when neither is given, CM404 when none is found.
--
CREATE OR REPLACE FUNCTION "commerce"."require_region"("p_region_id" uuid, "p_country_code" text) RETURNS jsonb
    LANGUAGE "plpgsql" STABLE PARALLEL SAFE
    AS $$
DECLARE
  v_region jsonb;
BEGIN
  IF p_region_id IS NULL AND p_country_code IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = 'region_id or country is required';
  END IF;
  v_region := commerce.store_region(commerce.region_id_for(p_region_id, p_country_code));
  IF v_region IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Region not found';
  END IF;
  RETURN v_region;
END;
$$;
