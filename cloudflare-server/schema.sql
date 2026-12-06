-- LPBrowser Cloud Sync — Cloudflare D1 Schema
-- Strict per-user isolation + software license/seat management (username/email login, expiry, profile quota).

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL,
  username_norm TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL DEFAULT '',
  email_norm TEXT,
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  expires_at INTEGER,
  max_profiles INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  epoch INTEGER NOT NULL DEFAULT 1,
  last_seen_at INTEGER,
  plan_tier TEXT NOT NULL DEFAULT 'starter',
  rules_json TEXT NOT NULL DEFAULT '{}',
  phone TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL DEFAULT '',
  max_devices INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_users_username_norm ON users(username_norm);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_norm ON users(email_norm) WHERE email_norm IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  epoch INTEGER NOT NULL DEFAULT 1,
  device_id TEXT NOT NULL DEFAULT '',
  device_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER,
  updated_at INTEGER NOT NULL,
  card_json TEXT NOT NULL DEFAULT '{}',
  data TEXT NOT NULL DEFAULT '',
  session_rev INTEGER NOT NULL DEFAULT 0,
  session_size INTEGER NOT NULL DEFAULT 0,
  session_blob_key TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_profiles_user ON profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_user_folder ON profiles(user_id, folder);

CREATE TABLE IF NOT EXISTS leases (
  user_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL DEFAULT '',
  member_name TEXT NOT NULL DEFAULT '',
  acquired_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_leases_user_exp ON leases(user_id, expires_at);

CREATE TABLE IF NOT EXISTS proxies (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'socks5',
  country TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  data TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_proxies_user ON proxies(user_id);

CREATE TABLE IF NOT EXISTS folders (
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, name)
);

CREATE TABLE IF NOT EXISTS items (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  data TEXT NOT NULL DEFAULT '',
  package_rev INTEGER NOT NULL DEFAULT 0,
  package_size INTEGER NOT NULL DEFAULT 0,
  package_blob_key TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, kind, id)
);

CREATE INDEX IF NOT EXISTS idx_items_user_kind ON items(user_id, kind);
