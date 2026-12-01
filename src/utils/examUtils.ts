import { ClassUnit, SentExam, Student } from '../types';

export const OFFICIAL_EXAM_TIMEZONE = 'America/Sao_Paulo'; // UTC-3 (Brasília / Fortaleza)
const DAY_MS = 24 * 60 * 60 * 1000;

export type ExamLifecycleStatus = 'PROGRAMADA' | 'LIBERADA' | 'ENCERRADA';

function parseIsoMs(value?: string | number | Date | null): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  const parsed = Date.parse(String(value).trim());
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Converts a YYYY-MM-DD date and HH:mm time in the official UTC-3 timezone
 * into a canonical UTC ISO timestamp string, independent of user device timezone.
 */
export function parseOfficialDateTimeToIso(dateStr?: string | null, timeStr?: string | null): string | null {
  const cleanDate = String(dateStr || '').trim();
  const cleanTime = String(timeStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(cleanTime)) return null;

  const normalizedTime = cleanTime.length === 5 ? `${cleanTime}:00` : cleanTime;
  const isoCandidate = `${cleanDate}T${normalizedTime}-03:00`;
  const parsedMs = Date.parse(isoCandidate);
  if (!Number.isFinite(parsedMs)) return null;

  const checkParts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: OFFICIAL_EXAM_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date(parsedMs))
      .map((p) => [p.type, p.value])
  );
  if (`${checkParts.year}-${checkParts.month}-${checkParts.day}` !== cleanDate) {
    return null;
  }

  return new Date(parsedMs).toISOString();
}

/**
 * Formats an ISO string or epoch ms into official UTC-3 date/time representations.
 */
export function formatOfficialDateTime(input?: string | number | Date | null): {
  dateInput: string;
  timeInput: string;
  dateBr: string;
  timeBr: string;
  formatted: string;
  formattedWithH: string;
} | null {
  const ms = parseIsoMs(input);
  if (ms === null) return null;
  const d = new Date(ms);

  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', {
      timeZone: OFFICIAL_EXAM_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value])
  );

  const hour = parts.hour === '24' ? '00' : parts.hour;
  const minute = parts.minute;
  const day = parts.day;
  const month = parts.month;
  const year = parts.year;

  return {
    dateInput: `${year}-${month}-${day}`,
    timeInput: `${hour}:${minute}`,
    dateBr: `${day}/${month}/${year}`,
    timeBr: `${hour}:${minute}`,
    formatted: `${day}/${month}/${year} às ${hour}:${minute}`,
    formattedWithH: `${day}/${month}/${year} às ${hour}h${minute}`,
  };
}

/**
 * Returns the scheduled or effective release timestamp in ms, or null for legacy exams without ISO timestamps.
 */
export function getExamReleaseMs(exam?: SentExam | null): number | null {
  if (!exam) return null;
  const scheduledMs = parseIsoMs(exam.dataLiberacaoProgramadaISO);
  if (scheduledMs !== null) return scheduledMs;
  const effectiveMs = parseIsoMs(exam.dataLiberacaoEfetivaISO);
  if (effectiveMs !== null) return effectiveMs;
  return parseIsoMs(exam.dataEnvioISO);
}

/**
 * Computes the canonical lifecycle status of an exam at `referenceMs`:
 * - PROGRAMADA: scheduled release timestamp is in the future
 * - LIBERADA: released and within response deadline (or no deadline)
 * - ENCERRADA: released and past response deadline
 */
export function getExamReleaseStatus(
  exam?: SentExam | null,
  referenceDate: Date | number = Date.now()
): ExamLifecycleStatus {
  if (!exam) return 'LIBERADA';
  const refMs = typeof referenceDate === 'number' ? referenceDate : referenceDate.getTime();
  const scheduledMs = parseIsoMs(exam.dataLiberacaoProgramadaISO);

  if (scheduledMs !== null && refMs < scheduledMs) {
    return 'PROGRAMADA';
  }

  const deadlineMs = getExamDeadlineMs(exam);
  if (deadlineMs !== null && refMs > deadlineMs) {
    return 'ENCERRADA';
  }

  return 'LIBERADA';
}

export function isExamScheduled(
  exam?: SentExam | null,
  referenceDate: Date | number = Date.now()
): boolean {
  return getExamReleaseStatus(exam, referenceDate) === 'PROGRAMADA';
}

export function isExamReleased(
  exam?: SentExam | null,
  referenceDate: Date | number = Date.now()
): boolean {
  return getExamReleaseStatus(exam, referenceDate) !== 'PROGRAMADA';
}

/**
 * Returns the exact deadline timestamp in milliseconds, or null if no deadline is defined.
 * For scheduled exams, the deadline ALWAYS starts from the scheduled/effective release moment.
 */
