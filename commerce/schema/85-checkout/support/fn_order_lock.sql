--
-- commerce.order_lock: locks the order's row (FOR UPDATE, waiting at most 3 seconds). The one lock order for everything
-- about an order: order -> its fulfillments (by id) -> its payment -> inventory levels (by id). Every function and guard
-- that locks more than one of them starts here (payment_lock_for_order, fulfillment_lock), so two writers of one
-- order queue up instead of deadlocking.
--
CREATE OR REPLACE FUNCTION "commerce"."order_lock"("p_order_id" uuid) RETURNS void
    LANGUAGE "plpgsql" VOLATILE
    AS $$
BEGIN
  SET LOCAL lock_timeout = '3s';
  PERFORM 1 FROM commerce."order" WHERE id = p_order_id FOR UPDATE;
END;
$$;
