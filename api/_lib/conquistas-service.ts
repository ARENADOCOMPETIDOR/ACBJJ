import { db } from './db.js';
import * as schema from './schema.js';
import { eq, and, or, inArray, desc, sql, isNull } from 'drizzle-orm';
import {
  registerLedgerEntry,
  registerLedgerReversal,
  calculateAlunoBalances,
} from './gamification-ledger-service.js';

export interface AchievementDefinition {
  id: string;
  titulo: string;
  descricao: string;
  icone: string;
  categoria: 'frequencia' | 'competicao' | 'graduacao' | 'avaliacao' | 'metas' | 'especial';
  pontosXP: number;
  progressoTotal: number;
  raridade: 'comum' | 'rara' | 'epica' | 'lendaria';
  badgeCor: string;
  recompensaTitulo?: string;
  automatica: boolean;
  checkUnlocked: (context: {
    totalTreinos: number;
    checkinDates: string[];
    streaks: { dias: number; semanas: number; recorde: number };
    totalMedalhas: number;
    medalhasOuro: number;
    medalhasPrata: number;
    medalhasBronze: number;
    metasConcluidasCount: number;
    aluno: any;
  }) => { unlocked: boolean; progresso: number };
}

/**
 * Catálogo Canônico Oficial de Conquistas da Arena do Competidor / ACBJJ
 * 15 Conquistas Estáveis e Determinísticas
 */
