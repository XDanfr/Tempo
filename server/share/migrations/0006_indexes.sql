-- Secondary indexes for account cleanup, cron expiry sweeps, and lookups (GH #151).
CREATE INDEX IF NOT EXISTS challenges_expiry ON challenges (expires_at);
CREATE INDEX IF NOT EXISTS challenges_user ON challenges (user_id);
CREATE INDEX IF NOT EXISTS friend_requests_to ON friend_requests (to_account);
CREATE INDEX IF NOT EXISTS friendships_friend ON friendships (friend_id);
CREATE INDEX IF NOT EXISTS invites_expiry ON invites (expires_at);
CREATE INDEX IF NOT EXISTS invites_account ON invites (account_id);
CREATE INDEX IF NOT EXISTS key_wraps_expiry ON key_wraps (expires_at);
CREATE INDEX IF NOT EXISTS key_wraps_from ON key_wraps (from_account);
CREATE INDEX IF NOT EXISTS key_wraps_context ON key_wraps (context_id);
CREATE INDEX IF NOT EXISTS messages_sender ON messages (sender_id);
