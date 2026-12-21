-- Tenant-scoped, idempotent stock movement history for universal catalog products.
CREATE TABLE IF NOT EXISTS universal_stock_movements (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  catalog_item_id TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('OPENING','STOCK_IN','STOCK_OUT','ADJUSTMENT','SALE','SALE_REVERSAL')),
  quantity_delta REAL NOT NULL CHECK (quantity_delta != 0),
  previous_balance REAL NOT NULL CHECK (previous_balance >= 0),
  resulting_balance REAL NOT NULL CHECK (resulting_balance >= 0),
  idempotency_key TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor_user_id TEXT REFERENCES users(id),
  actor_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (business_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_universal_stock_business_item_created
  ON universal_stock_movements(business_id, catalog_item_id, created_at DESC);
