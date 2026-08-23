import { Student, User, TrainingSchedule, Professor } from '../types';

export interface SaoPauloDayInfo {
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:mm:ss
  dayName: string; // e.g. "Segunda-feira"
  shortDayName: string; // e.g. "Segunda"
  dayOfWeek: number; // 0 = Domingo, 1 = Segunda, ..., 6 = Sábado
  day: number;
  month: number;
  year: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * Returns exact date, time, and day name in America/Sao_Paulo timezone.
 */
export function getSaoPauloDateInfo(dateInput?: Date | string | number): SaoPauloDayInfo {
  // If string input is already a weekday name (e.g. 'sexta', 'segunda', '2ª')
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    const directIdx = getWeekdayIndexFromToken(trimmed);
    if (directIdx !== null && !/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      const weekdayNames = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
      const shortNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
      const nowInfo = getSaoPauloDateInfo(); // base real date
      return {
        dateStr: nowInfo.dateStr,
        timeStr: nowInfo.timeStr,
        dayName: weekdayNames[directIdx],
        shortDayName: shortNames[directIdx],
        dayOfWeek: directIdx,
        day: nowInfo.day,
        month: nowInfo.month,
        year: nowInfo.year,
        hour: nowInfo.hour,
        minute: nowInfo.minute,
        second: nowInfo.second,
      };
    }
  }

  let d: Date;
  if (!dateInput) {
    d = new Date();
  } else if (dateInput instanceof Date) {
    d = isNaN(dateInput.getTime()) ? new Date() : dateInput;
  } else if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    // If format is strictly YYYY-MM-DD, parse at noon to avoid UTC midnight timezone rollback
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parsed = new Date(`${trimmed}T12:00:00-03:00`);
      d = isNaN(parsed.getTime()) ? new Date(trimmed) : parsed;
    } else {
      const parsed = new Date(trimmed);
      d = isNaN(parsed.getTime()) ? new Date() : parsed;
    }
  } else {
    const parsed = new Date(dateInput);
    d = isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  
  // Format options for America/Sao_Paulo
  const formatterDate = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  
  const formatterTime = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const formatterWeekday = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'long',
  });

  const dateParts = formatterDate.formatToParts(d);
  let day = '01';
  let month = '01';
  let year = '2026';
  dateParts.forEach((p) => {
    if (p.type === 'day') day = p.value;
    if (p.type === 'month') month = p.value;
    if (p.type === 'year') year = p.value;
  });

  const timeParts = formatterTime.formatToParts(d);
  let hour = '00';
  let minute = '00';
  let second = '00';
  timeParts.forEach((p) => {
    if (p.type === 'hour') hour = p.value;
    if (p.type === 'minute') minute = p.value;
    if (p.type === 'second') second = p.value;
  });

  const dateStr = `${year}-${month}-${day}`;
  const timeStr = formatterTime.format(d);
  const rawWeekday = formatterWeekday.format(d);
  
  // Capitalize first letter: "segunda-feira" -> "Segunda-feira"
  const dayName = rawWeekday.charAt(0).toUpperCase() + rawWeekday.slice(1);
  const shortDayName = dayName.split('-')[0];

  const weekdayMap: { [key: string]: number } = {
    domingo: 0,
    segunda: 1,
    'segunda-feira': 1,
    terça: 2,
    terca: 2,
    'terça-feira': 2,
    'terca-feira': 2,
    quarta: 3,
    'quarta-feira': 3,
    quinta: 4,
    'quinta-feira': 4,
    sexta: 5,
    'sexta-feira': 5,
    sábado: 6,
    sabado: 6,
  };

  const cleanLower = rawWeekday.toLowerCase().trim();
  const dayOfWeek = weekdayMap[cleanLower] !== undefined ? weekdayMap[cleanLower] : d.getDay();

  return {
    dateStr,
    timeStr,
    dayName,
    shortDayName,
    dayOfWeek,
    day: parseInt(day, 10),
    month: parseInt(month, 10),
    year: parseInt(year, 10),
    hour: parseInt(hour, 10),
    minute: parseInt(minute, 10),
    second: parseInt(second, 10),
  };
}

/**
 * Returns today's date in YYYY-MM-DD in America/Sao_Paulo timezone.
 */
export function getSaoPauloToday(): string {
  return getSaoPauloDateInfo().dateStr;
}

/**
 * Returns current time in HH:mm:ss in America/Sao_Paulo timezone.
 */
export function getSaoPauloTime(): string {
  return getSaoPauloDateInfo().timeStr;
}

/**
 * Returns current weekday index (0 = Domingo .. 6 = Sábado) in America/Sao_Paulo.
 */
export function getSaoPauloWeekdayIndex(): number {
  return getSaoPauloDateInfo().dayOfWeek;
}

/**
 * Returns current capitalized weekday name (e.g., "Sexta-feira") in America/Sao_Paulo.
 */
export function getSaoPauloDayName(): string {
  return getSaoPauloDateInfo().dayName;
}

/**
 * Returns date and time formatted for HTML input type="datetime-local" (YYYY-MM-DDTHH:mm) in America/Sao_Paulo timezone.
 */
export function getSaoPauloDateTimeLocal(dateInput?: Date | string | number): string {
  const info = getSaoPauloDateInfo(dateInput);
  const hh = info.hour < 10 ? `0${info.hour}` : `${info.hour}`;
  const mm = info.minute < 10 ? `0${info.minute}` : `${info.minute}`;
  return `${info.dateStr}T${hh}:${mm}`;
}

