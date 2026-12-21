-- Phase 3: business-record uniqueness and lookup indexes.
CREATE INDEX IF NOT EXISTS idx_business_records_tenant_type_updated ON business_records(business_id, record_type, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_business_category_name_unique
  ON business_records(business_id, lower(json_extract(data_json, '$.name')))
  WHERE record_type = 'categories' AND json_extract(data_json, '$.name') IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_business_table_number_unique
  ON business_records(business_id, lower(json_extract(data_json, '$.tableNumber')))
  WHERE record_type = 'tables' AND json_extract(data_json, '$.tableNumber') IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_business_product_sku_unique
  ON business_records(business_id, lower(json_extract(data_json, '$.sku')))
  WHERE record_type = 'products' AND json_extract(data_json, '$.sku') IS NOT NULL AND json_extract(data_json, '$.sku') != '';
