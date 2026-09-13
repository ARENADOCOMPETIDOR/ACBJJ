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
    const validUserIds = new Set<string>();
    if (a.user_id) validUserIds.add(String(a.user_id));
    if (a.raw_student?.usuarioId) validUserIds.add(String(a.raw_student.usuarioId));
    if (a.raw_student?.userId) validUserIds.add(String(a.raw_student.userId));
    if (a.raw_student?.uid) validUserIds.add(String(a.raw_student.uid));

    // Checkins deste aluno: aluno_id bate com alunos.id OU user_id bate com users.id deste aluno
    const sCheckins = checkins.filter(c => 
      String(c.aluno_id) === aid || 
      (c.user_id && validUserIds.has(String(c.user_id)))
    );
    const sJusts = justs.filter(j => 
      String(j.aluno_id) === aid || 
      (j.user_id && validUserIds.has(String(j.user_id)))
    );
    const sMedals = medals.filter(m => String(m.aluno_id) === aid);
    
    // Ledger entries for this student
    const sLedger = ledger.filter(l => String(l.aluno_id) === aid || validUserIds.has(String(l.aluno_id)));
    const chkEntries = sLedger.filter(l => l.tipo_evento === 'CHECKIN_CONFIRMADO' || l.referencia_tipo === 'checkin');
    const justEntries = sLedger.filter(l => l.tipo_evento === 'FALTA_JUSTIFICADA_APROVADA' || l.referencia_tipo === 'justificativa');
    
    // Para medalhas: contar créditos líquidos (concessões ativas menos estornos)
    const medalCreditEntries = sLedger.filter(l => l.tipo_evento?.startsWith('MEDALHA_') || (l.referencia_tipo === 'medalha' && Number(l.delta_xp) > 0));
    const medalReversalEntries = sLedger.filter(l => l.tipo_evento === 'ESTORNO_MEDALHA' || (l.referencia_tipo === 'medalha' && Number(l.delta_xp) < 0));
    const netMedalEntriesCount = Math.max(0, medalCreditEntries.length - medalReversalEntries.length);

    const streakEntries = sLedger.filter(l => l.tipo_evento === 'STREAK_SEMANAL_BONUS' || l.referencia_tipo === 'streak');
    const achEntries = sLedger.filter(l => (l.tipo_evento === 'CONQUISTA_DESBLOQUEADA' || l.referencia_tipo === 'conquista') && Number(l.delta_xp) > 0);

    const totalXp = sLedger.reduce((acc, l) => acc + Number(l.delta_xp), 0);

    const chkDiff = sCheckins.length - chkEntries.length;
    const justDiff = sJusts.length - justEntries.length;
    const medalDiff = sMedals.length - netMedalEntriesCount;

    if (chkDiff !== 0 || justDiff !== 0 || medalDiff !== 0) {
      discrepancies++;
    }

    console.log(
      `Aluno ID ${aid.padEnd(4)} | ${a.nome.slice(0, 24).padEnd(25)} | ` +
      `Chk: ${sCheckins.length} (Ledger: ${chkEntries.length}) [diff: ${chkDiff}] | ` +
      `Just: ${sJusts.length} (Ledger: ${justEntries.length}) [diff: ${justDiff}] | ` +
      `Med: ${sMedals.length} (Ledger: ${netMedalEntriesCount}) [diff: ${medalDiff}] | ` +
      `Streak: ${streakEntries.length} | Ach: ${achEntries.length} | XP: ${totalXp}`
    );
  }

  console.log(`\nTotal de alunos com discrepâncias de contagem direta: ${discrepancies}`);
}

audit()
  .catch(err => console.error(err))
  .finally(() => pool.end());
