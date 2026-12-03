import crypto from 'node:crypto';
import { and, desc, eq, or } from 'drizzle-orm';
import {
  db,
  pool,
  isDatabaseUrlConfigured,
  ensureProvaTentativasSchema,
  ensureProvasEnviadasSchema,
} from './db.js';
import * as schema from './schema.js';
import { isStrictAdmin } from './auth.js';
import {
  ExamCallerContext,
  isStaffOnlyExamServer,
  normalizeExamLifecycle,
  parseValidTimestampMs,
} from './exam-schedule-service.js';

export type AttemptQuestionStatus =
  | 'nao_iniciada'
  | 'em_andamento'
  | 'respondida'
  | 'expirada'
  | 'antifraude';

export interface ServerQuestionTiming {
  questionIndex: number;
  questionNumber: number;
  questionType: 'objetiva' | 'discursiva';
  pontuacaoMax: number;
  timeLimitSeconds: number | null;
  startedAtMs: number | null;
  deadlineAtMs: number | null;
  finishedAtMs: number | null;
  timeSpentSec: number;
  status: AttemptQuestionStatus;
  chosenAnswer?: string | null;
  correctAnswer?: string | null;
  isCorrect?: boolean | null;
  pointsAwarded?: number | null;
}

export interface ServerExamAttempt {
  id: string;
  examId: string;
  examTitle?: string;
  examType?: 'objetiva' | 'discursiva';
  participantType: 'aluno' | 'professor' | 'instrutor';
  participantId: string;
  userId?: string | null;
  userUid?: string | null;
  alunoId?: string | null;
  participantName?: string;
  participantRole?: string;
  attemptNumber: number;
  formatoApresentacao: 'sequencial' | 'lista';
  currentQuestionIndex: number;
  totalQuestions: number;
  respostas: Record<number, string>;
  confirmedQuestions: Record<number, boolean>;
  expiredQuestions: Record<number, boolean>;
  questionTimings: Record<number, ServerQuestionTiming>;
  startedAtISO: string;
  questionStartedAtISO?: string | null;
  questionDeadlineAtISO?: string | null;
  finishedAtISO?: string | null;
  totalTimeSpentSec: number;
  status: 'em_andamento' | 'concluida' | 'antifraude' | 'expirada';
  score: number | null;
  maxScore: number;
  antifraudeTriggered: boolean;
  antifraudeDetail?: string | null;
  gradedBy?: string | null;
  gradedAtISO?: string | null;
  feedbackProfessor?: string | null;
}

export interface AttemptParticipantIdentity {
  participantType: 'aluno' | 'professor' | 'instrutor';
  participantId: string;
  userId: string | null;
  userUid: string | null;
  alunoId: string | null;
  participantName: string;
  participantRole: string;
  studentRow?: any | null;
  userRow?: any | null;
}

const TIMER_NETWORK_GRACE_MS = 2500;
const TIMER_EXPIRE_SKEW_TOLERANCE_MS = 1200;

export function getQuestionTimeLimitSecondsServer(exam: any, questionIndex: number): number | null {
  const defaultSec = Number(exam?.tempoPadraoSegundos || 0);
  if (Number.isFinite(defaultSec) && defaultSec > 0) {
    return Math.round(defaultSec);
  }
  const q = Array.isArray(exam?.questoes) ? exam.questoes[questionIndex] : null;
  const qSec = Number(q?.tempoSegundos || 0);
  if (Number.isFinite(qSec) && qSec > 0) {
    return Math.round(qSec);
  }
  return null;
}

export function getQuestionMaxPointsServer(exam: any, questionIndex: number): number {
  const questoes = Array.isArray(exam?.questoes) ? exam.questoes : [];
  const q = questoes[questionIndex];
  const explicitPts = Number(q?.pontuacao || 0);
  if (Number.isFinite(explicitPts) && explicitPts > 0) {
    return Math.round(explicitPts * 100) / 100;
  }
  const totalPts = Number(exam?.pontuacaoTotal || 10);
  const count = Math.max(1, questoes.length);
  return Math.round((totalPts / count) * 100) / 100;
}

export function computeExamMaxScoreServer(exam: any): number {
  const questoes = Array.isArray(exam?.questoes) ? exam.questoes : [];
  if (questoes.length === 0) {
    const rawTotal = Number(exam?.pontuacaoTotal || 10);
    return Number.isFinite(rawTotal) ? Math.round(rawTotal * 100) / 100 : 10;
  }
  const sum = questoes.reduce((acc: number, _: any, idx: number) => acc + getQuestionMaxPointsServer(exam, idx), 0);
  if (sum > 0) return Math.round(sum * 100) / 100;
  const rawTotal = Number(exam?.pontuacaoTotal || 10);
  return Number.isFinite(rawTotal) ? Math.round(rawTotal * 100) / 100 : 10;
}

export function createInitialAttemptRecord(
  exam: any,
  participant: AttemptParticipantIdentity,
  attemptNumber: number,
  nowMs: number = Date.now(),
  id?: string
): ServerExamAttempt {
  const questoes = Array.isArray(exam?.questoes) ? exam.questoes : [];
  const formato: 'sequencial' | 'lista' =
    exam?.formatoApresentacao === 'sequencial' ? 'sequencial' : 'lista';
  const questionTimings: Record<number, ServerQuestionTiming> = {};

  questoes.forEach((q: any, idx: number) => {
    const qType = (q?.tipo || exam?.tipo || 'objetiva') as 'objetiva' | 'discursiva';
    questionTimings[idx] = {
      questionIndex: idx,
      questionNumber: Number(q?.numero || idx + 1),
      questionType: qType,
      pontuacaoMax: getQuestionMaxPointsServer(exam, idx),
      timeLimitSeconds: getQuestionTimeLimitSecondsServer(exam, idx),
      startedAtMs: null,
      deadlineAtMs: null,
      finishedAtMs: null,
      timeSpentSec: 0,
      status: 'nao_iniciada',
      chosenAnswer: null,
      correctAnswer: null,
      isCorrect: null,
      pointsAwarded: null,
    };
  });

  const maxScore = computeExamMaxScoreServer(exam);
  return {
    id: id || `att_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`,
    examId: String(exam?.id || ''),
    examTitle: String(exam?.tituloProva || 'Avaliação Teórica'),
    examType: (exam?.tipo === 'discursiva' ? 'discursiva' : 'objetiva'),
    participantType: participant.participantType,
    participantId: participant.participantId,
    userId: participant.userId,
    userUid: participant.userUid,
    alunoId: participant.alunoId,
    participantName: participant.participantName,
    participantRole: participant.participantRole,
    attemptNumber,
    formatoApresentacao: formato,
    currentQuestionIndex: 0,
    totalQuestions: questoes.length,
    respostas: {},
    confirmedQuestions: {},
    expiredQuestions: {},
    questionTimings,
    startedAtISO: new Date(nowMs).toISOString(),
    questionStartedAtISO: null,
    questionDeadlineAtISO: null,
    finishedAtISO: null,
    totalTimeSpentSec: 0,
    status: 'em_andamento',
    score: null,
    maxScore,
    antifraudeTriggered: false,
    antifraudeDetail: null,
    gradedBy: null,
    gradedAtISO: null,
    feedbackProfessor: null,
  };
}

/**
 * Starts timing for `questionIndex` STRICTLY ONCE. Reloading or re-calling will NOT reset `startedAtMs` or `deadlineAtMs`.
 */
export function initializeQuestionTimingOnAttempt(
  attempt: ServerExamAttempt,
  exam: any,
  questionIndex: number,
  nowMs: number = Date.now()
): {
  ok: true;
  attempt: ServerExamAttempt;
  alreadyInitialized: boolean;
} | {
  ok: false;
  status: number;
  code: string;
  error: string;
} {
  if (attempt.status !== 'em_andamento') {
    return {
      ok: false,
      status: 400,
      code: 'ATTEMPT_ALREADY_FINISHED',
      error: 'Esta tentativa já foi encerrada.',
    };
  }
  if (questionIndex < 0 || questionIndex >= attempt.totalQuestions) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_QUESTION_INDEX',
      error: 'Índice de questão inválido.',
    };
  }
  if (attempt.formatoApresentacao === 'sequencial' && questionIndex !== attempt.currentQuestionIndex) {
    return {
      ok: false,
      status: 400,
      code: 'OUT_OF_SEQUENCE_QUESTION',
      error: 'Não é permitido pular ou retornar para questões anteriores no modo sequencial.',
    };
  }

  const next: ServerExamAttempt = {
    ...attempt,
    questionTimings: { ...(attempt.questionTimings || {}) },
  };
  const existing = next.questionTimings[questionIndex];

  if (existing && existing.startedAtMs !== null) {
    // Idempotent resume: preserve authoritative server timestamps
    return {
      ok: true,
      attempt: {
        ...next,
        questionStartedAtISO: new Date(existing.startedAtMs).toISOString(),
        questionDeadlineAtISO:
          existing.deadlineAtMs !== null ? new Date(existing.deadlineAtMs).toISOString() : null,
      },
      alreadyInitialized: true,
    };
  }

  const limitSec = getQuestionTimeLimitSecondsServer(exam, questionIndex);
  const q = Array.isArray(exam?.questoes) ? exam.questoes[questionIndex] : null;
  const qType = ((q?.tipo || exam?.tipo || 'objetiva') === 'discursiva' ? 'discursiva' : 'objetiva') as
    | 'objetiva'
    | 'discursiva';
  const startedAtMs = nowMs;
  const deadlineAtMs = limitSec !== null ? nowMs + limitSec * 1000 : null;

  next.questionTimings[questionIndex] = {
    questionIndex,
    questionNumber: Number(q?.numero || questionIndex + 1),
    questionType: qType,
    pontuacaoMax: getQuestionMaxPointsServer(exam, questionIndex),
    timeLimitSeconds: limitSec,
    startedAtMs,
    deadlineAtMs,
    finishedAtMs: null,
    timeSpentSec: 0,
    status: 'em_andamento',
    chosenAnswer: null,
    correctAnswer: null,
    isCorrect: null,
    pointsAwarded: null,
  };
  next.questionStartedAtISO = new Date(startedAtMs).toISOString();
  next.questionDeadlineAtISO = deadlineAtMs !== null ? new Date(deadlineAtMs).toISOString() : null;

  return {
    ok: true,
    attempt: next,
    alreadyInitialized: false,
  };
}

