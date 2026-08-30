import { AulaCancelada } from '../types';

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
 * Checks if a specific class occurrence on a date is cancelled
 */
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
    if (String(ac.data).trim() !== targetData) return false;

    const acTurmaId = normalizeVal(ac.turmaId);
    const acTurmaNome = normalizeVal(ac.turmaNome);

    const matchesTurma =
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
