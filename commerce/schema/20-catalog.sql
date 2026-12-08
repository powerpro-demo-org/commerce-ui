--
-- commerce: catalog + pricing -- product_type, product, product_variant, price, price_rule.
--
-- A variant has NO price of its own: it has many `price` rows, one of which is
-- selected per request by commerce/lib `selectPrice` (currency + quantity +
-- rule attributes such as region_id). Amounts are stored in the currency's major
-- unit (12.34 USD), as plain `numeric`.
--

DO $$ BEGIN
  CREATE TYPE "commerce"."product_status" AS ENUM ('draft', 'published', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."price_rule_operator" AS ENUM ('eq', 'gt', 'gte', 'lt', 'lte');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- A product's tax/promotion class ("Tea", "Supplement", "Gift card"): tax_rate_rule
-- and promotion target rules can match on it instead of listing every product.
CREATE TABLE IF NOT EXISTS "commerce"."product_type" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "value" "text" NOT NULL,
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "product_type_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "product_type_value_key" ON "commerce"."product_type" ("value") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "product_type_set_updated_at" ON "commerce"."product_type";
CREATE TRIGGER "product_type_set_updated_at" BEFORE UPDATE ON "commerce"."product_type"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."product" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "title" "text" NOT NULL,
    "handle" "text" NOT NULL,
    "description" "text",
    "status" "commerce"."product_status" DEFAULT 'draft' NOT NULL,
    "thumbnail" "text",
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "type_id" "uuid" CONSTRAINT "product_type_id_fkey" REFERENCES "commerce"."product_type" ("id"),
    CONSTRAINT "product_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_handle_format" CHECK ("handle" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

COMMENT ON COLUMN "commerce"."product"."handle" IS 'URL slug, unique among live products. The storefront addresses products by handle.';

CREATE INDEX IF NOT EXISTS "product_type_id_idx" ON "commerce"."product" ("type_id") WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "product_handle_key" ON "commerce"."product" ("handle") WHERE "deleted_at" IS NULL;
CREATE INDEX IF NOT EXISTS "product_status_idx" ON "commerce"."product" ("status") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "product_set_updated_at" ON "commerce"."product";
CREATE TRIGGER "product_set_updated_at" BEFORE UPDATE ON "commerce"."product"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."product_variant" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "product_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "sku" "text",
    "barcode" "text",
    "manage_inventory" boolean DEFAULT true NOT NULL,
    "allow_backorder" boolean DEFAULT false NOT NULL,
    "variant_rank" integer DEFAULT 0 NOT NULL,
    "options" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "product_variant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_variant_options_is_object" CHECK (jsonb_typeof("options") = 'object'),
    CONSTRAINT "product_variant_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "commerce"."product" ("id")
);

COMMENT ON COLUMN "commerce"."product_variant"."options" IS 'Option choices as {"Size": "M", "Color": "Red"}. The storefront derives its option pickers from the distinct keys/values across a product''s variants; there are no separate option tables (revisit if admin editing needs them).';

CREATE UNIQUE INDEX IF NOT EXISTS "product_variant_sku_key" ON "commerce"."product_variant" ("sku") WHERE "sku" IS NOT NULL AND "deleted_at" IS NULL;
CREATE INDEX IF NOT EXISTS "product_variant_product_id_idx" ON "commerce"."product_variant" ("product_id", "variant_rank") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "product_variant_set_updated_at" ON "commerce"."product_variant";
CREATE TRIGGER "product_variant_set_updated_at" BEFORE UPDATE ON "commerce"."product_variant"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."price" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "currency_id" "uuid" NOT NULL,
    "amount" numeric NOT NULL,
    "min_quantity" integer,
    "max_quantity" integer,
    "rules_count" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "price_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "price_amount_non_negative" CHECK ("amount" >= 0),
    CONSTRAINT "price_min_quantity_positive" CHECK ("min_quantity" IS NULL OR "min_quantity" >= 1),
    CONSTRAINT "price_quantity_range" CHECK ("max_quantity" IS NULL OR "max_quantity" >= COALESCE("min_quantity", 1)),
    CONSTRAINT "price_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "commerce"."product_variant" ("id"),
    CONSTRAINT "price_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

COMMENT ON COLUMN "commerce"."price"."rules_count" IS 'Derived: number of price_rule rows, maintained by the price_rule trigger. Never write it directly. A price applies only when ALL its rules match, i.e. matched == rules_count.';

CREATE INDEX IF NOT EXISTS "price_variant_currency_idx" ON "commerce"."price" ("variant_id", "currency_id") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "price_set_updated_at" ON "commerce"."price";
CREATE TRIGGER "price_set_updated_at" BEFORE UPDATE ON "commerce"."price"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- Rules are children of a price: no soft delete, removed with it.
CREATE TABLE IF NOT EXISTS "commerce"."price_rule" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "price_id" "uuid" NOT NULL,
    "attribute" "text" NOT NULL,
    "operator" "commerce"."price_rule_operator" DEFAULT 'eq' NOT NULL,
    "value" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "price_rule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "price_rule_price_id_fkey" FOREIGN KEY ("price_id") REFERENCES "commerce"."price" ("id") ON DELETE CASCADE
);

COMMENT ON COLUMN "commerce"."price_rule"."attribute" IS 'Open-ended context key matched against the request, e.g. region_id, customer_group. No enum on purpose: new dimensions need no schema change.';

CREATE UNIQUE INDEX IF NOT EXISTS "price_rule_price_attribute_operator_key" ON "commerce"."price_rule" ("price_id", "attribute", "operator");

CREATE OR REPLACE FUNCTION "commerce"."sync_price_rules_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    UPDATE commerce.price
       SET rules_count = (SELECT count(*) FROM commerce.price_rule WHERE price_id = NEW.price_id)
     WHERE id = NEW.price_id;
  END IF;
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.price_id IS DISTINCT FROM NEW.price_id) THEN
    UPDATE commerce.price
       SET rules_count = (SELECT count(*) FROM commerce.price_rule WHERE price_id = OLD.price_id)
     WHERE id = OLD.price_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "price_rule_sync_rules_count" ON "commerce"."price_rule";
CREATE TRIGGER "price_rule_sync_rules_count" AFTER INSERT OR UPDATE OR DELETE ON "commerce"."price_rule"
    FOR EACH ROW EXECUTE FUNCTION "commerce"."sync_price_rules_count"();