function sumAttemptTimeSpentSec(questionTimings: Record<number, ServerQuestionTiming>): number {
  return Object.values(questionTimings || {}).reduce(
    (sum, item) => sum + Math.max(0, Number(item?.timeSpentSec || 0)),
    0
  );
}

/**
 * Finalizes an attempt, locking any remaining questions and computing objective scores.
 */
export function finalizeAttemptOnServer(
  attempt: ServerExamAttempt,
  exam: any,
  options: {
    isAntifraude?: boolean;
    antifraudeDetail?: string | null;
    answersMap?: Record<number | string, string>;
    expiredLastQuestion?: boolean;
  } = {},
  nowMs: number = Date.now()
): ServerExamAttempt {
  if (attempt.status !== 'em_andamento') {
    if (attempt.finishedAtISO) return attempt;

    // Recover a precise server-side completion time from the last finalized question
    // when an older/partially migrated row has no top-level finish timestamp.
    const questionFinishTimes = Object.values(attempt.questionTimings || {})
      .map((timing) =>
        parseValidTimestampMs(timing?.finishedAtMs ?? (timing as any)?.finishedAtISO ?? (timing as any)?.finishedAt)
      )
      .filter((value): value is number => value !== null);
    if (questionFinishTimes.length === 0) {
      // Do not manufacture a completion date for historical closed attempts whose
      // original timestamp was never persisted. New attempts are timestamped below.
      return attempt;
    }

    return {
      ...attempt,
      finishedAtISO: new Date(Math.max(...questionFinishTimes)).toISOString(),
    };
  }

  const questoes = Array.isArray(exam?.questoes) ? exam.questoes : [];
  const nextRespostas: Record<number, string> = { ...(attempt.respostas || {}) };
  const nextConfirmed: Record<number, boolean> = { ...(attempt.confirmedQuestions || {}) };
  const nextExpired: Record<number, boolean> = { ...(attempt.expiredQuestions || {}) };
  const nextTimings: Record<number, ServerQuestionTiming> = { ...(attempt.questionTimings || {}) };
  const isAntifraude = Boolean(options.isAntifraude);

  for (let idx = 0; idx < questoes.length; idx++) {
    const q = questoes[idx];
    const qType = ((q?.tipo || exam?.tipo || 'objetiva') === 'discursiva' ? 'discursiva' : 'objetiva') as
      | 'objetiva'
      | 'discursiva';
    const maxPts = getQuestionMaxPointsServer(exam, idx);
    const limitSec = getQuestionTimeLimitSecondsServer(exam, idx);
    const existing = nextTimings[idx] || {
      questionIndex: idx,
      questionNumber: Number(q?.numero || idx + 1),
      questionType: qType,
      pontuacaoMax: maxPts,
      timeLimitSeconds: limitSec,
      startedAtMs: null,
      deadlineAtMs: null,
      finishedAtMs: null,
      timeSpentSec: 0,
      status: 'nao_iniciada' as AttemptQuestionStatus,
    };

    // For legacy list-format submissions that supply answersMap at once
    if (
      options.answersMap &&
      existing.status !== 'respondida' &&
      existing.status !== 'expirada' &&
      !isAntifraude
    ) {
      const rawAns = options.answersMap[idx] ?? options.answersMap[String(idx)];
      if (rawAns !== undefined && rawAns !== null && String(rawAns).trim() !== '') {
        const cleanAns =
          qType === 'objetiva' ? String(rawAns).trim().toUpperCase() : String(rawAns).trim();
        const cleanCorrect = String(q?.respostaCorreta || '').trim().toUpperCase();
        const isCorrect =
          qType === 'objetiva' ? Boolean(cleanCorrect && cleanAns === cleanCorrect) : null;
        const pts =
          qType === 'objetiva' ? (isCorrect ? maxPts : 0) : null;
        nextRespostas[idx] = cleanAns;
        nextConfirmed[idx] = true;
        nextTimings[idx] = {
          ...existing,
          status: 'respondida',
          finishedAtMs: nowMs,
          timeSpentSec: existing.startedAtMs
            ? Math.max(0, Math.round((nowMs - existing.startedAtMs) / 1000))
            : 0,
          chosenAnswer: cleanAns,
          correctAnswer: qType === 'objetiva' ? String(q?.respostaCorreta || '') : String(q?.respostaCorreta || ''),
          isCorrect,
          pointsAwarded: pts,
        };
        continue;
      }
    }

    if (existing.status === 'respondida' || existing.status === 'expirada') {
      continue;
    }

    const elapsedSec = existing.startedAtMs
      ? Math.max(0, Math.round((nowMs - existing.startedAtMs) / 1000))
      : 0;

    nextExpired[idx] = !isAntifraude;
    nextTimings[idx] = {
      ...existing,
      status: isAntifraude ? 'antifraude' : 'expirada',
      finishedAtMs: nowMs,
      timeSpentSec:
        existing.timeLimitSeconds !== null
          ? Math.min(existing.timeLimitSeconds, elapsedSec)
          : elapsedSec,
      chosenAnswer: null,
      correctAnswer: String(q?.respostaCorreta || ''),
      isCorrect: qType === 'objetiva' ? false : null,
      pointsAwarded: 0,
    };
  }

  let computedScore: number | null = null;
  if (isAntifraude) {
    computedScore = 0;
  } else {
    const hasDiscursive = questoes.some(
      (q: any) => (q?.tipo || exam?.tipo || 'objetiva') === 'discursiva'
    );
    if (!hasDiscursive) {
      const totalAwarded = Object.values(nextTimings).reduce(
        (acc, t) => acc + Math.max(0, Number(t?.pointsAwarded || 0)),
        0
      );
      computedScore = Math.round(totalAwarded * 100) / 100;
    }
  }

  const totalTimeSpentSec = sumAttemptTimeSpentSec(nextTimings);
  return {
    ...attempt,
    respostas: nextRespostas,
    confirmedQuestions: nextConfirmed,
    expiredQuestions: nextExpired,
    questionTimings: nextTimings,
    totalTimeSpentSec,
    questionStartedAtISO: null,
    questionDeadlineAtISO: null,
    finishedAtISO: new Date(nowMs).toISOString(),
    status: isAntifraude
      ? 'antifraude'
      : options.expiredLastQuestion &&
          Object.values(nextTimings).every((t) => t.status === 'expirada')
      ? 'expirada'
      : 'concluida',
    score: computedScore,
    antifraudeTriggered: isAntifraude,
    antifraudeDetail: isAntifraude
      ? options.antifraudeDetail || 'Troca de aba ou perda de foco durante a prova'
      : attempt.antifraudeDetail || null,
  };
}

/**
 * Records a participant's confirmed answer for the current question.
 * Enforces sequential ordering, prevents re-answering confirmed questions, and enforces server timer deadlines.
 * Advancing to the next question leaves `questionStartedAtISO = null` so the ~2s feedback transition never steals time.
 */
