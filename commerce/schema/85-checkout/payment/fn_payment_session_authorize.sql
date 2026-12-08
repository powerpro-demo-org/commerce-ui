--
-- commerce.payment_session_authorize: record a provider's authorization on the cart's live session. Node
-- verifies it with the provider first (outside any transaction); this runs inside cart_complete, so any
-- later failure rolls it back too, and Node then voids the authorization.
--
-- p_authorization: {paymentSessionId, reference, amountMinor, currencyCode, data}
--   reference    the provider's id for the authorization (Stripe: the PaymentIntent id), kept in data.reference
--   amountMinor  the authorized amount in the currency's minor unit, as the provider reports it
--   data         provider state merged into payment_session.data
-- Authorizing an already authorized session again with the same reference is a no-op. CM409 when the
-- session isn't this cart's live session, holds another authorization, or the amount or currency differs.
--
CREATE OR REPLACE FUNCTION "commerce"."payment_session_authorize"("p_cart_id" uuid, "p_authorization" jsonb) RETURNS void
    LANGUAGE "plpgsql" VOLATILE
    AS $$
DECLARE
  v_session commerce.payment_session;
  v_reference text := p_authorization ->> 'reference';
  v_digits integer;
BEGIN
  SELECT s.* INTO v_session
  FROM commerce.payment_session s
  JOIN commerce.payment_collection pc ON pc.id = s.collection_id
  WHERE s.id = commerce.input_uuid(p_authorization -> 'paymentSessionId', 'paymentSessionId') AND pc.cart_id = p_cart_id AND s.status <> 'canceled'
  FOR UPDATE OF s;
  IF NOT FOUND OR v_reference IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'This payment no longer matches your cart. Please pay again';
  END IF;
  IF v_session.status = 'authorized' THEN
    IF v_session.data ->> 'reference' IS DISTINCT FROM v_reference THEN
      RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'Your cart already has an authorized payment';
    END IF;
    RETURN;
  END IF;

  SELECT decimal_digits INTO v_digits FROM commerce.currency WHERE id = v_session.currency_id;
  IF lower(p_authorization ->> 'currencyCode') IS DISTINCT FROM commerce.currency_code(v_session.currency_id)
     OR (p_authorization ->> 'amountMinor')::bigint IS DISTINCT FROM commerce.to_minor_units(v_session.amount, v_digits) THEN
    RAISE EXCEPTION USING ERRCODE = 'CM409', MESSAGE = 'The authorized amount does not match your cart total. Please pay again';
  END IF;

  UPDATE commerce.payment_session
  SET status = 'authorized',
      authorized_at = now(),
      data = data || coalesce(p_authorization -> 'data', '{}'::jsonb) || jsonb_build_object('reference', v_reference)
  WHERE id = v_session.id;
END;
$$;