/**
 * Maps a day token string to its 0..6 weekday index (0 = Domingo, 1 = Segunda, ..., 6 = Sábado).
 */
export function getWeekdayIndexFromToken(token: string): number | null {
  if (!token) return null;
  const clean = token
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove accents
    .replace(/-feira/g, '')
    .replace(/\s+/g, '')
    .trim();

  if (!clean) return null;

  if (clean === 'dom' || clean === 'domingo' || clean === 'domingo-feira') return 0;
  if (clean === 'seg' || clean === 'segunda' || clean === 'segunda-feira' || clean === '2a' || clean === '2ª' || clean === '2' || clean === '2o' || clean === '2º') return 1;
  if (clean === 'ter' || clean === 'terca' || clean === 'terca-feira' || clean === 'terça' || clean === '3a' || clean === '3ª' || clean === '3' || clean === '3o' || clean === '3º') return 2;
  if (clean === 'qua' || clean === 'quarta' || clean === 'quarta-feira' || clean === '4a' || clean === '4ª' || clean === '4' || clean === '4o' || clean === '4º') return 3;
  if (clean === 'qui' || clean === 'quinta' || clean === 'quinta-feira' || clean === '5a' || clean === '5ª' || clean === '5' || clean === '5o' || clean === '5º') return 4;
  if (clean === 'sex' || clean === 'sexta' || clean === 'sexta-feira' || clean === '6a' || clean === '6ª' || clean === '6' || clean === '6o' || clean === '6º') return 5;
  if (clean === 'sab' || clean === 'sabado' || clean === 'sabado-feira' || clean === 'sábado' || clean === '7a' || clean === '7ª' || clean === '7' || clean === '7o' || clean === '7º' || clean === 'sab.') return 6;

  // Prefix match fallbacks
  if (clean.startsWith('seg')) return 1;
  if (clean.startsWith('ter')) return 2;
  if (clean.startsWith('qua')) return 3;
  if (clean.startsWith('qui')) return 4;
  if (clean.startsWith('sex')) return 5;
  if (clean.startsWith('sab')) return 6;
  if (clean.startsWith('dom')) return 0;

  return null;
}

/**
 * Parses schedule day descriptions and expands weekly recurring intervals.
 * Correctly handles:
 * - "Segunda a Sexta" / "Segunda à Sexta" / "Segunda ate Sexta" -> [1, 2, 3, 4, 5]
 * - "Seg a Sex" / "Seg-Sex" / "2ª a 6ª" / "2a a 6a" / "2ª à 6ª" -> [1, 2, 3, 4, 5]
 * - "Segunda, Quarta e Sexta" / "Seg / Qua / Sex" -> [1, 3, 5]
 * - "Terça e Quinta" / "Ter/Qui" / "3ª e 5ª" -> [2, 4]
 * - "Todos os dias" / "Diário" / "Todos" -> [0, 1, 2, 3, 4, 5, 6]
 * - "Sábado" -> [6], "Domingo" -> [0]
 */
