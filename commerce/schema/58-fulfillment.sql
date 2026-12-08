--
-- commerce: fulfillment -- fulfillment_provider, location_priority, fulfillment, fulfillment_item.
--
-- An order ships as one fulfillment per stock location it draws from; whoever runs that location (its
-- fulfillment provider: staff by hand, a 3PL like Goodcang, Amazon MCF) is handed the fulfillment and reports back.
-- "Shipped" is what the provider reports: only then is the stock taken off the shelf (stocked_quantity) and the
-- reservations deleted, in one transaction (89-fulfillment). Which location an order ships from is chosen when it
-- is placed (89-fulfillment/allocate, ranked by location_priority); moving it later is a reroute.
-- Plan: backlog/docs/plans/2026-10-24-oms-o2-fulfillment-plan.zh.md
--

-- Who ships a location's orders. code = which implementation commerce.fulfillment_submit (managed/meta-actions) hands
-- it to; code 'manual' (the only one today) = staff mark fulfillments shipped by hand (the Fulfillments view).
CREATE TABLE IF NOT EXISTS "commerce"."fulfillment_provider" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "fulfillment_provider_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fulfillment_provider_code_key" UNIQUE ("code")
);

INSERT INTO "commerce"."fulfillment_provider" ("code", "name")
VALUES ('manual', 'Shipped by staff')
ON CONFLICT ("code") DO NOTHING;

-- A new location is shipped by staff until it is given another provider.
CREATE OR REPLACE FUNCTION "commerce"."manual_fulfillment_provider_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE
    AS $$ SELECT id FROM commerce.fulfillment_provider WHERE code = 'manual' $$;

ALTER TABLE "commerce"."stock_location" ADD COLUMN IF NOT EXISTS "fulfillment_provider_id" "uuid" DEFAULT "commerce"."manual_fulfillment_provider_id"() NOT NULL REFERENCES "commerce"."fulfillment_provider" ("id");

-- Where a channel's orders ship from first: lowest rank first, a row for the order's region before a row for all
-- regions (region_id NULL), locations without a row last. Only the channel's sales_channel_location count.
CREATE TABLE IF NOT EXISTS "commerce"."location_priority" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "sales_channel_id" "uuid" NOT NULL,
    "region_id" "uuid",
    "location_id" "uuid" NOT NULL,
    "rank" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "location_priority_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "location_priority_sales_channel_id_fkey" FOREIGN KEY ("sales_channel_id") REFERENCES "commerce"."sales_channel" ("id") ON DELETE CASCADE,
    CONSTRAINT "location_priority_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "commerce"."region" ("id") ON DELETE CASCADE,
    CONSTRAINT "location_priority_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "commerce"."stock_location" ("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "location_priority_key" ON "commerce"."location_priority" ("sales_channel_id", "region_id", "location_id") NULLS NOT DISTINCT;

