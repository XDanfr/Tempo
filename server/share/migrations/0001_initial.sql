-- Baseline schema for Tempo share service (initial production state).
CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  body BLOB,
  size INTEGER NOT NULL,
  owner_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  deleted_at INTEGER,
  account_id TEXT
);
CREATE INDEX IF NOT EXISTS shares_expiry ON shares (expires_at);
CREATE INDEX IF NOT EXISTS shares_deleted ON shares (deleted_at);
CREATE INDEX IF NOT EXISTS shares_account ON shares (account_id);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  profile BLOB,
  profile_rev INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  recovery_vault TEXT
);

CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  alg INTEGER NOT NULL,
  sign_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  wrapped_vault TEXT
);
CREATE INDEX IF NOT EXISTS passkeys_account ON passkeys (account_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account_id);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  user_id TEXT,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vaults (
  account_id TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  body BLOB NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS friend_requests (
  id TEXT PRIMARY KEY,
  from_account TEXT NOT NULL,
  to_account TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (from_account, to_account)
);

CREATE TABLE IF NOT EXISTS friendships (
  account_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, friend_id)
);

CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name_blob BLOB NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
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

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  body_blob BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_thread_time ON messages (thread_id, created_at);
CREATE INDEX IF NOT EXISTS messages_expiry ON messages (expires_at);

CREATE TABLE IF NOT EXISTS handles (
  handle TEXT PRIMARY KEY,
  account_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS handles_account ON handles (account_id);
