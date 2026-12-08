--
-- commerce: storefront site settings -- site.
--

-- One row per org database (1 org = 1 brand): what the storefront needs before it renders any
-- page. `template` picks the page templates (commerce/storefront-ui/src/templates/<name>);
-- `theme` overrides that template's token defaults (backlog/docs/designs/2026-09-29-storefront-template-
-- architecture.zh.md §5; keys are token names without the leading "--", e.g. "primary").
-- Unknown keys and unsafe values are dropped by the storefront, not here.
CREATE TABLE IF NOT EXISTS "commerce"."site" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "name" "text" NOT NULL,
    "logo_url" "text",
    "template" "text" DEFAULT 'botanical' NOT NULL,
    "theme" "jsonb" DEFAULT '{}'::jsonb NOT NULL,
    "font_stylesheets" "text"[] DEFAULT '{}'::text[] NOT NULL,
    "nav" "jsonb" DEFAULT '[]'::jsonb NOT NULL,
    "footer" "jsonb" DEFAULT '{}'::jsonb NOT NULL,
    "announcements" "text"[] DEFAULT '{}'::text[] NOT NULL,
    "default_country_code" "text" NOT NULL,
    "default_language" "text" DEFAULT 'en' NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    -- The storefront's public base URL (scheme + host, no trailing slash), e.g. https://shop.example.com: what
    -- links sent outside the site (order emails) start with. NULL = not known yet; such links are left out.
    "url" "text",
    CONSTRAINT "site_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "site_template_format" CHECK ("template" ~ '^[a-z][a-z0-9-]*$'),
    CONSTRAINT "site_theme_is_object" CHECK (jsonb_typeof("theme") = 'object'),
    CONSTRAINT "site_nav_is_array" CHECK (jsonb_typeof("nav") = 'array'),
    CONSTRAINT "site_footer_is_object" CHECK (jsonb_typeof("footer") = 'object'),
    CONSTRAINT "site_default_country_code_format" CHECK ("default_country_code" ~ '^[a-z]{2}$'),
    CONSTRAINT "site_default_language_format" CHECK ("default_language" ~ '^[a-z]{2}$')
);

COMMENT ON COLUMN "commerce"."site"."font_stylesheets" IS 'https stylesheet URLs (Google Fonts css2 or self-hosted) for the fonts the theme names. Empty = the template''s own.';
COMMENT ON COLUMN "commerce"."site"."nav" IS '[{label, href}]; href is market-relative ("/products/x"), the storefront adds the /{lang}-{country} prefix.';
COMMENT ON COLUMN "commerce"."site"."footer" IS '{tagline?, columns: [{title, links: [{label, href}]}]}; hrefs market-relative like nav.';
COMMENT ON COLUMN "commerce"."site"."default_country_code" IS 'Where "/" redirects. Must belong to a live region, otherwise every page 404s.';
COMMENT ON COLUMN "commerce"."site"."default_language" IS 'ISO 639-1. The only language served until the translation tables land (P2e).';

-- One row per org database.
CREATE UNIQUE INDEX IF NOT EXISTS "site_single_row" ON "commerce"."site" ((true));

DROP TRIGGER IF EXISTS "site_set_updated_at" ON "commerce"."site";
CREATE TRIGGER "site_set_updated_at" BEFORE UPDATE ON "commerce"."site"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

DO $$ BEGIN
  ALTER TABLE "commerce"."site" ADD CONSTRAINT "site_url_format" CHECK ("url" ~ '^https?://[^/]+$');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
