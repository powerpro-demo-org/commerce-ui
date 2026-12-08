--
-- commerce.resolve_tax_lines: which tax lines apply to one taxable thing at an address.
--
--   1. Regions have two levels: a country region, optionally with province regions under it.
--      No country region for the address => no tax lines at all.
--   2. Candidates: rates of the address's country region and (when present) province region that
--      are the default or carry a rule matching the thing (tax_rate_match_rank).
--   3. The winner is the most local, then the most specific:
--        province: specific > product type > default,  then  country: specific > product type > default
--      ties by rate id (byte order).
--   4. If the winner is combinable and its region has a parent, the parent region's best rate is
--      added too (state + federal). Rates then ADD in totals; they never compound.
--
-- p_address: {countryCode, provinceCode?}  (case-insensitive)
-- p_regions: [{id, countryCode, provinceCode (NULL for a country), parentId}]
-- p_rates:   [rate]  -- see tax_rate_match_rank
-- returns [{rateId, code, name, rate}], the winner first.
--
CREATE OR REPLACE FUNCTION "commerce"."resolve_tax_lines"("p_taxable" jsonb, "p_address" jsonb, "p_regions" jsonb, "p_rates" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  WITH address AS (
    SELECT lower(p_address ->> 'countryCode') AS country, lower(nullif(p_address ->> 'provinceCode', '')) AS province
  ),
  regions AS (
    SELECT r ->> 'id' AS id, lower(r ->> 'countryCode') AS country, lower(r ->> 'provinceCode') AS province, r ->> 'parentId' AS parent_id
    FROM jsonb_array_elements(coalesce(p_regions, '[]'::jsonb)) AS r
  ),
  country_region AS (
    SELECT r.id, r.parent_id, false AS is_province
    FROM regions r, address a
    WHERE r.country = a.country AND r.province IS NULL
    LIMIT 1
  ),
  province_region AS (
    SELECT r.id, r.parent_id, true AS is_province
    FROM regions r, address a
    WHERE a.province IS NOT NULL AND r.country = a.country AND r.province = a.province
      AND EXISTS (SELECT 1 FROM country_region)
    LIMIT 1
  ),
  scope AS (
    SELECT * FROM country_region UNION ALL SELECT * FROM province_region
  ),
  ranked AS (
    SELECT rate, s.id AS region_id, s.parent_id,
           (CASE WHEN s.is_province THEN 0 ELSE 3 END) + commerce.tax_rate_match_rank(rate, p_taxable) AS score
    FROM jsonb_array_elements(coalesce(p_rates, '[]'::jsonb)) AS rate
    JOIN scope s ON s.id = rate ->> 'taxRegionId'
    WHERE commerce.tax_rate_match_rank(rate, p_taxable) IS NOT NULL
  ),
  winner AS (
    SELECT * FROM ranked ORDER BY score, rate ->> 'id' COLLATE "C" LIMIT 1
  ),
  parent_best AS (
    SELECT r.* FROM ranked r, winner w
    WHERE coalesce((w.rate ->> 'isCombinable')::boolean, false) AND w.parent_id IS NOT NULL AND r.region_id = w.parent_id
    ORDER BY r.score, r.rate ->> 'id' COLLATE "C"
    LIMIT 1
  ),
  chosen AS (
    SELECT 1 AS position, rate FROM winner UNION ALL SELECT 2, rate FROM parent_best
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'rateId', rate ->> 'id',
           'code', rate ->> 'code',
           'name', rate ->> 'name',
           'rate', (rate ->> 'rate')::numeric
         ) ORDER BY position), '[]'::jsonb)
  FROM chosen
$$;
