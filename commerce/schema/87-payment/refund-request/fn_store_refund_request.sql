--
-- commerce.store_refund_request: a refund request for staff and scripts --
--   {id, orderId, orderDisplayId, status, amount, currencyCode, reason, note, requestedBy, decidedBy, decidedAt, decisionNote,
--    lastFailure, failedAt, createdAt, refund: {id, status, reference, succeededAt, failure} | null}   -- money strings
-- refund: its latest payment_refund (commerce._refund; pending: the provider is on it; succeeded: done; failed: refused).
-- lastFailure / failedAt: that refund's, while it is the failed one (retry or cancel the request).
--
CREATE OR REPLACE FUNCTION "commerce"."store_refund_request"("p_id" uuid) RETURNS jsonb
    LANGUAGE "sql" STABLE
    AS $$
  SELECT jsonb_build_object(
    'id', rr.id,
    'orderId', rr.order_id,
    'orderDisplayId', o.display_id,
    'status', rr.status,
    'amount', commerce.format_money(rr.amount, c.decimal_digits),
    'currencyCode', c.code,
    'reason', rr.reason,
    'note', rr.note,
    'requestedBy', rr.requested_by,
    'decidedBy', rr.decided_by,
    'decidedAt', to_char(rr.decided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'decisionNote', rr.decision_note,
    'lastFailure', r.failure,
    'failedAt', to_char(r.failed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'createdAt', to_char(rr.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'refund', CASE WHEN r.id IS NOT NULL THEN jsonb_build_object('id', r.id, 'status', r.status, 'reference', r.reference,
      'succeededAt', to_char(r.succeeded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'failure', r.failure) END
  )
  FROM commerce.refund_request rr
  JOIN commerce."order" o ON o.id = rr.order_id
  JOIN commerce.currency c ON c.id = o.currency_id
  LEFT JOIN LATERAL commerce._refund(rr) r ON true
  WHERE rr.id = p_id
$$;
