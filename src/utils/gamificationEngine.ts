import { Student, AchievementItem, StudentGoalItem, GamificationProfile, XPHistoryItem, RankingStudentItem, TipoCriterioRanking, JustificativaFalta, calculatePersonAge } from '../types';
import { getSaoPauloDateInfo } from './scheduleUtils';
import { getDatasTreinosValidasAluno } from './attendanceUtils';

// Definition of standard system achievement catalog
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
  checkUnlocked: (student: Student, checkinDates: string[], streaks: { dias: number; semanas: number }, evaluations: any[]) => { unlocked: boolean; progresso: number };
}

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
    checkUnlocked: (_st, dates) => ({
      unlocked: dates.length >= 1,
      progresso: Math.min(dates.length, 1),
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
    checkUnlocked: (_st, dates) => ({
      unlocked: dates.length >= 10,
      progresso: Math.min(dates.length, 10),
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
    checkUnlocked: (_st, dates) => ({
      unlocked: dates.length >= 25,
      progresso: Math.min(dates.length, 25),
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
    checkUnlocked: (_st, dates) => ({
      unlocked: dates.length >= 50,
      progresso: Math.min(dates.length, 50),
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
    checkUnlocked: (_st, dates) => ({
      unlocked: dates.length >= 100,
      progresso: Math.min(dates.length, 100),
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
    checkUnlocked: (_st, dates) => ({
      unlocked: dates.length >= 200,
      progresso: Math.min(dates.length, 200),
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
    checkUnlocked: (st) => {
      const totalMedalhas = (st.medalhasOuro || 0) + (st.medalhasPrata || 0) + (st.medalhasBronze || 0);
      return {
        unlocked: totalMedalhas >= 1,
        progresso: Math.min(totalMedalhas, 1),
      };
    },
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
    checkUnlocked: (st) => ({
      unlocked: (st.medalhasOuro || 0) >= 1,
      progresso: Math.min(st.medalhasOuro || 0, 1),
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
    checkUnlocked: (st) => {
      const hasGold = (st.medalhasOuro || 0) >= 1;
      const hasSilver = (st.medalhasPrata || 0) >= 1;
      const hasBronze = (st.medalhasBronze || 0) >= 1;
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
    checkUnlocked: (st) => ({
      unlocked: (st.medalhasOuro || 0) >= 3,
      progresso: Math.min(st.medalhasOuro || 0, 3),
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
    checkUnlocked: (_st, _d, streaks) => ({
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
    checkUnlocked: (_st, _d, streaks) => ({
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
    checkUnlocked: (st, _d, _s, evals) => {
      const hasNote10 = (st.notaAvaliacao != null && st.notaAvaliacao >= 10) ||
        (evals && evals.some((ev: any) => Number(ev.notaFinal || ev.nota || 0) >= 10));
      return {
        unlocked: Boolean(hasNote10),
        progresso: hasNote10 ? 1 : 0,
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
    checkUnlocked: (st) => {
      const f = (st.faixa || '').toLowerCase();
      const hasRank = !f.includes('branca') || (st.graus != null && st.graus > 0) || (st.historicoGraduacoes && st.historicoGraduacoes.length > 0);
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
    checkUnlocked: (_st) => ({
      unlocked: false, // Calculated dynamically with goals
      progresso: 0,
    }),
  },
];

// Level Progression Table
export interface LevelDefinition {
  nivel: number;
  titulo: string;
  minXP: number;
  maxXP: number;
  icone: string;
  badgeCor: string;
}

export const LEVELS_CONFIG: LevelDefinition[] = [
  { nivel: 1, titulo: 'Faixa Branca Iniciante', minXP: 0, maxXP: 249, icone: '🥋', badgeCor: 'text-neutral-300' },
  { nivel: 2, titulo: 'Guerreiro Dedicado', minXP: 250, maxXP: 599, icone: '⚡', badgeCor: 'text-blue-400' },
  { nivel: 3, titulo: 'Samurai do Tatame', minXP: 600, maxXP: 1199, icone: '🗡️', badgeCor: 'text-purple-400' },
  { nivel: 4, titulo: 'Guardião da Arte Suave', minXP: 1200, maxXP: 1999, icone: '🛡️', badgeCor: 'text-emerald-400' },
  { nivel: 5, titulo: 'Competidor Destemido', minXP: 2000, maxXP: 3199, icone: '🏆', badgeCor: 'text-amber-400' },
  { nivel: 6, titulo: 'Mestre Estrategista', minXP: 3200, maxXP: 4799, icone: '🥋⭐', badgeCor: 'text-orange-400' },
  { nivel: 7, titulo: 'Campeão de Elite', minXP: 4800, maxXP: 6999, icone: '👑', badgeCor: 'text-red-400' },
  { nivel: 8, titulo: 'Lenda ACBJJ', minXP: 7000, maxXP: 999999, icone: '🌟', badgeCor: 'text-yellow-400' },
];

/**
 * Retorna a definição de nível para uma determinada pontuação de XP de progressão
 */
export function calculateStudentLevel(xp: number): LevelDefinition {
  let currentLevel = LEVELS_CONFIG[0];
  for (const lvl of LEVELS_CONFIG) {
    if (xp >= lvl.minXP) {
      currentLevel = lvl;
    }
  }
  return currentLevel;
}

/**
 * Calculates current streak (days and active weeks) from a list of checkin ISO/date strings
 */
export function calculateStudentStreaks(checkinDates: string[]): { dias: number; semanas: number; recorde: number } {
  if (!checkinDates || checkinDates.length === 0) {
    return { dias: 0, semanas: 0, recorde: 0 };
  }

  // Normalize dates to YYYY-MM-DD
  const uniqueDates = Array.from(
    new Set(
      checkinDates
        .filter(Boolean)
        .map((d) => {
          if (d.includes('T')) return d.split('T')[0];
          if (d.includes('/')) {
            const [dia, mes, ano] = d.split('/');
            return `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
          }
          return d.trim();
        })
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    )
  ).sort();

  if (uniqueDates.length === 0) {
    return { dias: 0, semanas: 0, recorde: 0 };
  }

  // Group unique training dates by ISO week (minimum 2 checkins required per week to be an active week)
  const weekCounts = new Map<string, number>();
  for (const dateStr of uniqueDates) {
    const d = new Date(`${dateStr}T12:00:00Z`);
    if (!isNaN(d.getTime())) {
      // Calculate Year + ISO week number
      const tempDate = new Date(d.getTime());
      tempDate.setUTCDate(tempDate.getUTCDate() + 4 - (tempDate.getUTCDay() || 7));
      const yearStart = new Date(Date.UTC(tempDate.getUTCFullYear(), 0, 1));
      const weekNo = Math.ceil(((tempDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
      const weekKey = `${tempDate.getUTCFullYear()}-W${weekNo}`;
      weekCounts.set(weekKey, (weekCounts.get(weekKey) || 0) + 1);
    }
  }

  // Active weeks require AT LEAST 2 confirmed training sessions in that week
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

  // Days streak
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
 * Generates default automated goals for a student
 */
export function generateDefaultGoals(studentId: number, studentName: string): StudentGoalItem[] {
  const spInfo = getSaoPauloDateInfo();
  const todayStr = spInfo.dateStr;

  return [
    {
      id: `goal-weekly-${studentId}`,
      alunoId: studentId,
      alunoNome: studentName,
      titulo: 'Meta Semanal: 3 Treinos no Tatame',
      descricao: 'Participe de no mínimo 3 treinos nesta semana para manter sua evolução em ritmo acelerado.',
      tipo: 'semanal',
      metaAlvo: 3,
      progressoAtual: 0,
      unidade: 'treinos',
      dataInicio: todayStr,
      dataLimite: 'Fim da Semana',
      status: 'em_andamento',
      recompensaXP: 100,
      automatica: true,
      criadoPor: 'sistema',
    },
    {
      id: `goal-monthly-${studentId}`,
      alunoId: studentId,
      alunoNome: studentName,
      titulo: 'Missão Mensal: 12 Treinos Concluídos',
      descricao: 'Constância é o segredo do Jiu-Jitsu. Complete 12 presenças no mês.',
      tipo: 'mensal',
      metaAlvo: 12,
      progressoAtual: 0,
      unidade: 'treinos',
      dataInicio: todayStr,
      dataLimite: 'Fim do Mês',
      status: 'em_andamento',
      recompensaXP: 250,
      automatica: true,
      criadoPor: 'sistema',
    },
    {
      id: `goal-podium-${studentId}`,
      alunoId: studentId,
      alunoNome: studentName,
      titulo: 'Subir ao Pódio em Torneio',
      descricao: 'Inscreva-se em campeonato ou torneio interno e traga uma medalha para a academia.',
      tipo: 'competicao',
      metaAlvo: 1,
      progressoAtual: 0,
      unidade: 'medalhas',
      dataInicio: todayStr,
      dataLimite: 'Ano Corrente',
      status: 'em_andamento',
      recompensaXP: 300,
      automatica: true,
      criadoPor: 'sistema',
    },
  ];
}

export interface OfficialLedgerBalances {
  alunoId?: string;
  xpProgressaoValido?: number;
  xpDisponivel?: number;
  xpGasto?: number;
  xpReservado?: number;
  nivel?: number;
  tituloNivel?: string;
  iconeNivel?: string;
  badgeCorNivel?: string;
  progressoNivelPct?: number;
  totalTransacoes?: number;
  pontosCompeticao?: number;
  medalhasOuro?: number;
  medalhasPrata?: number;
  medalhasBronze?: number;
  totalTreinos?: number;
  treinosMesAtual?: number;
}

/**
 * Calculates complete gamification profile for a student, prioritizing Official Ledger Balances from backend
 */
export function calculateGamificationProfile(
  student: Student,
  allStudentCheckins?: string[],
  evaluations: any[] = [],
  savedGoals: StudentGoalItem[] = [],
  savedAchievements: AchievementItem[] = [],
  officialBalances?: OfficialLedgerBalances | null
): GamificationProfile {
  if (!student) {
    return {
      alunoId: 0,
      alunoNome: '',
      xpTotal: 0,
      nivel: 1,
      nivelTitulo: LEVELS_CONFIG[0].titulo,
      nivelIcone: LEVELS_CONFIG[0].icone,
      xpNivelAtual: 0,
      xpProximoNivel: 500,
      progressoNivelPercent: 0,
      streakDias: 0,
      streakSemanas: 0,
      streakRecorde: 0,
      totalTreinos: 0,
      treinosMesAtual: 0,
      totalMedalhas: 0,
      medalhasOuro: 0,
      medalhasPrata: 0,
      medalhasBronze: 0,
      totalConquistasDesbloqueadas: 0,
      totalConquistasDisponiveis: 0,
      metasAtivas: 0,
      metasConcluidas: 0,
      historicoXP: [],
      conquistas: [],
      metas: [],
    };
  }

  const rawDates = Array.isArray(allStudentCheckins) && allStudentCheckins.length > 0
    ? allStudentCheckins
    : Array.isArray(student?.checkins)
    ? student.checkins
    : [];

  // DEDUPLICAÇÃO CANÔNICA: 1 presença por dia para cálculo de XP, streaks e conquistas
  const checkinDates = Array.from(
    new Set(
      rawDates
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        .map((d) => (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim())
    )
  );

  const totalTreinos = checkinDates.length;

  // Monthly checkins
  const spInfo = getSaoPauloDateInfo();
  const currentMonthPrefix = spInfo.dateStr.slice(0, 7); // YYYY-MM
  const treinosMesAtual = checkinDates.filter((d) => d && d.startsWith(currentMonthPrefix)).length;

  // Streaks
  const streaks = calculateStudentStreaks(checkinDates);

  // Medals
  const gold = Number(student.medalhasOuro) || 0;
  const silver = Number(student.medalhasPrata) || 0;
  const bronze = Number(student.medalhasBronze) || 0;
  const totalMedalhas = gold + silver + bronze;
  const pontosComp = Number(student.pontosCompeticao) || (gold * 300 + silver * 200 + bronze * 150);

  // XP History Log
  const historicoXP: XPHistoryItem[] = [];

  // Checkins XP (+50 XP per training)
  if (totalTreinos > 0) {
    const xpCheckins = totalTreinos * 50;
    historicoXP.push({
      id: `xp-checkins-${student.id}`,
      acao: 'Presenças em Treinos',
      xp: xpCheckins,
      data: spInfo.dateStr,
      descricao: `${totalTreinos} treinos realizados (+50 XP por treino)`,
      tipo: 'checkin',
    });
  }

  // Medals XP
  if (gold > 0) {
    historicoXP.push({
      id: `xp-gold-${student.id}`,
      acao: 'Medalhas de Ouro',
      xp: gold * 300,
      data: spInfo.dateStr,
      descricao: `${gold} medalha(s) de Ouro (+300 XP cada)`,
      tipo: 'medalha',
    });
  }
  if (silver > 0) {
    historicoXP.push({
      id: `xp-silver-${student.id}`,
      acao: 'Medalhas de Prata',
      xp: silver * 200,
      data: spInfo.dateStr,
      descricao: `${silver} medalha(s) de Prata (+200 XP cada)`,
      tipo: 'medalha',
    });
  }
  if (bronze > 0) {
    historicoXP.push({
      id: `xp-bronze-${student.id}`,
      acao: 'Medalhas de Bronze',
      xp: bronze * 150,
      data: spInfo.dateStr,
      descricao: `${bronze} medalha(s) de Bronze (+150 XP cada)`,
      tipo: 'medalha',
    });
  }

  // Streak bonus XP (+25 XP per consecutive week)
  if (streaks.semanas > 1) {
    const streakBonus = (streaks.semanas - 1) * 25;
    historicoXP.push({
      id: `xp-streak-${student.id}`,
      acao: 'Bônus de Chama Ativa',
      xp: streakBonus,
      data: spInfo.dateStr,
      descricao: `Sequência de ${streaks.semanas} semanas ativas (+25 XP/semana)`,
      tipo: 'streak',
    });
  }

  // Regra Oficial: Avaliações técnicas/provas NÃO geram XP diretamente (0 XP)
  // O reconhecimento de excelência ocorre estritamente via Conquistas / Ledger auditável se configurado.

  // Goals Evaluation
  const defaultGoals = generateDefaultGoals(student.id, student.nome);
  const savedIds = new Set(savedGoals.map((g) => g.id));
  const combinedGoals = [
    ...defaultGoals.filter((g) => !savedIds.has(g.id)),
    ...savedGoals,
  ];

  const evaluatedGoals: StudentGoalItem[] = combinedGoals.map((g) => {
    let currentProg = g.progressoAtual;
    const isExplicitlyRevokedOrInProgress = g.status === 'em_andamento';

    if (!isExplicitlyRevokedOrInProgress) {
      if (g.unidade === 'treinos') {
        if (g.tipo === 'semanal') {
          currentProg = Math.min(totalTreinos, g.metaAlvo);
        } else if (g.tipo === 'mensal') {
          currentProg = Math.min(treinosMesAtual, g.metaAlvo);
        } else {
          currentProg = Math.min(totalTreinos, g.metaAlvo);
        }
      } else if (g.unidade === 'medalhas') {
        currentProg = Math.min(totalMedalhas, g.metaAlvo);
      } else if (g.unidade === 'pontos') {
        currentProg = Math.min(pontosComp, g.metaAlvo);
      }
    }

    const isExplicitlyCompleted = g.status === 'concluida';
    const isCompleted = isExplicitlyCompleted || (!isExplicitlyRevokedOrInProgress && currentProg >= g.metaAlvo);
    const finalStatus = isCompleted ? 'concluida' : (g.status || 'em_andamento');

    return {
      ...g,
      progressoAtual: currentProg,
      status: finalStatus,
      dataConclusao: isCompleted ? (g.dataConclusao || spInfo.dateStr) : undefined,
    };
  });

  // Metas só geram XP se forem metas salvas/concluídas persistidas, nunca por simulação do cliente
  const explicitlySavedCompletedGoals = savedGoals.filter((g) => g.status === 'concluida');
  const completedGoalsCount = evaluatedGoals.filter((g) => g.status === 'concluida').length;
  const completedGoalsXP = explicitlySavedCompletedGoals.reduce((sum, g) => sum + (g.recompensaXP || 100), 0);

  if (completedGoalsXP > 0) {
    historicoXP.push({
      id: `xp-goals-${student.id}`,
      acao: 'Metas Concluídas',
      xp: completedGoalsXP,
      data: spInfo.dateStr,
      descricao: `${explicitlySavedCompletedGoals.length} meta(s) alcançada(s) com sucesso`,
      tipo: 'meta',
    });
  }

  // Process Achievements
  const savedMap = new Map<string, AchievementItem>();
  for (const sa of savedAchievements) {
    if (sa.id) savedMap.set(sa.id, sa);
  }

  const processedAchievements: AchievementItem[] = ACHIEVEMENTS_CATALOG.map((def) => {
    const saved = savedMap.get(def.id);
    let checkResult = def.checkUnlocked(student, checkinDates, streaks, evaluations);

    if (def.id === 'meta_cumprida') {
      checkResult = {
        unlocked: completedGoalsCount >= 1,
        progresso: Math.min(completedGoalsCount, 1),
      };
    }

    let isUnlocked = checkResult.unlocked;
    if (saved) {
      if (saved.desbloqueado === true) isUnlocked = true;
      else if (saved.desbloqueado === false) isUnlocked = false;
    }
    const progresso = isUnlocked ? def.progressoTotal : (saved?.progressoAtual !== undefined ? saved.progressoAtual : checkResult.progresso);

    return {
      id: def.id,
      alunoId: student.id,
      titulo: def.titulo,
      descricao: def.descricao,
      icone: def.icone,
      categoria: def.categoria,
      pontosXP: def.pontosXP,
      desbloqueado: isUnlocked,
      dataDesbloqueio: isUnlocked ? (saved?.dataDesbloqueio || spInfo.dateStr) : undefined,
      progressoAtual: progresso,
      progressoTotal: def.progressoTotal,
      raridade: def.raridade,
      badgeCor: def.badgeCor,
      recompensaTitulo: def.recompensaTitulo,
    };
  });

  // Conquistas só geram XP se forem conquistas salvas/desbloqueadas persistidas
  const explicitlySavedUnlockedAchievements = savedAchievements.filter((a) => a.desbloqueado === true);
  const unlockedCount = processedAchievements.filter((a) => a.desbloqueado).length;
  const unlockedAchievementsXP = explicitlySavedUnlockedAchievements.reduce((sum, a) => sum + (a.pontosXP || 0), 0);

  if (unlockedAchievementsXP > 0) {
    historicoXP.push({
      id: `xp-achievements-${student.id}`,
      acao: 'Mural de Conquistas',
      xp: unlockedAchievementsXP,
      data: spInfo.dateStr,
      descricao: `${explicitlySavedUnlockedAchievements.length} conquista(s) desbloqueada(s)`,
      tipo: 'conquista',
    });
  }

  // Calculate Total XP (Autoridade Máxima: Official Ledger Balances do backend)
  const calculatedFallbackXP = historicoXP.reduce((sum, item) => sum + item.xp, 0);
  const xpTotal = officialBalances?.xpProgressaoValido !== undefined
    ? (Number(officialBalances.xpProgressaoValido) || 0)
    : calculatedFallbackXP;

  // Determine Level
  let currentLevel = LEVELS_CONFIG[0];
  if (officialBalances?.nivel !== undefined) {
    currentLevel = LEVELS_CONFIG.find((l) => l.nivel === officialBalances.nivel) || LEVELS_CONFIG[0];
  } else {
    for (const lvl of LEVELS_CONFIG) {
      if (xpTotal >= lvl.minXP) {
        currentLevel = lvl;
      }
    }
  }

  const xpNivelAtual = xpTotal < 0 ? 0 : Math.max(0, xpTotal - currentLevel.minXP);
  const xpProximoNivel = currentLevel.maxXP < 999999 ? (currentLevel.maxXP - currentLevel.minXP + 1) : 1000;
  const progressoNivelPercent = xpTotal < 0
    ? 0
    : (officialBalances?.progressoNivelPct !== undefined
      ? Number(officialBalances.progressoNivelPct) || 0
      : Math.min(100, Math.round((xpNivelAtual / xpProximoNivel) * 100)));

  return {
    alunoId: student.id,
    alunoNome: student.nome,
    xpTotal,
    xpDisponivel: officialBalances?.xpDisponivel !== undefined ? Math.max(0, Number(officialBalances.xpDisponivel) || 0) : Math.max(0, xpTotal),
    xpGasto: officialBalances?.xpGasto !== undefined ? Math.max(0, Number(officialBalances.xpGasto) || 0) : 0,
    xpReservado: officialBalances?.xpReservado !== undefined ? Math.max(0, Number(officialBalances.xpReservado) || 0) : 0,
    nivel: officialBalances?.nivel ?? currentLevel.nivel,
    nivelTitulo: officialBalances?.tituloNivel || currentLevel.titulo,
    nivelIcone: officialBalances?.iconeNivel || currentLevel.icone,
    xpNivelAtual,
    xpProximoNivel,
    progressoNivelPercent,
    streakDias: streaks.dias,
    streakSemanas: streaks.semanas,
    streakRecorde: streaks.recorde,
    totalTreinos,
    treinosMesAtual,
    totalMedalhas,
    medalhasOuro: gold,
    medalhasPrata: silver,
    medalhasBronze: bronze,
    totalConquistasDesbloqueadas: unlockedCount,
    totalConquistasDisponiveis: processedAchievements.length,
    metasAtivas: evaluatedGoals.filter((g) => g.status === 'em_andamento').length,
    metasConcluidas: completedGoalsCount,
    historicoXP,
    conquistas: processedAchievements,
    metas: evaluatedGoals,
  };
}

/**
 * Identifica se uma conta é de teste/demonstração para isolamento de dados operacionais
 */
export function isTestAccount(student: { id?: any; nome?: string; email?: string; isTeste?: boolean }): boolean {
  if (!student) return false;
  if (student.isTeste) return true;
  const idStr = String(student.id || '');
  if (idStr.startsWith('test-') || idStr.startsWith('teste-')) return true;
  const nomeStr = String(student.nome || '').toLowerCase();
  if (
    nomeStr.includes('aluno teste') ||
    nomeStr.includes('atleta a (alto xp') ||
    nomeStr.includes('atleta b (mais xp') ||
    nomeStr.includes('teste p3') ||
    nomeStr.includes('teste p4')
  ) {
    return true;
  }
  const emailStr = String(student.email || '').toLowerCase();
  if (
    emailStr.includes('@teste.com') ||
    emailStr.includes('@example.com') ||
    emailStr.includes('test_') ||
    emailStr.includes('_teste@')
  ) {
    return true;
  }
  return false;
}

/**
 * Calculates Multi-Criteria Internal Academy Rankings
 */
export function calculateMultiCriteriaRankings(
  alunos: Student[],
  criterio: TipoCriterioRanking = 'xp',
  faixaFilter: string = 'todas',
  currentUserId?: number | string,
  options: {
    includeTestAccounts?: boolean;
    officialLedgerBalances?: Record<string, OfficialLedgerBalances>;
    checkinsMap?: Record<string, string[]>;
    justificativasFaltas?: JustificativaFalta[];
    mesFiltroFrequencia?: string;
    faixaEtariaFilter?: 'todos' | 'adulto' | 'infantil';
  } = {}
): RankingStudentItem[] {
  // Filter active and eligible students, isolating test accounts
  const activeAlunos = (alunos || []).filter((a) => {
    const st = String((a as any).status || 'ativo').toLowerCase();
    const isInactive =
      (a as any).ativo === false ||
      st === 'pendente' ||
      st === 'aguardando' ||
      st === 'aguardando_aprovacao' ||
      st === 'rejeitado' ||
      st === 'inativo' ||
      st === 'bloqueado' ||
      st === 'desativado';
    if (isInactive) return false;
    if (!options.includeTestAccounts && isTestAccount(a)) return false;
    return true;
  });

  // Faixa Filter
  const filteredByFaixa = activeAlunos.filter((a) => {
    if (!faixaFilter || faixaFilter === 'todas') return true;
    const f = (a.faixa || '').toLowerCase();
    const target = faixaFilter.toLowerCase();
    if (target === 'kids') return f.includes('cinza') || f.includes('amarela') || f.includes('laranja') || f.includes('verde') || (a.idade != null && a.idade < 16);
    return f.includes(target);
  });

  // Subdivisão por Faixa Etária (Infantil <= 10 anos, Adulto >= 11 anos)
  const filteredByIdade = filteredByFaixa.filter((a) => {
    const filtro = options.faixaEtariaFilter || 'todos';
    if (filtro === 'todos') return true;
    const idade = calculatePersonAge(a.dataNascimento);
    if (filtro === 'infantil') return idade <= 10;
    if (filtro === 'adulto') return idade >= 11;
    return true;
  });

  // Calculate basic gamification profile score for each
  const spInfo = getSaoPauloDateInfo();
  const currentMonthPrefix = spInfo.dateStr.slice(0, 7);

  const studentItems: RankingStudentItem[] = filteredByIdade.map((a) => {
    const official = options.officialLedgerBalances?.[String(a.id)];

    // 1. Competição & Medalhas: Fonte B (Ledger Oficial / Histórico de Medalhas) como única fonte de verdade
    const gold = official?.medalhasOuro != null ? Number(official.medalhasOuro) : (Number(a.medalhasOuro) || 0);
    const silver = official?.medalhasPrata != null ? Number(official.medalhasPrata) : (Number(a.medalhasPrata) || 0);
    const bronze = official?.medalhasBronze != null ? Number(official.medalhasBronze) : (Number(a.medalhasBronze) || 0);
    const computedMedalPoints = gold * 300 + silver * 200 + bronze * 150;
    const pontosComp = official?.pontosCompeticao != null ? Number(official.pontosCompeticao) : (Number(a.pontosCompeticao) ?? computedMedalPoints);

    // 2. Frequência Real (Geral e Mês Atual): consolidar check-ins confirmados + perfil do aluno + faltas justificadas aprovadas
    const externalCheckins = options.checkinsMap?.[String(a.id)] || [];
    const internalCheckins = Array.isArray(a.checkins) ? a.checkins : [];
    const mergedCheckins = Array.from(new Set([...internalCheckins, ...externalCheckins]));

    const datasValidas = getDatasTreinosValidasAluno(
      { ...a, checkins: mergedCheckins },
      options.justificativasFaltas || []
    );

    const treinosMesCalculados = datasValidas.filter((d) => d && d.startsWith(currentMonthPrefix)).length;
    const officialMes = official?.treinosMesAtual != null ? Number(official.treinosMesAtual) : 0;
    const treinosMesAtual = Math.max(officialMes, treinosMesCalculados);

    const totalTreinosCalculados = datasValidas.length;
    const officialTotal = official?.totalTreinos != null ? Number(official.totalTreinos) : 0;
    const totalTreinosHistorico = Math.max(officialTotal, totalTreinosCalculados);

    let totalTreinos = totalTreinosHistorico;
    if (criterio === 'frequencia_total' && options.mesFiltroFrequencia && options.mesFiltroFrequencia !== 'todos') {
      const targetPrefix = options.mesFiltroFrequencia;
      const treinosNoMes = datasValidas.filter((d) => d && d.startsWith(targetPrefix)).length;
      totalTreinos = treinosNoMes;
    }

    const streaks = calculateStudentStreaks(datasValidas);
    const profile = calculateGamificationProfile(a, datasValidas, [], [], [], official);

    const isCurrent = Boolean(
      currentUserId != null &&
        (String(a.id) === String(currentUserId) ||
          String(a.usuarioId) === String(currentUserId) ||
          (a.nome && String(currentUserId).toLowerCase() === a.nome.toLowerCase()))
    );

    return {
      posicao: 1,
      alunoId: a.id,
      nome: a.nome,
      faixa: a.faixa || 'Faixa Branca',
      graus: a.graus || 0,
      fotoPerfil: a.fotoPerfil,
      pontosCompeticao: pontosComp,
      medalhasOuro: gold,
      medalhasPrata: silver,
      medalhasBronze: bronze,
      totalTreinos,
      totalTreinosHistorico,
      treinosMesAtual,
      xpTotal: profile.xpTotal,
      nivel: profile.nivel,
      nivelTitulo: profile.nivelTitulo,
      streakSemanas: streaks.semanas,
      conquistasCount: profile.totalConquistasDesbloqueadas,
      isCurrentUser: isCurrent,
    };
  });

  // Sort based on criteria
  studentItems.sort((a, b) => {
    if (criterio === 'xp') {
      if (b.xpTotal !== a.xpTotal) return b.xpTotal - a.xpTotal;
      if (b.medalhasOuro !== a.medalhasOuro) return b.medalhasOuro - a.medalhasOuro;
      if (b.medalhasPrata !== a.medalhasPrata) return b.medalhasPrata - a.medalhasPrata;
      if (b.medalhasBronze !== a.medalhasBronze) return b.medalhasBronze - a.medalhasBronze;
      if (b.totalTreinos !== a.totalTreinos) return b.totalTreinos - a.totalTreinos;
      return (a.nome || '').localeCompare(b.nome || '');
    }
    if (criterio === 'competicao') {
      if (b.pontosCompeticao !== a.pontosCompeticao) return b.pontosCompeticao - a.pontosCompeticao;
      if (b.medalhasOuro !== a.medalhasOuro) return b.medalhasOuro - a.medalhasOuro;
      if (b.medalhasPrata !== a.medalhasPrata) return b.medalhasPrata - a.medalhasPrata;
      if (b.medalhasBronze !== a.medalhasBronze) return b.medalhasBronze - a.medalhasBronze;
      return (a.nome || '').localeCompare(b.nome || '');
    }
    if (criterio === 'frequencia_mes') {
      if (b.treinosMesAtual !== a.treinosMesAtual) return b.treinosMesAtual - a.treinosMesAtual;
      if (b.totalTreinos !== a.totalTreinos) return b.totalTreinos - a.totalTreinos;
      return (a.nome || '').localeCompare(b.nome || '');
    }
    if (criterio === 'frequencia_total') {
      if (b.totalTreinos !== a.totalTreinos) return b.totalTreinos - a.totalTreinos;
      if (b.treinosMesAtual !== a.treinosMesAtual) return b.treinosMesAtual - a.treinosMesAtual;
      return (a.nome || '').localeCompare(b.nome || '');
    }
    // Default fallback
    if (b.xpTotal !== a.xpTotal) return b.xpTotal - a.xpTotal;
    if (b.medalhasOuro !== a.medalhasOuro) return b.medalhasOuro - a.medalhasOuro;
    if (b.medalhasPrata !== a.medalhasPrata) return b.medalhasPrata - a.medalhasPrata;
    if (b.medalhasBronze !== a.medalhasBronze) return b.medalhasBronze - a.medalhasBronze;
    if (b.totalTreinos !== a.totalTreinos) return b.totalTreinos - a.totalTreinos;
    return (a.nome || '').localeCompare(b.nome || '');
  });

  // Cada posição pertence a um único aluno — nunca reutilizar número de posição,
  // mesmo quando o critério principal (ex.: XP) empata; a ordenação acima já
  // resolveu o empate pelos critérios de desempate em cascata.
  for (let i = 0; i < studentItems.length; i++) {
    studentItems[i].posicao = i + 1;
  }

  return studentItems;
}