export function getExamDeadlineMs(exam?: SentExam | null): number | null {
  if (!exam) return null;

  const prazoDias = Number(exam.prazoDias || 0);
  const scheduledMs = parseIsoMs(exam.dataLiberacaoProgramadaISO);

  // Rule: When scheduled, response deadline counts strictly from release date/time + prazoDias
  if (scheduledMs !== null && prazoDias > 0) {
    return scheduledMs + prazoDias * DAY_MS;
  }

  // 1. Exact ISO deadline
  if (exam.dataLimiteISO) {
    const limitMs = parseIsoMs(exam.dataLimiteISO);
    if (limitMs !== null) {
      return limitMs;
    }
  }

  // 2. Fallback for legacy exams without dataLimiteISO: check prazoDias + dataLiberacaoEfetivaISO / dataEnvioISO / data
  if (prazoDias > 0) {
    let baseTime = parseIsoMs(exam.dataLiberacaoEfetivaISO) ?? parseIsoMs(exam.dataEnvioISO) ?? 0;
    if (!baseTime && exam.data) {
      const datePart = exam.data.split(',')[0].split(' ')[0].trim();
      if (datePart.includes('/')) {
        const parts = datePart.split('/');
        if (parts.length === 3) {
          baseTime = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10), 23, 59, 59).getTime();
        }
      } else if (datePart.includes('-')) {
        baseTime = new Date(datePart + 'T23:59:59').getTime();
      }
    }

    if (baseTime > 0) {
      return baseTime + prazoDias * DAY_MS;
    }
  }

  return null;
}

/**
 * Checks whether an exam has expired based on deadline.
 * Scheduled (unreleased) exams are NEVER considered expired.
 */
export function isExamExpired(exam?: SentExam | null, referenceDate: Date | number = new Date()): boolean {
  if (!exam) return false;
  const refTime = typeof referenceDate === 'number' ? referenceDate : referenceDate.getTime();
  if (isExamScheduled(exam, refTime)) return false;
  const deadlineMs = getExamDeadlineMs(exam);
  if (deadlineMs === null) return false;
  return refTime > deadlineMs;
}

/**
 * Extracts and formats the active date range of an exam in official UTC-3 time for calendars and UI cards.
 */
