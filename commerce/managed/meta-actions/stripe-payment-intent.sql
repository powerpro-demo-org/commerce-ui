-- Stripe told us about a PaymentIntent (received fact stripe.payment_intent, ctx.payload = the Stripe event): write it on
-- our payment in the receiving transaction. succeeded: captured (by us -- a response we lost -- or in the dashboard);
-- canceled: the authorization was voided or expired. Other types change nothing; payments that aren't ours are
-- ignored (the functions answer false). A rule refusing it (CM4xx) can't change on a retry: logged, not failed.
declare
  v_event jsonb := ctx -> 'payload';
  v_intent jsonb := v_event -> 'data' -> 'object';
  v_charge text := case jsonb_typeof(v_intent -> 'latest_charge')
                     when 'string' then v_intent ->> 'latest_charge'
                     when 'object' then v_intent -> 'latest_charge' ->> 'id'
                   end;
begin
  case v_event ->> 'type'
    when 'payment_intent.succeeded' then
      perform commerce.payment_record_external_capture(v_intent ->> 'id', (v_intent ->> 'amount_received')::bigint, v_charge);
    when 'payment_intent.canceled' then
      perform commerce.payment_record_canceled(v_intent ->> 'id');
    else
      null;
  end case;
  return null;
exception when others then
  if sqlstate like 'CM4%' then
    raise warning 'Stripe event % (%) refused: %', v_event ->> 'id', v_event ->> 'type', sqlerrm;
    return null;
  end if;
  raise;
end
