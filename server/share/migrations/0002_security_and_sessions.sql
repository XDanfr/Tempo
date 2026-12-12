-- Security & session hardening: passkey labels, session metadata & expiry index, challenge kinds, rate limits.
ALTER TABLE passkeys ADD COLUMN label TEXT;

ALTER TABLE sessions ADD COLUMN id TEXT;
ALTER TABLE sessions ADD COLUMN device_name TEXT;
ALTER TABLE sessions ADD COLUMN created_at INTEGER;
ALTER TABLE sessions ADD COLUMN last_used_at INTEGER;
UPDATE sessions SET id = substr(token_hash, 1, 16) WHERE id IS NULL;
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS sessions_id ON sessions (id);

ALTER TABLE challenges ADD COLUMN kind TEXT;

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_reset ON rate_limits (reset_at);
