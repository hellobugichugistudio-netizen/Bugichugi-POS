-- Daily, tenant-scoped usage guard for the read-only AI assistant.
CREATE TABLE IF NOT EXISTS ai_assistant_usage (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_utc TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (business_id, user_id, day_utc)
);
CREATE INDEX IF NOT EXISTS idx_ai_assistant_usage_day
  ON ai_assistant_usage(day_utc, business_id);
