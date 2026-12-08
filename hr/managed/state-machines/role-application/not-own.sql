-- A decision names who made it, and it isn't the applicant: nobody approves (or rejects) their own application.
begin
  return (ctx #>> '{row,decided_by}') is not null and (ctx #>> '{row,decided_by}') <> (ctx #>> '{row,applicant}');
end
