-- Stripe told us about a refund (received fact stripe.refund, ctx.payload = the Stripe event): a succeeded one is
-- recorded on our payment -- ours (metadata.refund_id, still pending) becomes succeeded, one made in the dashboard is
-- recorded with reason 'provider'. Pending / failed ones change nothing yet. Payments that aren't ours are ignored.
-- A rule refusing it (CM4xx) can't change on a retry: logged, not failed.
declare
  v_event jsonb := ctx -> 'payload';
  v_refund jsonb := v_event -> 'data' -> 'object';
  v_intent text := case jsonb_typeof(v_refund -> 'payment_intent')
                     when 'string' then v_refund ->> 'payment_intent'
                     when 'object' then v_refund -> 'payment_intent' ->> 'id'
                   end;
begin
  if v_refund ->> 'status' = 'succeeded' and v_intent is not null then
    perform commerce.payment_record_external_refund(v_intent, v_refund ->> 'id', (v_refund ->> 'amount')::bigint,
                                                    nullif(v_refund -> 'metadata' ->> 'refund_id', '')::uuid);
  end if;
  return null;
exception when others then
  if sqlstate like 'CM4%' then
    raise warning 'Stripe event % (%) refused: %', v_event ->> 'id', v_event ->> 'type', sqlerrm;
    return null;
  end if;
  raise;
end
