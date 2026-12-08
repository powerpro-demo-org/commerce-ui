--
-- commerce: payments after the order -- payment, payment_capture, payment_refund, order_transaction.
--
-- An order's payment is born from its authorized session when the order is placed (one per order in v1).
-- Captures, refunds and voids are rows with a state machine, pending -> succeeded | failed: the pending row (the
-- intent) is the provider call's idempotency key; whoever made the call writes the answer back, or the provider's
-- webhook does. The rules are on the rows (87-payment/guard), the consequences too (87-payment/on: the ledger), so
-- every writer is held to them. A refused call stays as a failed row (why, when); trying again writes a new one.
-- A pending row left by a crash is resumed: calling the provider again with the same key returns the same result.
-- order_transaction is the ledger: + captured, - refunded (imported orders: + settlement, - channel_fee, - channel_refund). What is still owed (pending_difference) is
-- computed on read (v_order_payment), never stored.
--

CREATE TABLE IF NOT EXISTS "commerce"."payment" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "collection_id" "uuid" NOT NULL,
    "session_id" "uuid" NOT NULL,
    "provider_id" "uuid" NOT NULL,
    "amount" numeric NOT NULL,
    "currency_id" "uuid" NOT NULL,
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "captured_at" timestamp with time zone,
    "canceled_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "payment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_order_id_key" UNIQUE ("order_id"),
    CONSTRAINT "payment_session_id_key" UNIQUE ("session_id"),
    CONSTRAINT "payment_amount_non_negative" CHECK ("amount" >= 0),
    CONSTRAINT "payment_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce"."order" ("id") ON DELETE CASCADE,
    CONSTRAINT "payment_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "commerce"."payment_collection" ("id") ON DELETE CASCADE,
    CONSTRAINT "payment_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "commerce"."payment_session" ("id"),
    CONSTRAINT "payment_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "commerce"."payment_provider" ("id"),
    CONSTRAINT "payment_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

COMMENT ON COLUMN "commerce"."payment"."amount" IS 'The authorized amount (= the order total when placed). Captures can''t exceed it.';
COMMENT ON COLUMN "commerce"."payment"."data" IS 'Provider state copied from the session: data.reference is the provider''s id (Stripe: the PaymentIntent).';
COMMENT ON COLUMN "commerce"."payment"."canceled_at" IS 'The authorization was released (voided, or it expired) before being captured.';

DROP TRIGGER IF EXISTS "payment_set_updated_at" ON "commerce"."payment";
CREATE TRIGGER "payment_set_updated_at" BEFORE UPDATE ON "commerce"."payment"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."payment_capture" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "payment_id" "uuid" NOT NULL,
    "amount" numeric NOT NULL,
    "status" "text" DEFAULT 'pending' NOT NULL,
    "reference" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "succeeded_at" timestamp with time zone,
    "failure" "text",
    "failed_at" timestamp with time zone,
    CONSTRAINT "payment_capture_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_capture_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "payment_capture_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "commerce"."payment" ("id") ON DELETE CASCADE
);

ALTER TABLE "commerce"."payment_capture" DROP CONSTRAINT IF EXISTS "payment_capture_status_check";
ALTER TABLE "commerce"."payment_capture" ADD CONSTRAINT "payment_capture_status_check" CHECK ("status" IN ('pending', 'succeeded', 'failed'));
ALTER TABLE "commerce"."payment_capture" DROP CONSTRAINT IF EXISTS "payment_capture_failed_check";
ALTER TABLE "commerce"."payment_capture" ADD CONSTRAINT "payment_capture_failed_check" CHECK (("status" = 'failed') = ("failed_at" IS NOT NULL AND "failure" IS NOT NULL));

COMMENT ON COLUMN "commerce"."payment_capture"."failure" IS 'Failed: why the provider refused it.';

-- v1 captures a payment once, in full (Stripe captures a PaymentIntent once): one capture that isn't failed.
CREATE UNIQUE INDEX IF NOT EXISTS "payment_capture_one_live_per_payment" ON "commerce"."payment_capture" ("payment_id") WHERE "status" <> 'failed';
CREATE INDEX IF NOT EXISTS "payment_capture_payment_id_idx" ON "commerce"."payment_capture" ("payment_id");

CREATE TABLE IF NOT EXISTS "commerce"."payment_refund" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "payment_id" "uuid" NOT NULL,
    "amount" numeric NOT NULL,
    "status" "text" DEFAULT 'pending' NOT NULL,
    "reason" "text",
    "note" "text",
    "reference" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "succeeded_at" timestamp with time zone,
    "failure" "text",
    "failed_at" timestamp with time zone,
    CONSTRAINT "payment_refund_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_refund_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "payment_refund_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "commerce"."payment" ("id") ON DELETE CASCADE
);

ALTER TABLE "commerce"."payment_refund" DROP CONSTRAINT IF EXISTS "payment_refund_status_check";
ALTER TABLE "commerce"."payment_refund" ADD CONSTRAINT "payment_refund_status_check" CHECK ("status" IN ('pending', 'succeeded', 'failed'));
ALTER TABLE "commerce"."payment_refund" DROP CONSTRAINT IF EXISTS "payment_refund_failed_check";
ALTER TABLE "commerce"."payment_refund" ADD CONSTRAINT "payment_refund_failed_check" CHECK (("status" = 'failed') = ("failed_at" IS NOT NULL AND "failure" IS NOT NULL));

