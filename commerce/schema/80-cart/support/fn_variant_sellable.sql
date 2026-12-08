--
-- commerce.variant_sellable: a variant can go in a cart only while it and its product are live and
-- the product is published.
--
CREATE OR REPLACE FUNCTION "commerce"."variant_sellable"("p_variant_id" uuid) RETURNS boolean
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM commerce.product_variant v
    JOIN commerce.product p ON p.id = v.product_id
    WHERE v.id = p_variant_id AND v.deleted_at IS NULL AND p.deleted_at IS NULL AND p.status = 'published'
  )
$$;
