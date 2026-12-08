--
-- commerce: refund_request -- a decision to give money back on an order: staff's (the Refund button; the BPMN Refund
-- Process, started by the row fact 'refund.requested', approves and carries it out) or a process's own (the order process
-- refunding an order canceled in its window: born approved, no fact). Every refund carries out one. Its status is the
-- human lifecycle only: requested -> approved / rejected, or canceled. Whether the money moved is the linked
-- payment_refund (pending while the provider works on it, succeeded once done -- a webhook may finish it after a crash,
-- and a retry then finds it done); a definitive refusal by the provider leaves a failed refund and the request
-- approved, to retry (a new refund) or cancel. Its latest refund: the computed relationship _refund. Functions: 87-payment/refund-request. Plan: backlog/docs/plans/2026-10-26-oms-o6a-orders-page-plan.zh.md
--

DO $$ BEGIN
  CREATE TYPE "commerce"."refund_request_status" AS ENUM ('requested', 'approved', 'rejected', 'canceled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Why money goes back, a fixed choice so "refunded by reason" adds up (TASK-83); the words are in note. canceled: the order
-- process refunding an order canceled in its window (never offered to staff).
DO $$ BEGIN
  CREATE TYPE "commerce"."refund_reason" AS ENUM ('damaged', 'wrong_item', 'not_as_described', 'late', 'changed_mind', 'other', 'canceled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "commerce"."refund_request" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "amount" numeric NOT NULL,
    "reason" "commerce"."refund_reason",
    "note" "text",
    "status" "commerce"."refund_request_status" DEFAULT 'requested' NOT NULL,
    "requested_by" "uuid",
    "decided_by" "uuid",
    "decided_at" timestamp with time zone,
    "decision_note" "text",
    "idempotency_key" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "refund_request_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "refund_request_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "refund_request_idempotency_key_key" UNIQUE ("idempotency_key"),
    -- decided_at: set by the decision (approved / rejected); a canceled request may have been approved first.
    CONSTRAINT "refund_request_decided" CHECK ("status" = 'canceled' OR ("status" IN ('approved', 'rejected')) = ("decided_at" IS NOT NULL)),
    CONSTRAINT "refund_request_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce"."order" ("id") ON DELETE CASCADE,
    CONSTRAINT "refund_request_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "public"."user_profile" ("id") ON DELETE SET NULL,
    CONSTRAINT "refund_request_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "public"."user_profile" ("id") ON DELETE SET NULL
);

COMMENT ON COLUMN "commerce"."refund_request"."idempotency_key" IS 'The caller''s key (e.g. the order process: cancel:<order id>): asking again with it answers the same request.';

CREATE INDEX IF NOT EXISTS "refund_request_order_id_idx" ON "commerce"."refund_request" ("order_id");

DROP TRIGGER IF EXISTS "refund_request_set_updated_at" ON "commerce"."refund_request";
CREATE TRIGGER "refund_request_set_updated_at" BEFORE UPDATE ON "commerce"."refund_request"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- The refunds that carry a request out: at most one that isn't failed (a refused one stays failed, a retry writes the next).
ALTER TABLE "commerce"."payment_refund" ADD COLUMN IF NOT EXISTS "refund_request_id" "uuid";
DO $$ BEGIN
  ALTER TABLE "commerce"."payment_refund"
    ADD CONSTRAINT "payment_refund_refund_request_id_fkey" FOREIGN KEY ("refund_request_id") REFERENCES "commerce"."refund_request" ("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "payment_refund_one_live_per_request" ON "commerce"."payment_refund" ("refund_request_id") WHERE "status" <> 'failed';
CREATE INDEX IF NOT EXISTS "payment_refund_refund_request_id_idx" ON "commerce"."payment_refund" ("refund_request_id");

-- refund_request's input rules: CHECKs, whose comment is what a violation tells the writer (23514 -> 400, meta_constraint.description).
-- Rules only check: trimming and the like are the writer's (backlog/docs/plans/2026-11-01-a2-platform-rules-plan.zh.md Q11).
COMMENT ON CONSTRAINT "refund_request_amount_positive" ON "commerce"."refund_request" IS 'amount must be more than zero';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'refund_request_note_length' AND conrelid = '"commerce"."refund_request"'::regclass) THEN
    ALTER TABLE "commerce"."refund_request" ADD CONSTRAINT "refund_request_note_length" CHECK (char_length("note") <= 1000);
  END IF;
END $$;
COMMENT ON CONSTRAINT "refund_request_note_length" ON "commerce"."refund_request" IS 'note is too long (at most 1000 characters)';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'refund_request_decision_note_length' AND conrelid = '"commerce"."refund_request"'::regclass) THEN
    ALTER TABLE "commerce"."refund_request" ADD CONSTRAINT "refund_request_decision_note_length" CHECK (char_length("decision_note") <= 1000);
  END IF;
END $$;
COMMENT ON CONSTRAINT "refund_request_decision_note_length" ON "commerce"."refund_request" IS 'decision_note is too long (at most 1000 characters)';
