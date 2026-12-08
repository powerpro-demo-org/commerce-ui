--
-- What the boards' Stat panels count (commerce/template/dockviews): pg_graphql answers totalCount only
-- on a table or view that enables it. Only what a board reads; replaces each comment, so a description stays in it.
--
COMMENT ON TABLE "commerce"."order" IS '@graphql({"totalCount": {"enabled": true}})';
COMMENT ON TABLE "commerce"."refund_request" IS '@graphql({"totalCount": {"enabled": true}})';
COMMENT ON TABLE "commerce"."customer" IS '@graphql({"totalCount": {"enabled": true}})';
COMMENT ON TABLE "commerce"."product" IS '@graphql({"totalCount": {"enabled": true}})';
COMMENT ON TABLE "commerce"."product_variant" IS '@graphql({"totalCount": {"enabled": true}})';
COMMENT ON VIEW "commerce"."v_fulfillment_admin" IS '@graphql({"primary_key_columns": ["id"], "totalCount": {"enabled": true}})';
-- Its order: a payments list (Orders desk's "Payment not captured") shows the order's number and opens its card.
COMMENT ON VIEW "commerce"."v_order_payment" IS '@graphql({"primary_key_columns": ["order_id"], "totalCount": {"enabled": true}, "foreign_keys": [{"foreign_name": "order", "local_columns": ["order_id"], "local_name": "payment_states", "foreign_schema": "commerce", "foreign_table": "order", "foreign_columns": ["id"]}]})';
-- A view has no foreign keys for pg_graphql to follow: its SKU and location are named here.
COMMENT ON VIEW "commerce"."v_inventory_level" IS '@graphql({"primary_key_columns": ["id"], "totalCount": {"enabled": true}, "foreign_keys": [{"foreign_name": "inventory_item", "local_columns": ["inventory_item_id"], "local_name": "available_levels", "foreign_schema": "commerce", "foreign_table": "inventory_item", "foreign_columns": ["id"]}, {"foreign_name": "location", "local_columns": ["location_id"], "local_name": "available_levels", "foreign_schema": "commerce", "foreign_table": "stock_location", "foreign_columns": ["id"]}]})';
