--
-- What Cube may read of commerce (commerce/cube). Named columns, so a customer's email, addresses and
-- metadata stay out, and anything added to these tables stays out until it is named here. A view runs as its owner,
-- so a view needs no grant on what it reads.
--
GRANT USAGE ON SCHEMA "commerce" TO "cube_reader";
-- Sales, one row per order (v_order_sales): what the charts add up and what they open to.
REVOKE SELECT ON "commerce"."v_sales_by_channel" FROM "cube_reader";
GRANT SELECT ("id", "display_id", "placed_at", "day", "channel_name", "channel_kind", "source", "currency_code", "items", "gross", "refunded", "fees", "net") ON "commerce"."v_order_sales" TO "cube_reader";
GRANT SELECT ("id", "display_id", "status", "fulfillment_status", "sales_channel_id", "currency_id", "placed_at", "canceled_at", "total") ON "commerce"."order" TO "cube_reader";
GRANT SELECT ("id", "order_id", "product_id", "product_title", "variant_title", "sku", "quantity", "total") ON "commerce"."order_line_item" TO "cube_reader";
GRANT SELECT ("id", "order_id", "status", "created_at", "shipped_at", "delivered_at", "failed_at") ON "commerce"."fulfillment" TO "cube_reader";
GRANT SELECT ("id", "order_id", "status", "amount", "created_at", "decided_at") ON "commerce"."refund_request" TO "cube_reader";
GRANT SELECT ("id", "name", "kind") ON "commerce"."sales_channel" TO "cube_reader";
GRANT SELECT ("id", "code") ON "commerce"."currency" TO "cube_reader";
-- The boards' numbers (TASK-48): products and stock, how many customers and since when, the fulfillment desk, payments.
-- A customer is only its id and when it signed up. The views run as their owner: their named columns are enough.
GRANT SELECT ("cancel_requested_at", "fulfillment_released_at") ON "commerce"."order" TO "cube_reader";
GRANT SELECT ("id", "status", "created_at", "deleted_at") ON "commerce"."product" TO "cube_reader";
GRANT SELECT ("id", "created_at", "deleted_at") ON "commerce"."product_variant" TO "cube_reader";
GRANT SELECT ("id", "created_at") ON "commerce"."customer" TO "cube_reader";
GRANT SELECT ("id", "stocked_quantity", "reserved_quantity", "available_quantity") ON "commerce"."v_inventory_level" TO "cube_reader";
GRANT SELECT ("order_id", "status", "currency_code", "total", "captured", "refunded") ON "commerce"."v_order_payment" TO "cube_reader";
-- The redone boards (TASK-83): each channel against its limits (channel_health: ship-by, our own cancels, whether a
-- shipment has a tracking number -- never the number), top sellers per variant, refunds by reason, customers' repeat
-- orders (customer_orders, customer_stats: the customer's id only).
GRANT SELECT ("ship_by", "cancel_reason", "customer_id") ON "commerce"."order" TO "cube_reader";
GRANT SELECT ("is_active", "late_ship_limit", "valid_tracking_min", "seller_cancel_limit") ON "commerce"."sales_channel" TO "cube_reader";
GRANT SELECT ("has_tracking") ON "commerce"."fulfillment" TO "cube_reader";
GRANT SELECT ("variant_id") ON "commerce"."order_line_item" TO "cube_reader";
GRANT SELECT ("reason") ON "commerce"."refund_request" TO "cube_reader";
