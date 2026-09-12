import { pool } from '../api/_lib/db.js';

async function audit() {
  const alunos = (await pool.query('SELECT id, nome, user_id, raw_student FROM alunos ORDER BY id ASC')).rows;
  const checkins = (await pool.query("SELECT id, aluno_id, user_id, data_hora, status, tipo_checkin FROM checkins WHERE status IN ('confirmado', 'confirmada') AND (tipo_checkin = 'aluno' OR tipo_checkin IS NULL)")).rows;
  const justs = (await pool.query("SELECT id, aluno_id, data_falta, status FROM justificativas_faltas WHERE LOWER(status) = 'aprovada'")).rows;
  const medals = (await pool.query("SELECT id, aluno_id, tipo, status FROM historico_medalhas WHERE (status IS NULL OR status = 'ativa') AND status != 'revogada'")).rows;
  const ledger = (await pool.query('SELECT id, aluno_id, tipo_evento, idempotency_key, delta_xp, referencia_tipo, referencia_id FROM xp_ledger')).rows;

  console.log('=== AUDITORIA DE COBERTURA: TABELAS BRUTAS vs LEDGER DE XP ===\n');

  let discrepancies = 0;

  for (const a of alunos) {
    const aid = String(a.id);
    const uid = a.user_id ? String(a.user_id) : null;
    const rawUid = a.raw_student?.usuarioId ? String(a.raw_student.usuarioId) : null;
    const allIds = new Set([aid]);
    if (uid) allIds.add(uid);
    if (rawUid) allIds.add(rawUid);

    const sCheckins = checkins.filter(c => allIds.has(String(c.aluno_id)) || (c.user_id && allIds.has(String(c.user_id))));
    const sJusts = justs.filter(j => allIds.has(String(j.aluno_id)));
    const sMedals = medals.filter(m => allIds.has(String(m.aluno_id)));
    
    // Ledger entries for this student
    const sLedger = ledger.filter(l => allIds.has(String(l.aluno_id)));
    const chkEntries = sLedger.filter(l => l.tipo_evento === 'CHECKIN_CONFIRMADO' || l.referencia_tipo === 'checkin');
    const justEntries = sLedger.filter(l => l.tipo_evento === 'FALTA_JUSTIFICADA_APROVADA' || l.referencia_tipo === 'justificativa');
    const medalEntries = sLedger.filter(l => l.tipo_evento?.startsWith('MEDALHA_') || l.referencia_tipo === 'medalha' || l.referencia_tipo === 'historico_medalha');
    const streakEntries = sLedger.filter(l => l.tipo_evento === 'STREAK_SEMANAL_BONUS' || l.referencia_tipo === 'streak');
    const achEntries = sLedger.filter(l => l.tipo_evento === 'CONQUISTA_DESBLOQUEADA' || l.referencia_tipo === 'conquista');

    const totalXp = sLedger.filter(l => Number(l.delta_xp) > 0).reduce((acc, l) => acc + Number(l.delta_xp), 0);

    const chkDiff = sCheckins.length - chkEntries.length;
    const justDiff = sJusts.length - justEntries.length;
    const medalDiff = sMedals.length - medalEntries.length;

    if (chkDiff !== 0 || justDiff !== 0 || medalDiff !== 0) {
      discrepancies++;
    }

    console.log(
      `Aluno ID ${aid.padEnd(4)} | ${a.nome.slice(0, 24).padEnd(25)} | ` +
      `Chk: ${sCheckins.length} (Ledger: ${chkEntries.length}) [diff: ${chkDiff}] | ` +
      `Just: ${sJusts.length} (Ledger: ${justEntries.length}) [diff: ${justDiff}] | ` +
      `Med: ${sMedals.length} (Ledger: ${medalEntries.length}) [diff: ${medalDiff}] | ` +
      `Streak: ${streakEntries.length} | Ach: ${achEntries.length} | XP: ${totalXp}`
    );
  }

  console.log(`\nTotal de alunos com discrepâncias de contagem direta: ${discrepancies}`);
}

audit()
  .catch(err => console.error(err))
  .finally(() => pool.end());
