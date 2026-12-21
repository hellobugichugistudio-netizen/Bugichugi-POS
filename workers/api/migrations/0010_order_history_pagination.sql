-- Efficient tenant-scoped cursor pagination for finance and historical order reports.
CREATE INDEX IF NOT EXISTS idx_orders_business_created_id
ON orders(business_id, created_at DESC, id DESC);
