--
-- commerce: tax -- tax_region, tax_rate, tax_rate_rule.
--
-- Read by commerce/lib `resolveTaxLines` (tax.ts), which holds the resolution
-- rules (province > country; product/shipping-option rule > product-type rule >
-- default; combinable rates add the parent region's best rate). The tables only
-- store the inputs; nothing here decides which rate wins.
--
-- tax_region is independent of commerce.region on purpose: region is a pricing
-- market (one currency), tax_region is a jurisdiction. They usually line up by
-- country but need not (one EU pricing region, 27 tax regions).
--

CREATE TABLE IF NOT EXISTS "commerce"."tax_region" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "country_code" "text" NOT NULL,
    "province_code" "text",
    "parent_id" "uuid",
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "tax_region_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tax_region_country_code_format" CHECK ("country_code" ~ '^[a-z]{2}$'),
    CONSTRAINT "tax_region_province_code_format" CHECK ("province_code" IS NULL OR "province_code" ~ '^[a-z0-9-]+$'),
    -- Two levels only: a country region has no parent, a province region's parent is its country region.
    CONSTRAINT "tax_region_level" CHECK (("province_code" IS NULL) = ("parent_id" IS NULL)),
    CONSTRAINT "tax_region_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "commerce"."tax_region" ("id")
);

COMMENT ON COLUMN "commerce"."tax_region"."country_code" IS 'ISO 3166-1 alpha-2, lowercase.';
COMMENT ON COLUMN "commerce"."tax_region"."province_code" IS 'ISO 3166-2 subdivision without the country prefix, lowercase (e.g. "ca" for US-CA). NULL for the country-level region.';

CREATE UNIQUE INDEX IF NOT EXISTS "tax_region_country_key" ON "commerce"."tax_region" ("country_code")
    WHERE "province_code" IS NULL AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "tax_region_province_key" ON "commerce"."tax_region" ("country_code", "province_code")
    WHERE "province_code" IS NOT NULL AND "deleted_at" IS NULL;
CREATE INDEX IF NOT EXISTS "tax_region_parent_id_idx" ON "commerce"."tax_region" ("parent_id") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "tax_region_set_updated_at" ON "commerce"."tax_region";
CREATE TRIGGER "tax_region_set_updated_at" BEFORE UPDATE ON "commerce"."tax_region"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."tax_rate" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "tax_region_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "rate" numeric NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "is_combinable" boolean DEFAULT false NOT NULL,
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "tax_rate_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tax_rate_rate_range" CHECK ("rate" >= 0 AND "rate" <= 100),
    CONSTRAINT "tax_rate_tax_region_id_fkey" FOREIGN KEY ("tax_region_id") REFERENCES "commerce"."tax_region" ("id")
);

COMMENT ON COLUMN "commerce"."tax_rate"."rate" IS 'Percentage: 8.25 means 8.25%.';
COMMENT ON COLUMN "commerce"."tax_rate"."is_default" IS 'Applies to everything in the region that no rule-carrying rate matches. At most one live default per region.';
COMMENT ON COLUMN "commerce"."tax_rate"."is_combinable" IS 'When this rate wins at province level, the country region''s best rate is added on top (e.g. state + federal). Rates add, never compound.';

CREATE UNIQUE INDEX IF NOT EXISTS "tax_rate_default_key" ON "commerce"."tax_rate" ("tax_region_id")
    WHERE "is_default" AND "deleted_at" IS NULL;
CREATE INDEX IF NOT EXISTS "tax_rate_tax_region_id_idx" ON "commerce"."tax_rate" ("tax_region_id") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "tax_rate_set_updated_at" ON "commerce"."tax_rate";
CREATE TRIGGER "tax_rate_set_updated_at" BEFORE UPDATE ON "commerce"."tax_rate"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- Rules are children of a rate: no soft delete, removed with it. A rule targets exactly one product, product
-- type or shipping option (one FK column each); shipping_option's FK is added in 45-shipping (it comes later).
CREATE TABLE IF NOT EXISTS "commerce"."tax_rate_rule" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "tax_rate_id" "uuid" NOT NULL,
    "product_id" "uuid",
    "product_type_id" "uuid",
    "shipping_option_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tax_rate_rule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tax_rate_rule_one_target" CHECK (num_nonnulls("product_id", "product_type_id", "shipping_option_id") = 1),
    CONSTRAINT "tax_rate_rule_tax_rate_id_fkey" FOREIGN KEY ("tax_rate_id") REFERENCES "commerce"."tax_rate" ("id") ON DELETE CASCADE,
    CONSTRAINT "tax_rate_rule_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "commerce"."product" ("id") ON DELETE CASCADE,
    CONSTRAINT "tax_rate_rule_product_type_id_fkey" FOREIGN KEY ("product_type_id") REFERENCES "commerce"."product_type" ("id") ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "tax_rate_rule_product_key" ON "commerce"."tax_rate_rule" ("tax_rate_id", "product_id") WHERE "product_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "tax_rate_rule_product_type_key" ON "commerce"."tax_rate_rule" ("tax_rate_id", "product_type_id") WHERE "product_type_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "tax_rate_rule_shipping_option_key" ON "commerce"."tax_rate_rule" ("tax_rate_id", "shipping_option_id") WHERE "shipping_option_id" IS NOT NULL;
