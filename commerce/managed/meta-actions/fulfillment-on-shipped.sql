-- A fulfillment shipped: its reserved stock leaves the shelf -- inventory_level.stocked_quantity goes down by the
-- reservations (never below zero: a 3PL whose stock sync already took it off shows less, the safe side) and the
-- reservations go (whether its order has anything left to ship is the order's fulfillment_status, a formula). Inventory
-- levels are locked in id order (order_lock's one order). Goes when inventory is a sum of stock movements (A3).
declare
  v_fulfillment_id uuid := (ctx #>> '{payload,id}')::uuid;
begin
  perform 1
    from commerce.inventory_level l
    join commerce.reservation r on r.inventory_level_id = l.id
    join commerce.fulfillment_item fi on fi.id = r.fulfillment_item_id
   where fi.fulfillment_id = v_fulfillment_id
   order by l.id
     for update of l;

  update commerce.inventory_level l
     set stocked_quantity = greatest(l.stocked_quantity - held.quantity, 0)
    from (
      select r.inventory_level_id, sum(r.quantity) as quantity
        from commerce.reservation r
        join commerce.fulfillment_item fi on fi.id = r.fulfillment_item_id
       where fi.fulfillment_id = v_fulfillment_id
       group by r.inventory_level_id
    ) held
   where l.id = held.inventory_level_id;

  delete from commerce.reservation r using commerce.fulfillment_item fi
   where fi.id = r.fulfillment_item_id and fi.fulfillment_id = v_fulfillment_id;
  return null;
end