export function recordAttemptQuestionAnswer(
  attempt: ServerExamAttempt,
  exam: any,
  questionIndex: number,
  rawAnswer: string,
  nowMs: number = Date.now()
): {
  ok: true;
  attempt: ServerExamAttempt;
  expiredOnServer: boolean;
  isLastQuestion: boolean;
  feedback: {
    questionIndex: number;
    questionType: 'objetiva' | 'discursiva';
    isCorrect: boolean | null;
    correctAnswer: string | null;
    pointsAwarded: number | null;
    pontuacaoMax: number;
    expired: boolean;
  };
} | {
  ok: false;
  status: number;
  code: string;
  error: string;
} {
  if (attempt.status !== 'em_andamento') {
    return {
      ok: false,
      status: 400,
      code: 'ATTEMPT_ALREADY_FINISHED',
      error: 'Esta avaliação já foi encerrada.',
    };
  }
  if (questionIndex !== attempt.currentQuestionIndex) {
    return {
      ok: false,
      status: 400,
      code: 'OUT_OF_SEQUENCE_QUESTION',
      error: 'Questão fora da ordem sequencial atual.',
    };
  }
  if (attempt.confirmedQuestions?.[questionIndex]) {
    return {
      ok: false,
      status: 409,
      code: 'QUESTION_ALREADY_CONFIRMED',
      error: 'Esta questão já foi confirmada e não pode ser alterada.',
    };
  }
  if (attempt.expiredQuestions?.[questionIndex]) {
    return {
      ok: false,
      status: 409,
      code: 'QUESTION_ALREADY_EXPIRED',
      error: 'O tempo desta questão já expirou.',
    };
  }

  const questoes = Array.isArray(exam?.questoes) ? exam.questoes : [];
  const q = questoes[questionIndex];
  if (!q) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_QUESTION_INDEX',
      error: 'Questão não encontrada.',
    };
  }

  const currentTiming = attempt.questionTimings?.[questionIndex];
  // Check server-authoritative deadline before accepting answer
  if (
    currentTiming &&
    currentTiming.deadlineAtMs !== null &&
    currentTiming.deadlineAtMs !== undefined &&
    nowMs > currentTiming.deadlineAtMs + TIMER_NETWORK_GRACE_MS
  ) {
    const expiredResult = expireAttemptQuestionOnServer(
      attempt,
      exam,
      questionIndex,
      nowMs,
      true
    );
    if (expiredResult.ok) {
      return {
        ok: true,
        attempt: expiredResult.attempt,
        expiredOnServer: true,
        isLastQuestion: questionIndex === questoes.length - 1,
        feedback: {
          questionIndex,
          questionType: (q?.tipo || exam?.tipo || 'objetiva') === 'discursiva' ? 'discursiva' : 'objetiva',
          isCorrect: false,
          correctAnswer: q?.respostaCorreta ? String(q.respostaCorreta) : null,
          pointsAwarded: 0,
          pontuacaoMax: getQuestionMaxPointsServer(exam, questionIndex),
          expired: true,
        },
      };
    }
  }

  const cleanStr = String(rawAnswer ?? '').trim();
  if (!cleanStr) {
    return {
      ok: false,
      status: 400,
      code: 'EMPTY_ANSWER',
      error: 'Selecione ou digite uma resposta antes de confirmar.',
    };
  }

  const qType = ((q?.tipo || exam?.tipo || 'objetiva') === 'discursiva' ? 'discursiva' : 'objetiva') as
    | 'objetiva'
    | 'discursiva';
  const maxPts = getQuestionMaxPointsServer(exam, questionIndex);
  const limitSec = getQuestionTimeLimitSecondsServer(exam, questionIndex);

  const chosenAnswer = qType === 'objetiva' ? cleanStr.toUpperCase() : cleanStr;
  const cleanCorrect = String(q?.respostaCorreta || '').trim().toUpperCase();
  const isCorrect =
    qType === 'objetiva' ? Boolean(cleanCorrect && chosenAnswer === cleanCorrect) : null;
  const pointsAwarded = qType === 'objetiva' ? (isCorrect ? maxPts : 0) : null;

  const startedAtMs = currentTiming?.startedAtMs ?? nowMs;
  const rawElapsed = Math.max(0, Math.round((nowMs - startedAtMs) / 1000));
  const timeSpentSec = limitSec !== null ? Math.min(limitSec, rawElapsed) : rawElapsed;

  const nextTimings: Record<number, ServerQuestionTiming> = {
    ...(attempt.questionTimings || {}),
    [questionIndex]: {
      ...(currentTiming || {}),
      questionIndex,
      questionNumber: Number(q?.numero || questionIndex + 1),
      questionType: qType,
      pontuacaoMax: maxPts,
      timeLimitSeconds: limitSec,
      startedAtMs,
      deadlineAtMs: currentTiming?.deadlineAtMs ?? null,
      finishedAtMs: nowMs,
      timeSpentSec,
      status: 'respondida',
      chosenAnswer,
      correctAnswer: q?.respostaCorreta ? String(q.respostaCorreta) : null,
      isCorrect,
      pointsAwarded,
    },
  };

  const nextRespostas = { ...(attempt.respostas || {}), [questionIndex]: chosenAnswer };
  const nextConfirmed = { ...(attempt.confirmedQuestions || {}), [questionIndex]: true };
  const isLastQuestion = questionIndex === questoes.length - 1;

  // On intermediate questions, advance cursor and keep next question's timer NULL until client finishes 2s feedback transition
  const updatedAttempt: ServerExamAttempt = {
    ...attempt,
    respostas: nextRespostas,
    confirmedQuestions: nextConfirmed,
    questionTimings: nextTimings,
    totalTimeSpentSec: sumAttemptTimeSpentSec(nextTimings),
    currentQuestionIndex: isLastQuestion ? questionIndex : questionIndex + 1,
    questionStartedAtISO: null,
    questionDeadlineAtISO: null,
  };

  return {
    ok: true,
    attempt: updatedAttempt,
    expiredOnServer: false,
    isLastQuestion,
    feedback: {
      questionIndex,
      questionType: qType,
      isCorrect,
      correctAnswer: qType === 'objetiva' && q?.respostaCorreta ? String(q.respostaCorreta) : null,
      pointsAwarded,
      pontuacaoMax: maxPts,
      expired: false,
    },
  };
}

/**
 * Expires a timed-out question (awarding 0 points).
 * If this is the last question, automatically finalizes the entire exam attempt.
 */
export function expireAttemptQuestionOnServer(
  attempt: ServerExamAttempt,
  exam: any,
  questionIndex: number,
  nowMs: number = Date.now(),
  bypassEarlySkewCheck: boolean = false
): {
  ok: true;
  attempt: ServerExamAttempt;
  autoFinalized: boolean;
} | {
  ok: false;
  status: number;
  code: string;
  error: string;
} {
  if (attempt.status !== 'em_andamento') {
    return {
      ok: true,
      attempt,
      autoFinalized: true,
    };
  }
  if (questionIndex !== attempt.currentQuestionIndex) {
    return {
      ok: false,
      status: 400,
      code: 'OUT_OF_SEQUENCE_QUESTION',
      error: 'Questão fora da sequência atual.',
    };
  }
  if (attempt.confirmedQuestions?.[questionIndex]) {
    return {
      ok: false,
      status: 409,
      code: 'QUESTION_ALREADY_CONFIRMED',
      error: 'Esta questão já foi respondida e confirmada.',
    };
  }

  const questoes = Array.isArray(exam?.questoes) ? exam.questoes : [];
  const q = questoes[questionIndex];
  const currentTiming = attempt.questionTimings?.[questionIndex];
  const limitSec = currentTiming?.timeLimitSeconds ?? getQuestionTimeLimitSecondsServer(exam, questionIndex);

  if (limitSec === null || !currentTiming?.deadlineAtMs) {
    return {
      ok: false,
      status: 400,
      code: 'QUESTION_HAS_NO_TIMER',
      error: 'Esta questão não possui cronômetro configurado.',
    };
  }

  if (!bypassEarlySkewCheck && nowMs < currentTiming.deadlineAtMs - TIMER_EXPIRE_SKEW_TOLERANCE_MS) {
    return {
      ok: false,
      status: 400,
      code: 'QUESTION_TIMER_NOT_EXPIRED',
      error: 'O tempo da questão ainda não expirou no relógio oficial do servidor.',
    };
  }

  const qType = ((q?.tipo || exam?.tipo || 'objetiva') === 'discursiva' ? 'discursiva' : 'objetiva') as
    | 'objetiva'
    | 'discursiva';
  const maxPts = getQuestionMaxPointsServer(exam, questionIndex);

  const nextTimings: Record<number, ServerQuestionTiming> = {
    ...(attempt.questionTimings || {}),
    [questionIndex]: {
      ...currentTiming,
      questionIndex,
      questionNumber: Number(q?.numero || questionIndex + 1),
      questionType: qType,
      pontuacaoMax: maxPts,
      timeLimitSeconds: limitSec,
      finishedAtMs: currentTiming.deadlineAtMs,
      timeSpentSec: limitSec,
      status: 'expirada',
      chosenAnswer: null,
      correctAnswer: q?.respostaCorreta ? String(q.respostaCorreta) : null,
      isCorrect: qType === 'objetiva' ? false : null,
      pointsAwarded: 0,
    },
  };

  const nextRespostas = { ...(attempt.respostas || {}), [questionIndex]: '' };
  const nextExpired = { ...(attempt.expiredQuestions || {}), [questionIndex]: true };
  const isLastQuestion = questionIndex >= questoes.length - 1;

  let nextAttempt: ServerExamAttempt = {
    ...attempt,
    respostas: nextRespostas,
    expiredQuestions: nextExpired,
    questionTimings: nextTimings,
    totalTimeSpentSec: sumAttemptTimeSpentSec(nextTimings),
    currentQuestionIndex: isLastQuestion ? questionIndex : questionIndex + 1,
    questionStartedAtISO: null,
    questionDeadlineAtISO: null,
  };

  if (isLastQuestion) {
    nextAttempt = finalizeAttemptOnServer(nextAttempt, exam, { expiredLastQuestion: true }, nowMs);
  }

  return {
    ok: true,
    attempt: nextAttempt,
    autoFinalized: isLastQuestion,
  };
}

/**
 * Reconciles any overdue timed question when a participant reloads or resumes an active attempt.
 */
export function reconcileAttemptOnResume(
  attempt: ServerExamAttempt,
  exam: any,
  nowMs: number = Date.now()
): { attempt: ServerExamAttempt; changed: boolean } {
  let working = attempt;
  let changed = false;

  if (working.status !== 'em_andamento') {
    return { attempt: working, changed: false };
  }

  if (working.formatoApresentacao === 'sequencial') {
    const idx = working.currentQuestionIndex;
    const timing = working.questionTimings?.[idx];

    if (
      timing &&
      timing.status === 'em_andamento' &&
      timing.deadlineAtMs !== null &&
      nowMs > timing.deadlineAtMs + TIMER_NETWORK_GRACE_MS &&
      !working.confirmedQuestions?.[idx]
    ) {
      const expRes = expireAttemptQuestionOnServer(working, exam, idx, nowMs, true);
      if (expRes.ok) {
        working = expRes.attempt;
        changed = true;
      }
    }

    // If still in progress and current question hasn't started yet (e.g., refreshed right during transition pause),
    // initialize current question timer now so the participant isn't stuck.
    if (working.status === 'em_andamento') {
      const curTiming = working.questionTimings?.[working.currentQuestionIndex];
      if (!curTiming || curTiming.startedAtMs === null) {
        const initRes = initializeQuestionTimingOnAttempt(working, exam, working.currentQuestionIndex, nowMs);
        if (initRes.ok && !initRes.alreadyInitialized) {
          working = initRes.attempt;
          changed = true;
        }
      }
    }
  }

  return { attempt: working, changed };
}

