import { AulaCancelada } from '../types';
import { getSaoPauloDateInfo, parseScheduleDayIndices } from './scheduleUtils';

export type { AulaCancelada };

export const STORAGE_KEY_AULAS_CANCELADAS = 'arena_aulas_canceladas';

export function getAulasCanceladasStorage(): AulaCancelada[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AULAS_CANCELADAS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Erro ao ler aulas canceladas do localStorage:', err);
    return [];
  }
}

export function setAulasCanceladasStorage(list: AulaCancelada[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_AULAS_CANCELADAS, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('arena_aulas_canceladas_sync', { detail: list }));
  } catch (err) {
    console.warn('Erro ao salvar aulas canceladas no localStorage:', err);
  }
}

/**
 * Normalizes an identifier or name for resilient comparisons
 */
function normalizeVal(val?: string | number | null): string {
  if (val === undefined || val === null) return '';
  return String(val).trim().toLowerCase();
}

/**
 * Retorna o período de recesso geral ativo para uma data.
 * Cancelamentos comuns continuam sendo tratados como cancelamentos de aula.
 */
export function getGlobalAcademyRecessForDate(
  dateStr: string | undefined,
  list?: AulaCancelada[]
): AulaCancelada | null {
  if (!dateStr) return null;
  const targetDate = String(dateStr).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return null;

  const sourceList = Array.isArray(list) ? list : getAulasCanceladasStorage();
  return sourceList.find((item) => {
    if (!item || String(item.status || '').trim().toLowerCase() === 'revertida') return false;

    const turmaId = String(item.turmaId ?? '').trim().toLowerCase();
    const turmaNome = String(item.turmaNome ?? '').trim().toLowerCase();
    const isGlobal = turmaId === '*' || turmaNome === 'todas as turmas';
    if (!isGlobal) return false;

    const reason = String(item.motivo || '').trim().toLowerCase();
    const id = String(item.id || '').trim().toLowerCase();
    const isRecess = reason.includes('recesso geral') || id.startsWith('recesso-geral');
    if (!isRecess) return false;

    const start = String(item.data || '').trim().slice(0, 10);
    const end = String(item.dataFim || item.data || '').trim().slice(0, 10);
    return Boolean(start && end && targetDate >= start && targetDate <= end);
  }) || null;
}

/**
 * Verifica se uma data pertence a um período de recesso geral ativo.
 */
export function isGlobalAcademyRecessForDate(
  dateStr: string | undefined,
  list?: AulaCancelada[]
): boolean {
  return Boolean(getGlobalAcademyRecessForDate(dateStr, list));
}

/**
 * Identifica se um registro de cancelamento é o próprio recesso geral da academia.
 * Cancelamentos globais comuns e cancelamentos de turmas continuam reversíveis.
 */
export function isGlobalAcademyRecessCancellation(
  cancelInfo?: AulaCancelada | null
): boolean {
  if (!cancelInfo) return false;
  return Boolean(getGlobalAcademyRecessForDate(cancelInfo.data, [cancelInfo]));
}


/** Checks if a specific class occurrence on a date is cancelled. */
export function isAulaCancelada(
  turmaIdOrNome: string | number | undefined,
  dataStr: string,
  horario?: string,
  list?: AulaCancelada[]
): AulaCancelada | null {
  if (!turmaIdOrNome || !dataStr) return null;
  const sourceList = list && Array.isArray(list) ? list : getAulasCanceladasStorage();
  if (!sourceList || sourceList.length === 0) return null;

  const targetKey = normalizeVal(turmaIdOrNome);
  const targetData = String(dataStr).trim();
  const targetHorario = horario ? String(horario).trim() : '';

  const match = sourceList.find((ac) => {
    if (ac.status === 'revertida') return false;
    const dataInicio = String(ac.data).trim();
    const dataFim = String(ac.dataFim || ac.data).trim();
    // Intervalos de recesso são inclusivos: todas as datas entre início e fim ficam protegidas.
    if (targetData < dataInicio || targetData > dataFim) return false;

    const acTurmaId = normalizeVal(ac.turmaId);
    const acTurmaNome = normalizeVal(ac.turmaNome);

    // Recesso geral usa uma chave curinga e neutraliza a aula de qualquer turma.
    const isGlobalRecess = acTurmaId === '*' || acTurmaNome === 'todas as turmas';
    const matchesTurma =
      isGlobalRecess ||
      acTurmaId === targetKey ||
      acTurmaNome === targetKey ||
      (targetKey.length > 2 && (acTurmaNome.includes(targetKey) || targetKey.includes(acTurmaNome)));

    if (!matchesTurma) return false;

    // If specific horario is provided on the cancellation, verify it matches
    if (ac.horario && targetHorario) {
      const acH = ac.horario.substring(0, 5);
      const tgtH = targetHorario.substring(0, 5);
      if (acH && tgtH && acH !== tgtH) {
        return false;
      }
    }

    return true;
  });

  return match || null;
}

