--
-- commerce.order_ship_by: when an order placed at p_placed_at on the channel must ship by, from the channel's promise --
-- its first day is the day it was placed (in the channel's timezone), or the next working day when placed after the
-- channel's order_cutoff_time or on a weekend; then handling_days more working days (Monday to Friday); it ships by the
-- end of that day. No holidays (none asked for yet). Null for an unknown channel.
--
CREATE OR REPLACE FUNCTION "commerce"."order_ship_by"("p_channel_id" uuid, "p_placed_at" timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT (d.day + 1)::timestamp AT TIME ZONE z.zone
  FROM commerce.sales_channel c
  CROSS JOIN LATERAL (SELECT coalesce(c.timezone, 'UTC') AS zone) z
  CROSS JOIN LATERAL (SELECT p_placed_at AT TIME ZONE z.zone AS local) l
  CROSS JOIN LATERAL (
    SELECT g::date AS day
    FROM generate_series(
      (l.local::date + (c.order_cutoff_time IS NOT NULL AND l.local::time >= c.order_cutoff_time)::integer)::timestamp,
      (l.local::date + 31)::timestamp,
      interval '1 day') g
    WHERE extract(isodow FROM g) <= 5
    ORDER BY g
    OFFSET c.handling_days LIMIT 1
  ) d
  WHERE c.id = p_channel_id
$$;
