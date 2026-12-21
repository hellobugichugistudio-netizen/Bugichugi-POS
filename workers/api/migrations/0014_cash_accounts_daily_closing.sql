-- Idempotent cash account setup and one immutable daily close per account/date.
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_accounts_idempotency
ON business_records (business_id, json_extract(data_json, '$.idempotencyKey'))
WHERE record_type = 'cashAccounts' AND json_extract(data_json, '$.idempotencyKey') IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_closings_account_date
ON business_records (business_id, json_extract(data_json, '$.accountId'), json_extract(data_json, '$.businessDate'))
WHERE record_type = 'cashClosings' AND json_extract(data_json, '$.accountId') IS NOT NULL AND json_extract(data_json, '$.businessDate') IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_closings_idempotency
ON business_records (business_id, json_extract(data_json, '$.idempotencyKey'))
WHERE record_type = 'cashClosings' AND json_extract(data_json, '$.idempotencyKey') IS NOT NULL;
