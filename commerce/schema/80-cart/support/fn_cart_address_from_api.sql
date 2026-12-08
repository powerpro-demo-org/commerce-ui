--
-- commerce.cart_address_from_api: validate an address from a request body (StoreAddress, camelCase)
-- and return it as stored in cart.*_address (snake_case jsonb). JSON null or missing -> NULL.
-- countryCode (ISO 3166-1 alpha-2) is required; codes are lowercased; other fields are optional text.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_address_from_api"("p_value" jsonb, "p_field" text) RETURNS jsonb
    LANGUAGE "plpgsql" IMMUTABLE PARALLEL SAFE
    AS $$
DECLARE
  v_country text;
  v_province text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) = 'null' THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_value) <> 'object' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s must be an object', p_field);
  END IF;

  v_country := lower(commerce.input_text(p_value -> 'countryCode', p_field || '.countryCode', 2));
  IF v_country IS NULL OR v_country !~ '^[a-z]{2}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s.countryCode must be an ISO 3166-1 alpha-2 code', p_field);
  END IF;
  v_province := lower(commerce.input_text(p_value -> 'provinceCode', p_field || '.provinceCode', 10));
  IF v_province !~ '^[a-z0-9-]+$' THEN
    RAISE EXCEPTION USING ERRCODE = 'CM400', MESSAGE = format('%s.provinceCode is invalid', p_field);
  END IF;

  RETURN jsonb_build_object(
    'first_name', commerce.input_text(p_value -> 'firstName', p_field || '.firstName', 200),
    'last_name', commerce.input_text(p_value -> 'lastName', p_field || '.lastName', 200),
    'company', commerce.input_text(p_value -> 'company', p_field || '.company', 200),
    'address_1', commerce.input_text(p_value -> 'address1', p_field || '.address1', 200),
    'address_2', commerce.input_text(p_value -> 'address2', p_field || '.address2', 200),
    'city', commerce.input_text(p_value -> 'city', p_field || '.city', 200),
    'postal_code', commerce.input_text(p_value -> 'postalCode', p_field || '.postalCode', 200),
    'province_code', v_province,
    'country_code', v_country,
    'phone', commerce.input_text(p_value -> 'phone', p_field || '.phone', 200)
  );
END;
$$;
