--
-- commerce.cart_tax_context: what tax resolution needs about a cart, or {taxed: false} when no tax
-- applies (the region has automatic taxes off, or there is no shipping country yet).
--   {taxed: true, address: {countryCode, provinceCode}, regions: [...], rates: [...]}  (see tax_inputs)
--
CREATE OR REPLACE FUNCTION "commerce"."cart_tax_context"("p_cart_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN r.automatic_taxes AND c.shipping_address ->> 'country_code' IS NOT NULL THEN
      jsonb_build_object(
        'taxed', true,
        'address', jsonb_build_object('countryCode', c.shipping_address ->> 'country_code', 'provinceCode', c.shipping_address ->> 'province_code')
      ) || commerce.tax_inputs(c.shipping_address ->> 'country_code')
    ELSE jsonb_build_object('taxed', false)
  END
  FROM commerce.cart c JOIN commerce.region r ON r.id = c.region_id
  WHERE c.id = p_cart_id
$$;
