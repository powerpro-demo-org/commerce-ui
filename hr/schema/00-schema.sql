--
-- hr: schema. One `hr` schema per org database.
-- The hr app's schema/: applied by tools/supabase/apps/install.mjs, NOT by deploy-schema.sh. Files load in lexical
-- order and are idempotent; foreign keys are declared inline, so the numeric prefix is the dependency order.
--

-- The schema itself is the installer's: it creates it owned by the app's role (app_hr), which runs this folder.

-- pg_graphql >= 1.6: without "introspection" this schema's enums vanish from introspection.
COMMENT ON SCHEMA "hr" IS '@graphql({"max_rows": 100, "introspection": true})';
