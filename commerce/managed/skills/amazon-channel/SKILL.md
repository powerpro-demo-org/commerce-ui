---
name: amazon-channel
description: Set up or check an Amazon sales channel in commerce -- its connection, its marketplace, and Amazon's order push through the org's own AWS account (SQS queue, EventBridge Pipe, API destination). Use when the person wants Amazon orders to arrive, asks why they arrive late or only hourly, or got "Amazon notifications missed".
---

# Amazon channel

Amazon orders reach commerce one way: the fact `amazon.order_changed {channelId, orderId, source}` → the js action
`commerce.amazon_order_import` reads the order (Orders API) and imports it, once. Two things emit that fact:

- **push** (seconds): Amazon's ORDER_CHANGE notification → the org's SQS queue → EventBridge Pipe → API destination →
  the connection's endpoint `/hooks/<connection>/notifications` (every Amazon connection has one) → received fact
  `amazon.notification` → sql action `commerce.amazon_notification`. The AWS side is in the org's own AWS account, set up by its admin
  ([references/push-setup.md](references/push-setup.md)); the platform only receives.
- **pull** (hourly, the backstop): `amazon.orders_pull_due` → `commerce.amazon_orders_pull` searches each channel's
  orders since its cursor (`sales_channel.orders_pulled_until`). When push is set up, every order the pull still had
  to bring in is one push missed: `amazon.notifications_missed {channelId, channel, count}` tells admins.

Push counts as set up once the connection holds `pushSecret` (`meta_connection.secret_keys`; `pushHeader` is in its `settings`).
One connection = one seller account in one SP-API region (`url` -na / -eu / -fe): each region is set up on its own.

## Steps

1. **Read** with `workos_query`: the Amazon channels (`commerce.sales_channel` kind `amazon`: `is_active`,
   `config.marketplaceId`, `connection_physical_id`, `orders_pulled_until`), their connection (`public.meta_connection`:
   `settings`, `secret_keys`, `authorization_failed_at`, `dry_run_url`). Whether pushes arrive: the Pipe's metrics in the admin's
   AWS account; "Amazon notifications missed" says some didn't.
2. **Explain** what works: a channel with no connection or no `marketplaceId` gets nothing; an
   `authorization_failed_at` stops both ways (the `connections` skill); no `pushSecret` = hourly pull only; receipts
   but no orders = the notifications are for orders not released yet (Pending) or already here.
3. **To connect a seller account**, follow the `connections` skill (connector `amazon_sp_api`, one connection per
   seller account and region, the region's `url`, and its sandbox as the Dry-run address); the person enters the
   credentials on the page.
   A channel names it in `connection_physical_id` and its marketplace in `config.marketplaceId` (say what you will
   write; wait for a yes).
4. **To set up push**, walk the admin through [references/push-setup.md](references/push-setup.md), one part at a
   time, checking each before the next.
5. **"Amazon notifications missed"**: the orders are imported; find where push broke with the checks at the end of
   the setup page.

## Rules

- The Amazon and AWS calls are the admin's, made with their own credentials and tools (Amazon's `sp-api-dev-mcp`,
  the AWS MCP Server, Postman, the AWS console). You may tell them exactly what to send; never ask for, carry or
  store their keys or tokens. The platform calls none of these APIs.
- The secret goes in two places only, both entered by the admin: the EventBridge connection (AWS) and `pushSecret`
  on the Amazon connection's page.
- To stop push, stop the Pipe (the messages wait in the queue); the endpoint has no switch.
