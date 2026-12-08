--
-- commerce.store_payment_session: the cart's live payment session as StorePaymentSession, or NULL.
--   {id, providerId, providerCode, status, amount}  -- amount formatted like every other money string
--
CREATE OR REPLACE FUNCTION "commerce"."store_payment_session"("p_cart_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'id', s.id,
    'providerId', s.provider_id,
    'providerCode', commerce.payment_provider_code(s.provider_id),
    'status', s.status,
    'amount', commerce.format_money(s.amount, cur.decimal_digits)
  )
  FROM commerce.payment_collection pc
  JOIN commerce.payment_session s ON s.collection_id = pc.id AND s.status <> 'canceled'
  JOIN commerce.currency cur ON cur.id = s.currency_id
  WHERE pc.cart_id = p_cart_id
$$;