export function getExamDateRange(exam: SentExam): {
  startIso: string;
  endIso: string;
  limitFormatted: string;
  limitDateTimeFormatted: string;
  releaseFormatted: string | null;
} {
  const scheduledFmt = formatOfficialDateTime(exam.dataLiberacaoProgramadaISO);
  const effectiveFmt = formatOfficialDateTime(exam.dataLiberacaoEfetivaISO);
  const envFmt = formatOfficialDateTime(exam.dataEnvioISO);

  let startIso = scheduledFmt?.dateInput || effectiveFmt?.dateInput || envFmt?.dateInput || '';
  if (!startIso && exam.data) {
    const datePart = exam.data.split(',')[0].split(' ')[0].trim();
    if (datePart.includes('/')) {
      const parts = datePart.split('/');
      if (parts.length === 3) {
        startIso = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    } else if (datePart.includes('-')) {
      startIso = datePart.slice(0, 10);
    }
  }

  if (!startIso) {
    startIso = formatOfficialDateTime(Date.now())?.dateInput || new Date().toISOString().slice(0, 10);
  }

  const deadlineMs = getExamDeadlineMs(exam);
  const deadlineFmt = deadlineMs !== null ? formatOfficialDateTime(deadlineMs) : null;

  let endIso = deadlineFmt?.dateInput || '';
  if (!endIso && exam.prazoDias && exam.prazoDias > 0 && startIso) {
    const [y, m, d] = startIso.split('-').map(Number);
    const endDate = new Date(Date.UTC(y, m - 1, d + exam.prazoDias, 12, 0, 0));
    endIso = `${endDate.getUTCFullYear()}-${String(endDate.getUTCMonth() + 1).padStart(2, '0')}-${String(endDate.getUTCDate()).padStart(2, '0')}`;
  } else if (!endIso) {
    endIso = startIso;
  }

  let limitFormatted = endIso;
  if (deadlineFmt) {
    limitFormatted = deadlineFmt.dateBr;
  } else if (endIso.includes('-')) {
    const [y, m, d] = endIso.split('-');
    limitFormatted = `${d}/${m}/${y}`;
  }

  return {
    startIso,
    endIso,
    limitFormatted,
    limitDateTimeFormatted: deadlineFmt?.formatted || limitFormatted,
    releaseFormatted: scheduledFmt?.formatted || null,
  };
}

/**
 * Checks whether a student belongs to the exam's configured target audience
 * ('todos', specific `alunoId`, or `turmaId` / `turma:<id>`).
 */
export function isExamAssignedToStudent(
  exam?: SentExam | null,
  student?: Partial<Student> | null,
  turmasList?: ClassUnit[]
): boolean {
  if (!exam || !student) return false;

  const targetVal = exam.alunoId;
  if (targetVal === 'todos') {
    return true;
  }

  const turmaTargetRaw =
    exam.turmaId ||
    (typeof targetVal === 'string' && targetVal.startsWith('turma:') ? targetVal.slice(6) : '');

  if (turmaTargetRaw) {
    const targetTurmaId = String(turmaTargetRaw).trim().toLowerCase();
    const studentTurmaIds = new Set<string>();
    const studentTurmaNames = new Set<string>();

    if (Array.isArray(student.turmaIds)) {
      student.turmaIds.forEach((id) => {
        if (id !== null && id !== undefined && String(id).trim() !== '') {
          studentTurmaIds.add(String(id).trim().toLowerCase());
        }
      });
    }
    if ((student as any).turmaId) {
      studentTurmaIds.add(String((student as any).turmaId).trim().toLowerCase());
    }
    if (Array.isArray(student.turmas)) {
      student.turmas.forEach((n) => {
        if (n) studentTurmaNames.add(String(n).trim().toLowerCase());
      });
    }
    if ((student as any).turma) {
      String((student as any).turma)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .forEach((s) => studentTurmaNames.add(s));
    }

    if (studentTurmaIds.has(targetTurmaId)) {
      return true;
    }

    if (Array.isArray(turmasList) && turmasList.length > 0) {
      const matchedTurma = turmasList.find((t) => String(t.id).trim().toLowerCase() === targetTurmaId);
      if (matchedTurma && matchedTurma.nome) {
        if (studentTurmaNames.has(matchedTurma.nome.trim().toLowerCase())) {
          return true;
        }
      }
    }

    if (exam.turmaNome && studentTurmaNames.has(exam.turmaNome.trim().toLowerCase())) {
      return true;
    }

    return false;
  }

  if (student.id === undefined || student.id === null) return false;
  if (String(targetVal) === String(student.id)) return true;
  const numTarget = Number(targetVal);
  const numStudent = Number(student.id);
  return !isNaN(numTarget) && !isNaN(numStudent) && numTarget === numStudent;
}

/**
 * Formats a positive millisecond delta into days, hours, minutes, and seconds for UI countdowns.
 */
export function formatCountdownBreakdown(diffMs: number): {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  padDays: string;
  padHours: string;
  padMinutes: string;
  padSeconds: string;
  formattedLong: string;
} {
  const safeDiff = Math.max(0, diffMs);
  const totalSeconds = Math.floor(safeDiff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const padDays = pad2(days);
  const padHours = pad2(hours);
  const padMinutes = pad2(minutes);
  const padSeconds = pad2(seconds);

  return {
    days,
    hours,
    minutes,
    seconds,
    padDays,
    padHours,
    padMinutes,
    padSeconds,
    formattedLong: `${padDays} dias : ${padHours} horas : ${padMinutes} minutos : ${padSeconds} segundos`,
  };
}

/**
 * Automatically applies a 0 (zero) score to unanswered exams whose deadline has expired.
 * Does NOT grade scheduled/unreleased exams, manually graded scores, or submitted answers.
 */
export function applyExpiredExamZeroGrades(
  provasEnviadas: SentExam[],
  allStudents?: Student[],
  onSaveGrade?: (examId: number, studentId: number, nota: number) => Promise<boolean> | boolean | void,
  turmasList?: ClassUnit[],
  nowMs: number = Date.now()
): { updatedProvas: SentExam[]; changesMade: boolean } {
  let changesMade = false;

  const updatedProvas = (provasEnviadas || []).map((exam) => {
    if (!isExamExpired(exam, nowMs)) {
      return exam;
    }

    const updatedNotas = { ...(exam.notas || {}) };
    let examChanged = false;

    let targetStudentIds: number[] = [];
    if (allStudents && allStudents.length > 0 && (exam.alunoId === 'todos' || exam.turmaId || String(exam.alunoId).startsWith('turma:'))) {
      targetStudentIds = allStudents
        .filter((s) => isExamAssignedToStudent(exam, s, turmasList))
        .map((s) => Number(s.id))
        .filter((id) => !isNaN(id) && id > 0);
    } else if (typeof exam.alunoId === 'number') {
      targetStudentIds = [exam.alunoId];
    } else if (exam.alunoId && exam.alunoId !== 'todos' && !String(exam.alunoId).startsWith('turma:')) {
      const numId = Number(exam.alunoId);
      if (!isNaN(numId)) targetStudentIds = [numId];
    }

    targetStudentIds.forEach((sId) => {
      const hasAnswered =
        exam.respostas &&
        exam.respostas[sId] !== undefined &&
        Object.keys(exam.respostas[sId] || {}).length > 0;
      const hasScore = updatedNotas[sId] !== undefined && updatedNotas[sId] !== null;

      if (!hasAnswered && !hasScore) {
        updatedNotas[sId] = 0;
        examChanged = true;
        changesMade = true;
        onSaveGrade?.(exam.id, sId, 0);
      }
    });

    if (examChanged) {
      return { ...exam, notas: updatedNotas };
    }
    return exam;
  });

  return { updatedProvas, changesMade };
}
