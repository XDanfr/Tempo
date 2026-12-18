-- Short grace window for previous session tokens during multi-tab rotation.
-- Additive only; existing sessions have prev_token_hash = NULL and prev_expires_at = NULL.
ALTER TABLE sessions ADD COLUMN prev_token_hash TEXT;
ALTER TABLE sessions ADD COLUMN prev_expires_at INTEGER;
CREATE INDEX IF NOT EXISTS sessions_prev_token ON sessions (prev_token_hash);
