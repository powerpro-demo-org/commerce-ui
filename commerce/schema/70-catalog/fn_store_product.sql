--
-- commerce.store_product: one published product by handle, priced for the region picked by id or
-- country (require_region). Entry point: one call = one round trip.
--   {product: StoreProduct, region: StoreRegion};  CM404 when no such published product.
--
CREATE OR REPLACE FUNCTION "commerce"."store_product"("p_handle" text, "p_region_id" uuid DEFAULT NULL, "p_country_code" text DEFAULT NULL) RETURNS jsonb
    LANGUAGE "plpgsql" STABLE PARALLEL SAFE
    AS $$
DECLARE
  v_region jsonb := commerce.require_region(p_region_id, p_country_code);
  v_product commerce.product;
BEGIN
  SELECT * INTO v_product FROM commerce.product
  WHERE handle = p_handle AND status = 'published' AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'CM404', MESSAGE = 'Product not found';
  END IF;
  RETURN jsonb_build_object('product', commerce.store_product_json(v_product, v_region), 'region', v_region);
END;
$$;
