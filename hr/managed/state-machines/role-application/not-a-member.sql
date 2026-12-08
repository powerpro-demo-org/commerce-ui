-- Nobody applies for a role they already hold.
begin
  return not exists (
    select 1 from public.user_role
     where role_id = (ctx #>> '{row,role_id}')::uuid and user_id = (ctx #>> '{row,applicant}')::uuid and status = 'active'
  );
end