export function computeStaffResultsOverview(
  attempts: ServerExamAttempt[],
  examsById: Map<string, any>
): {
  kpis: {
    totalRealizadas: number;
    mediaGeral: number | null;
    taxaAproveitamento: number | null;
    tempoMedioSegundos: number;
    pendentesCorrecao: number;
  };
  items: any[];
} {
  const staffAttempts = (attempts || []).filter(
    (a) => a.participantType === 'professor' || a.participantType === 'instrutor'
  );

  const finalized = staffAttempts.filter((a) => a.status !== 'em_andamento');
  const graded = finalized.filter(
    (a) => a.score !== null && a.score !== undefined && Number.isFinite(Number(a.score))
  );
  const pendentesCorrecao = finalized.filter(
    (a) => a.score === null || a.score === undefined
  ).length;

  let mediaGeral: number | null = null;
  let taxaAproveitamento: number | null = null;
  if (graded.length > 0) {
    const sumScores = graded.reduce((acc, a) => acc + Number(a.score || 0), 0);
    mediaGeral = Math.round((sumScores / graded.length) * 100) / 100;

    const pctList = graded
      .filter((a) => Number(a.maxScore || 0) > 0)
      .map((a) => (Number(a.score || 0) / Number(a.maxScore || 1)) * 100);
    if (pctList.length > 0) {
      taxaAproveitamento =
        Math.round((pctList.reduce((acc, p) => acc + p, 0) / pctList.length) * 10) / 10;
    }
  }

  const tempoMedioSegundos =
    finalized.length > 0
      ? Math.round(
          finalized.reduce((acc, a) => acc + Math.max(0, Number(a.totalTimeSpentSec || 0)), 0) /
            finalized.length
        )
      : 0;

  const items = staffAttempts.map((a) => {
    const exam = examsById.get(String(a.examId));
    const timingsList = Object.values(a.questionTimings || {});
    const expiredCount = timingsList.filter((t) => t.status === 'expirada').length;
    const answeredCount = timingsList.filter((t) => t.status === 'respondida').length;
    const correctCount = timingsList.filter((t) => t.isCorrect === true).length;
    const wrongCount = timingsList.filter(
      (t) => t.questionType === 'objetiva' && t.status === 'respondida' && t.isCorrect === false
    ).length;
    const pct =
      a.score !== null && a.score !== undefined && Number(a.maxScore || 0) > 0
        ? Math.round((Number(a.score) / Number(a.maxScore)) * 1000) / 10
        : null;

    return {
      ...a,
      examTitle: exam?.tituloProva || a.examTitle || 'Prova Teórica',
      examType: exam?.tipo || a.examType || 'objetiva',
      expiredCount,
      answeredCount,
      correctCount,
      wrongCount,
      aproveitamentoPercent: pct,
      pendingGrading: a.status !== 'em_andamento' && (a.score === null || a.score === undefined),
    };
  });

  return {
    kpis: {
      totalRealizadas: finalized.length,
      mediaGeral,
      taxaAproveitamento,
      tempoMedioSegundos,
      pendentesCorrecao,
    },
    items,
  };
}

// =========================================================================
// DB HELPERS & SERVER ACTIONS
// =========================================================================

async function ensureAttemptAndExamSchemas() {
  if (!isDatabaseUrlConfigured) return;
  await ensureProvasEnviadasSchema(pool);
  await ensureProvaTentativasSchema(pool);
}

export function dbRowToAttempt(row: any): ServerExamAttempt {
  const raw = (row?.rawTentativa && typeof row.rawTentativa === 'object' ? row.rawTentativa : {}) as any;
  const startedAtMs = parseValidTimestampMs(row?.startedAt) ?? Date.now();
  const questionStartedAtMs = parseValidTimestampMs(row?.questionStartedAt);
  const questionDeadlineAtMs = parseValidTimestampMs(row?.questionDeadlineAt);
  // The dedicated DB column is authoritative. Fall back to the JSON snapshot so that
  // older deployments/rows that have the finish time only inside raw_tentativa keep it.
  const finishedAtMs =
    parseValidTimestampMs(row?.finishedAt) ??
    parseValidTimestampMs(raw?.finishedAtISO) ??
    parseValidTimestampMs(raw?.finishedAtMs) ??
    parseValidTimestampMs(raw?.finishedAt);

  return {
    ...raw,
    id: String(row.id),
    examId: String(row.examId || raw.examId || ''),
    examTitle: raw.examTitle,
    examType: raw.examType,
    participantType: (row.participantType || raw.participantType || 'aluno') as any,
    participantId: String(row.participantId || raw.participantId || ''),
    userId: row.userId ?? raw.userId ?? null,
    userUid: row.userUid ?? raw.userUid ?? null,
    alunoId: row.alunoId ?? raw.alunoId ?? null,
    participantName: row.participantName || raw.participantName || 'Participante',
    participantRole: row.participantRole || raw.participantRole || 'aluno',
    attemptNumber: Number(row.attemptNumber ?? raw.attemptNumber ?? 1),
    formatoApresentacao: (row.formatoApresentacao || raw.formatoApresentacao || 'sequencial') as any,
    currentQuestionIndex: Number(row.currentQuestionIndex ?? raw.currentQuestionIndex ?? 0),
    totalQuestions: Number(row.totalQuestions ?? raw.totalQuestions ?? 0),
    respostas: (row.respostasJson ?? raw.respostas ?? {}) as Record<number, string>,
    confirmedQuestions: (row.confirmedQuestionsJson ?? raw.confirmedQuestions ?? {}) as Record<number, boolean>,
    expiredQuestions: (row.expiredQuestionsJson ?? raw.expiredQuestions ?? {}) as Record<number, boolean>,
    questionTimings: (row.questionTimingsJson ?? raw.questionTimings ?? {}) as Record<number, ServerQuestionTiming>,
    startedAtISO: raw.startedAtISO || new Date(startedAtMs).toISOString(),
    questionStartedAtISO:
      questionStartedAtMs !== null ? new Date(questionStartedAtMs).toISOString() : null,
    questionDeadlineAtISO:
      questionDeadlineAtMs !== null ? new Date(questionDeadlineAtMs).toISOString() : null,
    finishedAtISO: finishedAtMs !== null ? new Date(finishedAtMs).toISOString() : null,
    totalTimeSpentSec: Number(row.totalTimeSpentSec ?? raw.totalTimeSpentSec ?? 0),
    status: (row.status || raw.status || 'em_andamento') as any,
    score: row.score !== null && row.score !== undefined ? Number(row.score) : (raw.score ?? null),
    maxScore: row.maxScore !== null && row.maxScore !== undefined ? Number(row.maxScore) : Number(raw.maxScore ?? 10),
    antifraudeTriggered: Boolean(row.antifraudeTriggered ?? raw.antifraudeTriggered ?? false),
    antifraudeDetail: row.antifraudeDetail ?? raw.antifraudeDetail ?? null,
  };
}

async function persistAttemptRow(attempt: ServerExamAttempt, exam: any): Promise<void> {
  const payload = {
    id: attempt.id,
    examId: String(attempt.examId),
    participantType: attempt.participantType,
    participantId: String(attempt.participantId),
    userId: attempt.userId ? String(attempt.userId) : null,
    userUid: attempt.userUid ? String(attempt.userUid) : null,
    alunoId: attempt.alunoId ? String(attempt.alunoId) : null,
    participantName: attempt.participantName || 'Participante',
    participantRole: attempt.participantRole || attempt.participantType,
    attemptNumber: attempt.attemptNumber,
    formatoApresentacao: attempt.formatoApresentacao,
    currentQuestionIndex: attempt.currentQuestionIndex,
    totalQuestions: attempt.totalQuestions,
    respostasJson: attempt.respostas,
    confirmedQuestionsJson: attempt.confirmedQuestions,
    expiredQuestionsJson: attempt.expiredQuestions,
    questionTimingsJson: attempt.questionTimings,
    startedAt: new Date(attempt.startedAtISO),
    questionStartedAt: attempt.questionStartedAtISO ? new Date(attempt.questionStartedAtISO) : null,
    questionDeadlineAt: attempt.questionDeadlineAtISO ? new Date(attempt.questionDeadlineAtISO) : null,
    finishedAt: attempt.finishedAtISO ? new Date(attempt.finishedAtISO) : null,
    totalTimeSpentSec: attempt.totalTimeSpentSec,
    status: attempt.status,
    score: attempt.score,
    maxScore: attempt.maxScore,
    antifraudeTriggered: attempt.antifraudeTriggered,
    antifraudeDetail: attempt.antifraudeDetail || null,
    rawTentativa: {
      ...attempt,
      examTitle: exam?.tituloProva || attempt.examTitle,
      examType: exam?.tipo || attempt.examType,
    },
    updatedAt: new Date(),
  };

  await db
    .insert(schema.provaTentativas)
    .values(payload)
    .onConflictDoUpdate({
      target: schema.provaTentativas.id,
      set: payload,
    });
}

/**
 * Syncs ONLY student attempts back to `provas_enviadas.rawProva` (`respostas`, `notas`, `antifraudeFlags`)
 * so existing student evaluation & bulletin workflows stay 100% compatible.
 * Staff attempts are NEVER synced to `provas_enviadas` student fields or `alunos`.
 */
async function syncStudentAttemptToExamRow(
  attempt: ServerExamAttempt,
  examRow: any,
  normExam: any,
  nowMs: number
): Promise<any> {
  if (attempt.participantType !== 'aluno' || isStaffOnlyExamServer(normExam)) {
    return normExam;
  }

  const alunoKey = String(attempt.alunoId || attempt.participantId);
  const updatedRespostas = {
    ...(normExam.respostas || {}),
    [alunoKey]: attempt.respostas || {},
  };
  const updatedNotas = { ...(normExam.notas || {}) };
  if (attempt.score !== null && attempt.score !== undefined) {
    updatedNotas[alunoKey] = attempt.score;
  }
  const updatedAntifraude = { ...(normExam.antifraudeFlags || {}) };
  if (attempt.antifraudeTriggered) {
    updatedAntifraude[alunoKey] = true;
  }

  const updatedExam = {
    ...normExam,
    respostas: updatedRespostas,
    notas: updatedNotas,
    antifraudeFlags: updatedAntifraude,
  };

  await db
    .update(schema.provasEnviadas)
    .set({
      nota: JSON.stringify(updatedNotas),
      rawProva: updatedExam,
    })
    .where(eq(schema.provasEnviadas.id, String(examRow.id)));

  return updatedExam;
}

