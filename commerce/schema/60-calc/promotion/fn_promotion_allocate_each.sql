--
-- commerce.promotion_allocate_each: every eligible line gets the discount for up to maxQuantity
-- units (default 1).
--
-- p_eligible: see promotion_eligible_lines.  returns [{lineId, amount}], amounts > 0.
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_allocate_each"("p_method" jsonb, "p_eligible" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', id, 'amount', amount) ORDER BY position), '[]'::jsonb)
  FROM (
    SELECT e ->> 'id' AS id,
           position,
           commerce.promotion_units_discount(
             p_method,
             (e ->> 'unit')::numeric,
             (e ->> 'remaining')::numeric,
             least((e ->> 'quantity')::numeric, coalesce((p_method ->> 'maxQuantity')::numeric, 1))
           ) AS amount
    FROM jsonb_array_elements(coalesce(p_eligible, '[]'::jsonb)) WITH ORDINALITY AS x(e, position)
  ) AS a
  WHERE amount > 1e-9
$$;
