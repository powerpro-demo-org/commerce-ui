--
-- commerce.promotion_units_discount: what a promotion takes off `units` units of one line --
-- a percentage of, or a fixed value per unit capped by, what those units cost (and what is left).
--
-- p_method: {type: fixed|percentage, value, ...}
--
CREATE OR REPLACE FUNCTION "commerce"."promotion_units_discount"("p_method" jsonb, "p_unit" numeric, "p_remaining" numeric, "p_units" numeric) RETURNS numeric
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE
    WHEN p_method ->> 'type' = 'percentage' THEN cap * (p_method ->> 'value')::numeric / 100
    ELSE least((p_method ->> 'value')::numeric * p_units, cap)
  END
  FROM (SELECT least(p_remaining, p_unit * p_units) AS cap) AS c
$$;
