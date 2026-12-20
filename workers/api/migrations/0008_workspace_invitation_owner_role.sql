-- Preserve the legacy ability for the primary owner to invite another owner.
-- Existing invitations are copied unchanged; no user/business data is imported.
ALTER TABLE workspace_invitations RENAME TO workspace_invitations_v1;

CREATE TABLE workspace_invitations (
  token_hash TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  email TEXT NOT NULL COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('owner','admin','manager','cashier','staff')),
  invited_by TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO workspace_invitations (token_hash,business_id,email,role,invited_by,expires_at,accepted_at,created_at)
SELECT token_hash,business_id,email,role,invited_by,expires_at,accepted_at,created_at
FROM workspace_invitations_v1;

DROP TABLE workspace_invitations_v1;

CREATE INDEX IF NOT EXISTS idx_workspace_invites_email ON workspace_invitations(email,expires_at);
