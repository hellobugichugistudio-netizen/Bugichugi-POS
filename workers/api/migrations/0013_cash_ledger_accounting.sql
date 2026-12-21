-- Prevent a retried expense request from creating duplicate expense/cashbook rows.
CREATE UNIQUE INDEX IF NOT EXISTS idx_expenses_idempotency
ON business_records (business_id, json_extract(data_json, '$.idempotencyKey'))
WHERE record_type = 'expenses' AND json_extract(data_json, '$.idempotencyKey') IS NOT NULL;

-- Every source transaction may create only one cashbook entry.
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_ledger_source
ON business_records (business_id, json_extract(data_json, '$.sourceType'), json_extract(data_json, '$.sourceId'))
WHERE record_type = 'cashLedger' AND json_extract(data_json, '$.sourceType') IS NOT NULL AND json_extract(data_json, '$.sourceId') IS NOT NULL;
