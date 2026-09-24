/**
 * Serviço Canônico de Contagem e Sincronização de Prazos de Falta no Backend Express do AI Studio
 * 
 * Executa 100% em CPU/Memória do Node.js, SEM tocar no banco de dados (Zero consumo de Neon CU).
 * Garante autoridade temporal oficial (relógio do servidor) sem risco de adulteração local
 * e sem vazamentos de memória no cliente.
 */

export type AbsenceUrgencyLevel = 'normal' | 'medium' | 'high' | 'critical' | 'expired';

export interface AbsenceDeadlineResult {
  classDateStr: string;
  deadlineDayStr: string;
  deadlineDayFormatted: string;
  deadlineFormattedFull: string;
  deadlineTimestamp: number;
  deadlineIsoBrasilia: string;
  msRemaining: number;
  isExpired: boolean;
  totalSeconds: number;
  hours: number;
  minutes: number;
  seconds: number;
  formattedRemaining: string;
  urgencyLevel: AbsenceUrgencyLevel;
}

export interface AbsenceServerCountdownPayload {
  serverTimeMs: number;
  serverTimeIso: string;
  timezone: string;
  items: AbsenceDeadlineResult[];
}

/**
 * Calcula o prazo oficial de 1 dia completo para justificativa de falta.
 * Regra: para aula na data D (YYYY-MM-DD), o aluno tem até o fim do dia D+1
 * (23:59:59 no horário oficial de Brasília UTC-3) para justificar.
 * A partir de 00:00:00 de D+2, o prazo está estritamente expirado.
 */
export function computeAbsenceDeadline(classDateStr: string, nowMs: number = Date.now()): AbsenceDeadlineResult {
  const parts = (classDateStr || '').split('-').map(Number);
  const y = parts[0] || 2026;
  const m = parts[1] || 1;
  const d = parts[2] || 1;

  // D+1 (dia inteiro seguinte para justificar)
  const d1 = new Date(Date.UTC(y, m - 1, d + 1));
  const d1Year = d1.getUTCFullYear();
  const d1Month = String(d1.getUTCMonth() + 1).padStart(2, '0');
  const d1Day = String(d1.getUTCDate()).padStart(2, '0');
  const deadlineDayStr = `${d1Year}-${d1Month}-${d1Day}`;
  const deadlineDayFormatted = `${d1Day}/${d1Month}`;
  const deadlineFormattedFull = `${d1Day}/${d1Month}/${d1Year} às 23:59:59 (Horário de Brasília)`;

  // D+2 às 00:00:00 no horário de Brasília (UTC-3)
  const d2 = new Date(Date.UTC(y, m - 1, d + 2));
  const d2Year = d2.getUTCFullYear();
  const d2Month = String(d2.getUTCMonth() + 1).padStart(2, '0');
  const d2Day = String(d2.getUTCDate()).padStart(2, '0');
  const expireDateStr = `${d2Year}-${d2Month}-${d2Day}`;

  const deadlineIsoBrasilia = `${expireDateStr}T00:00:00.000-03:00`;
  const deadlineTimestamp = new Date(deadlineIsoBrasilia).getTime();
  const msRemaining = Math.max(0, deadlineTimestamp - nowMs);
  const isExpired = msRemaining <= 0;

  const totalSeconds = Math.floor(msRemaining / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const formattedRemaining = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  let urgencyLevel: AbsenceUrgencyLevel = 'normal';
  if (isExpired) {
    urgencyLevel = 'expired';
  } else if (totalSeconds < 3600) {
    urgencyLevel = 'critical';
  } else if (totalSeconds < 5 * 3600) {
    urgencyLevel = 'high';
  } else if (totalSeconds < 10 * 3600) {
    urgencyLevel = 'medium';
  } else {
    urgencyLevel = 'normal';
  }

  return {
    classDateStr,
    deadlineDayStr,
    deadlineDayFormatted,
    deadlineFormattedFull,
    deadlineTimestamp,
    deadlineIsoBrasilia,
    msRemaining,
    isExpired,
    totalSeconds,
    hours,
    minutes,
    seconds,
    formattedRemaining,
    urgencyLevel,
  };
}

export function buildServerCountdownPayload(dateStrings: string[], nowMs: number = Date.now()): AbsenceServerCountdownPayload {
  const cleanDates = Array.from(new Set(dateStrings.filter(Boolean).map((d) => d.trim())));
  const items = cleanDates.map((d) => computeAbsenceDeadline(d, nowMs));
  return {
    serverTimeMs: nowMs,
    serverTimeIso: new Date(nowMs).toISOString(),
    timezone: 'America/Sao_Paulo (UTC-3)',
    items,
  };
}
