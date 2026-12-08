--
-- commerce.store_products: a page of published products, newest first, priced for the region
-- picked by id or country (require_region). Entry point: one call = one round trip; the storefront's query
-- "Storefront: products" (managed/queries). A page is 1 to 100 products (20 unless said).
--   {products: [StoreProduct], count, limit, offset}   -- count ignores limit/offset
--
CREATE OR REPLACE FUNCTION "commerce"."store_products"("p_region_id" uuid DEFAULT NULL, "p_country_code" text DEFAULT NULL, "p_limit" integer DEFAULT 20, "p_offset" integer DEFAULT 0) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  WITH region AS (
    SELECT commerce.require_region(p_region_id, p_country_code) AS r
  ),
  published AS (
    SELECT p FROM commerce.product p WHERE p.status = 'published' AND p.deleted_at IS NULL
  ),
  page AS (
    SELECT p FROM published ORDER BY (p).created_at DESC, (p).id LIMIT least(greatest(coalesce(p_limit, 20), 1), 100) OFFSET greatest(coalesce(p_offset, 0), 0)
  )
  SELECT jsonb_build_object(
    'products', coalesce((SELECT jsonb_agg(commerce.store_product_json(page.p, region.r) ORDER BY (page.p).created_at DESC, (page.p).id) FROM page), '[]'::jsonb),
    'count', (SELECT count(*) FROM published),
    'limit', least(greatest(coalesce(p_limit, 20), 1), 100),
    'offset', greatest(coalesce(p_offset, 0), 0)
  )
  FROM region
$$;
