/**
 * Global calendar cancellations are shared operational rules, not user-owned data.
 * Preserve them in role-scoped /api/data payloads so client attendance logic agrees
 * with server-side write guards. Specific class cancellations remain scoped.
 */
export function isGlobalCalendarCancellation(row: any): boolean {
  const turmaId = String(row?.turmaId ?? row?.turma_id ?? '').trim().toLowerCase();
  const turmaNome = String(row?.turmaNome ?? row?.turma_nome ?? '').trim().toLowerCase();
  return turmaId === '*' || turmaNome === 'todas as turmas';
}

export function filterGlobalCalendarCancellations<T>(
  rows: T[],
  isScopedToCaller: (row: T) => boolean
): T[] {
  return rows.filter((row) => isGlobalCalendarCancellation(row) || isScopedToCaller(row));
}