DO $$ BEGIN
  CREATE TYPE "commerce"."fulfillment_status" AS ENUM ('requested', 'submitted', 'shipped', 'delivered', 'canceled', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- requested -> submitted | canceled;  submitted -> shipped | failed | canceled;  shipped -> delivered;
-- failed -> canceled (rerouted). Enforced by the 89-fulfillment functions, the only writers.
CREATE TABLE IF NOT EXISTS "commerce"."fulfillment" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "location_id" "uuid" NOT NULL,
    "provider_id" "uuid" NOT NULL,
    "status" "commerce"."fulfillment_status" DEFAULT 'requested' NOT NULL,
    "external_id" "text",
    "carrier" "text",
    "tracking_number" "text",
    "tracking_url" "text",
    "failure_reason" "text",
    "rerouted_to_id" "uuid",
    "data" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "submitted_at" timestamp with time zone,
    "shipped_at" timestamp with time zone,
    "delivered_at" timestamp with time zone,
    "canceled_at" timestamp with time zone,
    "failed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    -- Whether its order was released (handed to the providers): a formula (managed/formulas/fulfillment.json) reading
    -- order.fulfillment_released_at, the one place the release is written. A new fulfillment of a released order (a
    -- reroute) is released when it is inserted; the order's release reaches the ones it has through the recompute
    -- queue. The row fact 'fulfillment.released' (its fulfillment process starts on it) is this becoming true.
    "released" boolean DEFAULT false NOT NULL,
    -- Who manages its order (a formula over order.order_managed_by): after it shipped, the Fulfillment Process mails
    -- the shopper (merchant) or tells the channel.
    "order_managed_by" "commerce"."sales_channel_party",
    CONSTRAINT "fulfillment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fulfillment_provider_external_id_key" UNIQUE ("provider_id", "external_id"),
    CONSTRAINT "fulfillment_data_is_object" CHECK (jsonb_typeof("data") = 'object'),
    CONSTRAINT "fulfillment_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "commerce"."order" ("id") ON DELETE CASCADE,
    CONSTRAINT "fulfillment_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "commerce"."stock_location" ("id"),
    CONSTRAINT "fulfillment_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "commerce"."fulfillment_provider" ("id"),
    CONSTRAINT "fulfillment_rerouted_to_id_fkey" FOREIGN KEY ("rerouted_to_id") REFERENCES "commerce"."fulfillment" ("id")
);

CREATE INDEX IF NOT EXISTS "fulfillment_order_id_idx" ON "commerce"."fulfillment" ("order_id");
CREATE INDEX IF NOT EXISTS "fulfillment_status_location_idx" ON "commerce"."fulfillment" ("status", "location_id");

COMMENT ON COLUMN "commerce"."fulfillment"."provider_id" IS 'Copied from the location when created: a location changing provider does not move fulfillments already under way.';
COMMENT ON COLUMN "commerce"."fulfillment"."external_id" IS 'The provider''s id for it (Goodcang order code, MCF seller fulfillment order id). The manual provider: none.';
COMMENT ON COLUMN "commerce"."fulfillment"."rerouted_to_id" IS 'Rerouted: the fulfillment that ships these lines from another location instead (this one is canceled).';

