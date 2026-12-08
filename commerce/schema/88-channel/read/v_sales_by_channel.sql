--
-- commerce.v_sales_by_channel: sales per day (UTC, by when the buyer placed the order) x channel x traffic source
-- x currency: commerce.v_order_sales added up, which defines a sale (canceled orders left out, source, gross, net).
-- Currencies are never mixed or converted.
-- id is a synthetic key so pg_graphql (dockviews) can page it.
--
CREATE OR REPLACE VIEW "commerce"."v_sales_by_channel" AS
SELECT
  concat_ws(':', s.day, s.sales_channel_id, coalesce(s.source, '-'), s.currency_id) AS id,
  s.day,
  s.sales_channel_id,
  s.channel_name,
  s.channel_kind,
  s.source,
  s.currency_id,
  count(*)::integer AS orders,
  sum(s.items)::integer AS items,
  sum(s.gross) AS gross,
  sum(s.refunded) AS refunded,
  sum(s.fees) AS fees,
  sum(s.net) AS net,
  s.currency_code
FROM commerce.v_order_sales s
GROUP BY s.day, s.sales_channel_id, s.channel_name, s.channel_kind, s.source, s.currency_id, s.currency_code;

COMMENT ON VIEW "commerce"."v_sales_by_channel" IS '@graphql({"primary_key_columns": ["id"]})';