/**
 * Fetches all class cancellations from Cloud SQL and updates local cache
 */
export async function fetchAulasCanceladasCloudSQL(): Promise<AulaCancelada[]> {
  try {
    const res = await fetch('/api/cloudsql/aulas-canceladas');
    if (!res.ok) {
      return getAulasCanceladasStorage();
    }
    const data = await res.json();
    if (data.success && Array.isArray(data.aulasCanceladas)) {
      setAulasCanceladasStorage(data.aulasCanceladas);
      return data.aulasCanceladas;
    }
  } catch (err) {
    console.warn('Falha ao sincronizar aulas canceladas com Cloud SQL:', err);
  }
  return getAulasCanceladasStorage();
}

/**
 * Persists a new class cancellation to Cloud SQL and localStorage
 */
export async function saveAulaCanceladaCloudSQL(aula: AulaCancelada): Promise<AulaCancelada> {
  const currentList = getAulasCanceladasStorage();
  const existingIdx = currentList.findIndex((a) => a.id === aula.id);
  const updatedList = existingIdx >= 0
    ? currentList.map((a, i) => (i === existingIdx ? { ...a, ...aula } : a))
    : [aula, ...currentList];

  setAulasCanceladasStorage(updatedList);

  try {
    const res = await fetch('/api/cloudsql/aulas-canceladas/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aulaCancelada: aula }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.aulaCancelada) {
        return data.aulaCancelada;
      }
    }
  } catch (err) {
    console.warn('Erro ao salvar cancelamento de aula no Cloud SQL:', err);
  }

  return aula;
}

/**
 * Reverts a class cancellation in Cloud SQL and localStorage
 */
export async function revertAulaCanceladaCloudSQL(
  id: string,
  revertidoPorId?: string | number,
  revertidoPorNome?: string
): Promise<AulaCancelada | null> {
  const currentList = getAulasCanceladasStorage();
  const target = currentList.find((a) => a.id === id);
  if (!target) return null;

  const nowIso = new Date().toISOString();
  const updatedItem: AulaCancelada = {
    ...target,
    status: 'revertida',
    revertidoEm: nowIso,
    revertidoPorId: revertidoPorId ? String(revertidoPorId) : undefined,
    revertidoPorNome: revertidoPorNome || undefined,
  };

  const updatedList = currentList.map((a) => (a.id === id ? updatedItem : a));
  setAulasCanceladasStorage(updatedList);

  try {
    const res = await fetch('/api/cloudsql/aulas-canceladas/revert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, revertidoPorId, revertidoPorNome }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.aulaCancelada) {
        return data.aulaCancelada;
      }
    }
  } catch (err) {
    console.warn('Erro ao reverter cancelamento no Cloud SQL:', err);
  }

  return updatedItem;
}

export interface WeeklyClassCancellationInfo {
  isCancelled: boolean;
  isFullyCancelled: boolean;
  cancelledDays: {
    dayIndex: number;
    dayName: string;
    dateStr: string;
    motivo: string;
    cancelItem: AulaCancelada;
  }[];
  primaryMotivo?: string;
  firstCancelledDate?: string;
}

const WEEKDAY_NAMES_PT: Record<number, string> = {
  0: 'Domingo',
  1: 'Segunda-feira',
  2: 'Terça-feira',
  3: 'Quarta-feira',
  4: 'Quinta-feira',
  5: 'Sexta-feira',
  6: 'Sábado',
};

