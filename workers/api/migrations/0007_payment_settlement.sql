-- Phase 5: verified identity and immutable manual-settlement ledger.
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
ALTER TABLE memberships ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1));
ALTER TABLE payment_ledger ADD COLUMN applied_minor INTEGER NOT NULL DEFAULT 0 CHECK (applied_minor >= 0);
ALTER TABLE payment_ledger ADD COLUMN change_minor INTEGER NOT NULL DEFAULT 0 CHECK (change_minor >= 0);
ALTER TABLE payment_ledger ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'MANUAL_RECORDED' CHECK (verification_status IN ('MANUAL_RECORDED','VERIFIED','REVERSED'));
ALTER TABLE payment_ledger ADD COLUMN recorded_by_name TEXT;
ALTER TABLE payment_ledger ADD COLUMN source TEXT NOT NULL DEFAULT 'CLOUDFLARE_WORKER';
ALTER TABLE payment_ledger ADD COLUMN settlement_key TEXT;
ALTER TABLE payment_ledger ADD COLUMN payment_index INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_ledger_settlement_item ON payment_ledger(business_id,settlement_key,payment_index) WHERE settlement_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_ledger_order_created ON payment_ledger(business_id,order_id,created_at);
CREATE TABLE IF NOT EXISTS settlement_requests (
  idempotency_key TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (business_id,order_id) REFERENCES orders(business_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_settlement_requests_order ON settlement_requests(business_id,order_id,created_at);