export function parseScheduleDayIndices(scheduleDays: string | string[] | undefined | null): Set<number> {
  const result = new Set<number>();
  if (!scheduleDays) return result;

  const rawStr = Array.isArray(scheduleDays) ? scheduleDays.join(', ') : String(scheduleDays);
  const normalizedOverall = rawStr
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (!normalizedOverall) return result;

  // Check universal keywords
  if (
    normalizedOverall === 'todos' ||
    normalizedOverall === 'todos os dias' ||
    normalizedOverall === 'todososdias' ||
    normalizedOverall === 'diario' ||
    normalizedOverall === 'diaria' ||
    normalizedOverall === 'diariamente' ||
    normalizedOverall === 'integral'
  ) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  // Pre-expand explicit Portuguese range idioms on normalized text
  // e.g. "segunda a sexta", "seg a sex", "2ª a 6ª", "2a a 6a", "segunda à sexta"
  const rangeSegSex = /(segunda|seg|2[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(sexta|sex|6[ªaºo]?)/i;
  if (rangeSegSex.test(normalizedOverall)) {
    [1, 2, 3, 4, 5].forEach((d) => result.add(d));
  }

  const rangeSegSab = /(segunda|seg|2[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(sabado|sab|7[ªaºo]?)/i;
  if (rangeSegSab.test(normalizedOverall)) {
    [1, 2, 3, 4, 5, 6].forEach((d) => result.add(d));
  }

  const rangeTerQui = /(terca|ter|3[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(quinta|qui|5[ªaºo]?)/i;
  if (rangeTerQui.test(normalizedOverall)) {
    [2, 3, 4].forEach((d) => result.add(d));
  }

  // Split on real list delimiters (commas, semicolons, slashes, pipes, plus, ampersands, and standalone word 'e')
  // We do NOT use broad regex that breaks words internally!
  const chunks = normalizedOverall.split(/[,;/+|&]+|\s+e\s+/i);

  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    // Check if this chunk is an explicit range like "Seg - Sex" or "Ter a Qui" or "Seg à Sex"
    const subRangeMatch = trimmed.match(/^([^\s\-–—]+(?:-feira)?)\s*(?:[-–—]|(?:\b(?:a|à|ao|ate|até)\b))\s*([^\s\-–—]+(?:-feira)?)$/i);
    if (subRangeMatch) {
      const startIdx = getWeekdayIndexFromToken(subRangeMatch[1]);
      const endIdx = getWeekdayIndexFromToken(subRangeMatch[2]);

      if (startIdx !== null && endIdx !== null) {
        if (startIdx <= endIdx) {
          for (let i = startIdx; i <= endIdx; i++) {
            result.add(i);
          }
        } else {
          // Wrap-around e.g. Sex a Ter
          for (let i = startIdx; i <= 6; i++) result.add(i);
          for (let i = 0; i <= endIdx; i++) result.add(i);
        }
        continue;
      }
    }

    // Check single day token
    const singleIdx = getWeekdayIndexFromToken(trimmed);
    if (singleIdx !== null) {
      result.add(singleIdx);
    }
  }

  return result;
}

/**
 * Normalizes day strings and checks if targetDayName or targetDate matches scheduleDays.
 * All checks use America/Sao_Paulo reference.
 */
export function isDayMatching(
  scheduleDays: string | string[] | undefined | null,
  targetDayInput: string | number | Date
): boolean {
  if (!scheduleDays) return false;

  let targetDayIndex: number | null = null;

  if (typeof targetDayInput === 'number') {
    targetDayIndex = targetDayInput >= 0 && targetDayInput <= 6 ? targetDayInput : null;
  } else if (targetDayInput instanceof Date) {
    const sp = getSaoPauloDateInfo(targetDayInput);
    targetDayIndex = sp.dayOfWeek;
  } else if (typeof targetDayInput === 'string') {
    targetDayIndex = getWeekdayIndexFromToken(targetDayInput);
    if (targetDayIndex === null) {
      // If it's a date string like "2026-08-14"
      if (/^\d{4}-\d{2}-\d{2}/.test(targetDayInput.trim())) {
        const sp = getSaoPauloDateInfo(targetDayInput);
        targetDayIndex = sp.dayOfWeek;
      }
    }
  }

  if (targetDayIndex === null) {
    // Default to today in America/Sao_Paulo
    targetDayIndex = getSaoPauloDateInfo().dayOfWeek;
  }

  const activeDays = parseScheduleDayIndices(scheduleDays);
  return activeDays.has(targetDayIndex);
}

export interface ClassScheduleResult {
  hasClassToday: boolean;
  classesToday: TrainingSchedule[];
  activeClassNow?: TrainingSchedule;
  nextClassToday?: TrainingSchedule;
  turmaInfo?: string;
  earliestClassTime?: string;
  isBeforeStartTime?: boolean;
}

export interface ClassWindowInfo {
  startHour: number;
  startMinute: number;
  classTimeStr: string; // "18:00"
  windowStartMs: number; // UTC ms for window start
  windowEndMs: number; // UTC ms for window end
  windowStartStr: string; // "17:45"
  windowEndStr: string; // "21:00"
  businessDate: string; // "YYYY-MM-DD"
}

export interface CheckinWindowStatus {
  allowed: boolean;
  status: 'OPEN' | 'BEFORE_WINDOW' | 'AFTER_WINDOW' | 'NO_CLASS';
  matchedClass?: TrainingSchedule | any;
  classTimeStr?: string; // "18:00"
  windowStartStr?: string; // "17:45"
  windowEndStr?: string; // "21:00"
  businessDate: string; // "YYYY-MM-DD"
  turmaNome?: string;
  professorNome?: string;
  message: string;
}

/**
 * Calculates the canonical check-in window for a class time on a specific business date in America/Sao_Paulo.
 * Rule: Start = H - minutesBefore (default 15), End = H + minutesAfter (default 180 / 3 hours).
 */
export function calculateClassWindow(
  horario: string | undefined | null,
  businessDate: string,
  minutesBefore: number = 15,
  minutesAfter: number = 180
): ClassWindowInfo | null {
  if (!horario || !businessDate) return null;
  const timeInfo = parseStartTime(horario);
  if (!timeInfo) return null;

  const startHour = timeInfo.hour;
  const startMinute = timeInfo.minute;

  const hourStr = String(startHour).padStart(2, '0');
  const minStr = String(startMinute).padStart(2, '0');
  const classTimeStr = `${hourStr}:${minStr}`;

  // Build exact ISO timestamp with America/Sao_Paulo offset (UTC-3)
  const classIso = `${businessDate}T${hourStr}:${minStr}:00-03:00`;
  const classDate = new Date(classIso);
  const classTimeMs = classDate.getTime();

  if (isNaN(classTimeMs)) return null;

  // Window: -minutesBefore minutes to +minutesAfter minutes (3 hours)
  const windowStartMs = classTimeMs - minutesBefore * 60 * 1000;
  const windowEndMs = classTimeMs + minutesAfter * 60 * 1000;

  const startInfo = getSaoPauloDateInfo(new Date(windowStartMs));
  const endInfo = getSaoPauloDateInfo(new Date(windowEndMs));

  const windowStartStr = `${String(startInfo.hour).padStart(2, '0')}:${String(startInfo.minute).padStart(2, '0')}`;
  const windowEndStr = `${String(endInfo.hour).padStart(2, '0')}:${String(endInfo.minute).padStart(2, '0')}`;

  return {
    startHour,
    startMinute,
    classTimeStr,
    windowStartMs,
    windowEndMs,
    windowStartStr,
    windowEndStr,
    businessDate,
  };
}

/**
 * Validates whether the student can check-in right now across all their scheduled classes today (and midnight rollover from yesterday).
 */
export function validateStudentCheckinWindow(
  student: Student | null | undefined,
  user: User | null | undefined,
  trainingSchedules: TrainingSchedule[] = [],
  turmas: any[] = [],
  nowInput?: Date | string | number
): CheckinWindowStatus {
  const spNow = getSaoPauloDateInfo(nowInput);
  const nowMs = (nowInput instanceof Date ? nowInput : (nowInput ? new Date(nowInput) : new Date())).getTime();
  const todayDateStr = spNow.dateStr;

  // Calculate yesterday in SP for late classes rolling across midnight (e.g. 23:00 to 02:00 next day)
  const yesterdayDate = new Date(new Date(`${todayDateStr}T12:00:00-03:00`).getTime() - 24 * 60 * 60 * 1000);
  const yesterdayDateStr = getSaoPauloDateInfo(yesterdayDate).dateStr;

  const todayClassesRes = getStudentClassesForToday(student, user, trainingSchedules, turmas, todayDateStr);
  const yesterdayClassesRes = getStudentClassesForToday(student, user, trainingSchedules, turmas, yesterdayDateStr);

  const todayClasses = todayClassesRes.classesToday || [];
  const yesterdayClasses = yesterdayClassesRes.classesToday || [];

  // 1. Check for an OPEN window first
  // Check today's classes
  for (const c of todayClasses) {
    const win = calculateClassWindow(c.horario, todayDateStr);
    if (!win) continue;
    if (nowMs >= win.windowStartMs && nowMs <= win.windowEndMs) {
      return {
        allowed: true,
        status: 'OPEN',
        matchedClass: c,
        classTimeStr: win.classTimeStr,
        windowStartStr: win.windowStartStr,
        windowEndStr: win.windowEndStr,
        businessDate: todayDateStr,
        turmaNome: c.nomeTurma || (c as any).turmaNome || (c as any).turma || '',
        professorNome: c.professorNome || (c as any).professor || '',
        message: 'Janela de presença aberta.',
      };
    }
  }

  // Check yesterday's rollover classes (e.g. 23:00 class on Friday open until 02:00 on Saturday)
  for (const c of yesterdayClasses) {
    const win = calculateClassWindow(c.horario, yesterdayDateStr);
    if (!win) continue;
    if (nowMs >= win.windowStartMs && nowMs <= win.windowEndMs) {
      return {
        allowed: true,
        status: 'OPEN',
        matchedClass: c,
        classTimeStr: win.classTimeStr,
        windowStartStr: win.windowStartStr,
        windowEndStr: win.windowEndStr,
        businessDate: yesterdayDateStr, // Link presence to the original business date of the class!
        turmaNome: c.nomeTurma || (c as any).turmaNome || (c as any).turma || '',
        professorNome: c.professorNome || (c as any).professor || '',
        message: 'Janela de presença aberta.',
      };
    }
  }

  // 2. If no open window, evaluate future and past classes today
  if (todayClasses.length > 0) {
    const windowsWithClasses = todayClasses
      .map((c) => ({ sched: c, win: calculateClassWindow(c.horario, todayDateStr) }))
      .filter((item): item is { sched: TrainingSchedule; win: ClassWindowInfo } => item.win !== null);

    // Check if there are future classes today (nowMs < windowStartMs)
    const upcoming = windowsWithClasses.filter((item) => nowMs < item.win.windowStartMs);
    if (upcoming.length > 0) {
      upcoming.sort((a, b) => a.win.windowStartMs - b.win.windowStartMs);
      const earliest = upcoming[0];
      return {
        allowed: false,
        status: 'BEFORE_WINDOW',
        matchedClass: earliest.sched,
        classTimeStr: earliest.win.classTimeStr,
        windowStartStr: earliest.win.windowStartStr,
        windowEndStr: earliest.win.windowEndStr,
        businessDate: todayDateStr,
        turmaNome: earliest.sched.nomeTurma || (earliest.sched as any).turmaNome || (earliest.sched as any).turma || '',
        professorNome: earliest.sched.professorNome || (earliest.sched as any).professor || '',
        message: `CHECK-IN AINDA NÃO LIBERADO. O registro inicia às ${earliest.win.windowStartStr} (15 min antes da aula das ${earliest.win.classTimeStr}).`,
      };
    }

    // Check if all classes today have ended (nowMs > windowEndMs)
    const past = windowsWithClasses.filter((item) => nowMs > item.win.windowEndMs);
    if (past.length > 0) {
      past.sort((a, b) => b.win.windowEndMs - a.win.windowEndMs);
      const latest = past[0];
      return {
        allowed: false,
        status: 'AFTER_WINDOW',
        matchedClass: latest.sched,
        classTimeStr: latest.win.classTimeStr,
        windowStartStr: latest.win.windowStartStr,
        windowEndStr: latest.win.windowEndStr,
        businessDate: todayDateStr,
        turmaNome: latest.sched.nomeTurma || (latest.sched as any).turmaNome || (latest.sched as any).turma || '',
        professorNome: latest.sched.professorNome || (latest.sched as any).professor || '',
        message: `CHECK-IN ENCERRADO PARA ESTA AULA. O período de registro para a aula das ${latest.win.classTimeStr} encerrou às ${latest.win.windowEndStr}.`,
      };
    }
  }

  // 3. No classes today
  return {
    allowed: false,
    status: 'NO_CLASS',
    businessDate: todayDateStr,
    message: 'Sem aula cadastrada para você hoje.',
  };
}

/**
 * Validates whether the professor/instructor can check-in right now across their assigned classes.
 * Matrix rules:
 * - Professor: H - 45 min to H + 3h (180 min). Blocked if no class scheduled today.
 * - Instrutor (with class): H - 45 min to H + 3h (180 min).
 * - Instrutor (without class): Allowed at any time.
 */
export function validateProfessorCheckinWindow(
  professor: Professor | null | undefined,
  user: User | null | undefined,
  trainingSchedules: TrainingSchedule[] = [],
  turmas: any[] = [],
  nowInput?: Date | string | number
): CheckinWindowStatus {
  const spNow = getSaoPauloDateInfo(nowInput);
  const nowMs = (nowInput instanceof Date ? nowInput : (nowInput ? new Date(nowInput) : new Date())).getTime();
  const todayDateStr = spNow.dateStr;

  const userTipoStr = String(
    user?.tipo ||
    (professor as any)?.tipo ||
    (user as any)?.cargo ||
    (professor as any)?.cargo ||
    (user as any)?.perfilLabel ||
    (user as any)?.perfil ||
    ''
  ).toLowerCase();
  const isInstrutor = userTipoStr.includes('instrutor');

  const todayClassesRes = getProfessorClassesForToday(user, professor, trainingSchedules, turmas, todayDateStr);
  const todayClasses = todayClassesRes.classesToday || [];

  if (todayClasses.length === 0) {
    if (isInstrutor) {
      return {
        allowed: true,
        status: 'OPEN',
        businessDate: todayDateStr,
        message: 'Registro de presença de instrutor liberado a qualquer momento.',
      };
    }
    return {
      allowed: false,
      status: 'NO_CLASS',
      businessDate: todayDateStr,
      message: 'Você não possui aula programada hoje.\nO registro de presença de professores só é permitido em dias de aula.',
    };
  }

  // 1. Check for open window (H-45min to H+3h)
  for (const c of todayClasses) {
    const win = calculateClassWindow(c.horario, todayDateStr, 45, 180);
    if (!win) continue;
    if (nowMs >= win.windowStartMs && nowMs <= win.windowEndMs) {
      return {
        allowed: true,
        status: 'OPEN',
        matchedClass: c,
        classTimeStr: win.classTimeStr,
        windowStartStr: win.windowStartStr,
        windowEndStr: win.windowEndStr,
        businessDate: todayDateStr,
        turmaNome: c.nomeTurma || (c as any).turmaNome || (c as any).turma || '',
        professorNome: c.professorNome || (c as any).professor || '',
        message: 'Janela de presença aberta.',
      };
    }
  }

  // 2. If no open window, evaluate future and past classes today
  const windowsWithClasses = todayClasses
    .map((c) => ({ sched: c, win: calculateClassWindow(c.horario, todayDateStr, 45, 180) }))
    .filter((item): item is { sched: TrainingSchedule; win: ClassWindowInfo } => item.win !== null);

  if (windowsWithClasses.length > 0) {
    // Check if there are future classes today
    const upcoming = windowsWithClasses.filter((item) => nowMs < item.win.windowStartMs);
    if (upcoming.length > 0) {
      upcoming.sort((a, b) => a.win.windowStartMs - b.win.windowStartMs);
      const earliest = upcoming[0];
      return {
        allowed: false,
        status: 'BEFORE_WINDOW',
        matchedClass: earliest.sched,
        classTimeStr: earliest.win.classTimeStr,
        windowStartStr: earliest.win.windowStartStr,
        windowEndStr: earliest.win.windowEndStr,
        businessDate: todayDateStr,
        turmaNome: earliest.sched.nomeTurma || (earliest.sched as any).turmaNome || (earliest.sched as any).turma || '',
        professorNome: earliest.sched.professorNome || (earliest.sched as any).professor || '',
        message: 'O registro ainda não está disponível para esta aula.',
      };
    }

    // Check if all classes today have ended
    const past = windowsWithClasses.filter((item) => nowMs > item.win.windowEndMs);
    if (past.length > 0) {
      past.sort((a, b) => b.win.windowEndMs - a.win.windowEndMs);
      const latest = past[0];
      return {
        allowed: false,
        status: 'AFTER_WINDOW',
        matchedClass: latest.sched,
        classTimeStr: latest.win.classTimeStr,
        windowStartStr: latest.win.windowStartStr,
        windowEndStr: latest.win.windowEndStr,
        businessDate: todayDateStr,
        turmaNome: latest.sched.nomeTurma || (latest.sched as any).turmaNome || (latest.sched as any).turma || '',
        professorNome: latest.sched.professorNome || (latest.sched as any).professor || '',
        message: 'O período de registro para esta aula foi encerrado.',
      };
    }
  }

  return {
    allowed: false,
    status: 'NO_CLASS',
    businessDate: todayDateStr,
    message: 'Você não possui aula programada hoje.\nO registro de presença de professores só é permitido em dias de aula.',
  };
}

/**
 * Parses "HH:mm" from string
 */
export function parseStartTime(horario?: string): { hour: number; minute: number; totalMinutes: number } | null {
  if (!horario) return null;
  const match = horario.match(/(\d{1,2}):(\d{2})/);
  if (match) {
    const hour = parseInt(match[1], 10);
    const minute = parseInt(match[2], 10);
    return { hour, minute, totalMinutes: hour * 60 + minute };
  }
  return null;
}

/**
 * Checks if a Student has class scheduled for target date (in America/Sao_Paulo).
 */
export function getStudentClassesForToday(
  student: Student | null | undefined,
  user: User | null | undefined,
  trainingSchedules: TrainingSchedule[] = [],
  turmas: any[] = [],
  dateInput?: Date | string | number
): ClassScheduleResult {
  const spInfo = getSaoPauloDateInfo(dateInput);
  const targetDay = spInfo.dayName;

  if (!student && !user) {
    return { hasClassToday: false, classesToday: [] };
  }

  // Check if this person is a Professor, Instrutor, or Staff/Admin
  const userTipoStr = String(user?.tipo || '').toLowerCase();
  const studentTipoStr = String((student as any)?.tipo || (student as any)?.cargo || '').toLowerCase();
  const isProfessorOrInstrutor =
    userTipoStr === 'professor' ||
    userTipoStr === 'instrutor' ||
    userTipoStr === 'admin' ||
    userTipoStr === 'organizador' ||
    (user as any)?.perfil === 'admin' ||
    studentTipoStr === 'professor' ||
    studentTipoStr === 'instrutor' ||
    studentTipoStr === 'organizador';

  if (isProfessorOrInstrutor) {
    return getProfessorClassesForToday(
      user,
      student as unknown as Professor,
      trainingSchedules,
      turmas,
      dateInput
    );
  }

  // 1. Gather all student turma identifiers
  const studentTurmaKeys = new Set<string>();
  const studentIds = new Set<string>();

  if (student?.id) studentIds.add(String(student.id).trim().toLowerCase());
  if (student?.cpf) studentIds.add(String(student.cpf).replace(/\D/g, ''));
  if (user?.id) studentIds.add(String(user.id).trim().toLowerCase());
  if ((user as any)?.uid) studentIds.add(String((user as any).uid).trim().toLowerCase());
  if (user?.cpf) studentIds.add(String(user.cpf).replace(/\D/g, ''));

  const addTurmaKey = (val: any) => {
    if (!val) return;
    if (typeof val === 'string') {
      const parts = val.split(/[,;/+&|]+/);
      parts.forEach((p) => {
        const trimmed = p.trim().toLowerCase();
        if (trimmed) studentTurmaKeys.add(trimmed);
      });
    } else if (Array.isArray(val)) {
      val.forEach((item) => addTurmaKey(item));
    } else if (typeof val === 'object') {
      if (val.id) studentTurmaKeys.add(String(val.id).trim().toLowerCase());
      if (val.nome) studentTurmaKeys.add(String(val.nome).trim().toLowerCase());
      if (val.turmaId) studentTurmaKeys.add(String(val.turmaId).trim().toLowerCase());
      if (val.turma) studentTurmaKeys.add(String(val.turma).trim().toLowerCase());
    }
  };

  if (student) {
    addTurmaKey(student.turma);
    addTurmaKey(student.turmaId);
    addTurmaKey(student.turmaIds);
    addTurmaKey(student.turmas);
    if ((student as any).rawStudent) {
      const rawS = typeof (student as any).rawStudent === 'string'
        ? JSON.parse((student as any).rawStudent)
        : (student as any).rawStudent;
      addTurmaKey(rawS?.turma);
      addTurmaKey(rawS?.turmaId);
      addTurmaKey(rawS?.turmaIds);
      addTurmaKey(rawS?.turmas);
      addTurmaKey(rawS?.turma_id);

      // Explicit student class days directly on student record
      const directDays = rawS?.dias || rawS?.diasAula || rawS?.diaSemana || (student as any).diasAula;
      if (directDays && isDayMatching(directDays, targetDay)) {
        return {
          hasClassToday: true,
          classesToday: [
            {
              id: 'direct-student-class',
              diaSemana: directDays,
              horario: (student as any).horario || rawS?.horario || 'Horário da Turma',
              status: 'confirmado',
              nomeTurma: student.turma || rawS?.turma || 'Turma Cadastrada',
              professorNome: (student as any).professor || rawS?.professor || '',
            },
          ],
          turmaInfo: student.turma || rawS?.turma || 'Turma Cadastrada',
        };
      }
    }
    if ((student as any).diasAula && isDayMatching((student as any).diasAula, targetDay)) {
      return {
        hasClassToday: true,
        classesToday: [
          {
            id: 'direct-student-class-legacy',
            diaSemana: (student as any).diasAula,
            horario: (student as any).horario || 'Horário da Turma',
            status: 'confirmado',
            nomeTurma: student.turma || 'Turma Cadastrada',
            professorNome: (student as any).professor || '',
          },
        ],
        turmaInfo: student.turma || 'Turma Cadastrada',
      };
    }
  }

  if (user) {
    addTurmaKey(user.turma);
    addTurmaKey(user.turmaId);
    addTurmaKey(user.turmaIds);
    addTurmaKey(user.turmas);
    if ((user as any).rawUser) {
      const rawU = typeof (user as any).rawUser === 'string'
        ? JSON.parse((user as any).rawUser)
        : (user as any).rawUser;
      addTurmaKey(rawU?.turma);
      addTurmaKey(rawU?.turmaId);
      addTurmaKey(rawU?.turmaIds);
      addTurmaKey(rawU?.turmas);
    }
  }

  // Also check if student is explicitly listed in any Turma's enrolled student list
  const safeTurmas = Array.isArray(turmas) ? turmas : [];
  for (const t of safeTurmas) {
    if (!t) continue;
    const rawT = typeof t.rawTurma === 'string' ? JSON.parse(t.rawTurma) : (t.rawTurma || {});
    const enrolledAlunos = t.alunos || rawT.alunos || rawT.alunoIds || rawT.studentIds;
    if (Array.isArray(enrolledAlunos)) {
      const isEnrolled = enrolledAlunos.some((al: any) => {
        if (!al) return false;
        if (typeof al === 'string' || typeof al === 'number') {
          const s = String(al).trim().toLowerCase();
          return studentIds.has(s);
        }
        if (typeof al === 'object') {
          const alId = String(al.id || al.alunoId || al.userId || '').trim().toLowerCase();
          const alCpf = String(al.cpf || '').replace(/\D/g, '');
          return (alId && studentIds.has(alId)) || (alCpf && studentIds.has(alCpf));
        }
        return false;
      });
      if (isEnrolled) {
        if (t.id) studentTurmaKeys.add(String(t.id).trim().toLowerCase());
        if (t.nome) studentTurmaKeys.add(String(t.nome).trim().toLowerCase());
      }
    }
  }

  // 2. Filter matching training schedules
  const matchedClasses: TrainingSchedule[] = [];

  for (const sched of trainingSchedules) {
    if (!sched || sched.status === 'cancelado') continue;
    const schedDay = sched.diaSemana;
    if (!isDayMatching(schedDay, targetDay)) continue;

    const rawSch = (sched as any).rawSchedule
      ? (typeof (sched as any).rawSchedule === 'string' ? JSON.parse((sched as any).rawSchedule) : (sched as any).rawSchedule)
      : {};

    const schedTurmaId = String((sched as any).turmaId || rawSch.turmaId || sched.nomeTurma || '').trim().toLowerCase();
    const schedTurmaName = String(sched.nomeTurma || rawSch.nomeTurma || rawSch.disciplina || (sched as any).disciplina || '').trim().toLowerCase();

    // If student has assigned turmas, match against student turmas
    const linkedTurma = turmas.find(
      (t) =>
        (t && t.id && String(t.id).trim().toLowerCase() === schedTurmaId) ||
        (t && t.nome && schedTurmaName && String(t.nome).trim().toLowerCase() === schedTurmaName)
    );

    const enrichedSched: TrainingSchedule = {
      ...sched,
      nomeTurma: sched.nomeTurma || linkedTurma?.nome || (sched as any).nome,
      professorNome: sched.professorNome || (sched as any).professor || (sched as any).professorResponsavelNome || linkedTurma?.professorNome || linkedTurma?.professorResponsavelNome || linkedTurma?.professor,
      professorId: sched.professorId || (sched as any).professorResponsavelId || linkedTurma?.professorId || linkedTurma?.professorResponsavelId,
      instrutorNome: sched.instrutorNome || (sched as any).instrutor || (sched as any).instrutorResponsavelNome || linkedTurma?.instrutorNome || linkedTurma?.instrutorResponsavelNome || linkedTurma?.instrutor,
      instrutorId: sched.instrutorId || (sched as any).instrutorResponsavelId || linkedTurma?.instrutorId || linkedTurma?.instrutorResponsavelId,
    };

    if (studentTurmaKeys.size > 0) {
      const isTurmaMatch =
        (schedTurmaId && studentTurmaKeys.has(schedTurmaId)) ||
        (schedTurmaName && studentTurmaKeys.has(schedTurmaName)) ||
        Array.from(studentTurmaKeys).some((k) => (schedTurmaName && schedTurmaName.includes(k)) || (k && schedTurmaName.includes(k)));

      if (isTurmaMatch) {
        matchedClasses.push(enrichedSched);
      }
    } else {
      // If student has no specific turma assigned, fallback to academy active schedules
      matchedClasses.push(enrichedSched);
    }
  }

  // 3. Also check turmas array
  if (matchedClasses.length === 0 && turmas.length > 0) {
    for (const t of turmas) {
      if (!t || t.status === 'inativa' || t.status === 'cancelada') continue;
      const tDay = t.dias || (t.rawTurma && t.rawTurma.dias) || t.diaSemana;
      if (!isDayMatching(tDay, targetDay)) continue;

      const tId = String(t.id).trim().toLowerCase();
      const tNome = String(t.nome || '').trim().toLowerCase();

      const itemFromTurma: TrainingSchedule = {
        id: String(t.id),
        diaSemana: tDay,
        horario: t.horario || 'Horário da Turma',
        status: t.status || 'confirmado',
        nomeTurma: t.nome || t.id,
        professorNome: t.professorNome || (t as any).professorResponsavelNome || t.professor,
        professorId: t.professorId || (t as any).professorResponsavelId,
        instrutorNome: t.instrutorNome || (t as any).instrutorResponsavelNome || (t as any).instrutor,
        instrutorId: t.instrutorId || (t as any).instrutorResponsavelId,
      };

      if (studentTurmaKeys.size > 0) {
        const isTurmaMatch =
          (tId && studentTurmaKeys.has(tId)) ||
          (tNome && studentTurmaKeys.has(tNome)) ||
          Array.from(studentTurmaKeys).some((k) => (tNome && tNome.includes(k)) || (k && tNome.includes(k)));

        if (isTurmaMatch) {
          matchedClasses.push(itemFromTurma);
        }
      } else {
        matchedClasses.push(itemFromTurma);
      }
    }
  }

  if (matchedClasses.length > 0) {
    let earliestTimeStr = '';
    let earliestTotalMinutes = Infinity;

    matchedClasses.forEach((c) => {
      const timeInfo = parseStartTime(c.horario);
      if (timeInfo && timeInfo.totalMinutes < earliestTotalMinutes) {
        earliestTotalMinutes = timeInfo.totalMinutes;
        earliestTimeStr = `${String(timeInfo.hour).padStart(2, '0')}:${String(timeInfo.minute).padStart(2, '0')}`;
      }
    });

    const nowParts = spInfo.timeStr.split(':');
    const currTotalMinutes = parseInt(nowParts[0], 10) * 60 + parseInt(nowParts[1], 10);
    const isBeforeStartTime = earliestTotalMinutes !== Infinity && currTotalMinutes < earliestTotalMinutes;

    return {
      hasClassToday: true,
      classesToday: matchedClasses,
      turmaInfo: matchedClasses[0]?.nomeTurma || Array.from(studentTurmaKeys)[0] || 'Turma Cadastrada',
      earliestClassTime: earliestTimeStr || undefined,
      isBeforeStartTime,
    };
  }

  return {
    hasClassToday: false,
    classesToday: [],
  };
}

/**
 * Checks if a Professor / Instrutor has class scheduled for today.
 */
export function getProfessorClassesForToday(
  professorUser: User | null | undefined,
  professor: Professor | null | undefined,
  trainingSchedules: TrainingSchedule[] = [],
  turmas: any[] = [],
  dateInput?: Date | string | number
): ClassScheduleResult {
  const spInfo = getSaoPauloDateInfo(dateInput);
  const targetDay = spInfo.dayName;

  const profIds = new Set<string>();
  const profNames = new Set<string>();

  if (professorUser?.id) profIds.add(String(professorUser.id).trim().toLowerCase());
  if ((professorUser as any)?.uid) profIds.add(String((professorUser as any).uid).trim().toLowerCase());
  if (professorUser?.nome) profNames.add(professorUser.nome.trim().toLowerCase());
  if (professorUser?.cpf) profIds.add(String(professorUser.cpf).replace(/\D/g, ''));

  if (professor?.id) profIds.add(String(professor.id).trim().toLowerCase());
  if (professor?.usuarioId) profIds.add(String(professor.usuarioId).trim().toLowerCase());
  if (professor?.nome) profNames.add(professor.nome.trim().toLowerCase());
  if ((professor as any)?.cpf) profIds.add(String((professor as any).cpf).replace(/\D/g, ''));

  const matchedClasses: TrainingSchedule[] = [];

  for (const sched of trainingSchedules) {
    if (!sched || sched.status === 'cancelado') continue;
    if (!isDayMatching(sched.diaSemana, targetDay)) continue;

    const rawSch = (sched as any).rawSchedule
      ? (typeof (sched as any).rawSchedule === 'string' ? JSON.parse((sched as any).rawSchedule) : (sched as any).rawSchedule)
      : {};

    const schedProf = String(sched.professorNome || (sched as any).professor || (sched as any).professorResponsavelNome || rawSch.professor || rawSch.professorNome || '').trim().toLowerCase();
    const schedProfId = String(sched.professorId || (sched as any).professorResponsavelId || rawSch.professorId || '').trim().toLowerCase();

    const schedInstr = String(sched.instrutorNome || (sched as any).instrutor || (sched as any).instrutorResponsavelNome || rawSch.instrutor || rawSch.instrutorNome || '').trim().toLowerCase();
    const schedInstrId = String(sched.instrutorId || (sched as any).instrutorResponsavelId || rawSch.instrutorId || '').trim().toLowerCase();

    const isMatch =
      (schedProfId && profIds.has(schedProfId)) ||
      (schedInstrId && profIds.has(schedInstrId)) ||
      (schedProf && Array.from(profNames).some((p) => schedProf.includes(p) || p.includes(schedProf))) ||
      (schedInstr && Array.from(profNames).some((p) => schedInstr.includes(p) || p.includes(schedInstr)));

    if (isMatch) {
      matchedClasses.push(sched);
    }
  }

  if (matchedClasses.length === 0 && turmas.length > 0) {
    for (const t of turmas) {
      if (!t || t.status === 'inativa' || t.status === 'cancelada') continue;
      const rawT = typeof t.rawTurma === 'string' ? JSON.parse(t.rawTurma) : (t.rawTurma || {});
      const tDay = t.dias || rawT.dias || t.diaSemana;
      if (!isDayMatching(tDay, targetDay)) continue;

      const tProf = String(t.professor || rawT.professor || (t as any).professorNome || rawT.professorNome || '').trim().toLowerCase();
      const tProfId = String(t.professorId || rawT.professorId || (t as any).professorResponsavelId || '').trim().toLowerCase();

      const tInstr = String(t.instrutor || rawT.instrutor || (t as any).instrutorNome || rawT.instrutorNome || '').trim().toLowerCase();
      const tInstrId = String(t.instrutorId || rawT.instrutorId || (t as any).instrutorResponsavelId || '').trim().toLowerCase();

      const isMatch =
        (tProfId && profIds.has(tProfId)) ||
        (tInstrId && profIds.has(tInstrId)) ||
        (tProf && Array.from(profNames).some((p) => tProf.includes(p) || p.includes(tProf))) ||
        (tInstr && Array.from(profNames).some((p) => tInstr.includes(p) || p.includes(tInstr)));

      if (isMatch) {
        matchedClasses.push({
          id: String(t.id),
          diaSemana: tDay,
          horario: t.horario || rawT.horario || 'Horário da Turma',
          status: 'confirmado',
          nomeTurma: t.nome || rawT.nome || t.id,
          professorNome: t.professor || rawT.professor || t.instrutor,
        });
      }
    }
  }

  // If explicit schedules were matched
  if (matchedClasses.length > 0) {
    return {
      hasClassToday: true,
      classesToday: matchedClasses,
      turmaInfo: matchedClasses[0]?.nomeTurma || 'Turma do Professor / Instrutor',
    };
  }

  return {
    hasClassToday: false,
    classesToday: [],
    turmaInfo: undefined,
  };
}
