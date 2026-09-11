/**
 * api/_lib/metas-service.ts
 * 
 * SERVIÇO OFICIAL E CANÔNICO DE METAS (ARENA DO COMPETIDOR / ACBJJ PRO)
 * Prompt 4 - Implementação Completa do Domínio de Metas
 * 
 * Responsabilidades:
 * 1. Fonte única oficial de metas: tabela `metas_alunos` (com espelhamento de compatibilidade em `student_goals`).
 * 2. Gestão rigorosa de ciclos (Semanal ISO YYYY-Www, Mensal YYYY-MM, Competição/Desafio).
 * 3. Ocorrências independentes por Aluno e Ciclo (um novo ciclo cria uma nova ocorrência sem conflitar com anteriores).
 * 4. Progresso automático alimentado por eventos válidos (checkins confirmados, medalhas, faltas justificadas).
 * 5. Conclusão automática e manual integrada estritamente ao Ledger contábil (META_CONCLUIDA).
 * 6. Idempotência absoluta em progressão, conclusão, estorno e reconciliação.
 * 7. Reversão contábil com estorno no Ledger (ESTORNO_META) preservando histórico.
 * 8. Preservação de rastreabilidade na exclusão/arquivamento.
 */

import { eq, and, or, desc, inArray } from 'drizzle-orm';
import { db } from './db.js';
import * as schema from './schema.js';
import {
  registerLedgerEntry,
  registerLedgerReversal,
  calculateAlunoBalances,
} from './gamification-ledger-service.js';

// ============================================================================
// 1. DEFINIÇÕES E TIPAGENS DO DOMÍNIO DE METAS
// ============================================================================

export type TipoMeta = 'semanal' | 'mensal' | 'competicao' | 'graduacao' | 'personalizada';
export type StatusMeta = 'em_andamento' | 'concluida' | 'cancelada' | 'expirada';
export type CriterioMeta = 'treinos' | 'medalhas' | 'pontos' | 'faltas_justificadas' | 'manual';

export interface MetaTemplate {
  templateId: string;
  titulo: string;
  descricao: string;
  tipo: TipoMeta;
  criterio: CriterioMeta;
  metaAlvo: number;
  unidade: string;
  recompensaXp: number;
  automatica: boolean;
}

export const METAS_PADRAO_SISTEMA: MetaTemplate[] = [
  {
    templateId: 'sys-meta-semanal-treinos',
    titulo: 'Meta Semanal: 3 Treinos no Tatame',
    descricao: 'Participe de no mínimo 3 treinos confirmados nesta semana para acelerar sua evolução.',
    tipo: 'semanal',
    criterio: 'treinos',
    metaAlvo: 3,
    unidade: 'treinos',
    recompensaXp: 100,
    automatica: true,
  },
  {
    templateId: 'sys-meta-mensal-constancia',
    titulo: 'Missão Mensal: 12 Treinos Concluídos',
    descricao: 'A constância é a chave do Jiu-Jitsu. Complete 12 presenças confirmadas no mês.',
    tipo: 'mensal',
    criterio: 'treinos',
    metaAlvo: 12,
    unidade: 'treinos',
    recompensaXp: 250,
    automatica: true,
  },
  {
    templateId: 'sys-meta-competicao-podio',
    titulo: 'Subir ao Pódio em Torneio',
    descricao: 'Conquiste ao menos uma medalha oficial em competições ou torneios internos.',
    tipo: 'competicao',
    criterio: 'medalhas',
    metaAlvo: 1,
    unidade: 'medalhas',
    recompensaXp: 300,
    automatica: true,
  },
];

// ============================================================================
// 2. FUNÇÕES CANÔNICAS DE CICLOS (NORMALIZAÇÃO E INTERVALOS)
// ============================================================================

/**
 * Retorna a semana ISO normalizada no formato YYYY-Www (ex: 2026-W37)
 */
export function getIsoWeekCycle(dateInput?: Date | string): string {
  const d = dateInput ? new Date(dateInput) : new Date();
  const utcDate = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utcDate.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  const weekStr = weekNo < 10 ? `0${weekNo}` : `${weekNo}`;
  return `${utcDate.getUTCFullYear()}-W${weekStr}`;
}

/**
 * Retorna o mês normalizado no formato YYYY-MM (ex: 2026-09)
 */
