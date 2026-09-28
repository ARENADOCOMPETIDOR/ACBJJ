import { SentExam, Student } from '../types';

/**
 * Returns the exact deadline timestamp in milliseconds, or null if no deadline is defined.
 */
export function getExamDeadlineMs(exam?: SentExam | null): number | null {
  if (!exam) return null;

  // 1. Exact ISO deadline
  if (exam.dataLimiteISO) {
    const limitDate = new Date(exam.dataLimiteISO);
    const time = limitDate.getTime();
    if (!isNaN(time)) {
      return time;
    }
  }

  // 2. Fallback for legacy exams without dataLimiteISO: check prazoDias + data / dataEnvioISO
  if (exam.prazoDias && exam.prazoDias > 0) {
    let baseTime = 0;
    if (exam.dataEnvioISO) {
      baseTime = new Date(exam.dataEnvioISO).getTime();
    } else if (exam.data) {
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
      return baseTime + exam.prazoDias * 24 * 60 * 60 * 1000;
    }
  }

  return null;
}

/**
 * Checks whether an exam has expired based on dataLimiteISO or parsed date + prazoDias fallback.
 */
export function isExamExpired(exam?: SentExam | null, referenceDate: Date | number = new Date()): boolean {
  if (!exam) return false;
  const deadlineMs = getExamDeadlineMs(exam);
  if (deadlineMs === null) return false;
  const refTime = typeof referenceDate === 'number' ? referenceDate : referenceDate.getTime();
  return refTime > deadlineMs;
}

/**
 * Extracts and formats the active date range of an exam for calendars and UI cards.
 */
export function getExamDateRange(exam: SentExam): {
  startIso: string;
  endIso: string;
  limitFormatted: string;
} {
  let startIso = '';
  if (exam.dataEnvioISO) {
    startIso = exam.dataEnvioISO.slice(0, 10);
  } else if (exam.data) {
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
    startIso = new Date().toISOString().slice(0, 10);
  }

  let endIso = '';
  if (exam.dataLimiteISO) {
    endIso = exam.dataLimiteISO.slice(0, 10);
  } else if (exam.prazoDias && exam.prazoDias > 0 && startIso) {
    const [y, m, d] = startIso.split('-').map(Number);
    const endDate = new Date(y, m - 1, d + exam.prazoDias);
    endIso = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
  } else {
    endIso = startIso;
  }

  let limitFormatted = endIso;
  if (endIso.includes('-')) {
    const [y, m, d] = endIso.split('-');
    limitFormatted = `${d}/${m}/${y}`;
  }

  return { startIso, endIso, limitFormatted };
}

/**
 * Automatically applies a 0 (zero) score to unanswered exams whose deadline has expired.
 * Does NOT override manually graded scores or submitted answers.
 */
export function applyExpiredExamZeroGrades(
  provasEnviadas: SentExam[],
  allStudents?: Student[],
  onSaveGrade?: (examId: number, studentId: number, nota: number) => Promise<boolean> | boolean | void
): { updatedProvas: SentExam[]; changesMade: boolean } {
  let changesMade = false;
  const now = new Date();

  const updatedProvas = (provasEnviadas || []).map((exam) => {
    if (!isExamExpired(exam, now)) {
      return exam;
    }

    const updatedNotas = { ...(exam.notas || {}) };
    let examChanged = false;

    // Determine student IDs target of this exam
    let targetStudentIds: number[] = [];
    if (exam.alunoId === 'todos') {
      if (allStudents && allStudents.length > 0) {
        targetStudentIds = allStudents.map((s) => Number(s.id)).filter((id) => !isNaN(id) && id > 0);
      }
    } else if (typeof exam.alunoId === 'number') {
      targetStudentIds = [exam.alunoId];
    } else if (exam.alunoId) {
      const numId = Number(exam.alunoId);
      if (!isNaN(numId)) targetStudentIds = [numId];
    }

    targetStudentIds.forEach((sId) => {
      const hasAnswered =
        exam.respostas &&
        exam.respostas[sId] !== undefined &&
        Object.keys(exam.respostas[sId] || {}).length > 0;
      const hasScore = updatedNotas[sId] !== undefined && updatedNotas[sId] !== null;

      // If student has not submitted any answers and has no score yet, automatically assign 0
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