export async function resolveAttemptParticipant(
  reqUser: any,
  requestedAlunoId?: string | number | null
): Promise<AttemptParticipantIdentity | null> {
  if (!reqUser) return null;
  const uidStr = String(reqUser.uid || '').trim();
  const rawTipo = String(reqUser.tipo || 'aluno').toLowerCase();

  let userRow: any = null;
  if (isDatabaseUrlConfigured && uidStr) {
    const byUid = await db.select().from(schema.users).where(eq(schema.users.uid, uidStr)).limit(1);
    if (byUid.length > 0) {
      userRow = byUid[0];
    } else if (reqUser.userNumericId) {
      const byId = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, Number(reqUser.userNumericId)))
        .limit(1);
      if (byId.length > 0) userRow = byId[0];
    }
  }

  const canonicalTipo = String(userRow?.tipo || rawTipo || 'aluno').toLowerCase();
  const isAdminUser = Boolean(userRow && isStrictAdmin(userRow)) || canonicalTipo === 'admin';

  if (canonicalTipo === 'instrutor' && !isAdminUser) {
    const pId = userRow?.uid || String(userRow?.id || uidStr);
    return {
      participantType: 'instrutor',
      participantId: pId,
      userId: userRow ? String(userRow.id) : uidStr,
      userUid: userRow?.uid || uidStr,
      alunoId: null,
      participantName: userRow?.name || reqUser.name || 'Instrutor',
      participantRole: 'instrutor',
      userRow,
    };
  }

  if (canonicalTipo === 'professor' || isAdminUser) {
    const pId = userRow?.uid || String(userRow?.id || uidStr);
    return {
      participantType: 'professor',
      participantId: pId,
      userId: userRow ? String(userRow.id) : uidStr,
      userUid: userRow?.uid || uidStr,
      alunoId: null,
      participantName: userRow?.name || reqUser.name || 'Professor',
      participantRole: canonicalTipo,
      userRow,
    };
  }

  // Student identity lookup
  let studentRow: any = null;
  if (isDatabaseUrlConfigured) {
    const candidateAlunoId = requestedAlunoId ? String(requestedAlunoId).trim() : String(reqUser.alunoId || '').trim();
    const lookups = [];
    if (candidateAlunoId) lookups.push(eq(schema.alunos.id, candidateAlunoId));
    if (userRow?.uid) lookups.push(eq(schema.alunos.userId, String(userRow.uid)));
    if (userRow?.id) lookups.push(eq(schema.alunos.userId, String(userRow.id)));
    if (uidStr) {
      lookups.push(eq(schema.alunos.userId, uidStr));
      lookups.push(eq(schema.alunos.id, uidStr));
    }
    if (lookups.length > 0) {
      const rows = await db.select().from(schema.alunos).where(or(...lookups)).limit(1);
      if (rows.length > 0) {
        studentRow = rows[0];
      }
    }
  }

  const resolvedAlunoId = studentRow
    ? String(studentRow.id)
    : requestedAlunoId
    ? String(requestedAlunoId)
    : reqUser.alunoId
    ? String(reqUser.alunoId)
    : uidStr;

  return {
    participantType: 'aluno',
    participantId: resolvedAlunoId,
    userId: userRow ? String(userRow.id) : studentRow?.userId || null,
    userUid: userRow?.uid || uidStr || null,
    alunoId: resolvedAlunoId,
    participantName: studentRow?.nome || userRow?.name || reqUser.name || 'Aluno',
    participantRole: 'aluno',
    studentRow,
    userRow,
  };
}

export async function isParticipantAssignedToExamServer(
  exam: any,
  participant: AttemptParticipantIdentity
): Promise<boolean> {
  const staffOnly = isStaffOnlyExamServer(exam);
  if (staffOnly) {
    if (participant.participantType === 'aluno') return false;
    const callerLike: ExamCallerContext = {
      authenticated: true,
      isStrictAdmin: participant.participantRole === 'admin',
      isProfessorOrAdmin: participant.participantType === 'professor',
      isInstrutor: participant.participantType === 'instrutor',
      isStudent: false,
      userNumericId: participant.userRow?.id ?? (participant.userId && !isNaN(Number(participant.userId)) ? Number(participant.userId) : undefined),
      userUid: participant.userUid || undefined,
      userId: participant.participantId,
      tipo: participant.participantType === 'instrutor' ? 'instrutor' : 'professor',
      name: participant.participantName,
    };
    const pType = String(exam?.publicoAlvoTipo || '').trim();
    const targetVal = String(exam?.alunoId || '').trim();

    if (pType === 'todos_professores' || targetVal === 'professores_todos') {
      return participant.participantType === 'professor';
    }
    if (pType === 'todos_instrutores' || targetVal === 'instrutores_todos') {
      return participant.participantType === 'instrutor';
    }
    if (pType === 'todos_professores_instrutores' || targetVal === 'equipe_todos') {
      return participant.participantType === 'professor' || participant.participantType === 'instrutor';
    }
    if (
      pType === 'profissionais_selecionados' ||
      targetVal === 'profissionais_selecionados' ||
      targetVal.startsWith('staff:')
    ) {
      const ids = new Set(
        (Array.isArray(exam?.destinatariosIds) ? exam.destinatariosIds : []).map((x: any) => String(x).trim())
      );
      if (callerLike.userNumericId !== undefined && ids.has(String(callerLike.userNumericId))) return true;
      if (callerLike.userUid && ids.has(String(callerLike.userUid))) return true;
      if (ids.has(participant.participantId)) return true;
      return false;
    }
    return false;
  }

  // Student exam
  if (participant.participantType !== 'aluno') {
    return false;
  }
  const targetVal = String(exam?.alunoId || 'todos').trim();
  if (targetVal === 'todos') return true;

  const turmaRaw =
    exam?.turmaId || (targetVal.startsWith('turma:') ? targetVal.slice(6) : '');
  if (turmaRaw) {
    const stu = participant.studentRow;
    if (!stu) return true; // If no student row available in offline/test lookup, defer cleanly
    const rawStu = (stu.rawAluno as any) || stu;
    const tTarget = String(turmaRaw).trim().toLowerCase();
    const turmaIds = new Set<string>(
      (Array.isArray(rawStu.turmaIds) ? rawStu.turmaIds : []).map((x: any) => String(x).trim().toLowerCase())
    );
    if (rawStu.turmaId) turmaIds.add(String(rawStu.turmaId).trim().toLowerCase());
    if (turmaIds.has(tTarget)) return true;

    const turmaNames = new Set<string>(
      (Array.isArray(rawStu.turmas) ? rawStu.turmas : []).map((x: any) => String(x).trim().toLowerCase())
    );
    if (exam?.turmaNome && turmaNames.has(String(exam.turmaNome).trim().toLowerCase())) return true;
    return false;
  }

  return targetVal === String(participant.alunoId || participant.participantId);
}

function sanitizeAttemptForParticipant(
  attempt: ServerExamAttempt,
  exam: any,
  includeAnswerKeysIfFinished: boolean = true
): ServerExamAttempt {
  const isFinished = attempt.status !== 'em_andamento';
  const nextTimings: Record<number, ServerQuestionTiming> = {};
  for (const [k, t] of Object.entries(attempt.questionTimings || {})) {
    const idx = Number(k);
    const revealed =
      t.status === 'respondida' ||
      t.status === 'expirada' ||
      t.status === 'antifraude' ||
      (isFinished && includeAnswerKeysIfFinished);
    nextTimings[idx] = {
      ...t,
      correctAnswer: revealed ? (t.correctAnswer ?? null) : null,
    };
  }
  return {
    ...attempt,
    examTitle: exam?.tituloProva || attempt.examTitle,
    examType: exam?.tipo || attempt.examType,
    questionTimings: nextTimings,
  };
}

export async function startOrResumeExamAttempt(
  examId: string,
  participant: AttemptParticipantIdentity,
  nowMs: number = Date.now()
): Promise<{
  ok: true;
  attempt: ServerExamAttempt;
  exam: any;
  serverTimeMs: number;
} | {
  ok: false;
  status: number;
  code: string;
  error: string;
}> {
  await ensureAttemptAndExamSchemas();
  const examRows = await db
    .select()
    .from(schema.provasEnviadas)
    .where(eq(schema.provasEnviadas.id, String(examId)))
    .limit(1);
  if (examRows.length === 0) {
    return { ok: false, status: 404, code: 'EXAM_NOT_FOUND', error: 'Prova não encontrada.' };
  }

  const norm = normalizeExamLifecycle((examRows[0].rawProva as any) || examRows[0], examRows[0], nowMs);
  const exam = norm.exam;

  if (norm.statusLiberacao === 'PROGRAMADA') {
    return {
      ok: false,
      status: 403,
      code: 'EXAM_NOT_RELEASED_YET',
      error: 'Esta prova está programada e ainda não foi liberada.',
    };
  }

  const assigned = await isParticipantAssignedToExamServer(exam, participant);
  if (!assigned) {
    return {
      ok: false,
      status: 403,
      code: 'EXAM_NOT_ASSIGNED',
      error: 'Você não faz parte do público-alvo desta avaliação.',
    };
  }

  const participantIdentifiers = Array.from(
    new Set(
      [participant.participantId, participant.alunoId, participant.userUid, participant.userId]
        .filter(Boolean)
        .map(String)
    )
  );

  const existingRows = await db
    .select()
    .from(schema.provaTentativas)
    .where(
      and(
        eq(schema.provaTentativas.examId, String(examId)),
        eq(schema.provaTentativas.participantType, participant.participantType)
      )
    )
    .orderBy(desc(schema.provaTentativas.attemptNumber));

  const matchingRows = existingRows.filter((r) =>
    participantIdentifiers.includes(String(r.participantId)) ||
    (r.userUid && participantIdentifiers.includes(String(r.userUid))) ||
    (r.alunoId && participantIdentifiers.includes(String(r.alunoId))) ||
    (r.userId && participantIdentifiers.includes(String(r.userId)))
  );

  const allowedRetakeTimes =
    participant.participantType === 'aluno' && participant.alunoId
      ? Number(exam?.refazerLiberadoFlags?.[participant.alunoId]?.vezesLiberadas || 0)
      : Number(exam?.refazerLiberadoFlags?.[participant.participantId]?.vezesLiberadas || 0);
  const maxAllowedAttempts = 1 + Math.max(0, allowedRetakeTimes);

  if (matchingRows.length > 0) {
    const latest = dbRowToAttempt(matchingRows[0]);
    if (latest.status === 'em_andamento') {
      const reconciled = reconcileAttemptOnResume(latest, exam, nowMs);
      if (reconciled.changed) {
        await persistAttemptRow(reconciled.attempt, exam);
        if (reconciled.attempt.status !== 'em_andamento') {
          await syncStudentAttemptToExamRow(reconciled.attempt, examRows[0], exam, nowMs);
        }
      }
      return {
        ok: true,
        attempt: sanitizeAttemptForParticipant(reconciled.attempt, exam),
        exam,
        serverTimeMs: nowMs,
      };
    }

    // Completed/expired/antifraud attempt exists
    if (latest.attemptNumber >= maxAllowedAttempts) {
      return {
        ok: true,
        attempt: sanitizeAttemptForParticipant(latest, exam),
        exam,
        serverTimeMs: nowMs,
      };
    }
  }

  if (norm.statusLiberacao === 'ENCERRADA') {
    return {
      ok: false,
      status: 403,
      code: 'EXAM_DEADLINE_EXPIRED',
      error: 'O prazo desta avaliação já foi encerrado.',
    };
  }

  const nextAttemptNumber = matchingRows.length > 0 ? dbRowToAttempt(matchingRows[0]).attemptNumber + 1 : 1;
  let fresh = createInitialAttemptRecord(exam, participant, nextAttemptNumber, nowMs);
  if (fresh.totalQuestions > 0) {
    const initRes = initializeQuestionTimingOnAttempt(fresh, exam, 0, nowMs);
    if (initRes.ok) {
      fresh = initRes.attempt;
    }
  }
  await persistAttemptRow(fresh, exam);

  return {
    ok: true,
    attempt: sanitizeAttemptForParticipant(fresh, exam),
    exam,
    serverTimeMs: nowMs,
  };
}