export const ACHIEVEMENTS_CATALOG: AchievementDefinition[] = [
  {
    id: 'primeiro_passo',
    titulo: 'Primeiro Passo no Tatame',
    descricao: 'Realizou seu 1º treino oficial na Arena do Competidor.',
    icone: 'flame',
    categoria: 'frequencia',
    pontosXP: 50,
    progressoTotal: 1,
    raridade: 'comum',
    badgeCor: 'emerald',
    recompensaTitulo: 'Novato Dedicado',
    automatica: true,
    checkUnlocked: ({ totalTreinos }) => ({
      unlocked: totalTreinos >= 1,
      progresso: Math.min(totalTreinos, 1),
    }),
  },
  {
    id: 'disciplina_10',
    titulo: 'Disciplina de Aço',
    descricao: 'Completou 10 treinos registrados na academia.',
    icone: 'shield',
    categoria: 'frequencia',
    pontosXP: 100,
    progressoTotal: 10,
    raridade: 'comum',
    badgeCor: 'blue',
    recompensaTitulo: 'Disciplinado',
    automatica: true,
    checkUnlocked: ({ totalTreinos }) => ({
      unlocked: totalTreinos >= 10,
      progresso: Math.min(totalTreinos, 10),
    }),
  },
  {
    id: 'dedicacao_25',
    titulo: 'Guerreiro Constante',
    descricao: 'Alcançou a marca de 25 treinos realizados.',
    icone: 'zap',
    categoria: 'frequencia',
    pontosXP: 200,
    progressoTotal: 25,
    raridade: 'rara',
    badgeCor: 'amber',
    recompensaTitulo: 'Constante',
    automatica: true,
    checkUnlocked: ({ totalTreinos }) => ({
      unlocked: totalTreinos >= 25,
      progresso: Math.min(totalTreinos, 25),
    }),
  },
  {
    id: 'foco_50',
    titulo: 'Caminho do Guerreiro',
    descricao: 'Atingiu 50 treinos concluídos com honra.',
    icone: 'flame',
    categoria: 'frequencia',
    pontosXP: 350,
    progressoTotal: 50,
    raridade: 'rara',
    badgeCor: 'orange',
    recompensaTitulo: 'Veterano em Ascensão',
    automatica: true,
    checkUnlocked: ({ totalTreinos }) => ({
      unlocked: totalTreinos >= 50,
      progresso: Math.min(totalTreinos, 50),
    }),
  },
  {
    id: 'centuriao_100',
    titulo: 'Centurião do Tatame',
    descricao: 'Conquistou a marca épica de 100 treinos registrados!',
    icone: 'award',
    categoria: 'frequencia',
    pontosXP: 600,
    progressoTotal: 100,
    raridade: 'epica',
    badgeCor: 'purple',
    recompensaTitulo: 'Centurião ACBJJ',
    automatica: true,
    checkUnlocked: ({ totalTreinos }) => ({
      unlocked: totalTreinos >= 100,
      progresso: Math.min(totalTreinos, 100),
    }),
  },
  {
    id: 'mestre_presenca_200',
    titulo: 'Lenda da Frequência',
    descricao: 'Ultrapassou 200 treinos concluídos. Exemplo para a academia!',
    icone: 'star',
    categoria: 'frequencia',
    pontosXP: 1000,
    progressoTotal: 200,
    raridade: 'lendaria',
    badgeCor: 'gold',
    recompensaTitulo: 'Imparável',
    automatica: true,
    checkUnlocked: ({ totalTreinos }) => ({
      unlocked: totalTreinos >= 200,
      progresso: Math.min(totalTreinos, 200),
    }),
  },
  {
    id: 'primeira_medalha',
    titulo: 'Primeiro Pódio',
    descricao: 'Conquistou sua 1ª medalha em campeonatos oficiais ou internos.',
    icone: 'trophy',
    categoria: 'competicao',
    pontosXP: 150,
    progressoTotal: 1,
    raridade: 'comum',
    badgeCor: 'amber',
    recompensaTitulo: 'Medalhista',
    automatica: true,
    checkUnlocked: ({ totalMedalhas }) => ({
      unlocked: totalMedalhas >= 1,
      progresso: Math.min(totalMedalhas, 1),
    }),
  },
  {
    id: 'ouro_puro',
    titulo: 'Campeão Dourado',
    descricao: 'Subiu no lugar mais alto do pódio e conquistou 1 Medalha de Ouro!',
    icone: 'trophy',
    categoria: 'competicao',
    pontosXP: 300,
    progressoTotal: 1,
    raridade: 'rara',
    badgeCor: 'yellow',
    recompensaTitulo: 'Campeão Dourado',
    automatica: true,
    checkUnlocked: ({ medalhasOuro }) => ({
      unlocked: medalhasOuro >= 1,
      progresso: Math.min(medalhasOuro, 1),
    }),
  },
  {
    id: 'triplice_coroa',
    titulo: 'Tríplice Coroa',
    descricao: 'Possui pelo menos 1 Ouro, 1 Prata e 1 Bronze em sua carreira.',
    icone: 'medal',
    categoria: 'competicao',
    pontosXP: 450,
    progressoTotal: 3,
    raridade: 'epica',
    badgeCor: 'purple',
    recompensaTitulo: 'Mestre dos Pódios',
    automatica: true,
    checkUnlocked: ({ medalhasOuro, medalhasPrata, medalhasBronze }) => {
      const hasGold = medalhasOuro >= 1;
      const hasSilver = medalhasPrata >= 1;
      const hasBronze = medalhasBronze >= 1;
      const count = (hasGold ? 1 : 0) + (hasSilver ? 1 : 0) + (hasBronze ? 1 : 0);
      return {
        unlocked: hasGold && hasSilver && hasBronze,
        progresso: count,
      };
    },
  },
  {
    id: 'colecionador_ouro',
    titulo: 'Soberano do Tatame',
    descricao: 'Colecionou 3 ou mais Medalhas de Ouro em torneios.',
    icone: 'award',
    categoria: 'competicao',
    pontosXP: 800,
    progressoTotal: 3,
    raridade: 'lendaria',
    badgeCor: 'gold',
    recompensaTitulo: 'Soberano',
    automatica: true,
    checkUnlocked: ({ medalhasOuro }) => ({
      unlocked: medalhasOuro >= 3,
      progresso: Math.min(medalhasOuro, 3),
    }),
  },
  {
    id: 'chama_ativa',
    titulo: 'Chama do Guerreiro',
    descricao: 'Manteve sequência de treinos ativos por 3 semanas consecutivas.',
    icone: 'flame',
    categoria: 'frequencia',
    pontosXP: 150,
    progressoTotal: 3,
    raridade: 'comum',
    badgeCor: 'orange',
    recompensaTitulo: 'Fogo Constante',
    automatica: true,
    checkUnlocked: ({ streaks }) => ({
      unlocked: streaks.semanas >= 3,
      progresso: Math.min(streaks.semanas, 3),
    }),
  },
  {
    id: 'chama_ardente',
    titulo: 'Chama Imparável',
    descricao: 'Manteve sequência de treinos ativos por 6 semanas consecutivas.',
    icone: 'flame',
    categoria: 'frequencia',
    pontosXP: 350,
    progressoTotal: 6,
    raridade: 'epica',
    badgeCor: 'red',
    recompensaTitulo: 'Fogo Sagrado',
    automatica: true,
    checkUnlocked: ({ streaks }) => ({
      unlocked: streaks.semanas >= 6,
      progresso: Math.min(streaks.semanas, 6),
    }),
  },
  {
    id: 'aluno_nota_10',
    titulo: 'Mente de Samurai',
    descricao: 'Alcançou nota máxima 10.0 em Avaliação Teórica ou Técnica.',
    icone: 'star',
    categoria: 'avaliacao',
    pontosXP: 200,
    progressoTotal: 1,
    raridade: 'rara',
    badgeCor: 'emerald',
    recompensaTitulo: 'Mente Afiada',
    automatica: true,
    checkUnlocked: ({ aluno }) => {
      const nota = Number(aluno?.notaAvaliacao || 0);
      const is10 = nota >= 10;
      return {
        unlocked: is10,
        progresso: is10 ? 1 : 0,
      };
    },
  },
  {
    id: 'graduado',
    titulo: 'Evolução na Faixa',
    descricao: 'Conquistou graus ou nova graduação de faixa na arte suave.',
    icone: 'shield',
    categoria: 'graduacao',
    pontosXP: 250,
    progressoTotal: 1,
    raridade: 'rara',
    badgeCor: 'blue',
    recompensaTitulo: 'Graduado',
    automatica: true,
    checkUnlocked: ({ aluno }) => {
      const f = String(aluno?.faixa || '').toLowerCase();
      const graus = Number(aluno?.graus || 0);
      const hist = Array.isArray(aluno?.historicoGraduacoes) ? aluno.historicoGraduacoes : [];
      const hasRank = (f && !f.includes('branca')) || graus > 0 || hist.length > 0;
      return {
        unlocked: Boolean(hasRank),
        progresso: hasRank ? 1 : 0,
      };
    },
  },
  {
    id: 'meta_cumprida',
    titulo: 'Foco no Objetivo',
    descricao: 'Concluiu com sucesso sua primeira Meta estabelecida.',
    icone: 'zap',
    categoria: 'metas',
    pontosXP: 100,
    progressoTotal: 1,
    raridade: 'comum',
    badgeCor: 'emerald',
    recompensaTitulo: 'Focado',
    automatica: true,
    checkUnlocked: ({ metasConcluidasCount }) => ({
      unlocked: metasConcluidasCount >= 1,
      progresso: Math.min(metasConcluidasCount, 1),
    }),
  },
];

