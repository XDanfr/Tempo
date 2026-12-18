-- Group revocation tracking and per-group rotatable invite tokens.
-- Additive only; existing groups with invite_token = NULL are lazily
-- backfilled by the Worker when listed.
ALTER TABLE groups ADD COLUMN invite_token TEXT;

CREATE TABLE IF NOT EXISTS group_revocations (
  group_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  revoked_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, account_id)
);
CREATE INDEX IF NOT EXISTS group_revocations_account ON group_revocations (account_id);
