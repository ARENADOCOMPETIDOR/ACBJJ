import type { Request } from 'express';
import { eq, or } from 'drizzle-orm';
import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { isStrictAdmin } from './auth.js';

export type ExamReleaseStatus = 'PROGRAMADA' | 'LIBERADA' | 'ENCERRADA';
export type ExamPresentationFormatServer = 'sequencial' | 'lista';
export type ExamTargetAudienceTypeServer =
  | 'todos_alunos'
  | 'turma'
  | 'aluno_especifico'
  | 'todos_professores'
  | 'todos_instrutores'
  | 'todos_professores_instrutores'
  | 'profissionais_selecionados';

export interface ExamCallerContext {
  authenticated: boolean;
  isStrictAdmin: boolean;
  isProfessorOrAdmin: boolean;
  isInstrutor: boolean;
  isStudent: boolean;
  userNumericId?: number;
  userUid?: string;
  userId?: string;
  alunoId?: string;
  tipo?: string;
  name?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PAST_CLOCK_TOLERANCE_MS = 5000;

export function isStaffOnlyExamServer(exam: any): boolean {
  if (!exam || typeof exam !== 'object') return false;
  const pType = String(exam.publicoAlvoTipo || '').trim();
  if (
    pType === 'todos_professores' ||
    pType === 'todos_instrutores' ||
    pType === 'todos_professores_instrutores' ||
    pType === 'profissionais_selecionados'
  ) {
    return true;
  }
  const targetVal = String(exam.alunoId || '').trim();
  return (
    targetVal === 'professores_todos' ||
    targetVal === 'instrutores_todos' ||
    targetVal === 'equipe_todos' ||
    targetVal === 'profissionais_selecionados' ||
    targetVal.startsWith('staff:')
  );
}

export function isStaffCallerTargetedByExam(exam: any, caller: ExamCallerContext): boolean {
  if (!exam || !caller.authenticated) return false;
  if (!isStaffOnlyExamServer(exam)) return false;

  const tipo = String(caller.tipo || '').trim().toLowerCase();
  const isStaffRole = tipo === 'professor' || tipo === 'instrutor';
  const pType = String(exam.publicoAlvoTipo || '').trim();
  const targetVal = String(exam.alunoId || '').trim();

  if (pType === 'todos_professores' || targetVal === 'professores_todos') {
    return tipo === 'professor';
  }
  if (pType === 'todos_instrutores' || targetVal === 'instrutores_todos') {
    return tipo === 'instrutor';
  }
  if (pType === 'todos_professores_instrutores' || targetVal === 'equipe_todos') {
    return isStaffRole;
  }
  if (
    pType === 'profissionais_selecionados' ||
    targetVal === 'profissionais_selecionados' ||
    targetVal.startsWith('staff:selected')
  ) {
    const ids = new Set(
      (Array.isArray(exam.destinatariosIds) ? exam.destinatariosIds : []).map((x: any) => String(x).trim())
    );
    if (caller.userNumericId !== undefined && ids.has(String(caller.userNumericId))) return true;
    if (caller.userUid && ids.has(String(caller.userUid).trim())) return true;
    if (caller.userId && ids.has(String(caller.userId).trim())) return true;
    if (targetVal.startsWith('staff:') && targetVal !== 'staff:selected') {
      const explicitId = targetVal.slice(6).trim();
      if (
        explicitId &&
        (explicitId === String(caller.userNumericId) ||
          explicitId === String(caller.userUid || '') ||
          explicitId === String(caller.userId || ''))
      ) {
        return true;
      }
    }
    return false;
  }

  return false;
}

export function resolveExamTargetAudienceTypeServer(exam: any): ExamTargetAudienceTypeServer {
  const rawType = String(exam?.publicoAlvoTipo || '').trim();
  if (
    rawType === 'todos_alunos' ||
    rawType === 'turma' ||
    rawType === 'aluno_especifico' ||
    rawType === 'todos_professores' ||
    rawType === 'todos_instrutores' ||
    rawType === 'todos_professores_instrutores' ||
    rawType === 'profissionais_selecionados'
  ) {
    return rawType;
  }
  const targetVal = String(exam?.alunoId || 'todos').trim();
  if (targetVal === 'professores_todos') return 'todos_professores';
  if (targetVal === 'instrutores_todos') return 'todos_instrutores';
  if (targetVal === 'equipe_todos') return 'todos_professores_instrutores';
  if (targetVal === 'profissionais_selecionados' || targetVal.startsWith('staff:')) {
    return 'profissionais_selecionados';
  }
  if (exam?.turmaId || targetVal.startsWith('turma:')) return 'turma';
  if (targetVal === 'todos' || !targetVal) return 'todos_alunos';
  return 'aluno_especifico';
}

export function computeExamTimingSummaryServer(
  questoes: any[] = [],
  tempoPadraoSegundos?: number | null
): {
  tempoPadraoSegundos: number | null;
  tempoTotalEstimadoSegundos: number;
  possuiQuestoesSemTempo: boolean;
} {
  const defaultSecRaw = Number(tempoPadraoSegundos || 0);
  const normalizedDefault = Number.isFinite(defaultSecRaw) && defaultSecRaw > 0 ? Math.round(defaultSecRaw) : null;
  const list = Array.isArray(questoes) ? questoes : [];
  let total = 0;
  let hasUntimed = list.length === 0;

  for (const q of list) {
    if (normalizedDefault !== null) {
      total += normalizedDefault;
    } else {
      const qSec = Number(q?.tempoSegundos || 0);
      if (Number.isFinite(qSec) && qSec > 0) {
        total += Math.round(qSec);
      } else {
        hasUntimed = true;
      }
    }
  }

  return {
    tempoPadraoSegundos: normalizedDefault,
    tempoTotalEstimadoSegundos: total,
    possuiQuestoesSemTempo: normalizedDefault !== null ? false : hasUntimed,
  };
}

export function parseValidTimestampMs(value?: string | number | Date | null): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  const str = String(value).trim();
  if (!str) return null;
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parses a Brasília/Fortaleza (UTC-3) YYYY-MM-DD + HH:mm pair into a canonical UTC ISO string.
 */
export function parseOfficialUtc3DateTimeToIso(dateStr?: string | null, timeStr?: string | null): string | null {
  const cleanDate = String(dateStr || '').trim();
  const cleanTime = String(timeStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(cleanTime)) return null;

  const normalizedTime = cleanTime.length === 5 ? `${cleanTime}:00` : cleanTime;
  const isoCandidate = `${cleanDate}T${normalizedTime}-03:00`;
  const parsedMs = Date.parse(isoCandidate);
  if (!Number.isFinite(parsedMs)) return null;

  // Guard against invalid calendar rollover (e.g. 2026-02-31)
  const checkFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(checkFormatter.formatToParts(new Date(parsedMs)).map((p) => [p.type, p.value]));
  const formattedDate = `${parts.year}-${parts.month}-${parts.day}`;
  if (formattedDate !== cleanDate) return null;

  return new Date(parsedMs).toISOString();
}

export function getExamDeadlineMsServer(exam: any): number | null {
  if (!exam) return null;

  const prazoDias = Number(exam.prazoDias || 0);
  const scheduledMs = parseValidTimestampMs(exam.dataLiberacaoProgramadaISO || exam.dataLiberacaoProgramada);
  const effectiveMs = parseValidTimestampMs(exam.dataLiberacaoEfetivaISO || exam.dataLiberacaoEfetiva);

  // When an exam is scheduled, deadline ALWAYS counts from release moment + prazoDias
  if (scheduledMs !== null && prazoDias > 0) {
    return scheduledMs + prazoDias * DAY_MS;
  }

  const explicitLimitMs = parseValidTimestampMs(exam.dataLimiteISO || exam.dataEncerramento);
  if (explicitLimitMs !== null) {
    return explicitLimitMs;
  }

  if (prazoDias > 0) {
    const baseMs = effectiveMs ?? parseValidTimestampMs(exam.dataEnvioISO);
    if (baseMs !== null) {
      return baseMs + prazoDias * DAY_MS;
    }
    if (typeof exam.data === 'string' && exam.data.trim()) {
      const datePart = exam.data.split(',')[0].split(' ')[0].trim();
      let legacyBase: number | null = null;
      if (datePart.includes('/')) {
        const parts = datePart.split('/');
        if (parts.length === 3) {
          legacyBase = Date.parse(
            `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}T23:59:59-03:00`
          );
        }
      } else if (datePart.includes('-')) {
        legacyBase = Date.parse(`${datePart.slice(0, 10)}T23:59:59-03:00`);
      }
      if (legacyBase !== null && Number.isFinite(legacyBase)) {
        return legacyBase + prazoDias * DAY_MS;
      }
    }
  }

  return null;
}

export interface NormalizedExamResult {
  exam: any;
  statusLiberacao: ExamReleaseStatus;
  dataLiberacaoProgramadaISO: string | null;
  dataLiberacaoEfetivaISO: string | null;
  dataLimiteISO: string | null;
  prazoDias: number | null;
  needsDbSync: boolean;
}

/**
 * Normalizes a stored exam record, computing current status and automatically
 * recognizing release transitions when server time >= scheduled release time.
 */
export function normalizeExamLifecycle(
  rawExam: any,
  dbRow?: {
    id?: string;
    alunoId?: string | null;
    userNome?: string | null;
    modulo?: string | null;
    status?: string | null;
    dataLiberacaoProgramada?: Date | string | null;
    dataLiberacaoEfetiva?: Date | string | null;
    statusLiberacao?: string | null;
    prazoDias?: number | null;
    dataEncerramento?: Date | string | null;
  } | null,
  nowMs: number = Date.now()
): NormalizedExamResult {
  const base = rawExam && typeof rawExam === 'object' ? { ...rawExam } : {};

  if (!base.id && dbRow?.id) base.id = isNaN(Number(dbRow.id)) ? dbRow.id : Number(dbRow.id);
  if (!base.alunoId && dbRow?.alunoId) base.alunoId = dbRow.alunoId;
  if (!base.enviadoPor && dbRow?.userNome) base.enviadoPor = dbRow.userNome;
  if (!base.tituloProva && dbRow?.modulo) base.tituloProva = dbRow.modulo;
  if (!base.tipo && dbRow?.status) base.tipo = dbRow.status;

  const scheduledMs = parseValidTimestampMs(
    base.dataLiberacaoProgramadaISO ?? dbRow?.dataLiberacaoProgramada
  );
  const existingEffectiveMs = parseValidTimestampMs(
    base.dataLiberacaoEfetivaISO ?? dbRow?.dataLiberacaoEfetiva
  );
  const prazoNum = Number(base.prazoDias ?? dbRow?.prazoDias ?? 0);
  const prazoDias = Number.isFinite(prazoNum) && prazoNum > 0 ? prazoNum : null;

  const storedStatus = String(base.statusLiberacao || dbRow?.statusLiberacao || '').toUpperCase();
  const dataLiberacaoProgramadaISO = scheduledMs !== null ? new Date(scheduledMs).toISOString() : null;

  let statusLiberacao: ExamReleaseStatus;
  let dataLiberacaoEfetivaISO: string | null =
    existingEffectiveMs !== null ? new Date(existingEffectiveMs).toISOString() : null;

  let deadlineMs = getExamDeadlineMsServer({
    ...base,
    prazoDias,
    dataLiberacaoProgramadaISO,
    dataLiberacaoEfetivaISO,
    dataEncerramento: dbRow?.dataEncerramento,
  });

  if (scheduledMs !== null && nowMs < scheduledMs) {
    statusLiberacao = 'PROGRAMADA';
    dataLiberacaoEfetivaISO = null;
    if (prazoDias !== null) {
      deadlineMs = scheduledMs + prazoDias * DAY_MS;
    }
  } else if (scheduledMs !== null && nowMs >= scheduledMs) {
    // Scheduled time has arrived (or passed): effective release is scheduled time
    if (!dataLiberacaoEfetivaISO) {
      dataLiberacaoEfetivaISO = dataLiberacaoProgramadaISO;
    }
    if (prazoDias !== null) {
      deadlineMs = scheduledMs + prazoDias * DAY_MS;
    }
    statusLiberacao = deadlineMs !== null && nowMs > deadlineMs ? 'ENCERRADA' : 'LIBERADA';
  } else {
    // Immediate or legacy exam
    if (!dataLiberacaoEfetivaISO && base.dataEnvioISO) {
      const envMs = parseValidTimestampMs(base.dataEnvioISO);
      if (envMs !== null) dataLiberacaoEfetivaISO = new Date(envMs).toISOString();
    }
    statusLiberacao = deadlineMs !== null && nowMs > deadlineMs ? 'ENCERRADA' : 'LIBERADA';
  }

  const dataLimiteISO =
    deadlineMs !== null
      ? new Date(deadlineMs).toISOString()
      : (base.dataLimiteISO || null);

  const questoesCount = Array.isArray(base.questoes)
    ? base.questoes.length
    : Number(base.questoesCount || 0);

  const formatoApresentacao: ExamPresentationFormatServer =
    base.formatoApresentacao === 'sequencial' ? 'sequencial' : 'lista';
  const publicoAlvoTipo = resolveExamTargetAudienceTypeServer(base);
  const timingSummary = computeExamTimingSummaryServer(
    Array.isArray(base.questoes) ? base.questoes : [],
    base.tempoPadraoSegundos
  );

  const normalizedExam = {
    ...base,
    formatoApresentacao,
    publicoAlvoTipo,
    tempoPadraoSegundos: timingSummary.tempoPadraoSegundos,
    tempoTotalEstimadoSegundos:
      base.tempoTotalEstimadoSegundos ?? timingSummary.tempoTotalEstimadoSegundos,
    possuiQuestoesSemTempo:
      base.possuiQuestoesSemTempo ?? timingSummary.possuiQuestoesSemTempo,
    questoesCount,
    prazoDias: prazoDias ?? base.prazoDias,
    dataLimiteISO: dataLimiteISO ?? base.dataLimiteISO,
    dataLiberacaoProgramadaISO,
    dataLiberacaoEfetivaISO,
    statusLiberacao,
    agendamentoAtivo: statusLiberacao === 'PROGRAMADA',
  };

  // Detect if DB columns / rawProva need persistence update (e.g. automatic transition PROGRAMADA -> LIBERADA)
  const transitionedFromScheduled =
    scheduledMs !== null &&
    nowMs >= scheduledMs &&
    (storedStatus === 'PROGRAMADA' ||
      storedStatus === '' ||
      base.agendamentoAtivo === true ||
      !existingEffectiveMs);

  const missingDedicatedColumns =
    Boolean(dbRow) &&
    (dbRow?.statusLiberacao !== statusLiberacao ||
      (prazoDias !== null && dbRow?.prazoDias !== prazoDias) ||
      (deadlineMs !== null && !dbRow?.dataEncerramento));

  return {
    exam: normalizedExam,
    statusLiberacao,
    dataLiberacaoProgramadaISO,
    dataLiberacaoEfetivaISO,
    dataLimiteISO,
    prazoDias,
    needsDbSync: transitionedFromScheduled || missingDedicatedColumns,
  };
}

/**
 * Validates and prepares an exam payload for saving in `POST /api/exams/save`.
 */
export function prepareExamForSave(
  examData: any,
  existingRaw: any | null,
  callerInfo: { name?: string; uid?: string; isStrictAdmin?: boolean },
  nowMs: number = Date.now()
): { ok: true; exam: any; dbFields: Record<string, any> } | { ok: false; status: number; code: string; error: string } {
  const merged = existingRaw ? { ...existingRaw, ...examData } : { ...examData };
  if (
    examData &&
    typeof examData.alunoId === 'string' &&
    !examData.alunoId.startsWith('turma:') &&
    examData.turmaId === undefined
  ) {
    delete merged.turmaId;
    delete merged.turmaNome;
  }

  // Audience & Strict Admin verification for staff-targeted exams
  const publicoAlvoTipo = resolveExamTargetAudienceTypeServer(merged);
  const staffTargeted = isStaffOnlyExamServer({ ...merged, publicoAlvoTipo });
  if (staffTargeted && callerInfo.isStrictAdmin !== true) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN_STAFF_EXAM',
      error: 'Apenas o Administrador Geral pode criar ou editar provas direcionadas a professores ou instrutores.',
    };
  }
  if (!staffTargeted && existingRaw && isStaffOnlyExamServer(existingRaw) && callerInfo.isStrictAdmin !== true) {
    return {
      ok: false,
      status: 403,
      code: 'FORBIDDEN_STAFF_EXAM',
      error: 'Apenas o Administrador Geral pode editar provas direcionadas a professores ou instrutores.',
    };
  }

  if (publicoAlvoTipo === 'todos_professores') {
    merged.alunoId = 'professores_todos';
    delete merged.turmaId;
    delete merged.turmaNome;
  } else if (publicoAlvoTipo === 'todos_instrutores') {
    merged.alunoId = 'instrutores_todos';
    delete merged.turmaId;
    delete merged.turmaNome;
  } else if (publicoAlvoTipo === 'todos_professores_instrutores') {
    merged.alunoId = 'equipe_todos';
    delete merged.turmaId;
    delete merged.turmaNome;
  } else if (publicoAlvoTipo === 'profissionais_selecionados') {
    const cleanIds = Array.from(
      new Set(
        (Array.isArray(merged.destinatariosIds) ? merged.destinatariosIds : [])
          .map((id: any) => String(id).trim())
          .filter(Boolean)
      )
    );
    if (cleanIds.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'MISSING_STAFF_TARGETS',
        error: 'Selecione ao menos um professor ou instrutor destinatário.',
      };
    }
    merged.alunoId = 'profissionais_selecionados';
    merged.destinatariosIds = cleanIds;
    delete merged.turmaId;
    delete merged.turmaNome;
  } else {
    // Student audiences should not keep stale staff recipient lists
    delete merged.destinatariosIds;
    delete merged.destinatariosMeta;
  }

  // Presentation format: new exams default to 'sequencial'; updates preserve existing if omitted
  let formatoApresentacao: ExamPresentationFormatServer;
  if (merged.formatoApresentacao === 'lista' || merged.formatoApresentacao === 'sequencial') {
    formatoApresentacao = merged.formatoApresentacao;
  } else if (existingRaw?.formatoApresentacao === 'lista' || existingRaw?.formatoApresentacao === 'sequencial') {
    formatoApresentacao = existingRaw.formatoApresentacao;
  } else if (existingRaw) {
    formatoApresentacao = 'lista';
  } else {
    formatoApresentacao = 'sequencial';
  }

  // Validate per-question and default timers
  if (merged.tempoPadraoSegundos !== undefined && merged.tempoPadraoSegundos !== null && merged.tempoPadraoSegundos !== '') {
    const rawDefault = Number(merged.tempoPadraoSegundos);
    if (!Number.isFinite(rawDefault) || rawDefault < 0 || rawDefault > 86400) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_DEFAULT_TIMER',
        error: 'O tempo padrão por questão deve ser um valor válido em segundos.',
      };
    }
  }

  const rawQuestions = Array.isArray(merged.questoes) ? merged.questoes : [];
  const normalizedQuestions = [];
  for (let idx = 0; idx < rawQuestions.length; idx++) {
    const q = rawQuestions[idx];
    const rawQSec = q?.tempoSegundos;
    let qTimer: number | null = null;
    if (rawQSec !== undefined && rawQSec !== null && rawQSec !== '') {
      const parsedQSec = Number(rawQSec);
      if (!Number.isFinite(parsedQSec) || parsedQSec < 0 || parsedQSec > 86400) {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_QUESTION_TIMER',
          error: `Tempo inválido na questão ${idx + 1}.`,
        };
      }
      qTimer = parsedQSec > 0 ? Math.round(parsedQSec) : null;
    }
    normalizedQuestions.push({
      ...q,
      tempoSegundos: qTimer,
    });
  }

  const timingSummary = computeExamTimingSummaryServer(normalizedQuestions, merged.tempoPadraoSegundos);
  // If default timer is set (> 0), apply consistently so question objects also carry canonical value or keep clean
  const finalQuestions =
    timingSummary.tempoPadraoSegundos !== null
      ? normalizedQuestions.map((q) => ({ ...q, tempoSegundos: timingSummary.tempoPadraoSegundos }))
      : normalizedQuestions;

  const prazoDiasRaw = Number(merged.prazoDias ?? 7);
  if (!Number.isFinite(prazoDiasRaw) || prazoDiasRaw <= 0 || prazoDiasRaw > 36500) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DEADLINE_DAYS',
      error: 'O prazo de resposta deve ser um número válido de dias entre 1 e 36500.',
    };
  }
  const prazoDias = Math.round(prazoDiasRaw);

  // Check if user requested scheduling (either via explicit ISO or date+time fields)
  const hasPartialScheduleDate = Boolean(merged.dataAgendamento && !merged.horaAgendamento);
  const hasPartialScheduleTime = Boolean(!merged.dataAgendamento && merged.horaAgendamento);
  if (hasPartialScheduleDate || hasPartialScheduleTime) {
    return {
      ok: false,
      status: 400,
      code: 'INCOMPLETE_SCHEDULE',
      error: 'Para agendar a liberação, informe tanto a data quanto o horário oficial.',
    };
  }

  let scheduledIso: string | null = null;
  if (merged.dataAgendamento && merged.horaAgendamento) {
    scheduledIso = parseOfficialUtc3DateTimeToIso(merged.dataAgendamento, merged.horaAgendamento);
    if (!scheduledIso) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SCHEDULE_DATETIME',
        error: 'Data ou horário de liberação inválido.',
      };
    }
  } else if (merged.dataLiberacaoProgramadaISO) {
    const ms = parseValidTimestampMs(merged.dataLiberacaoProgramadaISO);
    if (ms === null) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SCHEDULE_DATETIME',
        error: 'Data e horário de liberação programada inválidos.',
      };
    }
    scheduledIso = new Date(ms).toISOString();
  }

  const existingHadResponses =
    existingRaw &&
    existingRaw.respostas &&
    typeof existingRaw.respostas === 'object' &&
    Object.keys(existingRaw.respostas).length > 0;

  // Determine whether this save is creating/updating a future schedule vs immediate/retake/released update
  const existingScheduledMs = parseValidTimestampMs(existingRaw?.dataLiberacaoProgramadaISO);
  const existingWasAlreadyReleased =
    Boolean(existingRaw) &&
    existingRaw.statusLiberacao !== 'PROGRAMADA' &&
    (!existingScheduledMs || nowMs >= existingScheduledMs);

  let statusLiberacao: ExamReleaseStatus;
  let dataLiberacaoProgramadaISO: string | null = null;
  let dataLiberacaoEfetivaISO: string | null = null;
  let dataLimiteISO: string;

  if (scheduledIso && !existingWasAlreadyReleased) {
    const scheduledMs = Date.parse(scheduledIso);

    if (existingHadResponses) {
      return {
        ok: false,
        status: 400,
        code: 'EXAM_ALREADY_IN_PROGRESS',
        error: 'Não é possível reagendar uma prova que já possui respostas enviadas por participantes.',
      };
    }

    // Validate future date when creating a new scheduled exam or changing an existing schedule
    const scheduleChanged = !existingScheduledMs || Math.abs(scheduledMs - existingScheduledMs) > 1000;
    if ((!existingRaw || scheduleChanged) && scheduledMs <= nowMs - PAST_CLOCK_TOLERANCE_MS) {
      return {
        ok: false,
        status: 400,
        code: 'SCHEDULE_IN_PAST',
        error: 'A data e o horário de liberação não podem estar no passado.',
      };
    }

    dataLiberacaoProgramadaISO = scheduledIso;
    dataLiberacaoEfetivaISO = null;
    dataLimiteISO = new Date(scheduledMs + prazoDias * DAY_MS).toISOString();
    statusLiberacao = scheduledMs > nowMs ? 'PROGRAMADA' : 'LIBERADA';
    if (statusLiberacao === 'LIBERADA') {
      dataLiberacaoEfetivaISO = scheduledIso;
    }
  } else {
    // Immediate release OR updating an already-released exam (e.g., releasing retake)
    const nowIso = new Date(nowMs).toISOString();
    if (existingWasAlreadyReleased && existingRaw) {
      dataLiberacaoProgramadaISO = existingRaw.dataLiberacaoProgramadaISO || null;
      dataLiberacaoEfetivaISO =
        existingRaw.dataLiberacaoEfetivaISO || existingRaw.dataEnvioISO || nowIso;
      const baseMs =
        parseValidTimestampMs(dataLiberacaoProgramadaISO) ??
        parseValidTimestampMs(dataLiberacaoEfetivaISO) ??
        nowMs;
      dataLimiteISO =
        existingRaw.dataLimiteISO || new Date(baseMs + prazoDias * DAY_MS).toISOString();
    } else {
      dataLiberacaoProgramadaISO = null;
      dataLiberacaoEfetivaISO = existingRaw?.statusLiberacao === 'PROGRAMADA' ? nowIso : (merged.dataEnvioISO || nowIso);
      const baseMs = parseValidTimestampMs(dataLiberacaoEfetivaISO) ?? nowMs;
      dataLimiteISO = new Date(baseMs + prazoDias * DAY_MS).toISOString();
    }
    const limitMs = Date.parse(dataLimiteISO);
    statusLiberacao = Number.isFinite(limitMs) && nowMs > limitMs ? 'ENCERRADA' : 'LIBERADA';
  }

  // Strip transient UI helper fields from saved JSON
  const { dataAgendamento: _dAg, horaAgendamento: _hAg, ...cleanMerged } = merged;

  const finalExam = JSON.parse(
    JSON.stringify({
      ...cleanMerged,
      publicoAlvoTipo,
      formatoApresentacao,
      tempoPadraoSegundos: timingSummary.tempoPadraoSegundos,
      tempoTotalEstimadoSegundos: timingSummary.tempoTotalEstimadoSegundos,
      possuiQuestoesSemTempo: timingSummary.possuiQuestoesSemTempo,
      questoes: finalQuestions,
      prazoDias,
      dataEnvioISO: cleanMerged.dataEnvioISO || new Date(nowMs).toISOString(),
      dataCriacaoISO: cleanMerged.dataCriacaoISO || cleanMerged.dataEnvioISO || new Date(nowMs).toISOString(),
      dataLimiteISO,
      dataLiberacaoProgramadaISO,
      dataLiberacaoEfetivaISO,
      statusLiberacao,
      agendamentoAtivo: statusLiberacao === 'PROGRAMADA',
      questoesCount: finalQuestions.length,
      respostas: cleanMerged.respostas || {},
      notas: cleanMerged.notas || {},
      enviadoPor: callerInfo.name || cleanMerged.enviadoPor || 'Professor',
      ...(callerInfo.uid || cleanMerged.professorId ? { professorId: callerInfo.uid || cleanMerged.professorId } : {}),
    })
  );

  return {
    ok: true,
    exam: finalExam,
    dbFields: {
      dataLiberacaoProgramada: dataLiberacaoProgramadaISO ? new Date(dataLiberacaoProgramadaISO) : null,
      dataLiberacaoEfetiva: dataLiberacaoEfetivaISO ? new Date(dataLiberacaoEfetivaISO) : null,
      statusLiberacao,
      prazoDias,
      dataEncerramento: dataLimiteISO ? new Date(dataLimiteISO) : null,
    },
  };
}