/**
 * Retorna a chave canônica de idempotência de desbloqueio de conquista
 */
export function getAchievementIdempotencyKey(alunoId: string | number, conquistaId: string): string {
  return `conquista:${String(alunoId).trim()}:${String(conquistaId).trim()}`;
}

/**
 * Retorna a chave canônica de idempotência de estorno de conquista
 */
export function getAchievementReversalIdempotencyKey(alunoId: string | number, conquistaId: string): string {
  return `conquista:estorno:${String(alunoId).trim()}:${String(conquistaId).trim()}`;
}

/**
 * Calcula sequências de dias e semanas ativas a partir de uma lista de datas de check-in
 */
export function calculateStreaksFromDates(checkinDates: string[]): { dias: number; semanas: number; recorde: number } {
  if (!checkinDates || checkinDates.length === 0) {
    return { dias: 0, semanas: 0, recorde: 0 };
  }

  const uniqueDates = Array.from(
    new Set(
      checkinDates
        .filter(Boolean)
        .map((d) => (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim())
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    )
  ).sort();

  if (uniqueDates.length === 0) {
    return { dias: 0, semanas: 0, recorde: 0 };
  }

  // Agrupamento por semana ISO (mínimo de 2 treinos na semana para semana ativa)
  const weekCounts = new Map<string, number>();
  for (const dateStr of uniqueDates) {
    const d = new Date(`${dateStr}T12:00:00Z`);
    if (!isNaN(d.getTime())) {
      const tempDate = new Date(d.getTime());
      tempDate.setUTCDate(tempDate.getUTCDate() + 4 - (tempDate.getUTCDay() || 7));
      const yearStart = new Date(Date.UTC(tempDate.getUTCFullYear(), 0, 1));
      const weekNo = Math.ceil(((tempDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
      const weekKey = `${tempDate.getUTCFullYear()}-W${weekNo}`;
      weekCounts.set(weekKey, (weekCounts.get(weekKey) || 0) + 1);
    }
  }

  const sortedWeeks = Array.from(weekCounts.entries())
    .filter(([_, count]) => count >= 2)
    .map(([weekKey]) => weekKey)
    .sort();

  let currentWeekStreak = sortedWeeks.length > 0 ? 1 : 0;
  let maxWeekStreak = sortedWeeks.length > 0 ? 1 : 0;

  for (let i = 1; i < sortedWeeks.length; i++) {
    const prev = sortedWeeks[i - 1];
    const curr = sortedWeeks[i];
    const [pYear, pW] = prev.split('-W').map(Number);
    const [cYear, cW] = curr.split('-W').map(Number);

    const isSequential = (cYear === pYear && cW === pW + 1) || (cYear === pYear + 1 && pW >= 52 && cW === 1);
    if (isSequential) {
      currentWeekStreak++;
      if (currentWeekStreak > maxWeekStreak) maxWeekStreak = currentWeekStreak;
    } else {
      currentWeekStreak = 1;
    }
  }

  let currentDayStreak = 1;
  let maxDayStreak = 1;

  for (let i = 1; i < uniqueDates.length; i++) {
    const dPrev = new Date(`${uniqueDates[i - 1]}T12:00:00Z`);
    const dCurr = new Date(`${uniqueDates[i]}T12:00:00Z`);
    const diffDays = Math.round((dCurr.getTime() - dPrev.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays === 1) {
      currentDayStreak++;
      if (currentDayStreak > maxDayStreak) maxDayStreak = currentDayStreak;
    } else if (diffDays > 1) {
      currentDayStreak = 1;
    }
  }

  return {
    dias: currentDayStreak,
    semanas: currentWeekStreak,
    recorde: Math.max(maxWeekStreak, maxDayStreak),
  };
}

/**
 * Garante a existência de todas as conquistas do catálogo oficial para o aluno
 */
export async function ensureStudentAchievementsList(
  alunoId: string | number,
  alunoNome?: string
): Promise<any[]> {
  const alunoIdStr = String(alunoId).trim();
  if (!alunoIdStr) return [];

  // 1. Carregar conquistas existentes da tabela canônica
  let existingRows = await db
    .select()
    .from(schema.conquistasAlunos)
    .where(eq(schema.conquistasAlunos.alunoId, alunoIdStr));

  // Se não existir nada em conquistasAlunos, tentar migrar/importar de studentAchievements
  if (existingRows.length === 0) {
    try {
      const legacyRows = await db
        .select()
        .from(schema.studentAchievements)
        .where(eq(schema.studentAchievements.alunoId, alunoIdStr));

      if (legacyRows.length > 0) {
        for (const leg of legacyRows) {
          const raw = (leg.rawAchievement as any) || {};
          const cId = raw.id || leg.id.replace(`${alunoIdStr}_`, '');
          const canId = `achiv_${alunoIdStr}_${cId}`;
          const insertItem: any = {
            id: canId,
            alunoId: alunoIdStr,
            alunoNome: alunoNome || raw.alunoNome || null,
            conquistaId: cId,
            titulo: raw.titulo || cId,
            descricao: raw.descricao || null,
            categoria: raw.categoria || 'frequencia',
            icone: raw.icone || 'award',
            raridade: raw.raridade || 'comum',
            badgeCor: raw.badgeCor || 'blue',
            progressoAtual: Number(raw.progressoAtual) || 0,
            progressoTotal: Number(raw.progressoTotal) || 1,
            status: raw.status || (raw.desbloqueado ? 'desbloqueada' : 'bloqueada'),
            desbloqueado: Boolean(raw.desbloqueado),
            recompensaXp: Number(raw.pontosXP) || 100,
            pontosXp: Number(raw.pontosXP) || 100,
            dataDesbloqueio: raw.dataDesbloqueio || null,
            origem: raw.origem || 'automatica',
            automatica: raw.automatica !== false,
            transacaoLedgerId: raw.transacaoLedgerId || null,
            ultimoEstornoLedgerId: raw.ultimoEstornoLedgerId || null,
            revogada: Boolean(raw.revogada || raw.status === 'revogada'),
            motivoRevogacao: raw.motivoRevogacao || null,
            rawAchievement: raw,
          };
          await db.insert(schema.conquistasAlunos).values(insertItem).onConflictDoNothing();
        }

        existingRows = await db
          .select()
          .from(schema.conquistasAlunos)
          .where(eq(schema.conquistasAlunos.alunoId, alunoIdStr));
      }
    } catch (migErr) {
      console.warn('[Conquistas] Aviso ao consultar studentAchievements legadas:', migErr);
    }
  }

  const existingMap = new Map<string, any>();
  for (const row of existingRows) {
    existingMap.set(row.conquistaId, row);
  }

  // 2. Garantir cada item do catálogo oficial
  for (const def of ACHIEVEMENTS_CATALOG) {
    if (!existingMap.has(def.id)) {
      const newId = `achiv_${alunoIdStr}_${def.id}`;
      const newRecord = {
        id: newId,
        alunoId: alunoIdStr,
        alunoNome: alunoNome || null,
        conquistaId: def.id,
        titulo: def.titulo,
        descricao: def.descricao,
        categoria: def.categoria,
        icone: def.icone,
        raridade: def.raridade,
        badgeCor: def.badgeCor,
        progressoAtual: 0,
        progressoTotal: def.progressoTotal,
        status: 'bloqueada',
        desbloqueado: false,
        recompensaXp: def.pontosXP,
        pontosXp: def.pontosXP,
        origem: 'automatica',
        automatica: true,
        revogada: false,
        rawAchievement: {
          id: def.id,
          alunoId: alunoIdStr,
          titulo: def.titulo,
          descricao: def.descricao,
          icone: def.icone,
          categoria: def.categoria,
          pontosXP: def.pontosXP,
          progressoTotal: def.progressoTotal,
          raridade: def.raridade,
          badgeCor: def.badgeCor,
          recompensaTitulo: def.recompensaTitulo,
          desbloqueado: false,
          progressoAtual: 0,
          status: 'bloqueada',
        },
      };

      try {
        await db.insert(schema.conquistasAlunos).values(newRecord).onConflictDoNothing();
        // Espelhamento na tabela legada studentAchievements
        await db.insert(schema.studentAchievements)
          .values({
            id: `${alunoIdStr}_${def.id}`,
            alunoId: alunoIdStr,
            rawAchievement: newRecord.rawAchievement,
          })
          .onConflictDoNothing();

        existingMap.set(def.id, newRecord);
      } catch (insErr) {
        console.warn(`[Conquistas] Falha ao inserir conquista default ${def.id}:`, insErr);
      }
    }
  }

  // Recarrega lista consolidada
  const finalRows = await db
    .select()
    .from(schema.conquistasAlunos)
    .where(eq(schema.conquistasAlunos.alunoId, alunoIdStr));

  return finalRows;
}

/**
 * Avalia o progresso determinístico das conquistas automáticas do aluno
 * e credita XP de forma estritamente idempotente no Ledger oficial.
 */
export async function evaluateStudentAchievementsProgress(
  alunoId: string | number,
  options?: {
    authorId?: string;
    authorNome?: string;
  }
): Promise<{
  totalEvaluated: number;
  unlockedNow: any[];
  alreadyUnlocked: any[];
  inProgress: any[];
  xpCreditedTotal: number;
}> {
  const alunoIdStr = String(alunoId).trim();
  if (!alunoIdStr) {
    return { totalEvaluated: 0, unlockedNow: [], alreadyUnlocked: [], inProgress: [], xpCreditedTotal: 0 };
  }

  // 1. Carregar aluno
  const [alunoRow] = await db
    .select()
    .from(schema.alunos)
    .where(or(eq(schema.alunos.id, alunoIdStr), eq(schema.alunos.userId, alunoIdStr)))
    .limit(1);

  const alunoNome = alunoRow?.nome || 'Aluno';

  // 2. Garantir catálogo de conquistas
  const currentAchievements = await ensureStudentAchievementsList(alunoIdStr, alunoNome);

  // 3. Resolver identificadores canônicos e alternativos do aluno
  const candidateIds = new Set<string>([alunoIdStr]);
  if (alunoRow?.id) candidateIds.add(String(alunoRow.id).trim());
  if (alunoRow?.userId) candidateIds.add(String(alunoRow.userId).trim());
  const rawStudent = ((alunoRow?.rawStudent as any) || {}) as any;
  if (rawStudent.usuarioId) candidateIds.add(String(rawStudent.usuarioId).trim());
  if (rawStudent.userId) candidateIds.add(String(rawStudent.userId).trim());
  if (rawStudent.uid) candidateIds.add(String(rawStudent.uid).trim());
  const idsList = Array.from(candidateIds);

  // Carregar check-ins aprovados do aluno
  const checkinRows = await db
    .select()
    .from(schema.checkins)
    .where(
      and(
        inArray(schema.checkins.alunoId, idsList),
        sql`status IN ('confirmado', 'confirmada')`,
        or(eq(schema.checkins.tipoCheckin, 'aluno'), isNull(schema.checkins.tipoCheckin))
      )
    );

  const checkinDates: string[] = [];
  for (const c of checkinRows) {
    const rawC = (c.rawCheckin as any) || {};
    const d = c.dataHora || rawC.dataHora || rawC.data || (c as any).data || '';
    if (d) {
      const cleanDate = (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
        checkinDates.push(cleanDate);
      }
    }
  }

  if (Array.isArray(rawStudent.checkins)) {
    for (const cd of rawStudent.checkins) {
      if (typeof cd === 'string') {
        const cleanDate = (cd.includes('T') ? cd.split('T')[0] : cd.split(' ')[0]).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
          checkinDates.push(cleanDate);
        }
      }
    }
  }

  // Carregar faltas justificadas aprovadas
  const justRows = await db
    .select()
    .from(schema.justificativasFaltas)
    .where(
      and(
        inArray(schema.justificativasFaltas.alunoId, idsList),
        sql`LOWER(status) = 'aprovada'`
      )
    );

  const justDates: string[] = [];
  for (const j of justRows) {
    const rawJ = (j.rawJustificativa as any) || {};
    const d = j.dataFalta || rawJ.dataFalta || rawJ.data || '';
    if (d) {
      const cleanDate = (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
        justDates.push(cleanDate);
      }
    }
  }

  // União deduplicada de presenças reais e faltas abonadas
  const uniqueDates = Array.from(new Set([...checkinDates, ...justDates])).sort();
  const totalTreinos = uniqueDates.length;
  const streaks = calculateStreaksFromDates(uniqueDates);

  // 4. Carregar medalhas ativas (considerando todos os IDs numéricos candidatos)
  const numericIds = idsList.map(Number).filter((n) => !isNaN(n) && n > 0);
  let medalhasAtivas: any[] = [];
  if (numericIds.length > 0) {
    medalhasAtivas = await db
      .select()
      .from(schema.historicoMedalhas)
      .where(
        and(
          inArray(schema.historicoMedalhas.alunoId, numericIds),
          sql`status IS NULL OR status != 'revogada'`
        )
      );
  }

  const medalhasOuro = medalhasAtivas.filter((m) => String(m.tipo).toLowerCase() === 'ouro').length;
  const medalhasPrata = medalhasAtivas.filter((m) => String(m.tipo).toLowerCase() === 'prata').length;
  const medalhasBronze = medalhasAtivas.filter((m) => String(m.tipo).toLowerCase() === 'bronze').length;
  const totalMedalhas = medalhasOuro + medalhasPrata + medalhasBronze;

  // 5. Carregar metas concluídas oficiais (tabela metas_alunos)
  const metasConcluidasRows = await db
    .select()
    .from(schema.metasAlunos)
    .where(
      and(
        inArray(schema.metasAlunos.alunoId, idsList),
        eq(schema.metasAlunos.status, 'concluida'),
        eq(schema.metasAlunos.arquivada, false)
      )
    );
  const metasConcluidasCount = metasConcluidasRows.length;

  const evalContext = {
    totalTreinos,
    checkinDates: uniqueDates,
    streaks,
    totalMedalhas,
    medalhasOuro,
    medalhasPrata,
    medalhasBronze,
    metasConcluidasCount,
    aluno: alunoRow || {},
  };

  const unlockedNow: any[] = [];
  const alreadyUnlocked: any[] = [];
  const inProgress: any[] = [];
  let xpCreditedTotal = 0;

  // 6. Avaliar cada conquista
  for (const ach of currentAchievements) {
    const def = ACHIEVEMENTS_CATALOG.find((d) => d.id === ach.conquistaId);
    if (!def) {
      // Conquista personalizada/avulsa
      if (ach.desbloqueado) alreadyUnlocked.push(ach);
      else inProgress.push(ach);
      continue;
    }

    // Se foi revogada manualmente pelo Administrador, respeitar a revogação
    if (ach.revogada || ach.status === 'revogada') {
      inProgress.push(ach);
      continue;
    }

    // Se já estava desbloqueada, garantir consistência
    if (ach.desbloqueado === true) {
      alreadyUnlocked.push(ach);
      continue;
    }

    // Avaliar condição da conquista
    const checkResult = def.checkUnlocked(evalContext);
    const novoProgresso = Math.min(checkResult.progresso, def.progressoTotal);

    if (checkResult.unlocked) {
      // ATINGIU REQUISITO -> DESBLOQUEAR E CREDITAR NO LEDGER
      const idempotencyKey = getAchievementIdempotencyKey(alunoIdStr, def.id);
      const dataHoje = new Date().toISOString();

      let ledgerRes: any = null;
      try {
        ledgerRes = await registerLedgerEntry({
          alunoId: alunoIdStr,
          tipoEvento: 'CONQUISTA_DESBLOQUEADA',
          categoria: 'conquista',
          deltaXp: def.pontosXP,
          natureza: 'CREDITO_PROGRESSAO',
          idempotencyKey,
          referenciaTipo: 'conquista',
          referenciaId: def.id,
          descricao: `Conquista desbloqueada: ${def.titulo}`,
          autorId: options?.authorId,
          autorNome: options?.authorNome || 'Sistema Automático',
          metadata: {
            conquistaId: def.id,
            titulo: def.titulo,
            raridade: def.raridade,
            pontosXP: def.pontosXP,
          },
        });
      } catch (lErr) {
        console.error(`[Conquistas] Erro ao registrar ledger para conquista ${def.id}:`, lErr);
      }

      const transacaoId = ledgerRes?.entry?.id || ach.transacaoLedgerId || null;
      if (ledgerRes?.isNew && ledgerRes.entry) {
        xpCreditedTotal += def.pontosXP;
      }

      const updatedFields = {
        progressoAtual: def.progressoTotal,
        desbloqueado: true,
        status: 'desbloqueada',
        dataDesbloqueio: ach.dataDesbloqueio || dataHoje,
        transacaoLedgerId: transacaoId,
        updatedAt: new Date(),
        rawAchievement: {
          ...(ach.rawAchievement as any || {}),
          id: def.id,
          alunoId: alunoIdStr,
          titulo: def.titulo,
          descricao: def.descricao,
          icone: def.icone,
          categoria: def.categoria,
          pontosXP: def.pontosXP,
          progressoTotal: def.progressoTotal,
          progressoAtual: def.progressoTotal,
          desbloqueado: true,
          status: 'desbloqueada',
          dataDesbloqueio: ach.dataDesbloqueio || dataHoje,
          transacaoLedgerId: transacaoId,
        },
      };

      await db
        .update(schema.conquistasAlunos)
        .set(updatedFields)
        .where(eq(schema.conquistasAlunos.id, ach.id));

      // Espelhar em studentAchievements
      await db
        .insert(schema.studentAchievements)
        .values({
          id: `${alunoIdStr}_${def.id}`,
          alunoId: alunoIdStr,
          rawAchievement: updatedFields.rawAchievement,
        })
        .onConflictDoUpdate({
          target: schema.studentAchievements.id,
          set: {
            rawAchievement: updatedFields.rawAchievement,
          },
        });

      unlockedNow.push({ ...ach, ...updatedFields });
    } else {
      // Apenas atualizar progresso se mudou
      if (ach.progressoAtual !== novoProgresso) {
        const updatedFields = {
          progressoAtual: novoProgresso,
          updatedAt: new Date(),
          rawAchievement: {
            ...(ach.rawAchievement as any || {}),
            progressoAtual: novoProgresso,
          },
        };

        await db
          .update(schema.conquistasAlunos)
          .set(updatedFields)
          .where(eq(schema.conquistasAlunos.id, ach.id));

        // Espelhar
        await db
          .insert(schema.studentAchievements)
          .values({
            id: `${alunoIdStr}_${def.id}`,
            alunoId: alunoIdStr,
            rawAchievement: updatedFields.rawAchievement,
          })
          .onConflictDoUpdate({
            target: schema.studentAchievements.id,
            set: {
              rawAchievement: updatedFields.rawAchievement,
            },
          });

        inProgress.push({ ...ach, ...updatedFields });
      } else {
        inProgress.push(ach);
      }
    }
  }

  return {
    totalEvaluated: currentAchievements.length,
    unlockedNow,
    alreadyUnlocked,
    inProgress,
    xpCreditedTotal,
  };
}

/**
 * Desbloqueio manual de conquista por Administrador
 */
export async function unlockAchievementManual(params: {
  alunoId: string | number;
  conquistaId: string;
  authorId?: string;
  authorNome?: string;
  autorTipo?: string;
  motivo?: string;
  customPontosXP?: number;
}): Promise<{
  success: boolean;
  alreadyUnlocked: boolean;
  achievement: any;
  ledgerEntry: any;
  balances?: any;
}> {
  const { alunoId, conquistaId, authorId, authorNome, autorTipo, motivo, customPontosXP } = params;

  // Validação estrita de autorização: SOMENTE ADMINISTRADOR
  if (autorTipo && autorTipo !== 'admin') {
    throw new Error('Acesso negado: Somente administradores podem conceder conquistas manualmente.');
  }

  const cleanAlunoId = String(alunoId).trim();
  const cleanConquistaId = String(conquistaId).trim();

  if (!cleanAlunoId || !cleanConquistaId) {
    throw new Error('alunoId e conquistaId são obrigatórios.');
  }

  // Garantir catálogo de conquistas
  await ensureStudentAchievementsList(cleanAlunoId);

  // Buscar conquista
  const [existingAch] = await db
    .select()
    .from(schema.conquistasAlunos)
    .where(
      and(
        eq(schema.conquistasAlunos.alunoId, cleanAlunoId),
        eq(schema.conquistasAlunos.conquistaId, cleanConquistaId)
      )
    )
    .limit(1);

  const def = ACHIEVEMENTS_CATALOG.find((d) => d.id === cleanConquistaId);
  const pontosXP = customPontosXP !== undefined && customPontosXP > 0
    ? customPontosXP
    : (existingAch?.pontosXp || def?.pontosXP || 100);

  const titulo = existingAch?.titulo || def?.titulo || cleanConquistaId;
  const progressoTotal = existingAch?.progressoTotal || def?.progressoTotal || 1;
  const idempotencyKey = getAchievementIdempotencyKey(cleanAlunoId, cleanConquistaId);

  // Checar idempotência: já está desbloqueada e já existe no ledger?
  const [existingLedger] = await db
    .select()
    .from(schema.xpLedger)
    .where(eq(schema.xpLedger.idempotencyKey, idempotencyKey))
    .limit(1);

  if (existingAch?.desbloqueado && existingLedger) {
    const balances = await calculateAlunoBalances(cleanAlunoId);
    return {
      success: true,
      alreadyUnlocked: true,
      achievement: existingAch,
      ledgerEntry: existingLedger,
      balances,
    };
  }

  // Registrar crédito no Ledger de forma idempotente
  const ledgerRes = await registerLedgerEntry({
    alunoId: cleanAlunoId,
    tipoEvento: 'CONQUISTA_DESBLOQUEADA',
    categoria: 'conquista',
    deltaXp: pontosXP,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey,
    referenciaTipo: 'conquista',
    referenciaId: cleanConquistaId,
    descricao: `Conquista desbloqueada manualmente: ${titulo}`,
    autorId: authorId,
    autorNome: authorNome || 'Administrador',
    motivo: motivo || 'Concessão manual administrativa',
    metadata: {
      conquistaId: cleanConquistaId,
      titulo,
      origem: 'manual',
      motivo,
    },
  });

  const dataHoje = new Date().toISOString();
  const transacaoId = ledgerRes?.entry?.id || existingLedger?.id || null;

  const updatedFields = {
    progressoAtual: progressoTotal,
    desbloqueado: true,
    status: 'desbloqueada',
    dataDesbloqueio: existingAch?.dataDesbloqueio || dataHoje,
    origem: 'manual',
    transacaoLedgerId: transacaoId,
    revogada: false,
    updatedAt: new Date(),
    rawAchievement: {
      ...(existingAch?.rawAchievement as any || {}),
      id: cleanConquistaId,
      alunoId: cleanAlunoId,
      titulo,
      desbloqueado: true,
      status: 'desbloqueada',
      progressoAtual: progressoTotal,
      progressoTotal,
      pontosXP,
      dataDesbloqueio: existingAch?.dataDesbloqueio || dataHoje,
      origem: 'manual',
      transacaoLedgerId: transacaoId,
      concedidoPor: authorNome || 'Administrador',
      motivoConcessao: motivo,
    },
  };

  const targetDbId = existingAch?.id || `achiv_${cleanAlunoId}_${cleanConquistaId}`;
  await db
    .insert(schema.conquistasAlunos)
    .values({
      id: targetDbId,
      alunoId: cleanAlunoId,
      conquistaId: cleanConquistaId,
      titulo,
      ...updatedFields,
    })
    .onConflictDoUpdate({
      target: schema.conquistasAlunos.id,
      set: updatedFields,
    });

  // Espelhar em studentAchievements
  await db
    .insert(schema.studentAchievements)
    .values({
      id: `${cleanAlunoId}_${cleanConquistaId}`,
      alunoId: cleanAlunoId,
      rawAchievement: updatedFields.rawAchievement,
    })
    .onConflictDoUpdate({
      target: schema.studentAchievements.id,
      set: {
        rawAchievement: updatedFields.rawAchievement,
      },
    });

  const balances = await calculateAlunoBalances(cleanAlunoId);

  return {
    success: true,
    alreadyUnlocked: Boolean(!ledgerRes?.isNew),
    achievement: { ...existingAch, ...updatedFields },
    ledgerEntry: ledgerRes?.entry || existingLedger,
    balances,
  };
}

/**
 * Revogação de conquista com estorno contábil no Ledger e preservação permanente do histórico
 */
export async function revokeAchievement(params: {
  alunoId: string | number;
  conquistaId: string;
  authorId?: string;
  authorNome?: string;
  autorTipo?: string;
  motivo?: string;
}): Promise<{
  success: boolean;
  alreadyRevoked: boolean;
  achievement: any;
  reversalEntry?: any;
  balances?: any;
}> {
  const { alunoId, conquistaId, authorId, authorNome, autorTipo, motivo } = params;

  // Validação estrita de autorização: SOMENTE ADMINISTRADOR
  if (autorTipo && autorTipo !== 'admin') {
    throw new Error('Acesso negado: Somente administradores podem revogar conquistas.');
  }

  const cleanAlunoId = String(alunoId).trim();
  const cleanConquistaId = String(conquistaId).trim();

  if (!cleanAlunoId || !cleanConquistaId) {
    throw new Error('alunoId e conquistaId são obrigatórios.');
  }

  // Buscar conquista na tabela canônica
  const [existingAch] = await db
    .select()
    .from(schema.conquistasAlunos)
    .where(
      and(
        eq(schema.conquistasAlunos.alunoId, cleanAlunoId),
        eq(schema.conquistasAlunos.conquistaId, cleanConquistaId)
      )
    )
    .limit(1);

  // Se não achar na canônica, checar na legada
  let legacyRaw: any = null;
  if (!existingAch) {
    const [leg] = await db
      .select()
      .from(schema.studentAchievements)
      .where(eq(schema.studentAchievements.id, `${cleanAlunoId}_${cleanConquistaId}`))
      .limit(1);
    if (leg) legacyRaw = leg.rawAchievement;
  }

  const pontosXP = existingAch?.pontosXp || (legacyRaw as any)?.pontosXP || 100;
  const titulo = existingAch?.titulo || (legacyRaw as any)?.titulo || cleanConquistaId;
  const transacaoOrigemId = existingAch?.transacaoLedgerId || (legacyRaw as any)?.transacaoLedgerId || undefined;

  const reversalKey = getAchievementReversalIdempotencyKey(cleanAlunoId, cleanConquistaId);

  // Checar idempotência: já foi revogada e estornada com essa chave?
  const [existingReversal] = await db
    .select()
    .from(schema.xpLedger)
    .where(eq(schema.xpLedger.idempotencyKey, reversalKey))
    .limit(1);

  if ((existingAch?.revogada || existingAch?.status === 'revogada') && existingReversal) {
    const balances = await calculateAlunoBalances(cleanAlunoId);
    return {
      success: true,
      alreadyRevoked: true,
      achievement: existingAch,
      reversalEntry: existingReversal,
      balances,
    };
  }

  // Registrar estorno no Ledger
  const reversalRes = await registerLedgerReversal({
    alunoId: cleanAlunoId,
    tipoEventoEstorno: 'ESTORNO_CONQUISTA',
    categoria: (existingAch?.categoria || (legacyRaw as any)?.categoria || 'conquista') as any,
    deltaXp: -Math.abs(pontosXP),
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey: reversalKey,
    referenciaTipo: 'conquista',
    referenciaId: cleanConquistaId,
    transacaoOrigemId,
    descricao: `Estorno de conquista: ${titulo}`,
    autorId: authorId,
    autorNome: authorNome || 'Administrador',
    motivo: motivo || 'Revogação manual por administrador',
  });

  const dataHoje = new Date().toISOString();
  const estornoId = reversalRes?.entry?.id || existingReversal?.id || null;

  // PRESERVAR HISTÓRICO: Atualiza com status "revogada", NUNCA apagar o registro físico
  const updatedFields = {
    categoria: existingAch?.categoria || (legacyRaw as any)?.categoria || 'frequencia',
    pontosXp: pontosXP,
    recompensaXp: pontosXP,
    descricao: existingAch?.descricao || (legacyRaw as any)?.descricao || '',
    icone: existingAch?.icone || (legacyRaw as any)?.icone || 'award',
    raridade: existingAch?.raridade || (legacyRaw as any)?.raridade || 'comum',
    badgeCor: existingAch?.badgeCor || (legacyRaw as any)?.badgeCor || 'blue',
    progressoTotal: existingAch?.progressoTotal || (legacyRaw as any)?.progressoTotal || 1,
    desbloqueado: false,
    status: 'revogada',
    progressoAtual: 0,
    revogada: true,
    revogadoEm: new Date(),
    revogadoPor: authorNome || 'Administrador',
    motivoRevogacao: motivo || 'Revogação manual',
    ultimoEstornoLedgerId: estornoId,
    updatedAt: new Date(),
    rawAchievement: {
      ...(existingAch?.rawAchievement as any || legacyRaw || {}),
      id: cleanConquistaId,
      alunoId: cleanAlunoId,
      titulo,
      desbloqueado: false,
      status: 'revogada',
      progressoAtual: 0,
      revogada: true,
      revogadoEm: dataHoje,
      revogadoPor: authorNome || 'Administrador',
      motivoRevogacao: motivo || 'Revogação manual',
      ultimoEstornoLedgerId: estornoId,
    },
  };

  const targetDbId = existingAch?.id || `achiv_${cleanAlunoId}_${cleanConquistaId}`;
  await db
    .insert(schema.conquistasAlunos)
    .values({
      id: targetDbId,
      alunoId: cleanAlunoId,
      conquistaId: cleanConquistaId,
      titulo,
      ...updatedFields,
    })
    .onConflictDoUpdate({
      target: schema.conquistasAlunos.id,
      set: updatedFields,
    });

  // Espelhar em studentAchievements
  await db
    .insert(schema.studentAchievements)
    .values({
      id: `${cleanAlunoId}_${cleanConquistaId}`,
      alunoId: cleanAlunoId,
      rawAchievement: updatedFields.rawAchievement,
    })
    .onConflictDoUpdate({
      target: schema.studentAchievements.id,
      set: {
        rawAchievement: updatedFields.rawAchievement,
      },
    });

  const balances = await calculateAlunoBalances(cleanAlunoId);

  return {
    success: true,
    alreadyRevoked: Boolean(!reversalRes?.isNew || (reversalRes as any)?.code === 'ESTORNO_JA_REALIZADO'),
    achievement: { ...existingAch, ...updatedFields },
    reversalEntry: reversalRes?.entry || existingReversal,
    balances,
  };
}
