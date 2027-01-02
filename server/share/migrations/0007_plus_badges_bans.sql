-- Plus entitlements, profile badges, and account moderation bans.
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
