--
-- commerce.cart_region_for_country: the live region that sells to a country -- a cart's region always
-- follows its shipping country. CM400 when no region sells there.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_region_for_country"("p_country_code" text) RETURNS "commerce"."region"
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
  v_region commerce.region;
BEGIN
  SELECT * INTO v_region FROM commerce.region WHERE id = commerce.region_id_for(NULL, p_country_code);
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('No region sells to country "%s"', p_country_code);
  END IF;
  RETURN v_region;
END;
$$;