export async function enterQuestionOnServer(
  attemptId: string,
  questionIndex: number,
  participant: AttemptParticipantIdentity,
  nowMs: number = Date.now()
): Promise<
  | {
      ok: true;
      attempt: ServerExamAttempt;
      serverTimeMs: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    }
> {
  await ensureAttemptAndExamSchemas();
  const rows = await db
    .select()
    .from(schema.provaTentativas)
    .where(eq(schema.provaTentativas.id, String(attemptId)))
    .limit(1);
  if (rows.length === 0) {
    return { ok: false, status: 404, code: 'ATTEMPT_NOT_FOUND', error: 'Tentativa não encontrada.' };
  }
  const attempt = dbRowToAttempt(rows[0]);
  if (
    attempt.participantType !== participant.participantType ||
    ![participant.participantId, participant.alunoId, participant.userUid, participant.userId]
      .filter(Boolean)
      .map(String)
      .includes(String(attempt.participantId))
  ) {
    return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Tentativa pertence a outro participante.' };
  }

  const examRows = await db
    .select()
    .from(schema.provasEnviadas)
    .where(eq(schema.provasEnviadas.id, String(attempt.examId)))
    .limit(1);
  if (examRows.length === 0) {
    return { ok: false, status: 404, code: 'EXAM_NOT_FOUND', error: 'Prova não encontrada.' };
  }
  const exam = normalizeExamLifecycle((examRows[0].rawProva as any) || examRows[0], examRows[0], nowMs).exam;

  const initRes = initializeQuestionTimingOnAttempt(attempt, exam, Number(questionIndex), nowMs);
  if ('error' in initRes) {
    return {
      ok: false,
      status: initRes.status,
      code: initRes.code,
      error: initRes.error,
    };
  }

  if (!initRes.alreadyInitialized) {
    await persistAttemptRow(initRes.attempt, exam);
  }

  return {
    ok: true,
    attempt: sanitizeAttemptForParticipant(initRes.attempt, exam),
    serverTimeMs: nowMs,
  };
}

export async function submitAnswerOnServer(
  attemptId: string,
  questionIndex: number,
  answer: string,
  participant: AttemptParticipantIdentity,
  nowMs: number = Date.now()
): Promise<
  | {
      ok: true;
      attempt: ServerExamAttempt;
      expiredOnServer: boolean;
      isLastQuestion: boolean;
      feedback: {
        questionIndex: number;
        questionType: 'objetiva' | 'discursiva';
        isCorrect: boolean | null;
        correctAnswer?: string | null;
        pointsAwarded: number | null;
        pontuacaoMax: number;
        expired: boolean;
      };
      serverTimeMs: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    }
> {
  await ensureAttemptAndExamSchemas();
  const rows = await db
    .select()
    .from(schema.provaTentativas)
    .where(eq(schema.provaTentativas.id, String(attemptId)))
    .limit(1);
  if (rows.length === 0) {
    return { ok: false, status: 404, code: 'ATTEMPT_NOT_FOUND', error: 'Tentativa não encontrada.' };
  }
  const attempt = dbRowToAttempt(rows[0]);
  if (
    attempt.participantType !== participant.participantType ||
    ![participant.participantId, participant.alunoId, participant.userUid, participant.userId]
      .filter(Boolean)
      .map(String)
      .includes(String(attempt.participantId))
  ) {
    return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Tentativa pertence a outro participante.' };
  }

  const examRows = await db
    .select()
    .from(schema.provasEnviadas)
    .where(eq(schema.provasEnviadas.id, String(attempt.examId)))
    .limit(1);
  if (examRows.length === 0) {
    return { ok: false, status: 404, code: 'EXAM_NOT_FOUND', error: 'Prova não encontrada.' };
  }
  const exam = normalizeExamLifecycle((examRows[0].rawProva as any) || examRows[0], examRows[0], nowMs).exam;

  const res = recordAttemptQuestionAnswer(attempt, exam, Number(questionIndex), answer, nowMs);
  if ('error' in res) {
    return {
      ok: false,
      status: res.status,
      code: res.code,
      error: res.error,
    };
  }

  await persistAttemptRow(res.attempt, exam);
  if (res.attempt.status !== 'em_andamento') {
    await syncStudentAttemptToExamRow(res.attempt, examRows[0], exam, nowMs);
  }

  return {
    ok: true,
    attempt: sanitizeAttemptForParticipant(res.attempt, exam),
    expiredOnServer: res.expiredOnServer,
    isLastQuestion: res.isLastQuestion,
    feedback: res.feedback,
    serverTimeMs: nowMs,
  };
}

export async function expireQuestionActionOnServer(
  attemptId: string,
  questionIndex: number,
  participant: AttemptParticipantIdentity,
  nowMs: number = Date.now()
): Promise<
  | {
      ok: true;
      attempt: ServerExamAttempt;
      autoFinalized: boolean;
      exam?: any;
      serverTimeMs: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    }
> {
  await ensureAttemptAndExamSchemas();
  const rows = await db
    .select()
    .from(schema.provaTentativas)
    .where(eq(schema.provaTentativas.id, String(attemptId)))
    .limit(1);
  if (rows.length === 0) {
    return { ok: false, status: 404, code: 'ATTEMPT_NOT_FOUND', error: 'Tentativa não encontrada.' };
  }
  const attempt = dbRowToAttempt(rows[0]);
  if (
    attempt.participantType !== participant.participantType ||
    ![participant.participantId, participant.alunoId, participant.userUid, participant.userId]
      .filter(Boolean)
      .map(String)
      .includes(String(attempt.participantId))
  ) {
    return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Tentativa pertence a outro participante.' };
  }

  const examRows = await db
    .select()
    .from(schema.provasEnviadas)
    .where(eq(schema.provasEnviadas.id, String(attempt.examId)))
    .limit(1);
  if (examRows.length === 0) {
    return { ok: false, status: 404, code: 'EXAM_NOT_FOUND', error: 'Prova não encontrada.' };
  }
  const exam = normalizeExamLifecycle((examRows[0].rawProva as any) || examRows[0], examRows[0], nowMs).exam;

  const res = expireAttemptQuestionOnServer(attempt, exam, Number(questionIndex), nowMs, false);
  if ('error' in res) {
    return {
      ok: false,
      status: res.status,
      code: res.code,
      error: res.error,
    };
  }

  await persistAttemptRow(res.attempt, exam);
  let syncedExam = exam;
  if (res.autoFinalized) {
    syncedExam = await syncStudentAttemptToExamRow(res.attempt, examRows[0], exam, nowMs);
  }

  return {
    ok: true,
    attempt: sanitizeAttemptForParticipant(res.attempt, syncedExam),
    autoFinalized: res.autoFinalized,
    exam: res.autoFinalized && res.attempt.participantType === 'aluno' ? syncedExam : undefined,
    serverTimeMs: nowMs,
  };
}

export async function finishAttemptActionOnServer(
  attemptId: string,
  participant: AttemptParticipantIdentity,
  options: {
    isAntifraude?: boolean;
    antifraudeDetail?: string | null;
    answersMap?: Record<number | string, string>;
  } = {},
  nowMs: number = Date.now()
): Promise<
  | {
      ok: true;
      attempt: ServerExamAttempt;
      exam?: any;
      serverTimeMs: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    }
