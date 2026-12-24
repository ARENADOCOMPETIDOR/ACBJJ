-- Atomic per-student gamification operations for Cloudflare D1.
CREATE TABLE IF NOT EXISTS gamification_wallet_locks (
  aluno_id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 0,
  last_operation_id TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS gamification_operations (
  operation_id TEXT PRIMARY KEY,
  aluno_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gamification_operations_aluno
  ON gamification_operations(aluno_id, created_at);
