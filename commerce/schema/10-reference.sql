--
-- commerce: reference data -- currency, region, region_country.
--

-- Sole source of truth for currency precision. commerce/lib holds no currency
-- table; callers read decimal_digits from here and pass it in.
CREATE TABLE IF NOT EXISTS "commerce"."currency" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "symbol" "text" NOT NULL,
    "decimal_digits" smallint NOT NULL,
    CONSTRAINT "currency_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "currency_code_key" UNIQUE ("code"),
    CONSTRAINT "currency_code_format" CHECK ("code" ~ '^[a-z]{3}$'),
    CONSTRAINT "currency_decimal_digits_range" CHECK ("decimal_digits" BETWEEN 0 AND 4)
);

COMMENT ON TABLE "commerce"."currency" IS 'ISO 4217 code in lowercase (matches payment-provider APIs). decimal_digits is the currency''s minor-unit exponent: 2 for USD, 0 for JPY, 3 for KWD.';

-- Additive seed: never overwrites an org's own edits. Each id is derived from the code (md5 of "commerce.currency:<code>"),
-- the same in every org, so rows shipped as data (demo/*.json) can point at a currency by id.
INSERT INTO "commerce"."currency" ("id", "code", "name", "symbol", "decimal_digits")
SELECT md5('commerce.currency:' || v.code)::uuid, v.code, v.name, v.symbol, v.decimal_digits FROM (VALUES
    ('usd', 'US Dollar', '$', 2),
    ('eur', 'Euro', '€', 2),
    ('gbp', 'British Pound', '£', 2),
    ('cad', 'Canadian Dollar', 'CA$', 2),
    ('aud', 'Australian Dollar', 'A$', 2),
    ('nzd', 'New Zealand Dollar', 'NZ$', 2),
    ('chf', 'Swiss Franc', 'CHF', 2),
    ('cny', 'Chinese Yuan', '¥', 2),
    ('hkd', 'Hong Kong Dollar', 'HK$', 2),
    ('twd', 'New Taiwan Dollar', 'NT$', 2),
    ('sgd', 'Singapore Dollar', 'S$', 2),
    ('myr', 'Malaysian Ringgit', 'RM', 2),
    ('thb', 'Thai Baht', '฿', 2),
    ('php', 'Philippine Peso', '₱', 2),
    ('idr', 'Indonesian Rupiah', 'Rp', 2),
    ('inr', 'Indian Rupee', '₹', 2),
    ('brl', 'Brazilian Real', 'R$', 2),
    ('mxn', 'Mexican Peso', 'MX$', 2),
    ('aed', 'UAE Dirham', 'AED', 2),
    ('sar', 'Saudi Riyal', 'SAR', 2),
    ('sek', 'Swedish Krona', 'kr', 2),
    ('nok', 'Norwegian Krone', 'kr', 2),
    ('dkk', 'Danish Krone', 'kr', 2),
    ('pln', 'Polish Zloty', 'zł', 2),
    ('czk', 'Czech Koruna', 'Kč', 2),
    ('huf', 'Hungarian Forint', 'Ft', 2),
    ('ils', 'Israeli Shekel', '₪', 2),
    ('try', 'Turkish Lira', '₺', 2),
    ('zar', 'South African Rand', 'R', 2),
    ('jpy', 'Japanese Yen', '¥', 0),
    ('krw', 'South Korean Won', '₩', 0),
    ('vnd', 'Vietnamese Dong', '₫', 0),
    ('clp', 'Chilean Peso', 'CLP$', 0),
    ('xaf', 'Central African CFA Franc', 'FCFA', 0),
    ('xof', 'West African CFA Franc', 'CFA', 0),
    ('xpf', 'CFP Franc', 'CFPF', 0),
    ('kwd', 'Kuwaiti Dinar', 'KD', 3),
    ('bhd', 'Bahraini Dinar', 'BD', 3),
    ('jod', 'Jordanian Dinar', 'JD', 3),
    ('omr', 'Omani Rial', 'OMR', 3),
    ('tnd', 'Tunisian Dinar', 'DT', 3)
) AS v(code, name, symbol, decimal_digits)
ON CONFLICT ("code") DO NOTHING;

-- A region is a pricing/tax market: one currency, a set of countries.
CREATE TABLE IF NOT EXISTS "commerce"."region" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "name" "text" NOT NULL,
    "currency_id" "uuid" NOT NULL,
    "automatic_taxes" boolean DEFAULT true NOT NULL,
    "is_tax_inclusive" boolean DEFAULT false NOT NULL,
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "region_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "region_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "commerce"."currency" ("id")
);

COMMENT ON COLUMN "commerce"."region"."automatic_taxes" IS 'Whether tax lines are computed automatically for carts in this region.';
COMMENT ON COLUMN "commerce"."region"."is_tax_inclusive" IS 'Whether listed prices in this region already contain tax (EU-style). Feeds line.isTaxInclusive in commerce/lib totals.';

CREATE INDEX IF NOT EXISTS "region_currency_id_idx" ON "commerce"."region" ("currency_id") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "region_name_key" ON "commerce"."region" ("name") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "region_set_updated_at" ON "commerce"."region";
CREATE TRIGGER "region_set_updated_at" BEFORE UPDATE ON "commerce"."region"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- A country belongs to at most one live region. Soft-deleting a region must
-- soft-delete its countries in the same transaction (the region delete operation
-- does this), otherwise the country stays claimed.
CREATE TABLE IF NOT EXISTS "commerce"."region_country" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "region_id" "uuid" NOT NULL,
    "country_code" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "region_country_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "region_country_country_code_format" CHECK ("country_code" ~ '^[a-z]{2}$'),
    CONSTRAINT "region_country_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "commerce"."region" ("id")
);

COMMENT ON COLUMN "commerce"."region_country"."country_code" IS 'ISO 3166-1 alpha-2, lowercase.';

CREATE UNIQUE INDEX IF NOT EXISTS "region_country_country_code_key" ON "commerce"."region_country" ("country_code") WHERE "deleted_at" IS NULL;
CREATE INDEX IF NOT EXISTS "region_country_region_id_idx" ON "commerce"."region_country" ("region_id") WHERE "deleted_at" IS NULL;

DROP TRIGGER IF EXISTS "region_country_set_updated_at" ON "commerce"."region_country";
CREATE TRIGGER "region_country_set_updated_at" BEFORE UPDATE ON "commerce"."region_country"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();
