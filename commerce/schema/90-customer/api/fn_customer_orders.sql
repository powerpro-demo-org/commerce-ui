--
-- commerce.customer_orders: the signed-in customer's orders, newest first (customer_order_ids). The storefront's
-- query "Storefront: my orders". returns {orders: StoreOrderSummary[], hasMore}; CM401 when signed out.
--
CREATE OR REPLACE FUNCTION "commerce"."customer_orders"("p_limit" integer, "p_offset" integer) RETURNS jsonb
    LANGUAGE "plpgsql" STABLE
    AS $$
DECLARE
  v_customer commerce.customer := commerce.customer_require();
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_ids uuid[];
BEGIN
  SELECT array_agg(o.id ORDER BY o.created_at DESC, o.id DESC) INTO v_ids
  FROM (
    SELECT o.id, o.created_at FROM commerce."order" o
    WHERE o.id IN (SELECT commerce.customer_order_ids(v_customer.id))
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT v_limit + 1 OFFSET greatest(coalesce(p_offset, 0), 0)
  ) o;
  RETURN jsonb_build_object(
    'orders', coalesce((SELECT jsonb_agg(commerce.store_order_summary(id) ORDER BY n) FROM unnest(v_ids[1:v_limit]) WITH ORDINALITY AS u(id, n)), '[]'::jsonb),
    'hasMore', coalesce(array_length(v_ids, 1), 0) > v_limit
  );
END;
$$;
