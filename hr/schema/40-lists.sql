--
-- hr: what the boards list, with the names people read (role names live in public.role, people's in
-- public.user_profile). security_invoker: an applicant still sees only their own applications.
--

-- Applications, with the role's and the applicant's names.
CREATE OR REPLACE VIEW "hr"."v_role_application" WITH ("security_invoker" = true) AS
SELECT
  a.id,
  a.role_id,
  r.name AS role_name,
  a.applicant,
  coalesce(p.display_name, 'Someone') AS applicant_name,
  a.status,
  a.reason,
  a.experience,
  a.decision_note,
  a.created_at,
  a.decided_at
FROM hr.role_application a
JOIN public.role r ON r.id = a.role_id
LEFT JOIN public.user_profile p ON p.id = a.applicant;

COMMENT ON VIEW "hr"."v_role_application" IS '@graphql({"primary_key_columns": ["id"], "totalCount": {"enabled": true}})';

-- Who may apply for each role that has a policy: its required roles in words, any or all.
CREATE OR REPLACE VIEW "hr"."v_role_policy" WITH ("security_invoker" = true) AS
SELECT
  p.id,
  p.role_id,
  r.name AS role_name,
  p.requires_all,
  coalesce((
    SELECT string_agg(x.name, CASE WHEN p.requires_all THEN ' and ' ELSE ' or ' END ORDER BY x.name)
    FROM hr.role_requirement q JOIN public.role x ON x.id = q.required_role_id
    WHERE q.policy_id = p.id
  ), 'Anyone') AS requires
FROM hr.role_policy p
JOIN public.role r ON r.id = p.role_id;

COMMENT ON VIEW "hr"."v_role_policy" IS '@graphql({"primary_key_columns": ["id"], "totalCount": {"enabled": true}})';
