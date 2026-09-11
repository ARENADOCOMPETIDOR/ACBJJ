import { pool } from '../api/_lib/db.js';
import { registerLedgerEntry, calculateAlunoBalances } from '../api/_lib/gamification-ledger-service.js';

function getISOWeek(dateStr: string) {
  const d = new Date(dateStr);
  d.setUTCHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 4 - (d.getDay() || 7));
  const yearStart = new Date(Date.UTC(d.getFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

async function reconcile() {
  console.log('=== INICIANDO RECONCILIAÇÃO OFICIAL DOS 29 ALUNOS ===');

  const alunos = (await pool.query('SELECT id, nome FROM alunos ORDER BY id ASC')).rows;
  const checkins = (await pool.query("SELECT id, aluno_id, data_hora, status, tipo_checkin FROM checkins WHERE status IN ('confirmado', 'confirmada') AND tipo_checkin = 'aluno' ORDER BY id ASC")).rows;
  const justs = (await pool.query("SELECT id, aluno_id, data_falta, status FROM justificativas_faltas WHERE status = 'aprovada' ORDER BY id ASC")).rows;
  const medals = (await pool.query("SELECT id, aluno_id, tipo, status, evento FROM historico_medalhas WHERE status = 'ativa' ORDER BY id ASC")).rows;

  console.log(`Total de Alunos Reais: ${alunos.length}`);
  console.log(`Total de Checkins Confirmados: ${checkins.length}`);
  console.log(`Total de Faltas Justificadas Aprovadas: ${justs.length}`);
  console.log(`Total de Medalhas Ativas: ${medals.length}`);

  let insertedCount = 0;
  let skippedCount = 0;

  for (const a of alunos) {
    const aid = String(a.id);
    const sCheckins = checkins.filter(c => String(c.aluno_id) === aid);
    const sJusts = justs.filter(j => String(j.aluno_id) === aid);
    const sMedals = medals.filter(m => String(m.aluno_id) === aid);

    // 1. Checkins (+50 XP)
    for (const c of sCheckins) {
      const key = `chk:${c.id}`;
      const res = await registerLedgerEntry({
        alunoId: aid,
        tipoEvento: 'CHECKIN_CONFIRMADO',
        categoria: 'frequencia',
        deltaXp: 50,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey: key,
        referenciaTipo: 'checkin',
        referenciaId: String(c.id),
        descricao: `Presença confirmada no treino (ID: ${c.id})`,
        metadata: { checkinId: c.id, dataHora: c.data_hora }
      });
      if (res.isNew) insertedCount++;
      else skippedCount++;
    }

    // 2. Faltas Justificadas Aprovadas (+50 XP)
    for (const j of sJusts) {
      const key = `just:${j.id}`;
      const res = await registerLedgerEntry({
        alunoId: aid,
        tipoEvento: 'FALTA_JUSTIFICADA_APROVADA',
        categoria: 'frequencia',
        deltaXp: 50,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey: key,
        referenciaTipo: 'justificativa',
        referenciaId: String(j.id),
        descricao: `Falta justificada aprovada (Data: ${j.data_falta})`,
        metadata: { justificativaId: j.id, dataFalta: j.data_falta }
      });
      if (res.isNew) insertedCount++;
      else skippedCount++;
    }

    // 3. Medalhas (Ouro +300, Prata +200, Bronze +150)
    for (const m of sMedals) {
      const key = `medalha:${aid}:${m.id}`;
      const delta = m.tipo === 'ouro' ? 300 : (m.tipo === 'prata' ? 200 : 150);
      const res = await registerLedgerEntry({
        alunoId: aid,
        tipoEvento: `MEDALHA_${String(m.tipo).toUpperCase()}` as any,
        categoria: 'competicao',
        deltaXp: delta,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey: key,
        referenciaTipo: 'medalha',
        referenciaId: String(m.id),
        descricao: `Medalha de ${String(m.tipo).toUpperCase()} (${m.evento || 'Competição'})`,
        metadata: { medalhaId: m.id, tipo: m.tipo, evento: m.evento }
      });
      if (res.isNew) insertedCount++;
      else skippedCount++;
    }

    // 4. Streaks semanais (>=2 treinos na mesma semana ISO geram +25 XP)
    const weeksMap: Record<string, number> = {};
    for (const c of sCheckins) {
      const d = c.data_hora ? new Date(c.data_hora).toISOString().slice(0, 10) : '';
      if (d) {
        const w = getISOWeek(d);
        weeksMap[w] = (weeksMap[w] || 0) + 1;
      }
    }
    for (const [w, count] of Object.entries(weeksMap)) {
      if (count >= 2) {
        const key = `streak:${aid}:${w}`;
        const res = await registerLedgerEntry({
          alunoId: aid,
          tipoEvento: 'STREAK_SEMANAL_BONUS',
          categoria: 'frequencia',
          deltaXp: 25,
          natureza: 'CREDITO_PROGRESSAO',
          idempotencyKey: key,
          referenciaTipo: 'streak',
          referenciaId: w,
          descricao: `Bônus de constância semanal (${w} - ${count} treinos)`,
          metadata: { week: w, count }
        });
        if (res.isNew) insertedCount++;
        else skippedCount++;
      }
    }
  }

  console.log(`\nReconciliação 1 finalizada:`);
  console.log(`- Novos registros inseridos no ledger: ${insertedCount}`);
  console.log(`- Registros existentes ignorados (idempotência): ${skippedCount}`);

  // Teste de Idempotência: rodar novamente e confirmar 0 inserções
  console.log('\n--- VERIFICANDO IDEMPOTÊNCIA (RODANDO SEGUNDA VEZ) ---');
  let insertedSecond = 0;
  let skippedSecond = 0;

  for (const a of alunos) {
    const aid = String(a.id);
    const sCheckins = checkins.filter(c => String(c.aluno_id) === aid);
    const sJusts = justs.filter(j => String(j.aluno_id) === aid);
    const sMedals = medals.filter(m => String(m.aluno_id) === aid);

    for (const c of sCheckins) {
      const res = await registerLedgerEntry({
        alunoId: aid,
        tipoEvento: 'CHECKIN_CONFIRMADO',
        categoria: 'frequencia',
        deltaXp: 50,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey: `chk:${c.id}`,
        descricao: 'Teste'
      });
      if (res.isNew) insertedSecond++; else skippedSecond++;
    }
    for (const j of sJusts) {
      const res = await registerLedgerEntry({
        alunoId: aid,
        tipoEvento: 'FALTA_JUSTIFICADA_APROVADA',
        categoria: 'frequencia',
        deltaXp: 50,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey: `just:${j.id}`,
        descricao: 'Teste'
      });
      if (res.isNew) insertedSecond++; else skippedSecond++;
    }
    for (const m of sMedals) {
      const delta = m.tipo === 'ouro' ? 300 : (m.tipo === 'prata' ? 200 : 150);
      const res = await registerLedgerEntry({
        alunoId: aid,
        tipoEvento: `MEDALHA_${String(m.tipo).toUpperCase()}` as any,
        categoria: 'competicao',
        deltaXp: delta,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey: `medalha:${aid}:${m.id}`,
        descricao: 'Teste'
      });
      if (res.isNew) insertedSecond++; else skippedSecond++;
    }
    const weeksMap: Record<string, number> = {};
    for (const c of sCheckins) {
      const d = c.data_hora ? new Date(c.data_hora).toISOString().slice(0, 10) : '';
      if (d) {
        const w = getISOWeek(d);
        weeksMap[w] = (weeksMap[w] || 0) + 1;
      }
    }
    for (const [w, count] of Object.entries(weeksMap)) {
      if (count >= 2) {
        const res = await registerLedgerEntry({
          alunoId: aid,
          tipoEvento: 'STREAK_SEMANAL_BONUS',
          categoria: 'frequencia',
          deltaXp: 25,
          natureza: 'CREDITO_PROGRESSAO',
          idempotencyKey: `streak:${aid}:${w}`,
          descricao: 'Teste'
        });
        if (res.isNew) insertedSecond++; else skippedSecond++;
      }
    }
  }

  console.log(`Resultado da segunda execução:`);
  console.log(`- Inseridos na 2ª vez: ${insertedSecond} (DEVE SER 0)`);
  console.log(`- Ignorados na 2ª vez: ${skippedSecond}`);

  // Calcular e exibir os 4 saldos oficiais para todos os 29 alunos
  console.log('\n=== BALANÇOS OFICIAIS CALCULADOS DO LEDGER PARA OS 29 ALUNOS ===');
  let totalGeralXp = 0;
  for (const a of alunos) {
    const b = await calculateAlunoBalances(String(a.id));
    totalGeralXp += b.xpProgressaoValido;
    console.log(
      `ID ${String(a.id).padEnd(3)} | ${a.nome.padEnd(36)} | ` +
      `Prog: ${String(b.xpProgressaoValido).padStart(4)} XP | ` +
      `Disp: ${String(b.xpDisponivel).padStart(4)} XP | ` +
      `Gasto: ${String(b.xpGasto).padStart(3)} XP | ` +
      `Res: ${String(b.xpReservado).padStart(3)} XP | ` +
      `Nível ${b.nivel} (${b.tituloNivel}) [${b.totalTransacoes} txs]`
    );
  }
  console.log(`\nTOTAL GERAL DE XP NO SISTEMA: ${totalGeralXp} XP`);
}

reconcile()
  .catch(err => console.error('Erro na reconciliação:', err))
  .finally(async () => {
    await pool.end();
  });
