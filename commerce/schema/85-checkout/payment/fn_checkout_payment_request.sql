--
-- commerce.checkout_payment_request: what Node needs to send the shopper to the session's provider.
--   {paymentSessionId, providerId, providerCode, status, amountMinor, currencyCode, email, storeName, data}
--   amountMinor  the session amount in the currency's minor unit (amounts are stored rounded to it)
--
CREATE OR REPLACE FUNCTION "commerce"."checkout_payment_request"("p_session_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'paymentSessionId', s.id,
    'providerId', s.provider_id,
    'providerCode', commerce.payment_provider_code(s.provider_id),
    'status', s.status,
    'amountMinor', commerce.to_minor_units(s.amount, cur.decimal_digits),
    'currencyCode', commerce.currency_code(s.currency_id),
    'email', c.email,
    'storeName', (SELECT name FROM commerce.site),
    'data', s.data
  )
  FROM commerce.payment_session s
  JOIN commerce.payment_collection pc ON pc.id = s.collection_id
  JOIN commerce.cart c ON c.id = pc.cart_id
  JOIN commerce.currency cur ON cur.id = s.currency_id
  WHERE s.id = p_session_id
$$;
