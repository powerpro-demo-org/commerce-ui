--
-- commerce: inventory -- stock_location, inventory_item, product_variant_inventory_item, inventory_level.
-- Reservations (what orders hold) live in 54-reservation.sql, after the order tables they point at.
--

-- v1 has one location in practice; the tables keep location so a second warehouse needs no migration.
CREATE TABLE IF NOT EXISTS "commerce"."stock_location" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "name" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "stock_location_pkey" PRIMARY KEY ("id")
);

-- The warehouse's carrier hand-over (TASK-83, the Fulfillment desk): today's batch = released, not shipped, ship_by before
-- the next cut-off -- read in the warehouse's zone, not the viewer's. Null = no cut-off.
ALTER TABLE "commerce"."stock_location" ADD COLUMN IF NOT EXISTS "cutoff_time" time without time zone;
ALTER TABLE "commerce"."stock_location" ADD COLUMN IF NOT EXISTS "timezone" "text";
COMMENT ON COLUMN "commerce"."stock_location"."timezone" IS 'The zone its cut-off is in (e.g. America/New_York). Null = UTC.';

CREATE UNIQUE INDEX IF NOT EXISTS "stock_location_name_key" ON "commerce"."stock_location" ("name") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "stock_location_set_updated_at" ON "commerce"."stock_location";
CREATE TRIGGER "stock_location_set_updated_at" BEFORE UPDATE ON "commerce"."stock_location"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- A stockable thing. Usually one per variant; a bundle variant links several.
CREATE TABLE IF NOT EXISTS "commerce"."inventory_item" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "sku" "text",
    "title" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "inventory_item_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "inventory_item_sku_key" ON "commerce"."inventory_item" ("sku") WHERE "deleted_at" IS NULL AND "sku" IS NOT NULL;

DROP TRIGGER IF EXISTS "inventory_item_set_updated_at" ON "commerce"."inventory_item";
CREATE TRIGGER "inventory_item_set_updated_at" BEFORE UPDATE ON "commerce"."inventory_item"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- Selling one unit of the variant consumes required_quantity of the item. A variant with
-- manage_inventory = true and no link here is not stocked anywhere: it can't be sold.
CREATE TABLE IF NOT EXISTS "commerce"."product_variant_inventory_item" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "inventory_item_id" "uuid" NOT NULL,
    "required_quantity" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_variant_inventory_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_variant_inventory_item_key" UNIQUE ("variant_id", "inventory_item_id"),
    CONSTRAINT "product_variant_inventory_item_required_quantity_positive" CHECK ("required_quantity" > 0),
    CONSTRAINT "product_variant_inventory_item_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "commerce"."product_variant" ("id") ON DELETE CASCADE,
    CONSTRAINT "product_variant_inventory_item_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "commerce"."inventory_item" ("id")
);

CREATE INDEX IF NOT EXISTS "product_variant_inventory_item_inventory_item_id_idx" ON "commerce"."product_variant_inventory_item" ("inventory_item_id");

-- On-hand stock per item and location. What orders hold is NOT stored here: available is computed
-- from the reservation rows (v_inventory_level), so there is no counter to drift.
CREATE TABLE IF NOT EXISTS "commerce"."inventory_level" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "inventory_item_id" "uuid" NOT NULL,
    "location_id" "uuid" NOT NULL,
    "stocked_quantity" integer DEFAULT 0 NOT NULL,
    "incoming_quantity" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "inventory_level_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "inventory_level_item_location_key" UNIQUE ("inventory_item_id", "location_id"),
    CONSTRAINT "inventory_level_stocked_non_negative" CHECK ("stocked_quantity" >= 0),
    CONSTRAINT "inventory_level_incoming_non_negative" CHECK ("incoming_quantity" >= 0),
    CONSTRAINT "inventory_level_inventory_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "commerce"."inventory_item" ("id"),
    CONSTRAINT "inventory_level_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "commerce"."stock_location" ("id")
);

-- When to reorder (TASK-83, the Catalog & stock board). reorder_point: set per item and location; null = go by days of
-- cover. avg_daily_sales: units shipped from here for orders of the last 28 days / 28, refreshed nightly
-- (inventory_level_refresh_sales: a sliding window isn't incremental; sales move slowly, a day old is fine). What they
-- mean against the stock -- days of cover, below the reorder point -- is read in v_inventory_level, with what is held.
ALTER TABLE "commerce"."inventory_level" ADD COLUMN IF NOT EXISTS "reorder_point" integer;
ALTER TABLE "commerce"."inventory_level" ADD COLUMN IF NOT EXISTS "avg_daily_sales" numeric DEFAULT 0 NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_level_reorder_point_non_negative' AND conrelid = '"commerce"."inventory_level"'::regclass) THEN
    ALTER TABLE "commerce"."inventory_level" ADD CONSTRAINT "inventory_level_reorder_point_non_negative" CHECK ("reorder_point" >= 0);
  END IF;
END $$;
COMMENT ON CONSTRAINT "inventory_level_reorder_point_non_negative" ON "commerce"."inventory_level" IS 'reorder point can''t be negative';

CREATE INDEX IF NOT EXISTS "inventory_level_location_id_idx" ON "commerce"."inventory_level" ("location_id");

DROP TRIGGER IF EXISTS "inventory_level_set_updated_at" ON "commerce"."inventory_level";
CREATE TRIGGER "inventory_level_set_updated_at" BEFORE UPDATE ON "commerce"."inventory_level"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();
