-- X25519 identity keys: published per-account public key (first-write-wins,
-- enforced in the Worker) and the key_wraps mailbox for sealed profile/group
-- keys. Additive only; 0.8.1 clients ignore the new columns/table.
ALTER TABLE accounts ADD COLUMN identity_pub TEXT;        -- base64url, 43 chars
ALTER TABLE accounts ADD COLUMN identity_updated_at INTEGER;

CREATE TABLE IF NOT EXISTS key_wraps (
  id TEXT PRIMARY KEY,
  to_account TEXT NOT NULL,
  from_account TEXT NOT NULL,
  kind TEXT NOT NULL,              -- 'profile-key' | 'group-key'
  context_id TEXT NOT NULL DEFAULT '',  -- '' or groupId
  blob TEXT NOT NULL,              -- 'x1.' + base64url sealed box, opaque
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,     -- created + 180 days; cron-cleaned
  UNIQUE (to_account, from_account, kind, context_id)
);
CREATE INDEX IF NOT EXISTS key_wraps_to ON key_wraps (to_account);
