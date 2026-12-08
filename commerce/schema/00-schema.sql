--
-- commerce: schema + shared helpers.
-- One `commerce` schema per org database (no tenant_id anywhere).
-- The commerce app's schema/: applied by tools/supabase/apps/install.mjs, NOT by deploy-schema.sh
-- (that script is scoped to `public` on purpose). Files load in lexical order and
-- are idempotent; foreign keys are declared inline, so the numeric prefix is the
-- dependency order.
--
-- Grants: deliberately none here. A schema created by plain SQL gives anon /
-- authenticated no access, which is the safe default. Access hardening is deferred
-- to pre-launch (backlog/docs/designs/2026-09-29-commerce-storefront-design.zh.md §10) --
-- note that registering this schema in meta_schema runs fn_handle_meta_schema_change,
-- which grants ALL on new tables to anon/authenticated/service_role.
--

-- The schema itself is the installer's: it creates it owned by the app's role (app_commerce), which runs this folder.

-- pg_graphql >= 1.6: without "introspection" this schema's enums vanish from
-- introspection while their <enum>Filter types remain, breaking GraphiQL.
COMMENT ON SCHEMA "commerce" IS '@graphql({"max_rows": 100, "introspection": true})';

-- updated_at triggers use the shared public.set_updated_at() (schemas/public/fn_set_updated_at.sql).
