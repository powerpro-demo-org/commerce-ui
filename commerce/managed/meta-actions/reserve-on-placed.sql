-- An order was placed (draft -> pending): choose where it ships from and hold its stock (order_reserve_inventory), in
-- the transaction that placed it -- out of stock refuses the placing (CM409) and rolls it all back, unless its channel
-- manages it: that order already happened, so it never fails for stock. An order the marketplace fulfills itself holds nothing.
declare
  v_order jsonb := ctx -> 'payload';
begin
  if not coalesce((v_order ->> 'fulfilled_by_channel')::boolean, false) then
    perform commerce.order_reserve_inventory((v_order ->> 'id')::uuid);
  end if;
  return null;
end
