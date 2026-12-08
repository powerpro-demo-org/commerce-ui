--
-- commerce.store_payment_admin: an order's payment for staff -- the shopper's view plus what was authorized,
-- what is pending, what is still owed, and the ledger.
--   {orderId, providerId, providerCode, status, total, authorized, captured, refunded, refundPending, paid, pendingDifference,
--    channelFees, transactions: [{kind, amount, captureId, refundId, externalId, note, createdAt}]}   -- money strings
-- Imported orders have no provider; their money is the marketplace's settlement (see v_order_payment).
--
CREATE OR REPLACE FUNCTION "commerce"."store_payment_admin"("p_order_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE PARALLEL SAFE
    AS $$
  SELECT jsonb_build_object(
    'orderId', v.order_id,
    'providerId', v.provider_id,
    'providerCode', commerce.payment_provider_code(v.provider_id),
    'status', v.status,
    'currencyCode', commerce.currency_code(v.currency_id),
    'total', commerce.format_money(v.total, v.digits),
    'authorized', commerce.format_money(v.authorized, v.digits),
    'captured', commerce.format_money(v.captured, v.digits),
    'refunded', commerce.format_money(v.refunded, v.digits),
    'refundPending', commerce.format_money(v.refund_pending, v.digits),
    'paid', commerce.format_money(v.paid, v.digits),
    'pendingDifference', commerce.format_money(v.pending_difference, v.digits),
    'channelFees', commerce.format_money(v.channel_fees, v.digits),
    'transactions', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'kind', x.kind, 'amount', commerce.format_money(x.amount, v.digits), 'captureId', x.capture_id, 'refundId', x.refund_id, 'externalId', x.external_id, 'note', x.note,
        'createdAt', to_char(x.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ORDER BY x.created_at, x.id)
      FROM commerce.order_transaction x WHERE x.order_id = v.order_id
    ), '[]'::jsonb)
  )
  FROM commerce.v_order_payment v WHERE v.order_id = p_order_id
$$;
