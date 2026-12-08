--
-- commerce.payment_record_canceled: the provider released the authorization (voided, or it expired) -- date
-- it, unless it was captured. Idempotent; unknown payments are ignored. returns true when it matched a payment.
--
CREATE OR REPLACE FUNCTION "commerce"."payment_record_canceled"("p_reference" text) RETURNS boolean
    LANGUAGE "sql" VOLATILE
    AS $$
  WITH p AS (
    UPDATE commerce.payment SET canceled_at = coalesce(canceled_at, now())
    WHERE data ->> 'reference' = p_reference
      AND NOT EXISTS (SELECT 1 FROM commerce.payment_capture c WHERE c.payment_id = commerce.payment.id AND c.status = 'succeeded')
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM p) OR EXISTS (SELECT 1 FROM commerce.payment WHERE data ->> 'reference' = p_reference);
$$;
