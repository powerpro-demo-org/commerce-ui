-- Nightly (fact inventory.sales_refresh_due): every inventory level's avg_daily_sales, from the last 28 days of orders
-- (commerce.inventory_level_refresh_sales). Days of cover on the Catalog & stock board read it.
begin
  perform commerce.inventory_level_refresh_sales();
  return null;
end
