/**
 * Primeiro dia do ciclo acadêmico limpo de 2027.
 * O recesso geral termina em 10/01/2027; nenhuma falta ou progressão anterior
 * a esta data deve ser importada para o novo ciclo.
 */
export const ACADEMIC_CYCLE_START_DATE = '2027-01-11';

export function isWithinCurrentAcademicCycle(dateStr?: string | null): boolean {
  const normalized = String(dateStr || '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) && normalized >= ACADEMIC_CYCLE_START_DATE;
}
