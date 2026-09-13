import { pool, db } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { sql, eq, and } from 'drizzle-orm';
import { ACHIEVEMENTS_CATALOG, revokeAchievement } from '../api/_lib/conquistas-service.js';
import { calculateAlunoBalances, calculateOfficialRanking, registerLedgerEntry } from '../api/_lib/gamification-ledger-service.js';

interface RevocationRecord {
  alunoId: string;
  alunoNome: string;
  conquistaId: string;
  titulo: string;
  pontosXp: number;
  motivo: string;
}

export async function executarCorrecaoDefinitiva5() {
  console.log('================================================================');
  console.log('CORREÇÃO DEFINITIVA Nº 5 — REVOGAÇÃO DE CONQUISTAS ILEGÍTIMAS');
  console.log('================================================================\n');

  // 1. Obter alunos, medalhas, checkins, faltas e metas
  const students = await db.select().from(schema.alunos);
  const medals = await db.select().from(schema.historicoMedalhas);
  const checkins = await db.select().from(schema.checkins).where(sql`lower(status) IN ('confirmado', 'confirmada', 'aprovado')`);
  const justs = await db.select().from(schema.justificativasFaltas).where(sql`lower(status) = 'aprovada'`);
  const metas = await db.select().from(schema.metasAlunos);
  const conquistas = await db.select().from(schema.conquistasAlunos);

  console.log(`Carregados: ${students.length} alunos, ${medals.length} medalhas, ${checkins.length} checkins, ${justs.length} faltas abonadas, ${metas.length} metas.`);

  // Consolidar datas de treino por aluno
  const datasTreinosByAluno = new Map<string, Set<string>>();
  for (const c of checkins) {
    const aid = String(c.alunoId || '').trim();
    if (!aid) continue;
    const dStr = c.dataHora ? String(c.dataHora).slice(0, 10) : ((c.rawCheckin as any)?.data || '');
    if (dStr) {
      if (!datasTreinosByAluno.has(aid)) datasTreinosByAluno.set(aid, new Set());
      datasTreinosByAluno.get(aid)!.add(dStr);
    }
  }
  for (const j of justs) {
    const aid = String(j.alunoId || '').trim();
    if (!aid) continue;
    const dStr = j.dataFalta || (j.rawJustificativa as any)?.data || '';
    if (dStr) {
      if (!datasTreinosByAluno.has(aid)) datasTreinosByAluno.set(aid, new Set());
      datasTreinosByAluno.get(aid)!.add(dStr);
    }
  }

  // Identificar conquistas ilegítimas
  const revokingList: RevocationRecord[] = [];

  for (const st of students) {
    const aid = String(st.id);
    const raw = st.rawStudent || {};

    // Medalhas ativas
    const sMedals = medals.filter(
      (m) =>
        (String(m.alunoId) === aid || (st.userId && String(m.alunoId) === String(st.userId))) &&
        m.status !== 'revogada'
    );
    const gold = sMedals.filter((m) => String(m.tipo || '').toLowerCase() === 'ouro').length;
    const silver = sMedals.filter((m) => String(m.tipo || '').toLowerCase() === 'prata').length;
    const bronze = sMedals.filter((m) => {
      const t = String(m.tipo || '').toLowerCase();
      return t !== 'ouro' && t !== 'prata';
    }).length;
    const totalMedalhas = sMedals.length;

    // Treinos válidos
    const dSet = new Set(datasTreinosByAluno.get(aid) || []);
    const rawCheckins = Array.isArray(raw.checkins) ? raw.checkins : [];
    for (const d of rawCheckins) {
      if (typeof d === 'string' && d.trim()) dSet.add(d.trim());
    }
    const totalTreinos = dSet.size;

    // Metas concluídas
    const sMetas = metas.filter(
      (m) =>
        (String(m.alunoId) === aid || (st.userId && String(m.alunoId) === String(st.userId))) &&
        (m.status === 'concluida' || (m.rawGoal as any)?.status === 'concluida')
    );
    const metasConcluidasCount = sMetas.length;

    // Conquistas ativas deste aluno
    const sConquistas = conquistas.filter(
      (c) => c.alunoId === aid && c.desbloqueado && !c.revogada && c.status !== 'revogada'
    );

    for (const ca of sConquistas) {
      const def = ACHIEVEMENTS_CATALOG.find((d) => d.id === ca.conquistaId);
      if (!def || !def.automatica) continue;

      const evalRes = def.checkUnlocked({
        totalTreinos,
        checkinDates: Array.from(dSet),
        totalMedalhas,
        medalhasOuro: gold,
        medalhasPrata: silver,
        medalhasBronze: bronze,
        streaks: { dias: totalTreinos, semanas: Math.floor(totalTreinos / 3), recorde: totalTreinos },
        aluno: { ...st, ...raw },
        metasConcluidasCount,
      });

      if (!evalRes.unlocked) {
        revokingList.push({
          alunoId: aid,
          alunoNome: st.nome,
          conquistaId: ca.conquistaId,
          titulo: ca.titulo || def.titulo,
          pontosXp: ca.pontosXp || def.pontosXP,
          motivo: `Condição do catálogo não atendida: Treinos=${totalTreinos}, Medalhas=${totalMedalhas} (Ouro=${gold}, Prata=${silver}, Bronze=${bronze}), Metas=${metasConcluidasCount}`,
        });
      }
    }
  }

  console.log(`\nIdentificadas ${revokingList.length} conquistas ilegítimas para revogação.\n`);

  let totalXpRevogado = 0;
  let totalRevogadasSucesso = 0;

  for (const item of revokingList) {
    try {
      const res = await revokeAchievement({
        alunoId: item.alunoId,
        conquistaId: item.conquistaId,
        authorId: '1',
        authorNome: 'Auditoria Correção nº 5',
        autorTipo: 'admin',
        motivo: item.motivo,
      });

      if (res.success) {
        totalRevogadasSucesso++;
        totalXpRevogado += item.pontosXp;
        console.log(
          `[REVOGADA] Aluno: ${item.alunoNome.padEnd(32)} | Conquista: ${item.conquistaId.padEnd(20)} | -${item.pontosXp} XP ${res.alreadyRevoked ? '(já estava revogada)' : ''}`
        );
      }
    } catch (e: any) {
      console.error(`[ERRO AO REVOGAR] ${item.alunoNome} - ${item.conquistaId}:`, e?.message || e);
    }
  }

  console.log(`\nResumo da Revogação:`);
  console.log(`- Conquistas revogadas com sucesso: ${totalRevogadasSucesso}`);
  console.log(`- Total de XP estornado no Ledger: -${totalXpRevogado} XP\n`);

  // 2. Garantir lançamento do treino de Carlos Wesllet Ferreira Reis (ID 416)
  console.log('--- Verificação e Lançamento de Treino de Carlos Wesllet Ferreira Reis (ID 416) ---');
  const carlosCheckin = checkins.find((c) => String(c.alunoId) === '416' || c.id === 'chk-aluno-357-2026-08-31');
  if (carlosCheckin) {
    const dataStr = carlosCheckin.dataHora ? String(carlosCheckin.dataHora).slice(0, 10) : '2026-08-31';
    const cEntry = await registerLedgerEntry({
      alunoId: '416',
      tipoEvento: 'CHECKIN_CONFIRMADO',
      categoria: 'presenca',
      deltaXp: 50,
      natureza: 'CREDITO_PROGRESSAO',
      idempotencyKey: `treino:416:${dataStr}`,
      referenciaTipo: 'checkin',
      referenciaId: carlosCheckin.id,
      descricao: `Presença confirmada no treino - ${dataStr}`,
      autorId: '1',
      autorNome: 'Reconciliação Correção nº 5',
      metadata: { checkinId: carlosCheckin.id, data: dataStr },
    });
    const cBalances = await calculateAlunoBalances(db, '416');
    console.log(`Treino de Carlos Wesllet registrado no Ledger (ID ${cEntry.entry?.id}, XP +50, novoSaldo: ${cBalances.xpProgressaoValido}).`);
  }

  // 3. Recalcular e verificar o ranking oficial pós-correção
  console.log('\n--- RANKING OFICIAL ATUALIZADO PÓS-REVOGAÇÃO (calculateOfficialRanking) ---');
  const officialRanking = await calculateOfficialRanking(db);
  console.table(
    officialRanking.slice(0, 15).map((r) => ({
      Pos: r.posicao,
      AlunoId: r.alunoId,
      Nome: r.nome,
      Faixa: r.faixa,
      XP: r.xpProgressaoValido,
      Nivel: r.nivel,
      CompXP: r.pontosCompeticao,
      Treinos: r.totalTreinos,
      Ouro: r.medalhasOuro,
      Prata: r.medalhasPrata,
      Bronze: r.medalhasBronze,
    }))
  );

  return {
    totalRevogadasSucesso,
    totalXpRevogado,
    officialRanking,
  };
}

// Execução direta via CLI
if (process.argv[1]?.endsWith('executar-correcao-definitiva-5.ts')) {
  executarCorrecaoDefinitiva5()
    .catch((err) => {
      console.error('Falha fatal na execução da Correção 5:', err);
      process.exit(1);
    })
    .finally(() => pool.end());
}
