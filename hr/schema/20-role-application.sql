--
-- hr: role_application -- someone asking for a role (design R2). Written by the applicant through the role's
-- application form (a save, as themselves: form_writer with their claims), reviewed by the role's approval process
-- (template/bpmn/role-application-process), whose script grants the role (public.role_grant). public.role_grant knows
-- this table by its foreign keys, not its names: one to public.role (role_id), one to public.user_profile defaulting to
-- public.current_user_id() (applicant). decided_by points at user_profile too but has no default, so it is never taken for the applicant.
-- An org adds the questions its roles ask as columns (and fields on the role's form). Status: submitted -> approved |
-- rejected (managed/state-machines/role-application: requirements, no deciding your own).
--

DO $$ BEGIN
  CREATE TYPE "hr"."role_application_status" AS ENUM ('submitted', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "hr"."role_application" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "role_id" "uuid" NOT NULL,
    "applicant" "uuid" DEFAULT "public"."current_user_id"() NOT NULL,
    "status" "hr"."role_application_status" DEFAULT 'submitted' NOT NULL,
    "reason" "text" NOT NULL,
    "experience" "text",
    "decided_by" "uuid",
    "decided_at" timestamp with time zone,
    "decision_note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "role_application_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "role_application_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."role" ("id") ON DELETE CASCADE,
    CONSTRAINT "role_application_applicant_fkey" FOREIGN KEY ("applicant") REFERENCES "public"."user_profile" ("id") ON DELETE CASCADE,
    CONSTRAINT "role_application_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "public"."user_profile" ("id") ON DELETE SET NULL,
    CONSTRAINT "role_application_reason_length" CHECK (char_length("reason") BETWEEN 1 AND 2000),
    CONSTRAINT "role_application_experience_length" CHECK (char_length("experience") <= 2000),
    CONSTRAINT "role_application_decision_note_length" CHECK (char_length("decision_note") <= 1000)
);
COMMENT ON CONSTRAINT "role_application_reason_length" ON "hr"."role_application" IS 'Say why you need the role (at most 2000 characters)';
COMMENT ON CONSTRAINT "role_application_experience_length" ON "hr"."role_application" IS 'experience is too long (at most 2000 characters)';
COMMENT ON CONSTRAINT "role_application_decision_note_length" ON "hr"."role_application" IS 'The note is too long (at most 1000 characters)';

-- One open application per person and role: a second one waits for the first to be decided.
CREATE UNIQUE INDEX IF NOT EXISTS "role_application_one_open" ON "hr"."role_application" ("role_id", "applicant") WHERE "status" = 'submitted';
CREATE INDEX IF NOT EXISTS "role_application_applicant_idx" ON "hr"."role_application" ("applicant");

DROP TRIGGER IF EXISTS "role_application_set_updated_at" ON "hr"."role_application";
CREATE TRIGGER "role_application_set_updated_at" BEFORE UPDATE ON "hr"."role_application"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- Who reads and writes it. The applicant: only their own application, read and written as themselves (the form's save
-- as form_writer, and a notification's readersOnly check as authenticated), so nobody applies for someone else. HR's
-- boards read every one through their queries (graphql_reader); the process's scripts write as the engine.
GRANT USAGE ON SCHEMA "hr" TO "authenticated";
GRANT SELECT ON TABLE "hr"."role_application" TO "authenticated";
ALTER TABLE "hr"."role_application" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "applicant_reads" ON "hr"."role_application";
CREATE POLICY "applicant_reads" ON "hr"."role_application" FOR SELECT TO "authenticated" USING ("applicant" = "public"."current_user_id"());
DROP POLICY IF EXISTS "applicant_applies" ON "hr"."role_application";
CREATE POLICY "applicant_applies" ON "hr"."role_application" FOR INSERT TO "form_writer" WITH CHECK ("applicant" = "public"."current_user_id"());
DROP POLICY IF EXISTS "boards_read" ON "hr"."role_application";
CREATE POLICY "boards_read" ON "hr"."role_application" FOR SELECT TO "graphql_reader" USING (true);
DROP POLICY IF EXISTS "engine_writes" ON "hr"."role_application";
CREATE POLICY "engine_writes" ON "hr"."role_application" FOR ALL TO "workos_engine" USING (true) WITH CHECK (true);
