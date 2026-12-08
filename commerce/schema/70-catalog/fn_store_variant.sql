--
-- commerce.store_variant: one variant as StoreVariant, priced for a region.
--   {id, title, sku, options: {title: value}, price: {amount, currencyCode, isTaxInclusive} | null}
-- The listing shows the quantity-1 price; quantity tiers apply in the cart.
--
-- p_region: StoreRegion (see store_region)
--
CREATE OR REPLACE FUNCTION "commerce"."store_variant"("p_variant" "commerce"."product_variant", "p_region" jsonb) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', p_variant.id,
    'title', p_variant.title,
    'sku', p_variant.sku,
    'options', commerce.variant_options_text(p_variant.options),
    'price', CASE WHEN picked IS NULL THEN NULL ELSE jsonb_build_object(
      'amount', commerce.format_money((picked ->> 'amount')::numeric, (p_region ->> 'currencyDigits')::integer),
      'currencyCode', p_region ->> 'currencyCode',
      'isTaxInclusive', (p_region ->> 'isTaxInclusive')::boolean
    ) END
  )
  FROM (
    SELECT commerce.select_price(
      commerce.price_candidates(p_variant.id, (SELECT id FROM commerce.currency WHERE code = p_region ->> 'currencyCode')),
      p_region ->> 'currencyCode',
      1,
      jsonb_build_object('region_id', p_region ->> 'id')
    ) AS picked
  ) AS price
$$;
