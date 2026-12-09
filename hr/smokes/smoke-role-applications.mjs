// Smoke test for hr's rules on role applications (TASK-85, decision-37; moved from the platform's
// smoke-role-applications in TASK-96.6, which keeps the platform's side: role_grant, user_role, the application
// form being everyone's, app_dependents). Against the local database with platform and hr installed (DB_URL from the
// platform's .env). Database only, no services; everything runs in one transaction that is rolled back.
//   node --env-file=.env hr/smokes/smoke-role-applications.mjs
//   - who may apply is hr.role_policy + hr.role_requirement: refused without the required roles (any of them by default,
//     all when the policy says so), the refusal naming them; allowed once they hold them
//   - a role that takes no applications refuses one; applying is as yourself only, one open application per role
//   - an applicant reads only their own application
//   - nobody decides their own application; a decision names who made it; HR approves or rejects
//   - hr.v_joinable_role says what is missing, offers the form once they may apply, hides a role once held
import pg from "pg";

const ids = (n) => `6c2b9e40-00ee-4c6e-9a51-${n.toString(16).padStart(12, "0")}`;
const A = ids(0xa1); // applicant
const B = ids(0xb1); // a second applicant
const H = ids(0xc1); // HR
const TARGET = ids(0x101);
const REQ1 = ids(0x102);
const REQ2 = ids(0x103);
const POLICY = ids(0x201);
const APPLY_FORM = "6c2b9e40-000a-4c6e-9a51-000000000001";
const PROCESS = "6c2b9e40-0001-4c6e-9a51-000000000001";

// Runs `statements` as `role` with `user`'s claims, inside its own subtransaction; `expect` is null (it must go
// through) or the SQLSTATE it must fail with (and, optionally, words its message holds).
const esc = (text) => text.replaceAll("'", "''");
const check = (label, role, user, statements, expect = null, words = null) => `
DO $$ BEGIN
  BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', '${user}', 'role', 'authenticated')::text, true);
    PERFORM set_config('role', '${role}', true);
    ${statements};
    RESET ROLE;
    RAISE NOTICE '%', ${expect === null ? `'PASS ${esc(label)}'` : `'FAIL ${esc(label)}: it went through'`};
  EXCEPTION WHEN OTHERS THEN
    RESET ROLE;
    RAISE NOTICE '%', CASE WHEN ${expect === null ? "false" : `SQLSTATE = '${expect}'${words ? ` AND SQLERRM LIKE '%${words}%'` : ""}`}
      THEN 'PASS ${esc(label)}' ELSE 'FAIL ${esc(label)}: ' || SQLSTATE || ' ' || SQLERRM END;
  END;
END $$;`;

// A boolean asked as postgres.
const holds = (label, condition) => `DO $$ BEGIN RAISE NOTICE '%', CASE WHEN ${condition} THEN 'PASS ${esc(label)}' ELSE 'FAIL ${esc(label)}' END; END $$;`;

const application = (user) => `(SELECT id FROM hr.role_application WHERE applicant = '${user}' AND role_id = '${TARGET}' ORDER BY created_at DESC LIMIT 1)`;
const apply = (role = TARGET, extra = "") => `INSERT INTO hr.role_application (role_id, reason${extra ? ", applicant" : ""}) VALUES ('${role}', 'smoke'${extra ? `, '${extra}'` : ""})`;

