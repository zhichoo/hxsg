import { db } from '../db.js';

// GM module schema. Imported for side effects by every admin submodule so the
// tables and account columns exist before any admin query runs.

const accountCols = new Set(
  (db.prepare('PRAGMA table_info(accounts)').all() as unknown as Array<{ name: string }>).map(
    (c) => c.name,
  ),
);

const newAccountCols: Array<[string, string]> = [
  ['gm_role', 'TEXT'],
  ['status', "TEXT NOT NULL DEFAULT 'active'"],
  ['ban_reason', 'TEXT'],
  ['banned_until', 'INTEGER'],
  ['admin_note', 'TEXT'],
];

for (const [col, def] of newAccountCols) {
  if (!accountCols.has(col)) {
    db.exec(`ALTER TABLE accounts ADD COLUMN ${col} ${def}`);
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS gm_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    ip TEXT,
    user_agent TEXT,
    revoked_at INTEGER,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_gm_sessions_account ON gm_sessions(account_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_gm_sessions_token ON gm_sessions(token_hash);

  CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operator_id INTEGER NOT NULL,
    operator_name TEXT NOT NULL,
    operator_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    before_json TEXT,
    after_json TEXT,
    result TEXT NOT NULL DEFAULT 'success',
    error TEXT,
    ip TEXT,
    user_agent TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_audit_operator ON admin_audit_logs(operator_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_audit_action ON admin_audit_logs(action, created_at DESC);

  CREATE TABLE IF NOT EXISTS game_configs (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_by INTEGER,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS game_activities (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    starts_at INTEGER,
    ends_at INTEGER,
    config_json TEXT NOT NULL DEFAULT '{}',
    updated_by INTEGER,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS game_content_overrides (
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    updated_by INTEGER,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (entity_type, entity_id)
  );

  CREATE INDEX IF NOT EXISTS idx_content_overrides_type ON game_content_overrides(entity_type);
`);

// Bootstrap roles for GM accounts created before this module existed.
db.exec(`
  UPDATE accounts SET gm_role = 'super_admin'
  WHERE is_gm = 1 AND gm_role IS NULL
    AND id = (SELECT MIN(id) FROM accounts WHERE is_gm = 1);

  UPDATE accounts SET gm_role = 'admin'
  WHERE is_gm = 1 AND gm_role IS NULL;
`);
