-- The applicant holds the roles this one requires (hr.role_requirements_missing: any of them, or all when the role's
-- policy says so). The message names them, so this raises it itself.
declare
  v_missing text := hr.role_requirements_missing((ctx #>> '{row,role_id}')::uuid, (ctx #>> '{row,applicant}')::uuid);
begin
  if v_missing is not null then
    raise exception using errcode = 'RR409', message = v_missing;
  end if;
  return true;
end
