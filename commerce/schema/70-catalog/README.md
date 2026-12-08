# 70-catalog — catalog reads

STABLE functions that read the catalog tables and return the storefront DTOs as jsonb (camelCase,
money as decimal strings). Prices are chosen by `60-calc/price/select_price` — this folder only
gathers its inputs. One function per file.

Entry points, read through commerce's queries on the public door (`managed/queries/`; one call = one round trip):
`store_regions()`, `store_products(region_id, country, limit, offset)`, `store_product(handle, region_id, country)`.

Business errors raise SQLSTATE `CM400` / `CM404` (the HTTP status is in the code: the platform's RowRuleError);
their MESSAGE is shown to the caller and must not contain " - ".
