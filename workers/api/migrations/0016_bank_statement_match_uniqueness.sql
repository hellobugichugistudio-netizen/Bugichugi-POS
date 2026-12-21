-- Prevent a cash/bank ledger entry from being matched to multiple imported statement rows.
-- Existing duplicate matches, if any, must be reviewed before applying this migration.
CREATE UNIQUE INDEX IF NOT EXISTS idx_bank_statement_ledger_match_unique
ON business_records (
  business_id,
  json_extract(data_json, '$.matchedLedgerEntryId')
)
WHERE record_type = 'bankStatementTransactions'
  AND json_extract(data_json, '$.matchedLedgerEntryId') IS NOT NULL;
