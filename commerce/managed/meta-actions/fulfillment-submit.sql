-- commerce.fulfillment_submit: hand a fulfillment to its location's provider (ctx.args {fulfillmentId}). fulfillment_submit_input
-- says whether it may be (released, not canceled or failed: its state machine) and answers one submitted before as it
-- is (idempotent). The manual provider (code 'manual': staff ship it themselves, reporting shipped / delivered /
-- failed from the Fulfillments view) takes it at once: 'submitted'. returns fulfillment_admin.
-- CM404 unknown, RR409 not submittable, CM409 a provider with no adapter.
declare
  v_id uuid := (ctx -> 'args' ->> 'fulfillmentId')::uuid;
  v_read jsonb := commerce.fulfillment_submit_input(v_id);
begin
  if v_read ? 'submitted' then
    return v_read -> 'fulfillment';
  end if;
  if v_read -> 'input' ->> 'providerCode' <> 'manual' then
    raise exception using errcode = 'CM409', message = format('There is no adapter for the fulfillment provider %s', v_read -> 'input' ->> 'providerCode');
  end if;
  update commerce.fulfillment set status = 'submitted' where id = v_id and status = 'requested';
  return commerce.fulfillment_admin(v_id);
end
