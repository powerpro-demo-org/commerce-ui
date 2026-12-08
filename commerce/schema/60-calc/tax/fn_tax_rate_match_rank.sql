--
-- commerce.tax_rate_match_rank: how specifically a tax rate applies to a taxable thing.
--   0  a rule names this product / shipping option
--   1  a rule names the product's type
--   2  the rate is its region's default
--   NULL  the rate does not apply
--
-- p_rate:    {id, taxRegionId, code, name, rate, isDefault, isCombinable, rules: [{reference, referenceId}]}
-- p_taxable: {kind: "item", productId, productTypeId?} | {kind: "shipping", shippingOptionId}
--
CREATE OR REPLACE FUNCTION "commerce"."tax_rate_match_rank"("p_rate" jsonb, "p_taxable" jsonb) RETURNS integer
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT min(rank) FROM (
    SELECT CASE
             WHEN p_taxable ->> 'kind' = 'shipping'
               THEN CASE WHEN rule ->> 'reference' = 'shipping_option' AND rule ->> 'referenceId' = p_taxable ->> 'shippingOptionId' THEN 0 END
             WHEN rule ->> 'reference' = 'product' AND rule ->> 'referenceId' = p_taxable ->> 'productId' THEN 0
             WHEN rule ->> 'reference' = 'product_type' AND nullif(p_taxable ->> 'productTypeId', '') IS NOT NULL
                  AND rule ->> 'referenceId' = p_taxable ->> 'productTypeId' THEN 1
           END AS rank
    FROM jsonb_array_elements(coalesce(p_rate -> 'rules', '[]'::jsonb)) AS rule
    UNION ALL
    SELECT 2 WHERE coalesce((p_rate ->> 'isDefault')::boolean, false)
  ) AS matches
$$;
