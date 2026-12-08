--
-- commerce: sales channels -- sales_channel, sales_channel_location.
--
-- Where an order was sold. commerce is the order system of record for every channel: the storefront's own
-- orders and those imported from marketplaces (Amazon, TikTok Shop, ...) all live in commerce.order, each
-- pointing at its channel. The storefront is the one row of kind 'storefront'; a marketplace account has one
-- row per marketplace it sells in (Amazon US, Amazon CA, ...), each with its own currency and region.
-- Where a storefront visitor came from (Facebook, Google, ...) is not a channel: see order.attribution.
--

DO $$ BEGIN
  CREATE TYPE "commerce"."sales_channel_kind" AS ENUM ('storefront', 'amazon', 'tiktok_shop', 'other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."sales_channel_party" AS ENUM ('merchant', 'channel');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "commerce"."sales_channel" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "kind" "commerce"."sales_channel_kind" NOT NULL,
    "name" "text" NOT NULL,
    "region_id" "uuid",
    "currency_id" "uuid",
    "config" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "payment_collected_by" "commerce"."sales_channel_party" DEFAULT 'channel' NOT NULL,
    "order_managed_by" "commerce"."sales_channel_party" DEFAULT 'channel' NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "sales_channel_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sales_channel_config_is_object" CHECK (jsonb_typeof("config") = 'object'),
    CONSTRAINT "sales_channel_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "commerce"."region" ("id"),
    CONSTRAINT "sales_channel_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

-- The storefront is ours: we collect its money and manage its orders. Any other channel says so itself; a new one
-- defaults to channel / channel, so one nobody configured is never taken for money we collect.
DO $$ BEGIN
  ALTER TABLE "commerce"."sales_channel" ADD CONSTRAINT "sales_channel_storefront_is_merchant" CHECK (
    "kind" <> 'storefront' OR ("payment_collected_by" = 'merchant' AND "order_managed_by" = 'merchant')
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

COMMENT ON COLUMN "commerce"."sales_channel"."payment_collected_by" IS 'merchant: its orders are paid through our payment, captures and refunds. channel: the channel collects, its money reaches the ledger as settlements.';
COMMENT ON COLUMN "commerce"."sales_channel"."order_managed_by" IS 'merchant: its orders are canceled, refunded and returned here. channel: on the channel, which reports them here -- an order it took already happened, so it never fails for stock.';
COMMENT ON COLUMN "commerce"."sales_channel"."region_id" IS 'Marketplace channels: the region its imported orders belong to. The storefront''s orders take theirs from the cart.';
COMMENT ON COLUMN "commerce"."sales_channel"."currency_id" IS 'Marketplace channels: the only currency its imported orders may be in.';
COMMENT ON COLUMN "commerce"."sales_channel"."config" IS '{marketplaceId?, pricesIncludeTax?, buyerOrderUrl?, sellerOrderUrl?}: marketplaceId is the marketplace''s own id (Amazon US ATVPDKIKX0DER); pricesIncludeTax says its prices already hold the tax (Amazon EU, JP: VAT / consumption tax), default false. The URLs are link templates with {externalId}. buyerOrderUrl is where the shopper manages the order (e.g. https://www.amazon.com/gp/your-account/order-details?orderID={externalId}); sellerOrderUrl is staff''s view (e.g. https://sellercentral.amazon.com/orders-v3/order/{externalId}), never shown to shoppers.';

-- What the channel promises the buyer and what it tolerates (TASK-83: the Channel health and Fulfillment desk boards).
-- handling_days and the cut-off decide an order's ship_by when the channel sends none (order_ship_by). The limits are the
-- channel's own (Amazon: late ship 4%, valid tracking 95%, seller cancel 2.5%), as fractions; null = no limit (the
-- storefront). Rows, so a new channel needs no panel change and "over its limit" is data.
ALTER TABLE "commerce"."sales_channel" ADD COLUMN IF NOT EXISTS "handling_days" integer DEFAULT 1 NOT NULL;
ALTER TABLE "commerce"."sales_channel" ADD COLUMN IF NOT EXISTS "order_cutoff_time" time without time zone;
ALTER TABLE "commerce"."sales_channel" ADD COLUMN IF NOT EXISTS "timezone" "text";
ALTER TABLE "commerce"."sales_channel" ADD COLUMN IF NOT EXISTS "late_ship_limit" numeric;
ALTER TABLE "commerce"."sales_channel" ADD COLUMN IF NOT EXISTS "valid_tracking_min" numeric;
ALTER TABLE "commerce"."sales_channel" ADD COLUMN IF NOT EXISTS "seller_cancel_limit" numeric;

COMMENT ON COLUMN "commerce"."sales_channel"."handling_days" IS 'Working days (Monday to Friday) the channel gives us to ship an order, counted from the day it was placed -- or the next working day when placed after order_cutoff_time. 0 = ship the same day.';
COMMENT ON COLUMN "commerce"."sales_channel"."order_cutoff_time" IS 'Orders placed after it (in timezone) count from the next working day. Null = no cut-off.';
COMMENT ON COLUMN "commerce"."sales_channel"."timezone" IS 'The zone its cut-off and working days are in (e.g. America/Los_Angeles). Null = UTC.';
COMMENT ON COLUMN "commerce"."sales_channel"."late_ship_limit" IS 'The most of its orders that may ship after their ship_by, a fraction (0.04 = 4%). Null = no limit.';
COMMENT ON COLUMN "commerce"."sales_channel"."valid_tracking_min" IS 'The least of its shipments that must carry a tracking number, a fraction (0.95 = 95%). Null = no minimum.';
COMMENT ON COLUMN "commerce"."sales_channel"."seller_cancel_limit" IS 'The most of its orders we may cancel ourselves, a fraction (0.025 = 2.5%). Null = no limit.';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_channel_handling_days_range' AND conrelid = '"commerce"."sales_channel"'::regclass) THEN
    ALTER TABLE "commerce"."sales_channel" ADD CONSTRAINT "sales_channel_handling_days_range" CHECK ("handling_days" BETWEEN 0 AND 10);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_channel_limits_are_fractions' AND conrelid = '"commerce"."sales_channel"'::regclass) THEN
    ALTER TABLE "commerce"."sales_channel" ADD CONSTRAINT "sales_channel_limits_are_fractions" CHECK (
      coalesce("late_ship_limit", 0) BETWEEN 0 AND 1 AND coalesce("valid_tracking_min", 0) BETWEEN 0 AND 1 AND coalesce("seller_cancel_limit", 0) BETWEEN 0 AND 1
    );
  END IF;
END $$;
COMMENT ON CONSTRAINT "sales_channel_handling_days_range" ON "commerce"."sales_channel" IS 'handling days must be 0 to 10';
COMMENT ON CONSTRAINT "sales_channel_limits_are_fractions" ON "commerce"."sales_channel" IS 'a limit is a fraction between 0 and 1 (0.04 = 4%)';

-- A marketplace channel's account there (A4, TASK-93.5): the org's connection its orders are read through and its
-- shipments confirmed on -- one seller account can serve several marketplaces (Amazon US, CA, MX: one connection, three
-- channels). By physical_id, what scripts name a connection by (api.connections.<physical_id>), as dockview_query does.
ALTER TABLE "commerce"."sales_channel" ADD COLUMN IF NOT EXISTS "connection_physical_id" "text";
ALTER TABLE "commerce"."sales_channel" ADD COLUMN IF NOT EXISTS "orders_pulled_until" timestamp with time zone;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_channel_connection_fkey' AND conrelid = '"commerce"."sales_channel"'::regclass) THEN
    ALTER TABLE "commerce"."sales_channel" ADD CONSTRAINT "sales_channel_connection_fkey" FOREIGN KEY ("connection_physical_id") REFERENCES "public"."meta_connection" ("physical_id");
  END IF;
END $$;

COMMENT ON COLUMN "commerce"."sales_channel"."connection_physical_id" IS 'Marketplace channels: the org''s connection to the marketplace account (an amazon_sp_api connection for kind amazon). Null = its orders come in by hand or by API only.';
COMMENT ON COLUMN "commerce"."sales_channel"."orders_pulled_until" IS 'Amazon: the scheduled pull (managed meta-actions/amazon-orders-pull) has looked at every order updated before this; it moves only once a pull went through all of it. Null = the next pull starts a day back.';

DROP TRIGGER IF EXISTS "sales_channel_set_updated_at" ON "commerce"."sales_channel";
CREATE TRIGGER "sales_channel_set_updated_at" BEFORE UPDATE ON "commerce"."sales_channel"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- One storefront per org database (1 org = 1 brand).
CREATE UNIQUE INDEX IF NOT EXISTS "sales_channel_name_key" ON "commerce"."sales_channel" ("name");
CREATE UNIQUE INDEX IF NOT EXISTS "sales_channel_one_storefront" ON "commerce"."sales_channel" ("kind") WHERE "kind" = 'storefront';

-- Its id is fixed (md5 of "commerce.sales_channel:storefront"), the same in every org, so data rows can point at it.
INSERT INTO "commerce"."sales_channel" ("id", "kind", "name", "payment_collected_by", "order_managed_by")
VALUES (md5('commerce.sales_channel:storefront')::uuid, 'storefront', 'Online store', 'merchant', 'merchant')
ON CONFLICT ("kind") WHERE "kind" = 'storefront' DO NOTHING;

-- The stock locations a channel sells from: what its available quantity is computed from and where its orders
-- may ship from (OMS O2 / O4).
CREATE TABLE IF NOT EXISTS "commerce"."sales_channel_location" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "sales_channel_id" "uuid" NOT NULL,
    "location_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "sales_channel_location_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sales_channel_location_key" UNIQUE ("sales_channel_id", "location_id"),
    CONSTRAINT "sales_channel_location_sales_channel_id_fkey" FOREIGN KEY ("sales_channel_id") REFERENCES "commerce"."sales_channel" ("id") ON DELETE CASCADE,
    CONSTRAINT "sales_channel_location_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "commerce"."stock_location" ("id")
);

CREATE INDEX IF NOT EXISTS "sales_channel_location_location_id_idx" ON "commerce"."sales_channel_location" ("location_id");
