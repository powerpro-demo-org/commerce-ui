# 88-channel — sales channels and imported marketplace orders

```
api/      channel_order_transactions_record (settlement / channel_fee / channel_refund into the ledger).
read/     store_sales_channel (StoreSalesChannel), v_order_sales (one row per sale: an order not canceled), v_sales_by_channel (those added up per day x channel x source x currency).
support/  channel_require, channel_input_money, channel_order_tax_lines, channel_order_charge (tax-inclusive / discount /
          taxes of a line or shipping charge), order_require_merchant_managed (CM409 for orders the channel manages), url_encode.
```

commerce is the order system of record for every channel (backlog/docs/designs/2026-10-23-oms-channels-fulfillment-design.zh.md).
Importing an order is the sql meta_action `commerce.channel_order_import` (managed/meta-actions/channel-order-import.sql:
a marketplace order -> commerce order, idempotent on (channel, externalId)).
Channel adapters (Node, OMS O4/O5) only translate a marketplace's order into its input; every
rule lives here. Imported orders keep the amounts the marketplace charged (`order.external_id` is set and `cart_id` isn't,
its lines store those amounts and its totals are the same formulas as any order's, never 60-calc), have no `payment` row (their money is the ledger's
settlement / fee / refund rows), and are canceled, refunded and returned on the marketplace -- never here
(`order_require_merchant_managed`). Who collects and who manages is the channel's own policy (`payment_collected_by`,
`order_managed_by`: the storefront is always merchant / merchant), not read off its kind. A channel's `config.buyerOrderUrl` is the shopper's link to the order on the marketplace;
`sellerOrderUrl` is staff's (Seller Central) and never reaches a shopper. Ledger rows are unique per (order, kind,
referenceId). Where a storefront shopper came from (Facebook, Google, ...) is `order.attribution`,
not a channel. Plan: backlog/docs/plans/2026-10-23-oms-o1-channels-plan.zh.md

Amazon (A4 E5, TASK-93.5): an Amazon channel names its seller account's connection (`connection_physical_id`, an
`amazon_sp_api` connection; the connector package tools/supabase/connectors/amazon_sp_api, which commerce requires)
and `config.marketplaceId`. One way in: the fact
`amazon.order_changed {channelId, orderId, source}` -> managed js action `amazon-order-import` (getOrder, Orders API
2026-01-01 -> `channel_order_import` input; idempotent; PENDING orders wait for Amazon to release them). Who emits it:
the hourly pull (`amazon.orders_pull_due` -> `amazon-orders-pull`: searchOrders since the channel's
`orders_pulled_until`, only orders commerce doesn't have; the cursor moves once the whole window is handled), and
Amazon's push (TASK-93.6: ORDER_CHANGE through the org's SQS queue and EventBridge Pipe to the connection's endpoint
`/hooks/<connection>/notifications` -> received fact `amazon.notification` -> sql action `amazon-notification`). With push set up
(the connection's `pushSecret`), orders the pull still brings in raise `amazon.notifications_missed`; the setup is the
admin's (skill `amazon-channel`). Shipments go back from the Fulfillment Process's `confirm-shipment.js` (v0
confirmShipment, Amazon's line ids = `order_line_item.external_id`). Prices: `config.pricesIncludeTax` for marketplaces
whose prices hold the tax (EU, JP).
