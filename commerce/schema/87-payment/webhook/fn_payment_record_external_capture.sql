--
-- commerce.payment_record_external_capture: the provider says the payment was captured (by us -- a capture
-- whose response we lost -- or in its dashboard). Writes it on the rows: our pending capture becomes succeeded, or a
-- succeeded capture is recorded; the guard checks it and the ledger follows (87-payment/on). Idempotent;
-- unknown references (not our payments) are ignored. returns true when it matched a payment.
--
CREATE OR REPLACE FUNCTION "commerce"."payment_record_external_capture"("p_reference" text, "p_amount_minor" bigint, "p_capture_reference" text) RETURNS boolean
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
  UPDATE commerce.payment_capture SET status = 'succeeded', reference = coalesce(p_capture_reference, reference)
  WHERE payment_id = v_payment.id AND status = 'pending';
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM commerce.payment_capture WHERE payment_id = v_payment.id AND status = 'succeeded') THEN
    INSERT INTO commerce.payment_capture (payment_id, amount, status, reference)
    VALUES (v_payment.id, commerce.from_minor_units(p_amount_minor, (SELECT decimal_digits FROM commerce.currency WHERE id = v_payment.currency_id)),
            'succeeded', p_capture_reference);
  END IF;
  RETURN true;
END;
$$;
