--
-- hr.v_joinable_role: Roles you can join, for whoever reads it (design R1): every role that takes applications
-- (public.role.application_form_id) that the reader doesn't hold yet. missing: the roles they lack to apply
-- (hr.role_requirements_missing), applied_at: their application still being reviewed. apply_form_id: the form to
-- apply with -- empty while they can't (missing) or already did, so the list's Apply has nothing to open.
-- Read as the reader (security_invoker; graphql_query keeps the caller's claims): public.current_user_id() is them.
--

CREATE OR REPLACE VIEW "hr"."v_joinable_role" WITH ("security_invoker" = true) AS
SELECT
  r.id,
  r.name,
  r.description,
  m.missing,
  a.applied_at,
  CASE WHEN m.missing IS NULL AND a.applied_at IS NULL THEN r.application_form_id END AS apply_form_id,
  CASE
    WHEN a.applied_at IS NOT NULL THEN 'Applied, HR is reviewing it'
    ELSE m.missing
  END AS note
FROM public.role r
CROSS JOIN LATERAL (SELECT hr.role_requirements_missing(r.id, public.current_user_id()) AS missing) m
LEFT JOIN LATERAL (
  SELECT x.created_at AS applied_at
  FROM hr.role_application x
  WHERE x.role_id = r.id AND x.applicant = public.current_user_id() AND x.status = 'submitted'
) a ON true
WHERE r.application_form_id IS NOT NULL
  AND NOT public.has_role(r.id, public.current_user_id());

COMMENT ON VIEW "hr"."v_joinable_role" IS '@graphql({"primary_key_columns": ["id"], "totalCount": {"enabled": true}})';
