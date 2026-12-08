# Amazon push setup (the org admin's)

Path: Amazon `ORDER_CHANGE` → a **standard SQS queue** in the org's AWS account → **EventBridge Pipe** (source the
queue) → **API destination** (POST, with a secret header) → `<hooks API>/hooks/<connection>/notifications` (each Amazon connection has its own).

Amazon delivers ORDER_CHANGE only to SQS (not to EventBridge directly), so the Pipe forwards it. A message the Pipe
can't deliver goes back to the queue and is tried again; after `maxReceiveCount` tries it lands in the queue's DLQ.
Repeats are harmless: the endpoint dedupes on `NotificationMetadata.NotificationId`.

## 0. Before you start

- The Amazon connection works (orders already come by the hourly pull) and the channel's `config.marketplaceId` is set.
- The endpoint URL: App Builder › Connections › <the Amazon connection> › Endpoints › `notifications` (copy it;
  each connection -- seller account and region -- has its own).
- Pick a header name (e.g. `x-push-secret`) and a long random secret (e.g. `openssl rand -hex 32`).
- Tools, the admin's choice: Amazon's MCP server `@amazon-sp-api-release/sp-api-dev-mcp` (`sp_api_execute`, with
  the app's `SP_API_CLIENT_ID`, `SP_API_CLIENT_SECRET`, `SP_API_REFRESH_TOKEN` in its environment) or Postman for
  the SP-API calls; the AWS MCP Server (`uvx mcp-proxy-for-aws-cli@latest https://aws-mcp.us-east-1.api.aws/mcp`) or
  the AWS console for the AWS parts.

## 1. The secret on our side first

On the Amazon connection's page enter **Push header** (`pushHeader`) and **Push secret** (`pushSecret`). Until they
are there the endpoint answers 500 to everything, so do this before the Pipe starts sending. From now on the hourly
pull reports orders push missed.

## 2. SQS queue (AWS)

- A **standard** queue (FIFO isn't supported by Amazon's notifications), in the region you like.
- A second queue as its **DLQ**, redrive policy `maxReceiveCount` 5 or more.
- The queue's access policy must let Selling Partner API send to it: follow Amazon's SP-API guide "Set up
  notifications (Amazon SQS workflow)", step "Grant Selling Partner API permission to write to your SQS queue", and
  copy the principal from there (don't guess it).
- Note the queue ARN.

## 3. Destination and subscription (Amazon)

1. `createDestination` -- `POST /notifications/v1/destinations`, a grantless call (LWA token with scope
   `sellingpartnerapi::notifications`):
   ```json
   { "name": "workos-orders", "resourceSpecification": { "sqs": { "arn": "<queue ARN>" } } }
   ```
   Note `destinationId`.
2. `createSubscription` -- `POST /notifications/v1/subscriptions/ORDER_CHANGE`, as the seller (refresh token):
   ```json
   { "payloadVersion": "1.0", "destinationId": "<destinationId>",
     "processingDirective": { "eventFilter": { "eventFilterType": "ORDER_CHANGE", "orderChangeTypes": ["OrderStatusChange"] } } }
   ```
   ORDER_CHANGE can't be filtered by marketplace: one subscription covers every marketplace of the seller account;
   commerce picks the channel by the notification's `MarketplaceId`.

## 4. EventBridge connection and API destination (AWS)

1. **Connection**: authorization type **API key**, key name = the header name from step 0, value = the secret.
2. **API destination**: the endpoint URL from step 0, method **POST**, the connection above.

## 5. Pipe (AWS)

- Source: the queue, batch size 1.
- Target: the API destination.
- Target input transformer, exactly:
  ```
  {"notification": <$.body>}
  ```
  (`<$.body>` alone loses the JSON; the endpoint expects the notification under `notification`.)
- Let the console create the Pipe's execution role.

## 6. Test

- Send one message to the queue yourself (SQS SendMessage) with a body like
  ```json
  { "NotificationType": "ORDER_CHANGE", "Payload": { "OrderChangeNotification": { "AmazonOrderId": "test-1",
    "Summary": { "MarketplaceId": "<marketplaceId>", "OrderStatus": "Pending" } } },
    "NotificationMetadata": { "NotificationId": "test-<anything unique>" } }
  ```
  The Pipe delivers it (its metrics show one invocation, no failure) and nothing is imported (Pending). Then wait
  for a real order: it is in commerce within seconds.
- **401** in the Pipe's logs or in the DLQ: the header didn't arrive as named. Check the connection's key name, or
  add the header as an invocation HTTP parameter on the API destination's connection.
- **400**: the input transformer isn't `{"notification": <$.body>}`. **500**: step 1 isn't done.

## When "Amazon notifications missed" comes

1. The DLQ: messages there failed every try (their reason is in the Pipe's logs). Fix, then redrive them to the
   queue: repeats of orders already imported change nothing.
2. The Pipe is running and its target is the API destination.
3. The subscription still exists: `getSubscription` (`GET /notifications/v1/subscriptions/ORDER_CHANGE`).
4. The connection's `pushHeader` / `pushSecret` still match the EventBridge connection.