COMMENT ON COLUMN "commerce"."payment_refund"."failure" IS 'Failed: why the provider refused it.';

COMMENT ON COLUMN "commerce"."payment_refund"."reference" IS 'The provider''s refund id. Refunds made in the provider''s dashboard arrive by webhook and are matched on it.';

CREATE INDEX IF NOT EXISTS "payment_refund_payment_id_idx" ON "commerce"."payment_refund" ("payment_id");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_reference_key" ON "commerce"."payment_refund" ("reference") WHERE "reference" IS NOT NULL;

-- Releasing an authorization at the provider (Stripe: canceling the PaymentIntent). Nobody waits for it: canceling an
-- order writes payment.canceled_at (we gave the authorization up) and a pending void -- the row fact
-- payment_void.requested, whose js action (managed/meta-actions/payment-void-on-requested) calls the provider through
-- api.connections after commit and writes the answer back. A succeeded void changes nothing else.
CREATE TABLE IF NOT EXISTS "commerce"."payment_void" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "payment_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending' NOT NULL,
    "failure" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "succeeded_at" timestamp with time zone,
    "failed_at" timestamp with time zone,
    CONSTRAINT "payment_void_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_void_status_check" CHECK ("status" IN ('pending', 'succeeded', 'failed')),
    CONSTRAINT "payment_void_failed_check" CHECK (("status" = 'failed') = ("failed_at" IS NOT NULL AND "failure" IS NOT NULL)),
    CONSTRAINT "payment_void_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "commerce"."payment" ("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_void_one_live_per_payment" ON "commerce"."payment_void" ("payment_id") WHERE "status" <> 'failed';
CREATE INDEX IF NOT EXISTS "payment_void_payment_id_idx" ON "commerce"."payment_void" ("payment_id");

CREATE TABLE IF NOT EXISTS "commerce"."order_transaction" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "amount" numeric NOT NULL,
    "currency_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "capture_id" "uuid",
    "refund_id" "uuid",
    "external_id" "text",
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "order_transaction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_transaction_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce"."order" ("id") ON DELETE CASCADE,
    CONSTRAINT "order_transaction_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id"),
    CONSTRAINT "order_transaction_capture_id_fkey" FOREIGN KEY ("capture_id") REFERENCES "commerce"."payment_capture" ("id") ON DELETE CASCADE,
    CONSTRAINT "order_transaction_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "commerce"."payment_refund" ("id") ON DELETE CASCADE,
    CONSTRAINT "order_transaction_kind_check" CHECK ("kind" IN ('capture', 'refund', 'settlement', 'channel_fee', 'channel_refund')),
    -- What each kind points at: our own capture / refund row, or the marketplace's id for that event.
    CONSTRAINT "order_transaction_reference_check" CHECK (CASE "kind"
        WHEN 'capture' THEN "capture_id" IS NOT NULL AND "refund_id" IS NULL AND "external_id" IS NULL
        WHEN 'refund' THEN "refund_id" IS NOT NULL AND "capture_id" IS NULL AND "external_id" IS NULL
        ELSE "external_id" IS NOT NULL AND "capture_id" IS NULL AND "refund_id" IS NULL
    END),
    CONSTRAINT "order_transaction_sign_check" CHECK (CASE WHEN "kind" IN ('capture', 'settlement') THEN "amount" > 0 ELSE "amount" < 0 END),
    -- Recording an event again is a no-op: one row per capture / refund; a marketplace's event id is only unique
    -- within its own order and kind (one settlement batch covers many orders).
    CONSTRAINT "order_transaction_capture_id_key" UNIQUE ("capture_id"),
    CONSTRAINT "order_transaction_refund_id_key" UNIQUE ("refund_id"),
    CONSTRAINT "order_transaction_external_key" UNIQUE ("order_id", "kind", "external_id")
);

COMMENT ON TABLE "commerce"."order_transaction" IS 'The money ledger: + per succeeded capture, - per succeeded refund (capture_id / refund_id = that row); imported orders: + settlement, - channel_fee, - channel_refund (external_id = the marketplace''s id). Append-only.';

CREATE INDEX IF NOT EXISTS "order_transaction_order_id_idx" ON "commerce"."order_transaction" ("order_id");

-- Imported (marketplace) orders: the marketplace collects from the buyer and pays out the rest later.
--   settlement      + what the marketplace charged the buyer for the order
--   channel_fee     - what it kept (referral / FBA / ... fees; one row per fee, note says which)
--   channel_refund  - what it refunded the buyer

-- Orders placed before payments existed (P3a/P3b): give each its payment from the authorized session.
-- Idempotent; a no-op once every order has one.
INSERT INTO "commerce"."payment" (order_id, collection_id, session_id, provider_id, amount, currency_id, data)
SELECT pc.order_id, s.collection_id, s.id, s.provider_id, s.amount, s.currency_id, s.data
FROM "commerce"."payment_collection" pc
JOIN "commerce"."payment_session" s ON s.collection_id = pc.id AND s.status = 'authorized'
WHERE pc.order_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "commerce"."payment" p WHERE p.order_id = pc.order_id);

-- Provider webhooks find the payment by the provider's id (Stripe: the PaymentIntent).
CREATE INDEX IF NOT EXISTS "payment_reference_idx" ON "commerce"."payment" (("data" ->> 'reference'));