const sql = `
INSERT INTO auth.users (id, email, aud, role) VALUES
  ('${A}', 'smoke-applicant-a@example.com', 'authenticated', 'authenticated'),
  ('${B}', 'smoke-applicant-b@example.com', 'authenticated', 'authenticated'),
  ('${H}', 'smoke-hr@example.com', 'authenticated', 'authenticated');
INSERT INTO public.role (id, name) VALUES ('${REQ1}', 'Smoke req one'), ('${REQ2}', 'Smoke req two');
INSERT INTO public.role (id, name, application_form_id, application_bpmn_id) VALUES ('${TARGET}', 'Smoke target', '${APPLY_FORM}', '${PROCESS}');
INSERT INTO hr.role_policy (id, role_id) VALUES ('${POLICY}', '${TARGET}');
INSERT INTO hr.role_requirement (policy_id, required_role_id) VALUES ('${POLICY}', '${REQ1}'), ('${POLICY}', '${REQ2}');

${check("a role that takes no applications refuses one", "form_writer", A, apply(REQ1), "RR409", "take applications")}
${check("without a required role, applying is refused, naming them (any one)", "form_writer", A, apply(), "RR409", "Requires Smoke req one or Smoke req two")}
INSERT INTO public.user_role (user_id, role_id) VALUES ('${A}', '${REQ1}'), ('${B}', '${REQ1}');
${check("holding one of them, they apply", "form_writer", A, apply())}
${holds("the application is theirs: applicant = auth.uid(), submitted", `(SELECT applicant = '${A}' AND status = 'submitted' FROM hr.role_application WHERE id = ${application(A)})`)}
${check("nobody applies for someone else", "form_writer", A, apply(TARGET, B), "42501")}
${check("one open application per role at a time", "form_writer", A, apply(), "23505")}
${check("an applicant reads their own application", "authenticated", A, `IF (SELECT count(*) FROM hr.role_application) <> 1 THEN RAISE EXCEPTION 'saw %', (SELECT count(*) FROM hr.role_application); END IF`)}
${check("nobody else reads it", "authenticated", B, `IF (SELECT count(*) FROM hr.role_application) <> 0 THEN RAISE EXCEPTION 'saw %', (SELECT count(*) FROM hr.role_application); END IF`)}
${check("nobody approves their own application", "workos_engine", A, `UPDATE hr.role_application SET status = 'approved', decided_by = '${A}' WHERE id = ${application(A)}`, "RR409")}
${check("a decision names who made it", "workos_engine", A, `UPDATE hr.role_application SET status = 'rejected' WHERE id = ${application(A)}`, "RR409")}
${check("HR approves", "workos_engine", H, `UPDATE hr.role_application SET status = 'approved', decided_by = '${H}' WHERE id = ${application(A)}`)}
-- What the approval process's grant does (public.role_grant, the platform's to check): the applicant holds the role.
INSERT INTO public.user_role (user_id, role_id) VALUES ('${A}', '${TARGET}');

UPDATE hr.role_policy SET requires_all = true WHERE id = '${POLICY}';
${check("requires all: one of them isn't enough, naming them (and)", "form_writer", B, apply(), "RR409", "Requires Smoke req one and Smoke req two")}
${check("Roles you can join says what is missing and offers no form", "graphql_reader", B, `IF NOT EXISTS (SELECT 1 FROM hr.v_joinable_role WHERE id = '${TARGET}' AND note = 'Requires Smoke req one and Smoke req two' AND apply_form_id IS NULL) THEN RAISE EXCEPTION 'not listed so'; END IF`)}
INSERT INTO public.user_role (user_id, role_id) VALUES ('${B}', '${REQ2}');
${check("Roles you can join offers the form once they may apply", "graphql_reader", B, `IF NOT EXISTS (SELECT 1 FROM hr.v_joinable_role WHERE id = '${TARGET}' AND note IS NULL AND apply_form_id = '${APPLY_FORM}') THEN RAISE EXCEPTION 'not listed so'; END IF`)}
${check("requires all: holding all of them, they apply", "form_writer", B, apply())}
${check("HR rejects", "workos_engine", H, `UPDATE hr.role_application SET status = 'rejected', decided_by = '${H}' WHERE id = ${application(B)}`)}
${holds("a rejected application stays rejected and grants nothing", `(SELECT status = 'rejected' FROM hr.role_application WHERE id = ${application(B)}) AND NOT EXISTS (SELECT 1 FROM public.user_role WHERE user_id = '${B}' AND role_id = '${TARGET}')`)}
${check("Roles you can join hides a role once held", "graphql_reader", A, `IF EXISTS (SELECT 1 FROM hr.v_joinable_role WHERE id = '${TARGET}') THEN RAISE EXCEPTION 'still listed'; END IF`)}
`;

if (!process.env.DB_URL) throw new Error("Set DB_URL in .env (from the platform's .env)");
const client = new pg.Client({ connectionString: process.env.DB_URL });
const lines = [];
client.on("notice", (notice) => {
	if (/^(PASS|FAIL)/.test(notice.message)) lines.push(notice.message);
});
let error = null;
await client.connect();
try {
	await client.query("BEGIN");
	await client.query(sql);
} catch (caught) {
	error = caught;
} finally {
	await client.query("ROLLBACK").catch(() => {});
	await client.end();
}
for (const line of lines) console.log(line);
if (error) console.log(`ERROR: ${error.message}`);
const failed = error !== null || lines.some((line) => line.startsWith("FAIL"));
console.log(failed ? "smoke-role-applications: FAILED" : `smoke-role-applications: ${lines.length} checks passed`);
process.exit(failed ? 1 : 0);
