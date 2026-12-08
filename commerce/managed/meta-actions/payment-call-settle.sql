-- commerce.payment_call_settle: a provider call came back (ctx.args {table: payment_capture | payment_refund, id,
-- reference?} succeeded with the provider's id for it, or {table, id, failure} refused for good). Only a pending row
-- changes: the provider's webhook may have settled it first. The ledger follows the row (capture_on_succeeded,
-- refund_on_succeeded). returns the row's status now. CM400 for another table.
declare
  v_table text := ctx -> 'args' ->> 'table';
  v_id uuid := (ctx -> 'args' ->> 'id')::uuid;
  v_failure text := nullif(btrim(ctx -> 'args' ->> 'failure'), '');
begin
  if v_table = 'payment_capture' then
    if v_failure is not null then
      update commerce.payment_capture set status = 'failed', failure = v_failure where id = v_id and status = 'pending';
    else
      update commerce.payment_capture set status = 'succeeded', reference = coalesce(ctx -> 'args' ->> 'reference', reference) where id = v_id and status = 'pending';
    end if;
    return to_jsonb((select status from commerce.payment_capture where id = v_id));
  elsif v_table = 'payment_refund' then
    if v_failure is not null then
      update commerce.payment_refund set status = 'failed', failure = v_failure where id = v_id and status = 'pending';
    else
      update commerce.payment_refund set status = 'succeeded', reference = coalesce(ctx -> 'args' ->> 'reference', reference) where id = v_id and status = 'pending';
    end if;
    return to_jsonb((select status from commerce.payment_refund where id = v_id));
  end if;
  raise exception using errcode = 'CM400', message = 'table must be payment_capture or payment_refund';
end