/**
 * Checks whether a training schedule item has cancellations in the current week.
 */
export function checkWeeklyClassCancellation(
  scheduleItem: {
    id?: string | number;
    turmaId?: string | number;
    nomeTurma?: string;
    nome?: string;
    diaSemana?: string | string[];
    horario?: string;
    status?: string;
  },
  aulasCanceladasList?: AulaCancelada[],
  referenceDate?: string | Date
): WeeklyClassCancellationInfo {
  const isStatusCancelled = scheduleItem.status === 'cancelado';

  const spNow = referenceDate
    ? getSaoPauloDateInfo(typeof referenceDate === 'string' ? new Date(referenceDate + 'T12:00:00') : referenceDate)
    : getSaoPauloDateInfo();
  // spNow.dateStr is YYYY-MM-DD, spNow.dayOfWeek is 0..6
  const [y, m, d] = spNow.dateStr.split('-').map(Number);
  const todayDate = new Date(y, m - 1, d, 12, 0, 0);

  // Determine current week days (mapping 0..6 dayOfWeek to date string)
  const weekDates: Record<number, string> = {};
  for (let i = 0; i <= 6; i++) {
    const diff = i - spNow.dayOfWeek;
    const target = new Date(todayDate);
    target.setDate(todayDate.getDate() + diff);
    const info = getSaoPauloDateInfo(target);
    weekDates[i] = info.dateStr;
  }

  const rawDays = scheduleItem.diaSemana;
  const dayIndices = parseScheduleDayIndices(rawDays);

  const cancelledDays: WeeklyClassCancellationInfo['cancelledDays'] = [];

  const checkTurmaKeys = [
    scheduleItem.turmaId,
    scheduleItem.id,
    scheduleItem.nomeTurma,
    scheduleItem.nome,
  ].filter(Boolean);

  if (dayIndices.size > 0) {
    dayIndices.forEach((idx) => {
      const dateStr = weekDates[idx];
      if (!dateStr) return;

      let foundCancel: AulaCancelada | null = null;
      for (const key of checkTurmaKeys) {
        foundCancel = isAulaCancelada(key as any, dateStr, scheduleItem.horario, aulasCanceladasList);
        if (foundCancel) break;
      }

      if (foundCancel) {
        cancelledDays.push({
          dayIndex: idx,
          dayName: WEEKDAY_NAMES_PT[idx] || 'Dia',
          dateStr,
          motivo: foundCancel.motivo || 'Cancelada pelo responsável',
          cancelItem: foundCancel,
        });
      }
    });
  } else {
    const sourceList = aulasCanceladasList && Array.isArray(aulasCanceladasList)
      ? aulasCanceladasList
      : getAulasCanceladasStorage();

    const weekDateSet = new Set(Object.values(weekDates));
    for (const ac of sourceList) {
      if (ac.status === 'revertida') continue;
      if (!weekDateSet.has(ac.data)) continue;

      const acTurmaId = String(ac.turmaId || '').trim().toLowerCase();
      const acTurmaNome = String(ac.turmaNome || '').trim().toLowerCase();

      const matches = checkTurmaKeys.some((k) => {
        const strK = String(k).trim().toLowerCase();
        return strK && (acTurmaId === strK || acTurmaNome === strK || (strK.length > 3 && acTurmaNome.includes(strK)));
      });

      if (matches) {
        cancelledDays.push({
          dayIndex: spNow.dayOfWeek,
          dayName: WEEKDAY_NAMES_PT[spNow.dayOfWeek] || 'Hoje',
          dateStr: ac.data,
          motivo: ac.motivo || 'Cancelada pelo responsável',
          cancelItem: ac,
        });
        break;
      }
    }
  }

  const isCancelled = isStatusCancelled || cancelledDays.length > 0;
  const isFullyCancelled = isStatusCancelled || (dayIndices.size > 0 && cancelledDays.length >= dayIndices.size);
  const primaryMotivo = cancelledDays[0]?.motivo || (isStatusCancelled ? 'Turma com status cancelado' : undefined);
  const firstCancelledDate = cancelledDays[0]?.dateStr || spNow.dateStr;

  return {
    isCancelled,
    isFullyCancelled,
    cancelledDays,
    primaryMotivo,
    firstCancelledDate,
  };
}

