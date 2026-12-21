-- Prevent a retried supplier payment from being recorded twice within a workspace.
CREATE UNIQUE INDEX IF NOT EXISTS idx_supplier_payments_idempotency
ON business_records (business_id, json_extract(data_json, '$.idempotencyKey'))
WHERE record_type = 'supplierPayments' AND json_extract(data_json, '$.idempotencyKey') IS NOT NULL;