> {
  await ensureAttemptAndExamSchemas();
  const rows = await db
    .select()
    .from(schema.provaTentativas)
    .where(eq(schema.provaTentativas.id, String(attemptId)))
    .limit(1);
  if (rows.length === 0) {
    return { ok: false, status: 404, code: 'ATTEMPT_NOT_FOUND', error: 'Tentativa não encontrada.' };
  }
  const attempt = dbRowToAttempt(rows[0]);
  if (
    attempt.participantType !== participant.participantType ||
    ![participant.participantId, participant.alunoId, participant.userUid, participant.userId]
      .filter(Boolean)
      .map(String)
      .includes(String(attempt.participantId))
  ) {
    return { ok: false, status: 403, code: 'FORBIDDEN', error: 'Tentativa pertence a outro participante.' };
  }

  const examRows = await db
    .select()
    .from(schema.provasEnviadas)
    .where(eq(schema.provasEnviadas.id, String(attempt.examId)))
    .limit(1);
  if (examRows.length === 0) {
    return { ok: false, status: 404, code: 'EXAM_NOT_FOUND', error: 'Prova não encontrada.' };
  }
  const exam = normalizeExamLifecycle((examRows[0].rawProva as any) || examRows[0], examRows[0], nowMs).exam;

  const finalized = finalizeAttemptOnServer(attempt, exam, options, nowMs);
  await persistAttemptRow(finalized, exam);
  const syncedExam = await syncStudentAttemptToExamRow(finalized, examRows[0], exam, nowMs);

  return {
    ok: true,
    attempt: sanitizeAttemptForParticipant(finalized, syncedExam),
    exam: finalized.participantType === 'aluno' ? syncedExam : undefined,
    serverTimeMs: nowMs,
  };
}

export async function getMyExamAttempts(participant: AttemptParticipantIdentity): Promise<ServerExamAttempt[]> {
  await ensureAttemptAndExamSchemas();
  const ids = Array.from(
    new Set(
      [participant.participantId, participant.alunoId, participant.userUid, participant.userId]
        .filter(Boolean)
        .map(String)
    )
  );
  if (ids.length === 0) return [];

  const rows = await db
    .select()
    .from(schema.provaTentativas)
    .where(eq(schema.provaTentativas.participantType, participant.participantType))
    .orderBy(desc(schema.provaTentativas.updatedAt));

  return rows
    .filter(
      (r) =>
        ids.includes(String(r.participantId)) ||
        (r.userUid && ids.includes(String(r.userUid))) ||
        (r.alunoId && ids.includes(String(r.alunoId))) ||
        (r.userId && ids.includes(String(r.userId)))
    )
    .map((r) => dbRowToAttempt(r));
}

export async function listStaffExamResultsFromDb(filters: {
  role?: string;
  examId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  participantId?: string;
} = {}) {
  await ensureAttemptAndExamSchemas();
  const [attemptRows, examRows] = await Promise.all([
    db
      .select()
      .from(schema.provaTentativas)
      .where(or(eq(schema.provaTentativas.participantType, 'professor'), eq(schema.provaTentativas.participantType, 'instrutor')))
      .orderBy(desc(schema.provaTentativas.updatedAt)),
    db.select().from(schema.provasEnviadas),
  ]);

  const examsById = new Map<string, any>();
  for (const row of examRows) {
    const norm = normalizeExamLifecycle((row.rawProva as any) || row, row, Date.now()).exam;
    examsById.set(String(row.id), norm);
  }

  let attempts = attemptRows.map(dbRowToAttempt);

  if (filters.role && filters.role !== 'todos') {
    const cleanRole = filters.role.toLowerCase();
    attempts = attempts.filter((a) => a.participantType.toLowerCase() === cleanRole);
  }
  if (filters.examId && filters.examId !== 'todos') {
    attempts = attempts.filter((a) => String(a.examId) === String(filters.examId));
  }
  if (filters.participantId && filters.participantId !== 'todos') {
    const pid = String(filters.participantId);
    attempts = attempts.filter(
      (a) =>
        String(a.participantId) === pid ||
        String(a.userId || '') === pid ||
        String(a.userUid || '') === pid
    );
  }
  if (filters.status && filters.status !== 'todos') {
    const st = filters.status.toLowerCase();
    if (st === 'pendente_correcao') {
      attempts = attempts.filter((a) => a.status !== 'em_andamento' && (a.score === null || a.score === undefined));
    } else {
      attempts = attempts.filter((a) => a.status.toLowerCase() === st);
    }
  }
  if (filters.startDate) {
    const startMs = Date.parse(`${filters.startDate}T00:00:00-03:00`);
    if (Number.isFinite(startMs)) {
      attempts = attempts.filter((a) => Date.parse(a.finishedAtISO || a.startedAtISO) >= startMs);
    }
  }
  if (filters.endDate) {
    const endMs = Date.parse(`${filters.endDate}T23:59:59-03:00`);
    if (Number.isFinite(endMs)) {
      attempts = attempts.filter((a) => Date.parse(a.finishedAtISO || a.startedAtISO) <= endMs);
    }
  }

  return computeStaffResultsOverview(attempts, examsById);
}

export async function getStaffAttemptDetailFromDb(attemptId: string) {
  await ensureAttemptAndExamSchemas();
  const rows = await db
    .select()
    .from(schema.provaTentativas)
    .where(eq(schema.provaTentativas.id, String(attemptId)))
    .limit(1);
  if (rows.length === 0) return null;
  const attempt = dbRowToAttempt(rows[0]);
  if (attempt.participantType !== 'professor' && attempt.participantType !== 'instrutor') {
    return null;
  }

  const examRows = await db
    .select()
    .from(schema.provasEnviadas)
    .where(eq(schema.provasEnviadas.id, String(attempt.examId)))
    .limit(1);
  const exam =
    examRows.length > 0
      ? normalizeExamLifecycle((examRows[0].rawProva as any) || examRows[0], examRows[0], Date.now()).exam
      : null;

  return { attempt, exam };
}

export async function gradeStaffDiscursiveAttemptFromDb(
  attemptId: string,
  score: number,
  gradedBy: string,
  feedbackProfessor?: string | null,
  questionScores?: Record<number, number>
) {
  await ensureAttemptAndExamSchemas();
  const rows = await db
    .select()
    .from(schema.provaTentativas)
    .where(eq(schema.provaTentativas.id, String(attemptId)))
    .limit(1);
  if (rows.length === 0) {
    return { ok: false as const, status: 404, error: 'Tentativa não encontrada.' };
  }
  const attempt = dbRowToAttempt(rows[0]);
  if (attempt.participantType !== 'professor' && attempt.participantType !== 'instrutor') {
    return { ok: false as const, status: 400, error: 'Tentativa não pertence à equipe docente.' };
  }

  const cleanScore = Math.round(Number(score) * 100) / 100;
  if (!Number.isFinite(cleanScore) || cleanScore < 0) {
    return { ok: false as const, status: 400, error: 'Nota inválida.' };
  }

  const nextTimings = { ...(attempt.questionTimings || {}) };
  if (questionScores && typeof questionScores === 'object') {
    for (const [k, v] of Object.entries(questionScores)) {
      const idx = Number(k);
      if (nextTimings[idx]) {
        nextTimings[idx] = {
          ...nextTimings[idx],
          pointsAwarded: Math.round(Number(v) * 100) / 100,
        };
      }
    }
  }

  const nowIso = new Date().toISOString();
  const updated: ServerExamAttempt = {
    ...attempt,
    score: cleanScore,
    questionTimings: nextTimings,
    gradedBy,
    gradedAtISO: nowIso,
    feedbackProfessor: feedbackProfessor ?? attempt.feedbackProfessor ?? null,
  };

  await persistAttemptRow(updated, { tituloProva: updated.examTitle, tipo: updated.examType });
  return { ok: true as const, attempt: updated };
}

function normalizeTeacherMatchText(value?: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function stripTitlePrefix(normName: string): string {
  return normName.replace(/^(prof\.|professor|professora|mestre|instrutor|instrutora)\s+/i, '').trim();
}

function namesLikelyMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const ca = stripTitlePrefix(a);
  const cb = stripTitlePrefix(b);
  return Boolean(ca && cb && (ca === cb || ca.includes(cb) || cb.includes(ca)));
}

/**
 * Selects the newest exam attempt deterministically:
 * highest `attemptNumber` wins (ensuring 2nd-chance retakes never show 1st-attempt timings),
 * with most recent timestamp as tie-breaker.
 */
export function selectLatestAttemptRecord(attempts: ServerExamAttempt[]): ServerExamAttempt | null {
  if (!Array.isArray(attempts) || attempts.length === 0) return null;
  const sorted = [...attempts].sort((a, b) => {
    const numDiff = Number(b.attemptNumber || 1) - Number(a.attemptNumber || 1);
    if (numDiff !== 0) return numDiff;
    const bTs = Date.parse(b.finishedAtISO || b.startedAtISO || '') || 0;
    const aTs = Date.parse(a.finishedAtISO || a.startedAtISO || '') || 0;
    return bTs - aTs;
  });
  return sorted[0] || null;
}

export interface TeacherAttemptCallerInput {
  uid?: string | null;
  userUid?: string | null;
  id?: string | number | null;
  userNumericId?: string | number | null;
  name?: string | null;
  email?: string | null;
  tipo?: string | null;
  isStrictAdmin?: boolean;
  admin?: boolean;
  isAdmin?: boolean;
}

/**
 * Enforces canonical role + teacher-student/exam authorization before exposing
 * a student's sequential attempt timings/answers to a caller.
 */