export interface ClassOccurrenceAttendanceCheck {
  hasClass: boolean;
  isCancelled: boolean;
  attendanceRequired: boolean;
  cancelInfo: AulaCancelada | null;
  turmaId?: string;
  turmaNome?: string;
  date: string;
  horario?: string;
  professorNome?: string;
  motivoCancelamento?: string;
}

/**
 * Helper central que determina se uma ocorrência de aula exige presença.
 * Regra canônica: Presença exigida = hasClass && !isCancelled.
 */
export function isClassOccurrenceAttendanceRequired(params: {
  turmaId?: string | number;
  turmaNome?: string;
  date: string;
  horario?: string;
  professorNome?: string;
  aulasCanceladasList?: AulaCancelada[];
  hasClass?: boolean;
}): ClassOccurrenceAttendanceCheck {
  const { turmaId, turmaNome, date, horario, professorNome, aulasCanceladasList } = params;
  const hasClass = params.hasClass !== undefined ? params.hasClass : true;

  if (!hasClass) {
    return {
      hasClass: false,
      isCancelled: false,
      attendanceRequired: false,
      cancelInfo: null,
      turmaId: turmaId ? String(turmaId) : undefined,
      turmaNome,
      date,
      horario,
      professorNome,
    };
  }

  const cancelInfo =
    isAulaCancelada('*', date, undefined, aulasCanceladasList) ||
    (turmaId ? isAulaCancelada(turmaId, date, horario, aulasCanceladasList) : null) ||
    (turmaNome ? isAulaCancelada(turmaNome, date, horario, aulasCanceladasList) : null);

  const isCancelled = Boolean(cancelInfo);
  const attendanceRequired = hasClass && !isCancelled;

  return {
    hasClass,
    isCancelled,
    attendanceRequired,
    cancelInfo: cancelInfo || null,
    turmaId: turmaId ? String(turmaId) : undefined,
    turmaNome: cancelInfo?.turmaNome || turmaNome,
    date,
    horario: cancelInfo?.horario || horario,
    professorNome: cancelInfo?.canceladoPorNome || professorNome,
    motivoCancelamento: cancelInfo?.motivo || (isCancelled ? 'Cancelada pelo responsável' : undefined),
  };
}

export interface StudentCancelledClassItem {
  cancelInfo: AulaCancelada;
  turmaId: string;
  turmaNome: string;
  horario: string;
  professorNome: string;
  motivo: string;
  dateStr: string;
}

/**
 * Retorna a lista de todas as aulas canceladas para um aluno em uma data específica (padrão hoje SP).
 */
