--
-- commerce.v_order_payment: where each order's money stands, computed from the payment, its captures and
-- refunds, and the ledger (the total is the order's own, a formula).
--   authorized   what the provider holds for it (the order total when placed)
--   captured / refunded            succeeded amounts;  refund_pending: refunds in flight
--                                  the channel collects: what it settled / refunded to the buyer
--   paid         sum of the ledger, fees aside (captured - refunded)
--   pending_difference             total - paid: > 0 still to collect, < 0 owed back to the shopper
--   channel_fees what the marketplace kept (imported orders; 0 otherwise)
--   status       we collect (sales_channel.payment_collected_by):  not_paid | authorized | canceled | captured | partially_refunded | refunded
--                the channel collects:                             awaiting_settlement | settled | partially_refunded | refunded
-- New columns go last: CREATE OR REPLACE VIEW can only append.
--
CREATE OR REPLACE VIEW "commerce"."v_order_payment" AS
SELECT
  o.id AS order_id,
  p.id AS payment_id,
  p.provider_id,
  o.currency_id,
  cur.decimal_digits AS digits,
  o.total,
  coalesce(p.amount, 0) AS authorized,
  CASE WHEN sc.payment_collected_by = 'channel' THEN coalesce(l.settled, 0) ELSE coalesce(c.captured, 0) END AS captured,
  CASE WHEN sc.payment_collected_by = 'channel' THEN coalesce(l.channel_refunded, 0) ELSE coalesce(r.refunded, 0) END AS refunded,
  coalesce(r.pending, 0) AS refund_pending,
  coalesce(l.paid, 0) AS paid,
  o.total - coalesce(l.paid, 0) AS pending_difference,
  CASE
    WHEN sc.payment_collected_by = 'channel' THEN CASE
      WHEN coalesce(l.settled, 0) = 0 THEN 'awaiting_settlement'
      WHEN coalesce(l.channel_refunded, 0) >= l.settled THEN 'refunded'
      WHEN coalesce(l.channel_refunded, 0) > 0 THEN 'partially_refunded'
      ELSE 'settled'
    END
    WHEN p.id IS NULL THEN 'not_paid'
    WHEN coalesce(c.captured, 0) = 0 AND p.canceled_at IS NOT NULL THEN 'canceled'
    WHEN coalesce(c.captured, 0) = 0 THEN 'authorized'
    WHEN coalesce(r.refunded, 0) >= c.captured THEN 'refunded'
    WHEN coalesce(r.refunded, 0) > 0 THEN 'partially_refunded'
    ELSE 'captured'
  END AS status,
  o.sales_channel_id,
  coalesce(l.channel_fees, 0) AS channel_fees,
  cur.code AS currency_code
FROM commerce."order" o
JOIN commerce.sales_channel sc ON sc.id = o.sales_channel_id
JOIN commerce.currency cur ON cur.id = o.currency_id
LEFT JOIN commerce.payment p ON p.order_id = o.id
LEFT JOIN LATERAL (
  SELECT sum(amount) AS captured FROM commerce.payment_capture WHERE payment_id = p.id AND status = 'succeeded'
) c ON true
LEFT JOIN LATERAL (
  SELECT sum(amount) FILTER (WHERE status = 'succeeded') AS refunded, sum(amount) FILTER (WHERE status = 'pending') AS pending
  FROM commerce.payment_refund WHERE payment_id = p.id
) r ON true
LEFT JOIN LATERAL (
  SELECT sum(amount) FILTER (WHERE kind <> 'channel_fee') AS paid,
         sum(amount) FILTER (WHERE kind = 'settlement') AS settled,
         -sum(amount) FILTER (WHERE kind = 'channel_refund') AS channel_refunded,
         -sum(amount) FILTER (WHERE kind = 'channel_fee') AS channel_fees
  FROM commerce.order_transaction WHERE order_id = o.id
) l ON true;

-- pg_graphql: a type keyed by order_id; the order reaches it as one object through commerce._order_payment.
COMMENT ON VIEW "commerce"."v_order_payment" IS '@graphql({"primary_key_columns": ["order_id"]})';