function stripAnswerKeysFromQuestions(questoes: any): any[] {
  if (!Array.isArray(questoes)) return [];
  return questoes.map((q: any) => {
    if (!q || typeof q !== 'object') return q;
    const { respostaCorreta: _rc, ...safeQ } = q;
    return safeQ;
  });
}

/**
 * Strips sensitive question content, answer keys, and cross-user submissions according to role & release status.
 * Returns `null` when caller should not see the exam at all (e.g., staff-only exam queried by student/public).
 */
export function sanitizeExamForCaller(
  exam: any,
  caller: ExamCallerContext,
  nowMs: number = Date.now()
): any {
  if (!exam || typeof exam !== 'object') return exam;

  const staffOnly = isStaffOnlyExamServer(exam);

  if (staffOnly) {
    // Only Strict Admin sees full staff exam definitions + answer keys
    if (caller.isStrictAdmin) {
      return exam;
    }
    // Only targeted staff members may see the staff exam metadata (NEVER students, public, or untargeted staff)
    if (!isStaffCallerTargetedByExam(exam, caller)) {
      return null;
    }
    const normalized = normalizeExamLifecycle(exam, null, nowMs);
    if (normalized.statusLiberacao === 'PROGRAMADA') {
      return {
        ...normalized.exam,
        questoes: [],
        questoesCount: Array.isArray(exam.questoes) ? exam.questoes.length : Number(exam.questoesCount || 0),
        respostas: {},
        notas: {},
        antifraudeFlags: {},
      };
    }
    // Released staff exam viewed by assigned professor/instructor: strip answer keys & any other responses
    return {
      ...normalized.exam,
      questoes: stripAnswerKeysFromQuestions(normalized.exam.questoes),
      respostas: {},
      notas: {},
      antifraudeFlags: {},
    };
  }

  // Student-targeted exam
  if (caller.isProfessorOrAdmin) {
    return exam;
  }

  const normalized = normalizeExamLifecycle(exam, null, nowMs);
  if (normalized.statusLiberacao === 'PROGRAMADA') {
    return {
      ...normalized.exam,
      questoes: [],
      questoesCount: Array.isArray(exam.questoes) ? exam.questoes.length : Number(exam.questoesCount || 0),
      respostas: {},
      notas: {},
    };
  }

  // In sequential mode, strip answer keys for non-teacher callers until submitted so DevTools cannot leak answers
  if (normalized.exam.formatoApresentacao === 'sequencial') {
    const alunoKey = caller.alunoId ? String(caller.alunoId) : '';
    const hasSubmitted =
      Boolean(alunoKey) &&
      ((normalized.exam.respostas &&
        normalized.exam.respostas[alunoKey] &&
        Object.keys(normalized.exam.respostas[alunoKey] || {}).length > 0) ||
        (normalized.exam.notas && normalized.exam.notas[alunoKey] !== undefined));
    if (!hasSubmitted) {
      return {
        ...normalized.exam,
        questoes: stripAnswerKeysFromQuestions(normalized.exam.questoes),
      };
    }
  }

  return normalized.exam;
}