export function getCancelledClassesForStudent(
  student: any,
  user: any,
  turmas: any[] = [],
  trainingSchedules: any[] = [],
  dateStr?: string,
  aulasCanceladasList?: AulaCancelada[]
): StudentCancelledClassItem[] {
  const targetDate = dateStr || getSaoPauloDateInfo().dateStr;
  const sourceList = aulasCanceladasList && Array.isArray(aulasCanceladasList)
    ? aulasCanceladasList
    : getAulasCanceladasStorage();

  const activeCancels = sourceList.filter((a) => {
    if (a.status === 'revertida') return false;
    const start = String(a.data).trim();
    const end = String(a.dataFim || a.data).trim();
    return String(targetDate).trim() >= start && String(targetDate).trim() <= end;
  });

  if (activeCancels.length === 0) return [];

  // Coleta todas as chaves de turmas do aluno
  const studentTurmaKeys = new Set<string>();

  const addKeys = (val: any) => {
    if (!val) return;
    if (typeof val === 'string' || typeof val === 'number') {
      const parts = String(val).split(/[,;/+]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
      parts.forEach((p) => studentTurmaKeys.add(p));
    } else if (Array.isArray(val)) {
      val.forEach(addKeys);
    } else if (typeof val === 'object') {
      if (val.id) studentTurmaKeys.add(String(val.id).trim().toLowerCase());
      if (val.nome) studentTurmaKeys.add(String(val.nome).trim().toLowerCase());
      if (val.turma) addKeys(val.turma);
      if (val.turmaId) addKeys(val.turmaId);
      if (val.turmas) addKeys(val.turmas);
    }
  };

  if (student) {
    addKeys(student.turma);
    addKeys(student.turmaId);
    addKeys(student.turmaIds);
    addKeys(student.turmas);
    if (student.rawStudent) {
      const raw = typeof student.rawStudent === 'string' ? JSON.parse(student.rawStudent) : student.rawStudent;
      addKeys(raw.turma);
      addKeys(raw.turmaId);
      addKeys(raw.turmaIds);
      addKeys(raw.turmas);
    }
  }

  if (user) {
    addKeys(user.turma);
    addKeys(user.turmaId);
    addKeys(user.turmaIds);
    addKeys(user.turmas);
    if (user.rawUser) {
      const raw = typeof user.rawUser === 'string' ? JSON.parse(user.rawUser) : user.rawUser;
      addKeys(raw.turma);
      addKeys(raw.turmaId);
      addKeys(raw.turmaIds);
      addKeys(raw.turmas);
    }
  }

  // Verifica turmas onde o aluno está matriculado na lista de alunos
  const studentId = String(student?.id || user?.id || '').trim();
  const studentCpf = String(student?.cpf || user?.cpf || '').replace(/\D/g, '');

  for (const t of turmas || []) {
    if (!t) continue;
    const enrolled = t.alunos || (t as any).studentIds || (t.rawTurma && t.rawTurma.alunos);
    if (Array.isArray(enrolled)) {
      const isEnrolled = enrolled.some((al: any) => {
        if (!al) return false;
        const alId = String(typeof al === 'object' ? al.id || al.alunoId : al).trim();
        const alCpf = typeof al === 'object' ? String(al.cpf || '').replace(/\D/g, '') : '';
        return (studentId && alId === studentId) || (studentCpf && alCpf && alCpf === studentCpf);
      });
      if (isEnrolled) {
        if (t.id) studentTurmaKeys.add(String(t.id).trim().toLowerCase());
        if (t.nome) studentTurmaKeys.add(String(t.nome).trim().toLowerCase());
      }
    }
  }

  const result: StudentCancelledClassItem[] = [];

  for (const cancel of activeCancels) {
    const cancelTurmaId = String(cancel.turmaId || '').trim().toLowerCase();
    const cancelTurmaNome = String(cancel.turmaNome || '').trim().toLowerCase();

    const isGlobalRecess = cancelTurmaId === '*' || cancelTurmaNome === 'todas as turmas';
    const matches =
      isGlobalRecess ||
      (cancelTurmaId && studentTurmaKeys.has(cancelTurmaId)) ||
      (cancelTurmaNome && studentTurmaKeys.has(cancelTurmaNome)) ||
      Array.from(studentTurmaKeys).some(
        (k) => k && (cancelTurmaNome.includes(k) || k.includes(cancelTurmaNome))
      );

    if (matches) {
      const linkedTurma = turmas?.find(
        (t) =>
          String(t?.id).trim().toLowerCase() === cancelTurmaId ||
          (t?.nome && cancelTurmaNome && t.nome.trim().toLowerCase() === cancelTurmaNome)
      );

      const resolvedProf =
        linkedTurma?.professorNome ||
        linkedTurma?.professor ||
        cancel.canceladoPorNome ||
        (student as any)?.professorResponsavelNome ||
        'Professor Responsável';

      result.push({
        cancelInfo: cancel,
        turmaId: String(cancel.turmaId || linkedTurma?.id || ''),
        turmaNome: cancel.turmaNome || linkedTurma?.nome || 'Turma de Treino',
        horario: cancel.horario || linkedTurma?.horario || 'Horário Oficial',
        professorNome: resolvedProf,
        motivo: cancel.motivo || 'Feriado / Recesso ou Suspensão de Aula',
        dateStr: targetDate,
      });
    }
  }

  return result;
}
