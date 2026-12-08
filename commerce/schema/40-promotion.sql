--
-- commerce: promotions -- campaign, campaign_budget, promotion,
-- promotion_application_method, promotion_rule.
--
-- Shaped for commerce/lib `computePromotionActions` (promotion.ts): one row set
-- here maps 1:1 onto a `PromotionInput`. Standard promotions only (fixed /
-- percentage on order, items or shipping); buy-get is not supported yet -- add it
-- with ALTER TYPE promotion_type ADD VALUE when promotion.ts learns it.
--
-- Usage counters (promotion.used, campaign_budget.used) are written only when an
-- order is placed, with a conditional UPDATE (... WHERE used < limit) so
-- concurrent checkouts cannot overshoot. Carts never write them.
--

DO $$ BEGIN
  CREATE TYPE "commerce"."promotion_type" AS ENUM ('standard');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."promotion_status" AS ENUM ('draft', 'active', 'inactive');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."promotion_value_type" AS ENUM ('fixed', 'percentage');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."promotion_target" AS ENUM ('order', 'items', 'shipping_methods');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."promotion_allocation" AS ENUM ('each', 'across', 'once');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."promotion_rule_operator" AS ENUM ('eq', 'ne', 'in', 'gt', 'gte', 'lt', 'lte');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."promotion_rule_scope" AS ENUM ('eligibility', 'target');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "commerce"."campaign_budget_type" AS ENUM ('usage', 'spend');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "commerce"."campaign" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "name" "text" NOT NULL,
    "identifier" "text" NOT NULL,
    "description" "text",
    "starts_at" timestamp with time zone,
    "ends_at" timestamp with time zone,
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "campaign_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "campaign_window" CHECK ("ends_at" IS NULL OR "starts_at" IS NULL OR "ends_at" > "starts_at")
);

COMMENT ON COLUMN "commerce"."campaign"."starts_at" IS 'A campaign''s promotions are candidates only inside [starts_at, ends_at). NULL = open-ended.';

CREATE UNIQUE INDEX IF NOT EXISTS "campaign_identifier_key" ON "commerce"."campaign" ("identifier") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "campaign_set_updated_at" ON "commerce"."campaign";
CREATE TRIGGER "campaign_set_updated_at" BEFORE UPDATE ON "commerce"."campaign"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- One budget per campaign. Per-customer budgets are not modelled yet.
CREATE TABLE IF NOT EXISTS "commerce"."campaign_budget" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "campaign_id" "uuid" NOT NULL,
    "type" "commerce"."campaign_budget_type" NOT NULL,
    "currency_id" "uuid",
    "limit" numeric,
    "used" numeric DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "campaign_budget_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "campaign_budget_campaign_id_key" UNIQUE ("campaign_id"),
    CONSTRAINT "campaign_budget_limit_non_negative" CHECK ("limit" IS NULL OR "limit" >= 0),
    CONSTRAINT "campaign_budget_used_non_negative" CHECK ("used" >= 0),
    CONSTRAINT "campaign_budget_spend_currency" CHECK ("type" <> 'spend' OR "currency_id" IS NOT NULL),
    CONSTRAINT "campaign_budget_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "commerce"."campaign" ("id") ON DELETE CASCADE,
    CONSTRAINT "campaign_budget_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

COMMENT ON COLUMN "commerce"."campaign_budget"."limit" IS 'usage: number of redemptions; spend: total discount in its currency. NULL = unlimited.';
COMMENT ON COLUMN "commerce"."campaign_budget"."used" IS 'Written only at order placement, never by carts.';

DROP TRIGGER IF EXISTS "campaign_budget_set_updated_at" ON "commerce"."campaign_budget";
CREATE TRIGGER "campaign_budget_set_updated_at" BEFORE UPDATE ON "commerce"."campaign_budget"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."promotion" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "code" "text" NOT NULL,
    "type" "commerce"."promotion_type" DEFAULT 'standard' NOT NULL,
    "status" "commerce"."promotion_status" DEFAULT 'draft' NOT NULL,
    "is_automatic" boolean DEFAULT false NOT NULL,
    "is_tax_inclusive" boolean DEFAULT false NOT NULL,
    "limit" integer,
    "used" integer DEFAULT 0 NOT NULL,
    "campaign_id" "uuid",
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "promotion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promotion_limit_non_negative" CHECK ("limit" IS NULL OR "limit" >= 0),
    CONSTRAINT "promotion_used_non_negative" CHECK ("used" >= 0),
    CONSTRAINT "promotion_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "commerce"."campaign" ("id")
);

