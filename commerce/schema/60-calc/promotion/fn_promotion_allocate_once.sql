--
-- commerce.promotion_allocate_once: maxQuantity units (default 1) in TOTAL, taken from the cheapest
-- unit price first (ties by line id). A running sum over the ordered lines hands out the quota.
--
-- p_eligible: see promotion_eligible_lines.  returns [{lineId, amount}], amounts > 0.
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_allocate_once"("p_method" jsonb, "p_eligible" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  WITH lines AS (
    SELECT e ->> 'id' AS id, (e ->> 'unit')::numeric AS unit, (e ->> 'remaining')::numeric AS remaining, (e ->> 'quantity')::numeric AS quantity
    FROM jsonb_array_elements(coalesce(p_eligible, '[]'::jsonb)) AS e
  ),
  quota AS (
    SELECT l.*,
           coalesce((p_method ->> 'maxQuantity')::numeric, 1)
             - (sum(quantity) OVER (ORDER BY unit, id COLLATE "C" ROWS UNBOUNDED PRECEDING) - quantity) AS quota_left
    FROM lines l
  ),
  allocated AS (
    SELECT id, unit, commerce.promotion_units_discount(p_method, unit, remaining, least(quantity, quota_left)) AS amount
    FROM quota
    WHERE quota_left > 0
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', id, 'amount', amount) ORDER BY unit, id COLLATE "C"), '[]'::jsonb)
  FROM allocated
  WHERE amount > 1e-9
$$;