export function sanitizeExamsForCaller(
  exams: any[],
  caller: ExamCallerContext,
  nowMs: number = Date.now()
): any[] {
  if (!Array.isArray(exams)) return [];
  return exams
    .map((ex) => sanitizeExamForCaller(ex, caller, nowMs))
    .filter((ex) => ex !== null && ex !== undefined);
}

/**
 * Resolves the caller's authorization level from Bearer token without failing unauthenticated calls.
 * Instructors ('instrutor') and students ('aluno') NEVER receive privileged teacher access.
 */
export async function resolveExamCaller(req: Request): Promise<ExamCallerContext> {
  let token = '';
  const authHeader = req.headers.authorization || (req.headers as any).Authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.split('Bearer ')[1]?.trim();
  } else if (req.query?.token && typeof req.query.token === 'string') {
    token = String(req.query.token).trim();
  }

  if (!token) {
    return {
      authenticated: false,
      isStrictAdmin: false,
      isProfessorOrAdmin: false,
      isInstrutor: false,
      isStudent: false,
    };
  }

  const tokenUid = token.startsWith('token-') ? token.replace('token-', '').trim() : token.trim();
  if (!tokenUid) {
    return {
      authenticated: false,
      isStrictAdmin: false,
      isProfessorOrAdmin: false,
      isInstrutor: false,
      isStudent: false,
    };
  }

  if (isDatabaseUrlConfigured) {
    try {
      let userRow: any = null;
      const byUid = await db.select().from(schema.users).where(eq(schema.users.uid, tokenUid)).limit(1);
      if (byUid.length > 0) {
        userRow = byUid[0];
      } else {
        const numId = Number(tokenUid);
        if (!isNaN(numId) && numId > 0) {
          const byId = await db.select().from(schema.users).where(eq(schema.users.id, numId)).limit(1);
          if (byId.length > 0) userRow = byId[0];
        }
      }

      if (userRow) {
        const rawUser = (userRow.rawUser as any) || {};
        const tipo = String(userRow.tipo || rawUser.tipo || 'aluno').toLowerCase();
        const isApproved =
          userRow.status === 'ativo' ||
          userRow.status === 'aprovado' ||
          tipo === 'admin' ||
          isStrictAdmin(userRow);

        if (!isApproved) {
          return {
            authenticated: false,
            isStrictAdmin: false,
            isProfessorOrAdmin: false,
            isInstrutor: false,
            isStudent: false,
          };
        }

        const adminFlag = isStrictAdmin(userRow) || tipo === 'admin';
        const isProfOrAdmin = adminFlag || tipo === 'professor';
        let resolvedAlunoId: string | undefined = undefined;
        if (tipo === 'aluno' && !adminFlag) {
          const userIdentifiers = [userRow.uid, String(userRow.id)].filter(Boolean).map(String);
          const stuRows = await db
            .select()
            .from(schema.alunos)
            .where(
              or(
                ...userIdentifiers.map((uidVal) => eq(schema.alunos.userId, uidVal)),
                ...userIdentifiers.map((uidVal) => eq(schema.alunos.id, uidVal))
              )
            )
            .limit(1);
          if (stuRows.length > 0) {
            resolvedAlunoId = String(stuRows[0].id);
          }
        }

        return {
          authenticated: true,
          isStrictAdmin: adminFlag,
          isProfessorOrAdmin: isProfOrAdmin,
          isInstrutor: tipo === 'instrutor' && !adminFlag,
          isStudent: tipo === 'aluno' && !adminFlag,
          userNumericId: userRow.id,
          userUid: userRow.uid || undefined,
          userId: userRow.uid || String(userRow.id),
          alunoId: resolvedAlunoId,
          tipo,
          name: userRow.name,
        };
      }

      const byAluno = await db
        .select()
        .from(schema.alunos)
        .where(or(eq(schema.alunos.id, tokenUid), eq(schema.alunos.userId, tokenUid)))
        .limit(1);
      if (byAluno.length > 0) {
        return {
          authenticated: true,
          isStrictAdmin: false,
          isProfessorOrAdmin: false,
          isInstrutor: false,
          isStudent: true,
          alunoId: String(byAluno[0].id),
          userId: byAluno[0].userId || String(byAluno[0].id),
          tipo: 'aluno',
          name: byAluno[0].nome,
        };
      }
    } catch (err) {
      console.warn('[resolveExamCaller] DB lookup warning:', err);
    }
  }

  if (tokenUid === '1' || tokenUid === 'usr-admin' || tokenUid === 'admin') {
    return {
      authenticated: true,
      isStrictAdmin: true,
      isProfessorOrAdmin: true,
      isInstrutor: false,
      isStudent: false,
      userNumericId: 1,
      userUid: tokenUid,
      userId: tokenUid,
      tipo: 'admin',
      name: 'Admin User',
    };
  }

  return {
    authenticated: false,
    isStrictAdmin: false,
    isProfessorOrAdmin: false,
    isInstrutor: false,
    isStudent: false,
  };
}