COMMENT ON COLUMN "commerce"."promotion"."code" IS 'What the shopper types (automatic promotions still have one, shown on the adjustment). Unique case-insensitively among live promotions.';
COMMENT ON COLUMN "commerce"."promotion"."limit" IS 'Total redemptions allowed; NULL = unlimited.';
COMMENT ON COLUMN "commerce"."promotion"."used" IS 'Written only at order placement, never by carts.';

CREATE UNIQUE INDEX IF NOT EXISTS "promotion_code_key" ON "commerce"."promotion" (lower("code")) WHERE "deleted_at" IS NULL;
CREATE INDEX IF NOT EXISTS "promotion_automatic_idx" ON "commerce"."promotion" ("status") WHERE "is_automatic" AND "deleted_at" IS NULL;
CREATE INDEX IF NOT EXISTS "promotion_campaign_id_idx" ON "commerce"."promotion" ("campaign_id") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "promotion_set_updated_at" ON "commerce"."promotion";
CREATE TRIGGER "promotion_set_updated_at" BEFORE UPDATE ON "commerce"."promotion"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE TABLE IF NOT EXISTS "commerce"."promotion_application_method" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "promotion_id" "uuid" NOT NULL,
    "type" "commerce"."promotion_value_type" NOT NULL,
    "value" numeric NOT NULL,
    "target" "commerce"."promotion_target" NOT NULL,
    "allocation" "commerce"."promotion_allocation",
    "max_quantity" integer,
    "currency_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "promotion_application_method_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promotion_application_method_promotion_id_key" UNIQUE ("promotion_id"),
    CONSTRAINT "promotion_application_method_value_range" CHECK ("value" >= 0 AND ("type" <> 'percentage' OR "value" <= 100)),
    CONSTRAINT "promotion_application_method_fixed_currency" CHECK ("type" <> 'fixed' OR "currency_id" IS NOT NULL),
    CONSTRAINT "promotion_application_method_order_across" CHECK ("target" <> 'order' OR "allocation" IS NULL OR "allocation" = 'across'),
    CONSTRAINT "promotion_application_method_max_quantity_positive" CHECK ("max_quantity" IS NULL OR "max_quantity" >= 1),
    CONSTRAINT "promotion_application_method_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "commerce"."promotion" ("id") ON DELETE CASCADE,
    CONSTRAINT "promotion_application_method_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

COMMENT ON COLUMN "commerce"."promotion_application_method"."value" IS 'fixed: amount in its currency (major unit); percentage: 0-100.';
COMMENT ON COLUMN "commerce"."promotion_application_method"."allocation" IS 'each / across / once (see promotion.ts). NULL = each; an order-targeted promotion always allocates across.';
COMMENT ON COLUMN "commerce"."promotion_application_method"."currency_id" IS 'Required for fixed values; for percentages, restricts the promotion to one currency when set.';

DROP TRIGGER IF EXISTS "promotion_application_method_set_updated_at" ON "commerce"."promotion_application_method";
CREATE TRIGGER "promotion_application_method_set_updated_at" BEFORE UPDATE ON "commerce"."promotion_application_method"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- scope = eligibility: matched against cart-level attributes (PromotionInput.rules).
-- scope = target:      matched against each line's attributes (method.targetRules).
-- Rules are children of a promotion: no soft delete, removed with it.
CREATE TABLE IF NOT EXISTS "commerce"."promotion_rule" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "promotion_id" "uuid" NOT NULL,
    "scope" "commerce"."promotion_rule_scope" NOT NULL,
    "attribute" "text" NOT NULL,
    "operator" "commerce"."promotion_rule_operator" NOT NULL,
    "values" "text"[] NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "promotion_rule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promotion_rule_values_not_empty" CHECK (cardinality("values") >= 1),
    CONSTRAINT "promotion_rule_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "commerce"."promotion" ("id") ON DELETE CASCADE
);

COMMENT ON COLUMN "commerce"."promotion_rule"."attribute" IS 'Open-ended key, e.g. region_id, customer_group, order_total (eligibility) or product_id, product_type_id, shipping_option_id (target). No enum on purpose.';
COMMENT ON COLUMN "commerce"."promotion_rule"."values" IS 'eq/ne/in: any of the values; gt/gte/lt/lte: values[1] is the numeric bound.';

CREATE INDEX IF NOT EXISTS "promotion_rule_promotion_id_idx" ON "commerce"."promotion_rule" ("promotion_id", "scope");

DROP TRIGGER IF EXISTS "promotion_rule_set_updated_at" ON "commerce"."promotion_rule";
CREATE TRIGGER "promotion_rule_set_updated_at" BEFORE UPDATE ON "commerce"."promotion_rule"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();
