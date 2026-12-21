-- Customer refund idempotency: one immutable financial refund per request key.
CREATE UNIQUE INDEX IF NOT EXISTS idx_refunds_idempotency
ON business_records (business_id, json_extract(data_json, '$.idempotencyKey'))
WHERE record_type = 'refunds' AND json_extract(data_json, '$.idempotencyKey') IS NOT NULL;
