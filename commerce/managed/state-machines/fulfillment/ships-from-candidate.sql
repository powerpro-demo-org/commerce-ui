-- A new fulfillment ships from one of its order's candidate locations (allocation_candidates: its sales channel's).
begin
  return exists (
    select 1 from commerce.allocation_candidates((ctx #>> '{row,order_id}')::uuid) c
     where c.location_id = (ctx #>> '{row,location_id}')::uuid
  );
end