export function authorizeTeacherStudentAttemptAccess(params: {
  caller: TeacherAttemptCallerInput | null | undefined;
  exam: any;
  student?: any;
  turmas?: any[];
  turmaProfessoresRows?: any[];
  usuarioTurmaIds?: string[];
}): { allowed: true } | { allowed: false; status: number; code: string; error: string } {
  const { caller, exam, student, turmas = [], turmaProfessoresRows = [], usuarioTurmaIds = [] } = params;

  if (!caller || (!caller.tipo && !caller.uid && !caller.id && !caller.userNumericId)) {
    return {
      allowed: false,
      status: 401,
      code: 'UNAUTHENTICATED',
      error: 'Autenticação obrigatória para consultar detalhes da tentativa.',
    };
  }

  const role = String(caller.tipo || '').trim().toLowerCase();
  if (role === 'aluno') {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Alunos não possuem acesso ao endpoint docente de gabarito e tempos.',
    };
  }
  if (role === 'instrutor') {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Instrutores não possuem acesso à correção ou gabarito detalhado de provas teóricas.',
    };
  }

  const callerIsStrictAdmin =
    Boolean(caller.isStrictAdmin) ||
    role === 'admin' ||
    Boolean(caller.admin) ||
    isStrictAdmin(caller);

  if (role !== 'professor' && !callerIsStrictAdmin) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN',
      error: 'Perfil sem permissão para consultar tentativas de alunos.',
    };
  }

  if (isStaffOnlyExamServer(exam)) {
    return {
      allowed: false,
      status: 403,
      code: 'FORBIDDEN_STAFF_EXAM',
      error: 'Este endpoint consulta apenas tentativas de alunos.',
    };
  }

  if (callerIsStrictAdmin) {
    return { allowed: true };
  }

  // Non-strict-admin professor: must match exam creator OR be canonically linked to the student / class
  const callerIds = new Set(
    [caller.id, caller.userNumericId, caller.uid, caller.userUid]
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
      .map((v) => String(v).trim().toLowerCase())
  );
  const callerNameNorm = normalizeTeacherMatchText(caller.name);

  const examProfId =
    exam?.professorId !== undefined && exam?.professorId !== null
      ? String(exam.professorId).trim().toLowerCase()
      : '';
  if (examProfId && callerIds.has(examProfId)) {
    return { allowed: true };
  }
  if (!examProfId && callerNameNorm && namesLikelyMatch(normalizeTeacherMatchText(exam?.professor), callerNameNorm)) {
    return { allowed: true };
  }

  if (student) {
    const directProfIds = [student.professorResponsavelId, student.professorId]
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
      .map((v) => String(v).trim().toLowerCase());
    if (directProfIds.some((pid) => callerIds.has(pid))) {
      return { allowed: true };
    }

    const studentProfNameNorm = normalizeTeacherMatchText(
      student.professorResponsavelNome || student.professorResponsavel || student.professor
    );
    if (callerNameNorm && studentProfNameNorm && namesLikelyMatch(studentProfNameNorm, callerNameNorm)) {
      return { allowed: true };
    }

    // Collect student's turma keys (IDs + names + N:N usuario_turmas)
    const studentTurmaKeys = new Set<string>();
    (usuarioTurmaIds || []).forEach((tid) => {
      if (tid) studentTurmaKeys.add(String(tid).trim().toLowerCase());
    });
    if (Array.isArray(student.turmaIds)) {
      student.turmaIds.forEach((tid: any) => {
        if (tid !== null && tid !== undefined && String(tid).trim() !== '') {
          studentTurmaKeys.add(String(tid).trim().toLowerCase());
        }
      });
    }
    if (Array.isArray(student.turmas)) {
      student.turmas.forEach((tn: any) => {
        if (tn) studentTurmaKeys.add(String(tn).trim().toLowerCase());
      });
    }
    if (student.turmaId) studentTurmaKeys.add(String(student.turmaId).trim().toLowerCase());
    if (student.turma) {
      String(student.turma)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .forEach((s) => studentTurmaKeys.add(s));
    }

    for (const tp of turmaProfessoresRows || []) {
      const tIdKey = String(tp.turmaId || '').trim().toLowerCase();
      const pIdKey = String(tp.professorId || '').trim().toLowerCase();
      if (tIdKey && pIdKey && studentTurmaKeys.has(tIdKey) && callerIds.has(pIdKey)) {
        return { allowed: true };
      }
    }

    for (const t of turmas || []) {
      const tIdKey = String(t.id || '').trim().toLowerCase();
      const tNameKey = String(t.nome || '').trim().toLowerCase();
      if (!studentTurmaKeys.has(tIdKey) && !(tNameKey && studentTurmaKeys.has(tNameKey))) {
        continue;
      }
      const tProfId = String(t.professorId || '').trim().toLowerCase();
      const tInstId = String(t.instrutorId || '').trim().toLowerCase();
      if ((tProfId && callerIds.has(tProfId)) || (tInstId && callerIds.has(tInstId))) {
        return { allowed: true };
      }
      const nList = Array.isArray(t.professores) ? t.professores : [];
      const nIds = Array.isArray(t.professoresIds)
        ? t.professoresIds
        : Array.isArray(t.professorIds)
        ? t.professorIds
        : [];
      if (nIds.some((id: any) => callerIds.has(String(id).trim().toLowerCase()))) {
        return { allowed: true };
      }
      if (nList.some((tp: any) => callerIds.has(String(tp.professorId || tp.id || tp.uid || '').trim().toLowerCase()))) {
        return { allowed: true };
      }
      if (
        callerNameNorm &&
        (namesLikelyMatch(normalizeTeacherMatchText(t.professorNome || t.professor), callerNameNorm) ||
          nList.some((tp: any) => namesLikelyMatch(normalizeTeacherMatchText(tp.nome || tp.name), callerNameNorm)))
      ) {
        return { allowed: true };
      }
    }
  }

  return {
    allowed: false,
    status: 403,
    code: 'FORBIDDEN',
    error: 'Você não possui vínculo docente com este aluno ou avaliação.',
  };
}

export async function getLatestStudentExamAttemptForTeacherFromDb(
  examId: string,
  alunoId: string,
  callerUser: TeacherAttemptCallerInput | null | undefined
): Promise<
  | {
      ok: true;
      attempt: ServerExamAttempt | null;
      legacyOrNoAttempt: boolean;
      serverTimeMs: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    }
> {
  await ensureAttemptAndExamSchemas();
  const examIdStr = String(examId || '').trim();
  const alunoIdStr = String(alunoId || '').trim();
  if (!examIdStr || !alunoIdStr) {
    return { ok: false, status: 400, code: 'INVALID_PARAMS', error: 'examId e alunoId são obrigatórios.' };
  }

  const examRows = await db
    .select()
    .from(schema.provasEnviadas)
    .where(eq(schema.provasEnviadas.id, examIdStr))
    .limit(1);

  if (examRows.length === 0) {
    return { ok: false, status: 404, code: 'EXAM_NOT_FOUND', error: 'Prova não encontrada.' };
  }

  const nowMs = Date.now();
  const exam = normalizeExamLifecycle((examRows[0].rawProva as any) || examRows[0], examRows[0], nowMs).exam;

  const studentRows = await db
    .select()
    .from(schema.alunos)
    .where(eq(schema.alunos.id, alunoIdStr))
    .limit(1);
  const studentRow = studentRows[0] || null;
  const studentObj = studentRow
    ? {
        ...((studentRow.rawStudent as any) || {}),
        id: studentRow.id,
        userId: studentRow.userId,
        nome: studentRow.nome,
        professorResponsavel: studentRow.professorResponsavel,
      }
    : null;

  const isStrictCaller =
    Boolean(callerUser?.isStrictAdmin) ||
    String(callerUser?.tipo || '').trim().toLowerCase() === 'admin' ||
    Boolean(callerUser?.admin) ||
    isStrictAdmin(callerUser);

  let turmasList: any[] = [];
  let turmaProfRows: any[] = [];
  let usuarioTurmaIds: string[] = [];

  if (!isStrictCaller) {
    const [rawTurmas, rawTurmaProfs] = await Promise.all([
      db.select().from(schema.turmas),
      db.select().from(schema.turmaProfessores),
    ]);
    turmasList = rawTurmas.map((t) => ({
      ...((t.rawTurma as any) || {}),
      id: t.id,
      nome: t.nome,
      professor: t.professor,
      professorId: t.professorId,
      instrutorId: t.instrutorId,
      instrutorNome: t.instrutorNome,
    }));
    turmaProfRows = rawTurmaProfs;
    if (studentRow?.userId) {
      const utRows = await db
        .select()
        .from(schema.usuarioTurmas)
        .where(eq(schema.usuarioTurmas.usuarioId, String(studentRow.userId)));
      usuarioTurmaIds = utRows.map((u) => String(u.turmaId));
    }
  }

  const authCheck = authorizeTeacherStudentAttemptAccess({
    caller: callerUser,
    exam,
    student: studentObj,
    turmas: turmasList,
    turmaProfessoresRows: turmaProfRows,
    usuarioTurmaIds,
  });

  if ('error' in authCheck) {
    return {
      ok: false,
      status: authCheck.status,
      code: authCheck.code,
      error: authCheck.error,
    };
  }

  const candidateIds = new Set<string>([alunoIdStr]);
  if (studentRow?.id) candidateIds.add(String(studentRow.id));
  if (studentRow?.userId) candidateIds.add(String(studentRow.userId));
  if (studentObj?.usuarioId) candidateIds.add(String(studentObj.usuarioId));

  if (studentRow?.userId) {
    const linkedUsers = await db
      .select({ id: schema.users.id, uid: schema.users.uid })
      .from(schema.users)
      .where(eq(schema.users.uid, String(studentRow.userId)))
      .limit(1);
    if (linkedUsers.length > 0) {
      candidateIds.add(String(linkedUsers[0].id));
      if (linkedUsers[0].uid) candidateIds.add(String(linkedUsers[0].uid));
    }
  }

  const attemptRows = await db
    .select()
    .from(schema.provaTentativas)
    .where(
      and(
        eq(schema.provaTentativas.examId, examIdStr),
        eq(schema.provaTentativas.participantType, 'aluno')
      )
    )
    .orderBy(desc(schema.provaTentativas.attemptNumber), desc(schema.provaTentativas.updatedAt));

  const matchingAttempts = attemptRows
    .filter(
      (r) =>
        candidateIds.has(String(r.participantId)) ||
        (r.alunoId && candidateIds.has(String(r.alunoId))) ||
        (r.userId && candidateIds.has(String(r.userId))) ||
        (r.userUid && candidateIds.has(String(r.userUid)))
    )
    .map(dbRowToAttempt);

  const latestAttempt = selectLatestAttemptRecord(matchingAttempts);

  return {
    ok: true,
    attempt: latestAttempt,
    legacyOrNoAttempt: latestAttempt === null,
    serverTimeMs: nowMs,
  };
}