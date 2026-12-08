--
-- commerce.promotion_allocate_across: a fixed value is split across the eligible lines in proportion to
-- what each can still be discounted (a line never goes below zero); a percentage applies to every
-- line's remainder. maxQuantity, when set, limits the units per line that count.
--
-- p_eligible: see promotion_eligible_lines.  returns [{lineId, amount}], amounts > 0.
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_allocate_across"("p_method" jsonb, "p_eligible" jsonb) RETURNS jsonb
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  WITH rooms AS (
    SELECT e ->> 'id' AS id,
           position,
           greatest(0, least(
             (e ->> 'remaining')::numeric,
             (e ->> 'unit')::numeric
               * least((e ->> 'quantity')::numeric, coalesce((p_method ->> 'maxQuantity')::numeric, (e ->> 'quantity')::numeric))
               - (e ->> 'appliedBase')::numeric
           )) AS room
    FROM jsonb_array_elements(coalesce(p_eligible, '[]'::jsonb)) WITH ORDINALITY AS x(e, position)
  ),
  total AS (
    SELECT sum(room) AS room_total FROM rooms
  ),
  allocated AS (
    SELECT id, position,
           CASE WHEN p_method ->> 'type' = 'percentage'
                THEN room * (p_method ->> 'value')::numeric / 100
                ELSE least(room, (p_method ->> 'value')::numeric * room / room_total)
           END AS amount
    FROM rooms, total
    WHERE room_total > 1e-9
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', id, 'amount', amount) ORDER BY position), '[]'::jsonb)
  FROM allocated
  WHERE amount > 1e-9
$$;