/**
 * Normalizes DB exam rows and idempotently persists any automatic PROGRAMADA -> LIBERADA/ENCERRADA transitions.
 */
export async function syncAndNormalizeExamRows(
  rows: any[],
  nowMs: number = Date.now(),
  persistTransitions: boolean = true
): Promise<any[]> {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const normalizedList: any[] = [];
  const updatesToPersist: Array<{ id: string; result: NormalizedExamResult }> = [];

  for (const row of rows) {
    const raw = (row?.rawProva as any) || row;
    const norm = normalizeExamLifecycle(raw, row, nowMs);
    normalizedList.push(norm.exam);
    if (norm.needsDbSync && row?.id) {
      updatesToPersist.push({ id: String(row.id), result: norm });
    }
  }

  if (persistTransitions && isDatabaseUrlConfigured && updatesToPersist.length > 0) {
    await Promise.all(
      updatesToPersist.map(async ({ id, result }) => {
        try {
          await db
            .update(schema.provasEnviadas)
            .set({
              dataLiberacaoProgramada: result.dataLiberacaoProgramadaISO
                ? new Date(result.dataLiberacaoProgramadaISO)
                : null,
              dataLiberacaoEfetiva: result.dataLiberacaoEfetivaISO
                ? new Date(result.dataLiberacaoEfetivaISO)
                : null,
              statusLiberacao: result.statusLiberacao,
              prazoDias: result.prazoDias,
              dataEncerramento: result.dataLimiteISO ? new Date(result.dataLimiteISO) : null,
              rawProva: result.exam,
            })
            .where(eq(schema.provasEnviadas.id, id));
        } catch (err) {
          console.warn(`[syncAndNormalizeExamRows] Failed persisting auto-release for exam ${id}:`, err);
        }
      })
    );
  }

  return normalizedList;
}
