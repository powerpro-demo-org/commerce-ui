--
-- commerce: shipping -- shipping_option.
--

-- Flat-rate v1: one amount in the region's currency. Calculated rates / providers
-- / shipping profiles come later. Free-shipping thresholds are promotions
-- (target shipping_methods + an order_total eligibility rule), not options.
CREATE TABLE IF NOT EXISTS "commerce"."shipping_option" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "region_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "amount" numeric NOT NULL,
    "rank" integer DEFAULT 0 NOT NULL,
    "data" "jsonb",
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "shipping_option_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shipping_option_amount_non_negative" CHECK ("amount" >= 0),
    CONSTRAINT "shipping_option_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "commerce"."region" ("id")
);

COMMENT ON COLUMN "commerce"."shipping_option"."amount" IS 'In the region''s currency, major unit. Tax-inclusive iff the region is.';

CREATE INDEX IF NOT EXISTS "shipping_option_region_id_idx" ON "commerce"."shipping_option" ("region_id", "rank") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "shipping_option_region_name_key" ON "commerce"."shipping_option" ("region_id", "name") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "shipping_option_set_updated_at" ON "commerce"."shipping_option";
CREATE TRIGGER "shipping_option_set_updated_at" BEFORE UPDATE ON "commerce"."shipping_option"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- tax_rate_rule (30-tax) predates this table, so its shipping-option FK is added here.
DO $$ BEGIN
  ALTER TABLE "commerce"."tax_rate_rule" ADD CONSTRAINT "tax_rate_rule_shipping_option_id_fkey"
    FOREIGN KEY ("shipping_option_id") REFERENCES "commerce"."shipping_option" ("id") ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
