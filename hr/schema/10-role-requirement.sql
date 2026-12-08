--
-- hr: who may apply for a role (design R6). A role's policy says whether the applicant needs all of its required roles
-- or any one of them (the default); role_requirement lists them. No policy, or no required role: anyone signed in may
-- apply. Checked when an application is written (the state machine, managed/state-machines/role-application) and shown
-- in Roles you can join (v_joinable_role). Revoking a required role later takes nothing away (no cascade, §10).
--

CREATE TABLE IF NOT EXISTS "hr"."role_policy" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "role_id" "uuid" NOT NULL,
    "requires_all" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "role_policy_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "role_policy_role_id_key" UNIQUE ("role_id"),
    CONSTRAINT "role_policy_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."role" ("id") ON DELETE CASCADE
);
COMMENT ON COLUMN "hr"."role_policy"."requires_all" IS 'true: the applicant must hold every required role; false: any one of them.';

DROP TRIGGER IF EXISTS "role_policy_set_updated_at" ON "hr"."role_policy";
CREATE TRIGGER "role_policy_set_updated_at" BEFORE UPDATE ON "hr"."role_policy"
    FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

-- The required roles of a policy: the Who may apply form's multi-select writes them with the policy row (a relation).
CREATE TABLE IF NOT EXISTS "hr"."role_requirement" (
    "id" "uuid" DEFAULT gen_random_uuid() NOT NULL,
    "policy_id" "uuid" NOT NULL,
    "required_role_id" "uuid" NOT NULL,
    CONSTRAINT "role_requirement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "role_requirement_policy_id_required_role_id_key" UNIQUE ("policy_id", "required_role_id"),
    CONSTRAINT "role_requirement_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "hr"."role_policy" ("id") ON DELETE CASCADE,
    CONSTRAINT "role_requirement_required_role_id_fkey" FOREIGN KEY ("required_role_id") REFERENCES "public"."role" ("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "role_requirement_required_role_id_idx" ON "hr"."role_requirement" ("required_role_id");

--
-- hr.role_requirements_missing(role, user): what the user lacks to apply for the role, in words ("Requires Sales or
-- Customer service"), or null when they may. The one answer behind the rule and the join list. Reads the platform's
-- roles through public.has_role / public.role_name: it runs as the app's role, which reads no platform table.
--
CREATE OR REPLACE FUNCTION "hr"."role_requirements_missing"("p_role_id" "uuid", "p_user_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE
    AS $$
  with required as (
    select public.role_name(q.required_role_id) as name,
           public.has_role(q.required_role_id, p_user_id) as held
      from hr.role_requirement q
      join hr.role_policy p on p.id = q.policy_id
     where p.role_id = p_role_id and q.required_role_id <> p_role_id
  ), policy as (
    select coalesce((select requires_all from hr.role_policy where role_id = p_role_id), false) as requires_all
  )
  select case
           when count(q.name) = 0 then null
           when p.requires_all and bool_and(q.held) then null
           when not p.requires_all and bool_or(q.held) then null
           else 'Requires ' || string_agg(q.name, case when p.requires_all then ' and ' else ' or ' end order by q.name)
         end
    from policy p
    left join required q on true
   group by p.requires_all
$$;
