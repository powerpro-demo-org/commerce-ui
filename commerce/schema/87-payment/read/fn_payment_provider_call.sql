--
-- commerce.payment_provider_call: what a provider adapter needs to carry out one call row --
--   {id, status, orderId, providerCode, reference, amountMinor, currencyCode}   (amountMinor null for a void)
-- p_table: payment_capture | payment_refund | payment_void.
-- reference is the provider's payment id (Stripe: the PaymentIntent); the row's id is the call's idempotency key.
-- NULL when there is no such row.
--
CREATE OR REPLACE FUNCTION "commerce"."payment_provider_call"("p_table" text, "p_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE
    AS $$
  SELECT jsonb_build_object(
    'id', x.id,
    'status', x.status,
    'orderId', p.order_id,
    'providerCode', commerce.payment_provider_code(p.provider_id),
    'reference', p.data ->> 'reference',
    'amountMinor', commerce.to_minor_units(x.amount, c.decimal_digits),
    'currencyCode', c.code
  )
  FROM (
    SELECT id, payment_id, amount, status FROM commerce.payment_capture WHERE p_table = 'payment_capture' AND id = p_id
    UNION ALL
    SELECT id, payment_id, amount, status FROM commerce.payment_refund WHERE p_table = 'payment_refund' AND id = p_id
    UNION ALL
    SELECT id, payment_id, NULL, status FROM commerce.payment_void WHERE p_table = 'payment_void' AND id = p_id
  ) x
  JOIN commerce.payment p ON p.id = x.payment_id
  JOIN commerce.currency c ON c.id = p.currency_id
$$;