export function getMonthCycle(dateInput?: Date | string): string {
  const d = dateInput ? new Date(dateInput) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Retorna o ano normalizado (ex: 2026)
 */
export function getYearCycle(dateInput?: Date | string): string {
  const d = dateInput ? new Date(dateInput) : new Date();
  return String(d.getFullYear());
}

/**
 * Normaliza qualquer string de ciclo ou resolve pelo tipo da meta e data
 */
export function normalizeGoalCycle(tipo: TipoMeta | string, cicloInformado?: string, dateInput?: Date | string): string {
  if (cicloInformado && typeof cicloInformado === 'string' && cicloInformado.trim()) {
    const clean = cicloInformado.trim();
    // Se for formato 36/2026 -> 2026-W36
    const slashWeekMatch = clean.match(/^(\d{1,2})\/(\d{4})$/);
    if (slashWeekMatch) {
      const w = slashWeekMatch[1].padStart(2, '0');
      const y = slashWeekMatch[2];
      return `${y}-W${w}`;
    }
    // Se for formato 09/2026 -> 2026-09
    const slashMonthMatch = clean.match(/^(\d{2})\/(\d{4})$/);
    if (slashMonthMatch) {
      return `${slashMonthMatch[2]}-${slashMonthMatch[1]}`;
    }
    return clean;
  }

  const tipoLower = String(tipo || '').toLowerCase();
  if (tipoLower === 'semanal') {
    return getIsoWeekCycle(dateInput);
  }
  if (tipoLower === 'mensal') {
    return getMonthCycle(dateInput);
  }
  if (tipoLower === 'competicao') {
    return getYearCycle(dateInput);
  }
  return getMonthCycle(dateInput);
}

/**
 * Retorna os limites de datas [inicio, fim] de um ciclo para filtragem de eventos
 */
export function getCycleDateBounds(tipo: TipoMeta | string, ciclo: string): { startIsoDate: string; endIsoDate: string } {
  const tipoLower = String(tipo || '').toLowerCase();

  if (tipoLower === 'semanal' || ciclo.includes('-W')) {
    const parts = ciclo.split('-W');
    const year = parseInt(parts[0], 10);
    const week = parseInt(parts[1], 10);

    // Segunda-feira da semana ISO
    const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
    const dayOfWeek = simple.getUTCDay();
    const isoStart = new Date(simple);
    if (dayOfWeek <= 4) {
      isoStart.setUTCDate(simple.getUTCDate() - simple.getUTCDay() + 1);
    } else {
      isoStart.setUTCDate(simple.getUTCDate() + 8 - simple.getUTCDay());
    }

    const isoEnd = new Date(isoStart);
    isoEnd.setUTCDate(isoStart.getUTCDate() + 6);

    return {
      startIsoDate: isoStart.toISOString().split('T')[0],
      endIsoDate: isoEnd.toISOString().split('T')[0],
    };
  }

  if (tipoLower === 'mensal' || /^\d{4}-\d{2}$/.test(ciclo)) {
    const [yStr, mStr] = ciclo.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    const startDate = `${yStr}-${mStr.padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${yStr}-${mStr.padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return {
      startIsoDate: startDate,
      endIsoDate: endDate,
    };
  }

  // Padrão anual / competição
  const yearMatch = ciclo.match(/^(\d{4})/);
  const year = yearMatch ? yearMatch[1] : '2026';
  return {
    startIsoDate: `${year}-01-01`,
    endIsoDate: `${year}-12-31`,
  };
}

// ============================================================================
// 3. IDENTIDADE DETERMINÍSTICA DE OCORRÊNCIAS
// ============================================================================

/**
 * Gera um ID único e estável para a ocorrência da meta naquele ciclo
 */
export function buildGoalOccurrenceId(templateOrGoalId: string, alunoId: string | number, ciclo: string): string {
  const cleanId = String(templateOrGoalId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanAluno = String(alunoId).trim();
  const cleanCiclo = String(ciclo).trim();
  return `goal_${cleanId}_aluno${cleanAluno}_${cleanCiclo}`;
}

// ============================================================================
// 4. GARANTIA E GERAÇÃO DE METAS POR CICLO
// ============================================================================

/**
 * Garante que o aluno possua as metas padrão do sistema ativas para o ciclo atual
 */
export async function ensureStudentGoalsForCurrentCycle(alunoIdInput: string | number, alunoNomeInput?: string): Promise<any[]> {
  const alunoIdStr = String(alunoIdInput).trim();
  if (!alunoIdStr) return [];

  // Obter ciclos atuais
  const currentWeek = getIsoWeekCycle();
  const currentMonth = getMonthCycle();
  const currentYear = getYearCycle();

  // Buscar todas as metas existentes do aluno no banco
  const existingGoals = await db
    .select()
    .from(schema.metasAlunos)
    .where(eq(schema.metasAlunos.alunoId, alunoIdStr));

  const existingMap = new Map<string, any>();
  for (const g of existingGoals) {
    // Chave por templateId + ciclo OU id
    if (g.metaTemplateId && g.cicloPeriodo) {
      existingMap.set(`${g.metaTemplateId}:${g.cicloPeriodo}`, g);
    }
    existingMap.set(g.id, g);
  }

  const createdOrExistingGoals: any[] = [...existingGoals];

  // Para cada template padrão do sistema, garantir ocorrência no ciclo atual
  for (const tpl of METAS_PADRAO_SISTEMA) {
    let ciclo = currentMonth;
    if (tpl.tipo === 'semanal') ciclo = currentWeek;
    if (tpl.tipo === 'competicao') ciclo = currentYear;

    const key = `${tpl.templateId}:${ciclo}`;
    if (!existingMap.has(key)) {
      const occurrenceId = buildGoalOccurrenceId(tpl.templateId, alunoIdStr, ciclo);
      const bounds = getCycleDateBounds(tpl.tipo, ciclo);

      const newGoalData: any = {
        id: occurrenceId,
        alunoId: alunoIdStr,
        alunoNome: alunoNomeInput || null,
        titulo: tpl.titulo,
        descricao: tpl.descricao,
        tipo: tpl.tipo,
        cicloPeriodo: ciclo,
        metaAlvo: tpl.metaAlvo,
        progressoAtual: 0,
        unidade: tpl.unidade,
        dataInicio: bounds.startIsoDate,
        dataLimite: bounds.endIsoDate,
        status: 'em_andamento',
        recompensaXp: tpl.recompensaXp,
        automatica: tpl.automatica,
        criadoPor: 'sistema',
        metaTemplateId: tpl.templateId,
        criterio: tpl.criterio,
        arquivada: false,
      };

      newGoalData.rawGoal = { ...newGoalData, recompensaXP: tpl.recompensaXp };

      try {
        await db.insert(schema.metasAlunos)
          .values(newGoalData)
          .onConflictDoNothing();

        // Espelhamento de compatibilidade em student_goals
        await db.insert(schema.studentGoals)
          .values({
            id: occurrenceId,
            alunoId: alunoIdStr,
            rawGoal: newGoalData.rawGoal,
          })
          .onConflictDoNothing();

        createdOrExistingGoals.push(newGoalData);
        existingMap.set(key, newGoalData);
      } catch (insErr) {
        console.warn(`[MetasService] Notice inserting system goal ${occurrenceId}:`, insErr);
      }
    }
  }

  return createdOrExistingGoals;
}

// ============================================================================
// 5. ATUALIZAÇÃO AUTOMÁTICA DE PROGRESSO POR EVENTOS
// ============================================================================

export interface GoalProgressEvaluationResult {
  goalsEvaluated: number;
  progressUpdatedCount: number;
  goalsCompletedCount: number;
  xpCreditedTotal: number;
  goalsRevertedCount: number;
  xpRevertedTotal: number;
  details: Array<{
    goalId: string;
    titulo: string;
    ciclo: string;
    action: 'MANTIDO' | 'PROGRESSO_ATUALIZADO' | 'CONCLUIDO_AUTOMATICO' | 'REVERTIDO_ESTORNO';
    prevProgress: number;
    newProgress: number;
    target: number;
    deltaXp: number;
  }>;
}

/**
 * Avalia e recalcula o progresso de todas as metas ativas de um aluno com base em seus eventos reais
 */
export async function evaluateStudentGoalsProgress(
  alunoIdInput: string | number,
  options?: {
    authorId?: string;
    authorNome?: string;
    forceSyncCurrentCycle?: boolean;
  }
): Promise<GoalProgressEvaluationResult> {
  const alunoIdStr = String(alunoIdInput).trim();
  const result: GoalProgressEvaluationResult = {
    goalsEvaluated: 0,
    progressUpdatedCount: 0,
    goalsCompletedCount: 0,
    xpCreditedTotal: 0,
    goalsRevertedCount: 0,
    xpRevertedTotal: 0,
    details: [],
  };

  if (!alunoIdStr) return result;

  // 1. Garantir metas para o ciclo atual
  if (options?.forceSyncCurrentCycle !== false) {
    await ensureStudentGoalsForCurrentCycle(alunoIdStr);
  }

  // 2. Coletar eventos reais do aluno no banco de dados
  // Check-ins confirmados
  const checkinRows = await db
    .select()
    .from(schema.checkins)
    .where(
      and(
        or(
          eq(schema.checkins.alunoId, alunoIdStr),
          eq(schema.checkins.userId, alunoIdStr)
        ),
        or(
          eq(schema.checkins.status, 'confirmado'),
          eq(schema.checkins.status, 'CONFIRMADO'),
          eq(schema.checkins.status, 'aprovado'),
          eq(schema.checkins.status, 'APROVADO')
        )
      )
    );

  const checkinDates: string[] = [];
  for (const c of checkinRows) {
    const raw = (c.rawCheckin as any) || {};
    const d = c.dataHora || raw.data || raw.dataHora || '';
    if (d) {
      const datePart = String(d).split('T')[0];
      if (datePart && /^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        checkinDates.push(datePart);
      }
    }
  }

  // Medalhas ativas
  let medalhasRows: any[] = [];
  const numId = Number(alunoIdStr);
  if (!isNaN(numId) && numId > 0) {
    medalhasRows = await db
      .select()
      .from(schema.historicoMedalhas)
      .where(
        and(
          eq(schema.historicoMedalhas.alunoId, numId),
          or(
            eq(schema.historicoMedalhas.status, 'ativa'),
            eq(schema.historicoMedalhas.status, 'concedida')
          )
        )
      );
  }

  // Faltas justificadas aprovadas
  const faltasRows = await db
    .select()
    .from(schema.justificativasFaltas)
    .where(
      and(
        eq(schema.justificativasFaltas.alunoId, alunoIdStr),
        eq(schema.justificativasFaltas.status, 'aprovada')
      )
    );

  const faltasDates: string[] = faltasRows
    .map((f) => f.dataFalta)
    .filter((d): d is string => Boolean(d));

  // 3. Buscar metas do aluno
  const studentGoals = await db
    .select()
    .from(schema.metasAlunos)
    .where(
      and(
        eq(schema.metasAlunos.alunoId, alunoIdStr),
        or(
          eq(schema.metasAlunos.arquivada, false),
          eq(schema.metasAlunos.status, 'em_andamento'),
          eq(schema.metasAlunos.status, 'concluida')
        )
      )
    );

  const todayIso = new Date().toISOString().split('T')[0];

  for (const goal of studentGoals) {
    result.goalsEvaluated++;
    const tipo = goal.tipo || 'semanal';
    const ciclo = goal.cicloPeriodo || normalizeGoalCycle(tipo, undefined, goal.dataInicio || undefined);
    const bounds = getCycleDateBounds(tipo, ciclo);
    const metaAlvo = goal.metaAlvo || 1;
    const recompensaXp = goal.recompensaXp || 100;
    const isAuto = goal.automatica === true;
    const criterio = goal.criterio || (goal.unidade === 'medalhas' ? 'medalhas' : 'treinos');

    // Se a meta for manual e já tiver sido concluída manualmente, respeitar
    if (!isAuto) {
      continue;
    }

    // Calcular eventos válidos ocorridos dentro dos limites do ciclo da meta
    let eventosValidosCount = 0;
    if (criterio === 'treinos') {
      const treinosNoCiclo = checkinDates.filter(
        (dt) => dt >= bounds.startIsoDate && dt <= bounds.endIsoDate
      );
      // Evitar duplicatas do mesmo dia no mesmo ciclo
      eventosValidosCount = new Set(treinosNoCiclo).size;
    } else if (criterio === 'medalhas') {
      const medalhasNoCiclo = medalhasRows.filter((m) => {
        const dStr = m.dataConcessao ? new Date(m.dataConcessao).toISOString().split('T')[0] : '';
        return !dStr || (dStr >= bounds.startIsoDate && dStr <= bounds.endIsoDate);
      });
      eventosValidosCount = medalhasNoCiclo.length;
    } else if (criterio === 'faltas_justificadas') {
      const faltasNoCiclo = faltasDates.filter(
        (dt) => dt >= bounds.startIsoDate && dt <= bounds.endIsoDate
      );
      eventosValidosCount = new Set(faltasNoCiclo).size;
    }

    const prevProgress = goal.progressoAtual || 0;
    const newProgress = Math.min(eventosValidosCount, metaAlvo);
    const atingiuAlvo = newProgress >= metaAlvo;
    const jaConcluida = goal.status === 'concluida';

    // CASO A: Meta automática atinge o alvo pela primeira vez -> Concluir e credenciar no Ledger
    if (atingiuAlvo && !jaConcluida) {
      const idempotencyKey = `goal:${alunoIdStr}:${goal.id}:${ciclo}`;
      
      const ledgerRes = await registerLedgerEntry({
        alunoId: alunoIdStr,
        tipoEvento: 'META_CONCLUIDA',
        categoria: 'meta',
        deltaXp: recompensaXp,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey,
        referenciaTipo: 'meta',
        referenciaId: `${goal.id}:${ciclo}`,
        descricao: `Meta automática concluída: "${goal.titulo}" (${ciclo})`,
        autorId: options?.authorId || 'sistema',
        autorNome: options?.authorNome || 'Sistema de Metas',
        metadata: {
          goalId: goal.id,
          ciclo,
          tipo,
          criterio,
          metaAlvo,
          eventosValidosCount,
        },
      });

      const transacaoId = ledgerRes.entry.id;

      const updatedData: any = {
        progressoAtual: newProgress,
        status: 'concluida',
        dataConclusao: todayIso,
        transacaoLedgerId: transacaoId,
        updatedAt: new Date(),
      };

      updatedData.rawGoal = {
        ...(goal.rawGoal as any || {}),
        ...goal,
        ...updatedData,
        recompensaXP: recompensaXp,
      };

      await db.update(schema.metasAlunos)
        .set(updatedData)
        .where(eq(schema.metasAlunos.id, goal.id));

      // Atualizar espelho em student_goals
      await db.insert(schema.studentGoals)
        .values({
          id: goal.id,
          alunoId: alunoIdStr,
          rawGoal: updatedData.rawGoal,
        })
        .onConflictDoUpdate({
          target: schema.studentGoals.id,
          set: { rawGoal: updatedData.rawGoal },
        });

      result.goalsCompletedCount++;
      result.xpCreditedTotal += recompensaXp;
      result.details.push({
        goalId: goal.id,
        titulo: goal.titulo,
        ciclo,
        action: 'CONCLUIDO_AUTOMATICO',
        prevProgress,
        newProgress,
        target: metaAlvo,
        deltaXp: recompensaXp,
      });

      // Disparar avaliação de conquistas (ex: 'meta_cumprida')
      import('./conquistas-service.js').then((m) => {
        m.evaluateStudentAchievementsProgress(alunoIdStr, {
          authorId: options?.authorId,
          authorNome: options?.authorNome,
        }).catch((e) => console.warn('[Achievements trigger on goal auto-complete notice]:', e));
      }).catch(() => {});

    // CASO B: Meta estava concluída, mas eventos foram cancelados e progresso caiu abaixo do alvo -> Estorno contábil!
    } else if (!atingiuAlvo && jaConcluida) {
      const reversalKey = `goal:estorno:${alunoIdStr}:${goal.id}:${ciclo}`;

      const reversalRes = await registerLedgerReversal({
        alunoId: alunoIdStr,
        tipoEventoEstorno: 'ESTORNO_META',
        categoria: 'meta',
        deltaXp: -Math.abs(recompensaXp),
        natureza: 'ESTORNO_PROGRESSAO',
        idempotencyKey: reversalKey,
        referenciaTipo: 'meta',
        referenciaId: `${goal.id}:${ciclo}`,
        transacaoOrigemId: goal.transacaoLedgerId || undefined,
        descricao: `Estorno de meta por invalidação de eventos: "${goal.titulo}" (${ciclo})`,
        autorId: options?.authorId || 'sistema',
        autorNome: options?.authorNome || 'Sistema de Metas',
        motivo: 'Eventos de frequência ou medalhas que alimentavam a meta foram cancelados ou revogados',
      });

      const updatedData: any = {
        progressoAtual: newProgress,
        status: 'em_andamento',
        dataConclusao: null,
        ultimoEstornoLedgerId: reversalRes.entry.id,
        revogadoEm: new Date(),
        revogadoPor: 'Sistema (Invalidação de Eventos)',
        motivoRevogacao: 'Queda na contagem de eventos válidos abaixo do alvo da meta',
        updatedAt: new Date(),
      };

      updatedData.rawGoal = {
        ...(goal.rawGoal as any || {}),
        ...goal,
        ...updatedData,
        recompensaXP: recompensaXp,
      };

      await db.update(schema.metasAlunos)
        .set(updatedData)
        .where(eq(schema.metasAlunos.id, goal.id));

      await db.insert(schema.studentGoals)
        .values({
          id: goal.id,
          alunoId: alunoIdStr,
          rawGoal: updatedData.rawGoal,
        })
        .onConflictDoUpdate({
          target: schema.studentGoals.id,
          set: { rawGoal: updatedData.rawGoal },
        });

      result.goalsRevertedCount++;
      result.xpRevertedTotal += recompensaXp;
      result.details.push({
        goalId: goal.id,
        titulo: goal.titulo,
        ciclo,
        action: 'REVERTIDO_ESTORNO',
        prevProgress,
        newProgress,
        target: metaAlvo,
        deltaXp: -recompensaXp,
      });

    // CASO C: Progresso mudou sem alteração de status (ex: 1/3 para 2/3)
    } else if (prevProgress !== newProgress) {
      const updatedData: any = {
        progressoAtual: newProgress,
        updatedAt: new Date(),
      };
      updatedData.rawGoal = {
        ...(goal.rawGoal as any || {}),
        ...goal,
        ...updatedData,
        recompensaXP: recompensaXp,
      };

      await db.update(schema.metasAlunos)
        .set(updatedData)
        .where(eq(schema.metasAlunos.id, goal.id));

      await db.insert(schema.studentGoals)
        .values({
          id: goal.id,
          alunoId: alunoIdStr,
          rawGoal: updatedData.rawGoal,
        })
        .onConflictDoUpdate({
          target: schema.studentGoals.id,
          set: { rawGoal: updatedData.rawGoal },
        });

      result.progressUpdatedCount++;
      result.details.push({
        goalId: goal.id,
        titulo: goal.titulo,
        ciclo,
        action: 'PROGRESSO_ATUALIZADO',
        prevProgress,
        newProgress,
        target: metaAlvo,
        deltaXp: 0,
      });
    } else {
      result.details.push({
        goalId: goal.id,
        titulo: goal.titulo,
        ciclo,
        action: 'MANTIDO',
        prevProgress,
        newProgress,
        target: metaAlvo,
        deltaXp: 0,
      });
    }
  }

  return result;
}

// ============================================================================
// 6. CONCLUSÃO MANUAL DE META (ADMINISTRADOR)
// ============================================================================

export interface CompleteGoalParams {
  goalId: string;
  alunoId: string | number;
  ciclo?: string;
  authorId?: string;
  authorNome?: string;
  motivo?: string;
}

export async function completeGoalManual(params: CompleteGoalParams): Promise<{
  success: boolean;
  goal: any;
  ledgerEntry: any;
  alreadyCompleted: boolean;
}> {
  const goalId = String(params.goalId).trim();
  const alunoIdStr = String(params.alunoId).trim();
  if (!goalId || !alunoIdStr) {
    throw new Error('goalId e alunoId são obrigatórios para conclusão de meta');
  }

  // Buscar meta oficial em metas_alunos
  let [goal] = await db
    .select()
    .from(schema.metasAlunos)
    .where(eq(schema.metasAlunos.id, goalId))
    .limit(1);

  if (!goal) {
    // Verificar se existe em student_goals e migrar
    const [sg] = await db
      .select()
      .from(schema.studentGoals)
      .where(eq(schema.studentGoals.id, goalId))
      .limit(1);

    if (sg) {
      const raw = (sg.rawGoal as any) || {};
      const ciclo = raw.cicloPeriodo || normalizeGoalCycle(raw.tipo || 'semanal');
      goal = {
        id: sg.id,
        alunoId: String(sg.alunoId || alunoIdStr),
        alunoNome: raw.alunoNome || null,
        titulo: raw.titulo || 'Meta sem título',
        descricao: raw.descricao || null,
        tipo: raw.tipo || 'semanal',
        cicloPeriodo: ciclo,
        metaAlvo: Number(raw.metaAlvo) || 1,
        progressoAtual: Number(raw.progressoAtual) || 0,
        unidade: raw.unidade || 'treinos',
        dataInicio: raw.dataInicio || new Date().toISOString().split('T')[0],
        dataLimite: raw.dataLimite || 'A Definir',
        dataConclusao: raw.dataConclusao || null,
        status: raw.status || 'em_andamento',
        recompensaXp: Number(raw.recompensaXP || raw.recompensaXp) || 100,
        automatica: Boolean(raw.automatica),
        criadoPor: raw.criadoPor || 'admin',
        rawGoal: raw,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any;

      await db.insert(schema.metasAlunos).values(goal).onConflictDoNothing();
    } else {
      throw new Error(`Meta com ID "${goalId}" não foi localizada no sistema.`);
    }
  }

  const ciclo = params.ciclo || goal.cicloPeriodo || normalizeGoalCycle(goal.tipo || 'semanal');
  const recompensaXp = Number(goal.recompensaXp) || 100;
  const nowIso = new Date().toISOString().split('T')[0];

  // Idempotência no Ledger
  const idempotencyKey = `goal:${alunoIdStr}:${goal.id}:${ciclo}`;
  const ledgerRes = await registerLedgerEntry({
    alunoId: alunoIdStr,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: recompensaXp,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey,
    referenciaTipo: 'meta',
    referenciaId: `${goal.id}:${ciclo}`,
    descricao: `Meta concluída manualmente: "${goal.titulo}" (${ciclo})`,
    autorId: params.authorId || 'admin',
    autorNome: params.authorNome || 'Administrador',
    motivo: params.motivo || 'Conclusão manual autorizada pelo Administrador',
    metadata: {
      goalId: goal.id,
      ciclo,
      tipo: goal.tipo,
    },
  });

  const prevProgress = goal.progressoAtual || 0;
  const updatedData: any = {
    progressoAntesConclusao: prevProgress,
    progressoAtual: goal.metaAlvo || prevProgress || 1,
    status: 'concluida',
    dataConclusao: goal.dataConclusao || nowIso,
    transacaoLedgerId: ledgerRes.entry.id,
    updatedAt: new Date(),
  };

  updatedData.rawGoal = {
    ...(goal.rawGoal as any || {}),
    ...goal,
    ...updatedData,
    recompensaXP: recompensaXp,
  };

  await db.update(schema.metasAlunos)
    .set(updatedData)
    .where(eq(schema.metasAlunos.id, goal.id));

  // Espelhar em student_goals
  await db.insert(schema.studentGoals)
    .values({
      id: goal.id,
      alunoId: alunoIdStr,
      rawGoal: updatedData.rawGoal,
    })
    .onConflictDoUpdate({
      target: schema.studentGoals.id,
      set: { rawGoal: updatedData.rawGoal },
    });

  const finalGoal = { ...goal, ...updatedData };

  // Disparar avaliação de conquistas (ex: 'meta_cumprida')
  import('./conquistas-service.js').then((m) => {
    m.evaluateStudentAchievementsProgress(alunoIdStr, {
      authorId: params.authorId,
      authorNome: params.authorNome,
    }).catch((e) => console.warn('[Achievements trigger on manual goal complete notice]:', e));
  }).catch(() => {});

  return {
    success: true,
    goal: finalGoal,
    ledgerEntry: ledgerRes.entry,
    alreadyCompleted: Boolean(!ledgerRes.isNew || (ledgerRes as any).duplicate),
  };
}

// ============================================================================
// 7. REVERSÃO / REVOGAÇÃO DE CONCLUSÃO DE META
// ============================================================================

export interface RevokeGoalParams {
  goalId: string;
  alunoId: string | number;
  authorId?: string;
  authorNome?: string;
  motivo?: string;
}

export async function revokeGoalCompletion(params: RevokeGoalParams): Promise<{
  success: boolean;
  goal: any;
  reversalEntry: any;
  alreadyRevoked: boolean;
}> {
  const goalId = String(params.goalId).trim();
  const alunoIdStr = String(params.alunoId).trim();
  if (!goalId || !alunoIdStr) {
    throw new Error('goalId e alunoId são obrigatórios para reversão de meta');
  }

  const [goal] = await db
    .select()
    .from(schema.metasAlunos)
    .where(eq(schema.metasAlunos.id, goalId))
    .limit(1);

  if (!goal) {
    throw new Error(`Meta "${goalId}" não encontrada para reversão.`);
  }

  const ciclo = goal.cicloPeriodo || normalizeGoalCycle(goal.tipo || 'semanal');
  const recompensaXp = Number(goal.recompensaXp) || 100;
  const reversalKey = `goal:estorno:${alunoIdStr}:${goal.id}:${ciclo}`;

  // Se já está em andamento e sem data de conclusão, verificar se já foi estornada
  const reversalRes = await registerLedgerReversal({
    alunoId: alunoIdStr,
    tipoEventoEstorno: 'ESTORNO_META',
    categoria: 'meta',
    deltaXp: -Math.abs(recompensaXp),
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey: reversalKey,
    referenciaTipo: 'meta',
    referenciaId: `${goal.id}:${ciclo}`,
    transacaoOrigemId: goal.transacaoLedgerId || undefined,
    descricao: `Estorno de meta pelo Administrador: "${goal.titulo}" (${ciclo})`,
    autorId: params.authorId || 'admin',
    autorNome: params.authorNome || 'Administrador',
    motivo: params.motivo || 'Revogação manual da meta pelo administrador',
  });

  const restoredProgress = goal.progressoAntesConclusao !== null && goal.progressoAntesConclusao !== undefined
    ? goal.progressoAntesConclusao
    : Math.max(0, (goal.metaAlvo || 1) - 1);

  const updatedData: any = {
    status: 'em_andamento',
    dataConclusao: null,
    progressoAtual: restoredProgress,
    ultimoEstornoLedgerId: reversalRes.entry.id,
    revogadoEm: new Date(),
    revogadoPor: params.authorNome || 'Administrador',
    motivoRevogacao: params.motivo || 'Revogação manual',
    updatedAt: new Date(),
  };

  updatedData.rawGoal = {
    ...(goal.rawGoal as any || {}),
    ...goal,
    ...updatedData,
    recompensaXP: recompensaXp,
  };

  await db.update(schema.metasAlunos)
    .set(updatedData)
    .where(eq(schema.metasAlunos.id, goal.id));

  await db.insert(schema.studentGoals)
    .values({
      id: goal.id,
      alunoId: alunoIdStr,
      rawGoal: updatedData.rawGoal,
    })
    .onConflictDoUpdate({
      target: schema.studentGoals.id,
      set: { rawGoal: updatedData.rawGoal },
    });

  return {
    success: true,
    goal: { ...goal, ...updatedData },
    reversalEntry: reversalRes.entry,
    alreadyRevoked: Boolean(!reversalRes.isNew || (reversalRes as any).code === 'ESTORNO_JA_REALIZADO'),
  };
}

// ============================================================================
// 8. EXCLUSÃO / ARQUIVAMENTO DE META
// ============================================================================

export async function deleteOrArchiveGoal(goalId: string, alunoId?: string | number): Promise<{
  action: 'DELETADA_FISICAMENTE' | 'ARQUIVADA_PRESERVADA';
  goalId: string;
}> {
  const cleanId = String(goalId).trim();
  const [goal] = await db
    .select()
    .from(schema.metasAlunos)
    .where(eq(schema.metasAlunos.id, cleanId))
    .limit(1);

  // Verificar se existem lançamentos no Ledger atrelados a esta meta
  const ledgerEntries = await db
    .select()
    .from(schema.xpLedger)
    .where(
      and(
        eq(schema.xpLedger.referenciaTipo, 'meta'),
        or(
          eq(schema.xpLedger.referenciaId, cleanId),
          eq(schema.xpLedger.idempotencyKey, `goal:${goal?.alunoId || alunoId}:${cleanId}:${goal?.cicloPeriodo || ''}`)
        )
      )
    );

  const hasFinancialOrXpHistory = ledgerEntries.length > 0 || (goal && goal.transacaoLedgerId != null);

  if (hasFinancialOrXpHistory) {
    // PRESERVAÇÃO RIGOROSA: Não deleta fisicamente para não destruir a rastreabilidade contábil
    await db.update(schema.metasAlunos)
      .set({
        arquivada: true,
        status: 'cancelada',
        updatedAt: new Date(),
      })
      .where(eq(schema.metasAlunos.id, cleanId));

    return { action: 'ARQUIVADA_PRESERVADA', goalId: cleanId };
  }

  // Se nunca gerou XP, pode ser excluída fisicamente
  await db.delete(schema.metasAlunos).where(eq(schema.metasAlunos.id, cleanId));
  await db.delete(schema.studentGoals).where(eq(schema.studentGoals.id, cleanId));

  return { action: 'DELETADA_FISICAMENTE', goalId: cleanId };
}
