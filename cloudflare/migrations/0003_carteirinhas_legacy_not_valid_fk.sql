-- The source PostgreSQL constraint carteirinhas_user_id_users_uid_fk is NOT VALID.
-- Preserve legacy orphan card rows while still requiring a non-null owner key.
-- This table is empty at initial provisioning; the copy also makes this safe to reapply
-- only when the table has no conflicting destination rows.
CREATE TABLE carteirinhas_rebuilt (
  id TEXT PRIMARY KEY NOT NULL,
  credential_id TEXT NOT NULL,
  auth_code TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  user_id TEXT NOT NULL,
  user_nome TEXT NOT NULL,
  user_tipo TEXT,
  foto_perfil TEXT,
  status TEXT,
  validade TEXT,
  registro TEXT,
  qr_token TEXT,
  raw_carteirinha TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO carteirinhas_rebuilt (
  id, credential_id, auth_code, entity_type, entity_id, user_id, user_nome,
  user_tipo, foto_perfil, status, validade, registro, qr_token, raw_carteirinha, updated_at
)
SELECT
  id, credential_id, auth_code, entity_type, entity_id, user_id, user_nome,
  user_tipo, foto_perfil, status, validade, registro, qr_token, raw_carteirinha, updated_at
FROM carteirinhas;

DROP TABLE carteirinhas;
ALTER TABLE carteirinhas_rebuilt RENAME TO carteirinhas;

CREATE UNIQUE INDEX carteirinhas_credential_id_key ON carteirinhas (credential_id);
CREATE UNIQUE INDEX carteirinhas_auth_code_key ON carteirinhas (auth_code);
