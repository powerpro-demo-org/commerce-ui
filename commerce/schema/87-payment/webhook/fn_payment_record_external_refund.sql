--
-- commerce.payment_record_external_refund: the provider reports a succeeded refund. Ours (p_refund_id from the
-- refund's metadata), still pending, becomes succeeded; any other (made in the provider's dashboard) is recorded
-- succeeded with reason 'provider'. The guard checks it and the ledger follows (87-payment/on).
-- Idempotent on the provider's refund id; unknown payments are ignored. returns true when it matched a payment.
--
CREATE OR REPLACE FUNCTION "commerce"."payment_record_external_refund"("p_reference" text, "p_refund_reference" text, "p_amount_minor" bigint, "p_refund_id" uuid) RETURNS boolean
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_payment commerce.payment;
BEGIN
  SELECT * INTO v_payment FROM commerce.payment WHERE data ->> 'reference' = p_reference;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  v_payment := commerce.payment_lock_for_order(v_payment.order_id);
  IF EXISTS (SELECT 1 FROM commerce.payment_refund WHERE reference = p_refund_reference AND status = 'succeeded') THEN
    RETURN true;
  END IF;
  UPDATE commerce.payment_refund SET status = 'succeeded', reference = p_refund_reference
  WHERE id = p_refund_id AND payment_id = v_payment.id AND status = 'pending';
  IF NOT FOUND THEN
    INSERT INTO commerce.payment_refund (payment_id, amount, reason, status, reference)
    VALUES (v_payment.id, commerce.from_minor_units(p_amount_minor, (SELECT decimal_digits FROM commerce.currency WHERE id = v_payment.currency_id)),
            'provider', 'succeeded', p_refund_reference);
  END IF;
  RETURN true;
END;
$$;
