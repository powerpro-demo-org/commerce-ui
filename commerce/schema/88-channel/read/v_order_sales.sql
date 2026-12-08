--
-- commerce.v_order_sales: what each order sold, one row per order placed and not canceled. The one definition of a
-- sale: v_sales_by_channel adds these rows up, and the org's Cube (backend/cubejs, sales) reads them, so a chart's bar
-- and the orders it opens to are the same rows.
--   day      the UTC day the buyer placed it
--   source   storefront orders: where the shopper came from (order.attribution), 'direct' when unknown;
--            imported orders: NULL (the marketplace's own traffic)
--   gross    the order's total;  refunded: what went back to the buyer;  fees: what the marketplace kept
--   net      gross - refunded - fees
--
CREATE OR REPLACE VIEW "commerce"."v_order_sales" AS
SELECT
  o.id,
  o.display_id,
  o.placed_at,
  (o.placed_at AT TIME ZONE 'UTC')::date AS day,
  o.sales_channel_id,
  c.name AS channel_name,
  c.kind AS channel_kind,
  CASE WHEN o.external_id IS NULL THEN coalesce(o.attribution ->> 'source', 'direct') END AS source,
  o.currency_id,
  cur.code AS currency_code,
  (SELECT coalesce(sum(li.quantity), 0) FROM commerce.order_line_item li WHERE li.order_id = o.id)::integer AS items,
  p.total AS gross,
  p.refunded,
  p.channel_fees AS fees,
  p.total - p.refunded - p.channel_fees AS net
FROM commerce."order" o
JOIN commerce.v_order_payment p ON p.order_id = o.id
JOIN commerce.sales_channel c ON c.id = o.sales_channel_id
JOIN commerce.currency cur ON cur.id = o.currency_id
WHERE o.status <> 'canceled';

COMMENT ON VIEW "commerce"."v_order_sales" IS '@graphql({"primary_key_columns": ["id"]})';
