-- Only a role that names an application form (public.role.application_form_id) takes applications.
begin
  return exists (select 1 from public.role where id = (ctx #>> '{row,role_id}')::uuid and application_form_id is not null);
end
