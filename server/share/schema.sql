-- Full schema for Tempo share service (EU D1 database).
-- Migrations live in ./migrations/; this file reflects the combined schema.
CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,          -- 128 random bits, base64url
  rev INTEGER NOT NULL,         -- increases on every owner update
  body BLOB,                    -- AES-256-GCM ciphertext (null once deleted)
  size INTEGER NOT NULL,
  owner_hash TEXT NOT NULL,     -- SHA-256 of the owner token
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,  -- 180 days after the last update
  deleted_at INTEGER,           -- tombstone kept 30 days so devices learn it's gone
  account_id TEXT
);
CREATE INDEX IF NOT EXISTS shares_expiry ON shares (expires_at);
CREATE INDEX IF NOT EXISTS shares_deleted ON shares (deleted_at);
CREATE INDEX IF NOT EXISTS shares_account ON shares (account_id);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,          -- 128 random bits, also the WebAuthn user handle
  profile BLOB,                 -- AES-256-GCM ciphertext of the profile, key stays on devices
  profile_rev INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  recovery_vault TEXT,
  identity_pub TEXT,            -- X25519 identity public key, base64url 43 chars (first-write-wins)
  identity_updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,          -- credential ID, base64url
  account_id TEXT NOT NULL,
  public_key TEXT NOT NULL,     -- JWK of the credential's public key
  alg INTEGER NOT NULL,         -- COSE algorithm: -7 (ES256) or -257 (RS256)
  sign_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  wrapped_vault TEXT,
  label TEXT
);
CREATE INDEX IF NOT EXISTS passkeys_account ON passkeys (account_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,  -- SHA-256 of the session token
  account_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  id TEXT,                      -- public session ID for individual device revocation
  device_name TEXT,
  created_at INTEGER,
  last_used_at INTEGER,
  prev_token_hash TEXT,         -- previous token hash kept briefly during rotation grace window
  prev_expires_at INTEGER       -- expiry timestamp (ms) for prev_token_hash
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS sessions_id ON sessions (id);
CREATE INDEX IF NOT EXISTS sessions_prev_token ON sessions (prev_token_hash);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,      -- base64url, single use
  user_id TEXT,                 -- set for sign-up and add-passkey
  expires_at INTEGER NOT NULL,
  kind TEXT
);
CREATE INDEX IF NOT EXISTS challenges_expiry ON challenges (expires_at);
CREATE INDEX IF NOT EXISTS challenges_user ON challenges (user_id);

CREATE TABLE IF NOT EXISTS vaults (
  account_id TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  body BLOB NOT NULL,           -- AES-256-GCM ciphertext of the collection
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS invites_expiry ON invites (expires_at);
CREATE INDEX IF NOT EXISTS invites_account ON invites (account_id);

CREATE TABLE IF NOT EXISTS friend_requests (
  id TEXT PRIMARY KEY,
  from_account TEXT NOT NULL,
  to_account TEXT NOT NULL,
  payload TEXT NOT NULL,        -- requester's profile key, encrypted with the inviter's profile key
  created_at INTEGER NOT NULL,
  UNIQUE (from_account, to_account)
);
CREATE INDEX IF NOT EXISTS friend_requests_to ON friend_requests (to_account);

CREATE TABLE IF NOT EXISTS friendships (
  account_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, friend_id)
);
CREATE INDEX IF NOT EXISTS friendships_friend ON friendships (friend_id);

CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name_blob BLOB NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER,
  invite_token TEXT             -- 128 random bits, base64url; rotated on member removal
);
CREATE INDEX IF NOT EXISTS groups_owner ON groups (owner_id);
CREATE INDEX IF NOT EXISTS groups_deleted ON groups (deleted_at);

CREATE TABLE IF NOT EXISTS group_members (
  group_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  entry_blob BLOB NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, account_id)
);
CREATE INDEX IF NOT EXISTS group_members_account ON group_members (account_id);

CREATE TABLE IF NOT EXISTS group_revocations (
  group_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  revoked_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, account_id)
);
CREATE INDEX IF NOT EXISTS group_revocations_account ON group_revocations (account_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,      -- groupId, or sorted "dm:<minId>:<maxId>"
  sender_id TEXT NOT NULL,
  body_blob BLOB NOT NULL,      -- AES-256-GCM ciphertext (<= 4 KB)
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL   -- auto-deleted after 30 days
);
CREATE INDEX IF NOT EXISTS messages_thread_time ON messages (thread_id, created_at);
CREATE INDEX IF NOT EXISTS messages_expiry ON messages (expires_at);
CREATE INDEX IF NOT EXISTS messages_sender ON messages (sender_id);

CREATE TABLE IF NOT EXISTS handles (
  handle TEXT PRIMARY KEY,      -- lowercase 3..24 [a-z0-9_]
  account_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS handles_account ON handles (account_id);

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
CREATE INDEX IF NOT EXISTS key_wraps_expiry ON key_wraps (expires_at);
CREATE INDEX IF NOT EXISTS key_wraps_from ON key_wraps (from_account);
CREATE INDEX IF NOT EXISTS key_wraps_context ON key_wraps (context_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_reset ON rate_limits (reset_at);

CREATE TABLE IF NOT EXISTS entitlements (
  account_id TEXT PRIMARY KEY,
  plus_active INTEGER NOT NULL DEFAULT 0,
  plus_source TEXT,
  plus_granted_at INTEGER,
  plus_order_ref TEXT,
  plus_seq INTEGER,
  show_plus_badge INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS entitlements_plus_active ON entitlements (plus_active);
CREATE UNIQUE INDEX IF NOT EXISTS entitlements_order_ref ON entitlements (plus_order_ref) WHERE plus_order_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS entitlements_plus_seq ON entitlements (plus_seq) WHERE plus_seq IS NOT NULL;

CREATE TABLE IF NOT EXISTS account_badges (
  account_id TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  granted_by TEXT,
  PRIMARY KEY (account_id, badge_id)
);
CREATE INDEX IF NOT EXISTS account_badges_badge ON account_badges (badge_id);

CREATE TABLE IF NOT EXISTS account_bans (
  account_id TEXT PRIMARY KEY,
  banned_at INTEGER NOT NULL,
  expires_at INTEGER,
  reason TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'social',
  banned_by TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS account_bans_expiry ON account_bans (expires_at);
