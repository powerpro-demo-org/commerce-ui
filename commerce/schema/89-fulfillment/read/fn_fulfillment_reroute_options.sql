--
-- commerce.fulfillment_reroute_options: where a fulfillment could be rerouted to (the "Fulfillment failed" form's
-- choices) -- the order channel's other locations that have every line in stock, best first.
--   [{id, name, position}]
--
CREATE OR REPLACE FUNCTION "commerce"."fulfillment_reroute_options"("p_fulfillment_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', sl.id, 'name', sl.name, 'position', c.position) ORDER BY c.position), '[]'::jsonb)
  FROM commerce.fulfillment f
  CROSS JOIN LATERAL commerce.allocation_candidates(f.order_id) c
  JOIN commerce.stock_location sl ON sl.id = c.location_id
  WHERE f.id = p_fulfillment_id
    AND c.location_id <> f.location_id
    AND commerce.fulfillment_location_shortfall(f.id, c.location_id) IS NULL
$$;
