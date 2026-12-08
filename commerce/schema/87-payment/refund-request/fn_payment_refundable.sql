--
-- commerce.payment_refundable: what may still be asked back from a payment -- captured, minus every refund (in flight
-- or done; refused ones don't count), minus the open requests not carried out yet (requested / approved, no refund
-- in flight or done for them).
-- p_except: a request not to count (the one being carried out). Call it under payment_lock_for_order.
--
CREATE OR REPLACE FUNCTION "commerce"."payment_refundable"("p_payment_id" uuid, "p_except" uuid) RETURNS numeric
    LANGUAGE "sql" STABLE
    AS $$
  SELECT coalesce((SELECT sum(amount) FROM commerce.payment_capture WHERE payment_id = p_payment_id AND status = 'succeeded'), 0)
       - coalesce((SELECT sum(amount) FROM commerce.payment_refund WHERE payment_id = p_payment_id AND status <> 'failed'), 0)
       - coalesce((
           SELECT sum(rr.amount)
           FROM commerce.refund_request rr JOIN commerce.payment p ON p.order_id = rr.order_id
           WHERE p.id = p_payment_id AND rr.status IN ('requested', 'approved') AND rr.id IS DISTINCT FROM p_except
             AND NOT EXISTS (SELECT 1 FROM commerce.payment_refund r WHERE r.refund_request_id = rr.id AND r.status <> 'failed')
         ), 0)
$$;
