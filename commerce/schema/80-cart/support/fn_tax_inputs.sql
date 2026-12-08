--
-- commerce.tax_inputs: the live tax regions and rates of one country, shaped for resolve_tax_lines:
--   {regions: [{id, countryCode, provinceCode, parentId}], rates: [{id, taxRegionId, code, name, rate,
--    isDefault, isCombinable, rules: [{reference, referenceId}]}]}  -- rules derived from tax_rate_rule's FK columns
--
CREATE OR REPLACE FUNCTION "commerce"."tax_inputs"("p_country_code" text) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  WITH regions AS (
    SELECT * FROM commerce.tax_region WHERE country_code = lower(p_country_code) AND deleted_at IS NULL
  )
  SELECT jsonb_build_object(
    'regions', coalesce((SELECT jsonb_agg(jsonb_build_object(
                 'id', r.id, 'countryCode', r.country_code, 'provinceCode', r.province_code, 'parentId', r.parent_id))
               FROM regions r), '[]'::jsonb),
    'rates', coalesce((SELECT jsonb_agg(jsonb_build_object(
               'id', t.id,
               'taxRegionId', t.tax_region_id,
               'code', t.code,
               'name', t.name,
               'rate', t.rate,
               'isDefault', t.is_default,
               'isCombinable', t.is_combinable,
               'rules', coalesce((SELECT jsonb_agg(jsonb_build_object(
                                    'reference', CASE WHEN rr.product_id IS NOT NULL THEN 'product'
                                                      WHEN rr.product_type_id IS NOT NULL THEN 'product_type'
                                                      ELSE 'shipping_option' END,
                                    'referenceId', coalesce(rr.product_id, rr.product_type_id, rr.shipping_option_id)))
                                  FROM commerce.tax_rate_rule rr WHERE rr.tax_rate_id = t.id), '[]'::jsonb)))
             FROM commerce.tax_rate t JOIN regions r ON r.id = t.tax_region_id
             WHERE t.deleted_at IS NULL), '[]'::jsonb)
  )
$$;
