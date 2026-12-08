--
-- commerce.cart_address_to_api: a stored address (snake_case jsonb) as StoreAddress (camelCase),
-- or NULL when there is none.
--
CREATE OR REPLACE FUNCTION "commerce"."cart_address_to_api"("p_address" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE WHEN jsonb_typeof(p_address) = 'object' AND p_address ->> 'country_code' IS NOT NULL THEN jsonb_build_object(
    'firstName', p_address ->> 'first_name',
    'lastName', p_address ->> 'last_name',
    'company', p_address ->> 'company',
    'address1', p_address ->> 'address_1',
    'address2', p_address ->> 'address_2',
    'city', p_address ->> 'city',
    'postalCode', p_address ->> 'postal_code',
    'provinceCode', p_address ->> 'province_code',
    'countryCode', p_address ->> 'country_code',
    'phone', p_address ->> 'phone'
  ) END
$$;