DROP TRIGGER IF EXISTS "fulfillment_set_updated_at" ON "commerce"."fulfillment";
CREATE TRIGGER "fulfillment_set_updated_at" BEFORE UPDATE ON "commerce"."fulfillment"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- A whole order line ships from one location (a bundle's items are never split between parcels).
CREATE TABLE IF NOT EXISTS "commerce"."fulfillment_item" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "fulfillment_id" "uuid" NOT NULL,
    "order_line_item_id" "uuid" NOT NULL,
    "quantity" integer NOT NULL,
    CONSTRAINT "fulfillment_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fulfillment_item_line_key" UNIQUE ("fulfillment_id", "order_line_item_id"),
    CONSTRAINT "fulfillment_item_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "fulfillment_item_fulfillment_id_fkey" FOREIGN KEY ("fulfillment_id") REFERENCES "commerce"."fulfillment" ("id") ON DELETE CASCADE,
    CONSTRAINT "fulfillment_item_order_line_item_id_fkey" FOREIGN KEY ("order_line_item_id") REFERENCES "commerce"."order_line_item" ("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "fulfillment_item_order_line_item_id_idx" ON "commerce"."fulfillment_item" ("order_line_item_id");

-- Every reservation is held for the fulfillment item that will ship it: shipping deletes exactly these.
-- Whether it carries a tracking number: a formula (managed/formulas/fulfillment.json), what Cube's channel_health reads.
ALTER TABLE "commerce"."fulfillment" ADD COLUMN IF NOT EXISTS "has_tracking" boolean DEFAULT false NOT NULL;

ALTER TABLE "commerce"."reservation" ADD COLUMN IF NOT EXISTS "fulfillment_item_id" "uuid" NOT NULL REFERENCES "commerce"."fulfillment_item" ("id") ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS "reservation_fulfillment_item_id_idx" ON "commerce"."reservation" ("fulfillment_item_id");

-- When the order process handed the order's fulfillments to their providers (written by its script, set once: its
-- editable rule in managed/state-machines/order.json; each fulfillment's released reads it):
-- after the post-capture window for storefront orders, right away for imported ones. Until then the shopper may
-- still cancel.
ALTER TABLE "commerce"."order" ADD COLUMN IF NOT EXISTS "fulfillment_released_at" timestamp with time zone;

-- Whether anything of the order is left to ship -- derived, not a state (A3c Q1, backlog/docs/plans/2026-11-03-a3c-typed-
-- results-plan.zh.md): a formula (managed/formulas/order.json) over its fulfillments, computed in the transaction that
-- writes one (they are its details) and still on a placed, frozen order (it reads other documents: live). NULL where
-- shipping isn't ours to follow: a draft, a canceled order, one the marketplace fulfills. The row fact
-- order.fulfilled is it becoming fulfilled.
DO $$ BEGIN
  CREATE TYPE "commerce"."order_fulfillment_status" AS ENUM ('unfulfilled', 'fulfilled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TABLE "commerce"."order" ADD COLUMN IF NOT EXISTS "fulfillment_status" "commerce"."order_fulfillment_status";
-- Orders still to ship, by their ship-by (Channel health's at risk, the Fulfillment desk).
CREATE INDEX IF NOT EXISTS "order_ship_by_idx" ON "commerce"."order" ("ship_by") WHERE "fulfillment_status" = 'unfulfilled';

-- fulfillment's input rules: CHECKs, whose comment is what a violation tells the writer (23514 -> 400, meta_constraint.description).
-- Rules only check: trimming and the like are the writer's (backlog/docs/plans/2026-11-01-a2-platform-rules-plan.zh.md Q11).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fulfillment_carrier_length' AND conrelid = '"commerce"."fulfillment"'::regclass) THEN
    ALTER TABLE "commerce"."fulfillment" ADD CONSTRAINT "fulfillment_carrier_length" CHECK (char_length("carrier") <= 100);
  END IF;
END $$;
COMMENT ON CONSTRAINT "fulfillment_carrier_length" ON "commerce"."fulfillment" IS 'carrier is too long (at most 100 characters)';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fulfillment_tracking_number_length' AND conrelid = '"commerce"."fulfillment"'::regclass) THEN
    ALTER TABLE "commerce"."fulfillment" ADD CONSTRAINT "fulfillment_tracking_number_length" CHECK (char_length("tracking_number") <= 200);
  END IF;
END $$;
COMMENT ON CONSTRAINT "fulfillment_tracking_number_length" ON "commerce"."fulfillment" IS 'tracking_number is too long (at most 200 characters)';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fulfillment_tracking_url_length' AND conrelid = '"commerce"."fulfillment"'::regclass) THEN
    ALTER TABLE "commerce"."fulfillment" ADD CONSTRAINT "fulfillment_tracking_url_length" CHECK (char_length("tracking_url") <= 2000);
  END IF;
END $$;
COMMENT ON CONSTRAINT "fulfillment_tracking_url_length" ON "commerce"."fulfillment" IS 'tracking_url is too long (at most 2000 characters)';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fulfillment_tracking_url_http' AND conrelid = '"commerce"."fulfillment"'::regclass) THEN
    ALTER TABLE "commerce"."fulfillment" ADD CONSTRAINT "fulfillment_tracking_url_http" CHECK ("tracking_url" ~ '^https?://');
  END IF;
END $$;
COMMENT ON CONSTRAINT "fulfillment_tracking_url_http" ON "commerce"."fulfillment" IS 'tracking_url must be an http(s) link';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fulfillment_failure_reason_length' AND conrelid = '"commerce"."fulfillment"'::regclass) THEN
    ALTER TABLE "commerce"."fulfillment" ADD CONSTRAINT "fulfillment_failure_reason_length" CHECK (char_length("failure_reason") <= 500);
  END IF;
END $$;
COMMENT ON CONSTRAINT "fulfillment_failure_reason_length" ON "commerce"."fulfillment" IS 'failure_reason is too long (at most 500 characters)';
