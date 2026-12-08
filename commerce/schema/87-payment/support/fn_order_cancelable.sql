--
-- commerce.order_cancelable: whether the shopper may still ask to cancel the order -- we manage it (an order its
-- channel manages is canceled there), pending, nobody asked yet, its payment not released, and
-- nothing was handed over for shipping yet: the order process hasn't released its fulfillments (it does after the
-- post-capture buffer) and none of them went past 'requested'. A captured order canceled in that window is refunded
-- in full by the order process. Whether it then *is* canceled is the order process's call (BPMN order-process).
--
CREATE OR REPLACE FUNCTION "commerce"."order_cancelable"("p_order_id" uuid) RETURNS boolean
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT coalesce((
    SELECT c.order_managed_by = 'merchant'
       AND o.status = 'pending'
       AND o.cancel_requested_at IS NULL
       AND o.fulfillment_released_at IS NULL
       AND p.canceled_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM commerce.fulfillment f WHERE f.order_id = o.id AND f.status NOT IN ('requested', 'canceled'))
    FROM commerce."order" o
    JOIN commerce.sales_channel c ON c.id = o.sales_channel_id
    JOIN commerce.payment p ON p.order_id = o.id
    WHERE o.id = p_order_id
  ), false)
$$;
