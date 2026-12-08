--
-- commerce.store_regions: every live region as StoreRegion, by name.
--
CREATE OR REPLACE FUNCTION "commerce"."store_regions"() RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(commerce.store_region(r.id) ORDER BY r.name, r.id), '[]'::jsonb)
  FROM commerce.region r
  WHERE r.deleted_at IS NULL
$$;
