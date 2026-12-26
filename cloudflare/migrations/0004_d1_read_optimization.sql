-- Reduce repeated audit-log scans without changing or moving data out of Cloudflare D1.
-- Room-state polling seeks only this stream's admission records, then keeps newest events first.
CREATE INDEX IF NOT EXISTS idx_audit_logs_live_stream_created
  ON audit_logs (json_extract(raw_log, '$.streamId'), created_at DESC, acao);

-- Monthly history reads seek by the JSON entity identifier instead of loading all audit rows.
CREATE INDEX IF NOT EXISTS idx_audit_logs_mensalidade_created
  ON audit_logs (CAST(json_extract(raw_log, '$.mensalidadeId') AS TEXT), created_at DESC);

-- Keep legacy monthly history searchable by action without scanning unrelated audit records.
CREATE INDEX IF NOT EXISTS idx_audit_logs_mensalidade_action_created
  ON audit_logs (acao, created_at DESC);
