--
-- commerce.store_product_json: one product as StoreProduct, priced for a region.
--   {id, handle, title, description, thumbnail, options: [picker], variants: [StoreVariant]}
-- Variants in (variant_rank, created_at, id) order; pickers derived from them (option_pickers).
--
CREATE OR REPLACE FUNCTION "commerce"."store_product_json"("p_product" "commerce"."product", "p_region" jsonb) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', p_product.id,
    'handle', p_product.handle,
    'title', p_product.title,
    'description', p_product.description,
    'thumbnail', p_product.thumbnail,
    'options', commerce.option_pickers(variants),
    'variants', variants
  )
  FROM (
    SELECT coalesce(jsonb_agg(commerce.store_variant(v, p_region) ORDER BY v.variant_rank, v.created_at, v.id), '[]'::jsonb) AS variants
    FROM commerce.product_variant v
    WHERE v.product_id = p_product.id AND v.deleted_at IS NULL
  ) AS x
$$;
