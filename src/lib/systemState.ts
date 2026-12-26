import { stableStringify } from '../utils/stableStringify';
import { getArenaAuthHeaders, getAuthHeaders } from '../utils/authHeaders';

// Cache for system state keys to avoid duplicate writes
const systemStateCache: Record<string, string> = {};
const globalCallbacks: Set<(data: Record<string, any>) => void> = new Set();
let activeSnapshotData: Record<string, any> = {};

/**
 * Subscribes to application state updates from Cloud SQL / PostgreSQL.
 */
export const subscribeToSystemState = (
  onUpdate: (data: Record<string, any>) => void,
  targetKeys?: string[]
) => {
  globalCallbacks.add(onUpdate);

  // Emit cached state if present (populated by App.tsx fetchLatestData or realtime sync)
  if (Object.keys(activeSnapshotData).length > 0) {
    if (targetKeys && targetKeys.length > 0) {
      const filtered: Record<string, any> = {};
      targetKeys.forEach((k) => {
        if (activeSnapshotData[k] !== undefined) filtered[k] = activeSnapshotData[k];
      });
      if (Object.keys(filtered).length > 0) onUpdate(filtered);
    } else {
      onUpdate(activeSnapshotData);
    }
  }

  return () => {
    globalCallbacks.delete(onUpdate);
  };
};

/**
 * Sets or updates the active in-memory snapshot data without making redundant HTTP requests.
 * Reuses the payload already loaded by fetchLatestData() in App.tsx.
 */
export const setCachedSystemSnapshot = (data: Record<string, any>) => {
  if (data && typeof data === 'object' && Object.keys(data).length > 0) {
    activeSnapshotData = { ...activeSnapshotData, ...data };
    globalCallbacks.forEach((cb) => {
      try {
        cb(activeSnapshotData);
      } catch (e) {}
    });
  }
};

/**
 * Subscribes to changes for a specific key.
 */
export const subscribeToSystemKey = (key: string, onUpdate: (val: any) => void) => {
  if (!key) return () => {};

  const handler = (e: any) => {
    if (e.detail?.key === key) {
      onUpdate(e.detail.value);
    }
  };
  window.addEventListener('arena_system_sync', handler);
  window.addEventListener('arena_firestore_sync', handler);

  if (systemStateCache[key]) {
    try {
      onUpdate(JSON.parse(systemStateCache[key]));
    } catch {
      onUpdate(systemStateCache[key]);
    }
  }

  return () => {
    window.removeEventListener('arena_system_sync', handler);
    window.removeEventListener('arena_firestore_sync', handler);
  };
};

/**
 * Clean data for state storage.
 */
export const sanitizeForState = (val: any): any => {
  if (val === undefined) return null;
  if (val === null || typeof val !== 'object') return val;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch (e) {
    return val;
  }
};

const writeDebounceTimers: Record<string, any> = {};
const writeDebounceData: Record<string, any> = {};

/**
 * Updates a state key in PostgreSQL / Cloud SQL via /api/update-state.
 */
export const updateSystemStateKey = async (
  key: string,
  data: any,
  forceImmediate = false
): Promise<boolean> => {
  if (!key || data === undefined) return false;

  // O endpoint /api/update-state exige token de sessão Arena válido.
  // Ignora gravações disparadas antes do login ou depois do logout.
  const getAuthorizedHeaders = () => {
    const headers = getArenaAuthHeaders({ 'Content-Type': 'application/json' });
    return String(headers.Authorization || '').startsWith('Bearer acbjj.v1.') ? headers : null;
  };
  if (!getAuthorizedHeaders()) return false;

  const cleanData = sanitizeForState(data);
  const dataStr = stableStringify(cleanData);

  // Skip writing if the value has not changed
  if (systemStateCache[key] === dataStr) {
    return true;
  }

  systemStateCache[key] = dataStr;
  writeDebounceData[key] = cleanData;

  if (writeDebounceTimers[key]) {
    clearTimeout(writeDebounceTimers[key]);
    writeDebounceTimers[key] = null;
  }

  const flushWrite = async (): Promise<boolean> => {
    const payloadToSave = writeDebounceData[key];
    if (payloadToSave === undefined) return true;
    delete writeDebounceData[key];

    const headers = getAuthorizedHeaders();
    if (!headers) {
      if (systemStateCache[key] === dataStr) delete systemStateCache[key];
      return false;
    }

    try {
      const res = await fetch('/api/update-state', {
        method: 'POST',
        headers,
        body: JSON.stringify({ key, data: payloadToSave }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.details || errJson.error || `HTTP ${res.status}`);
      }
      window.dispatchEvent(
        new CustomEvent('arena_system_sync', { detail: { key, value: payloadToSave } })
      );
      window.dispatchEvent(
        new CustomEvent('arena_firestore_sync', { detail: { key, value: payloadToSave } })
      );
      return true;
    } catch (err: any) {
      // Permite nova tentativa quando uma falha de rede/autorização for corrigida.
      if (systemStateCache[key] === dataStr) delete systemStateCache[key];
      console.error('Error persisting key to Cloud SQL:', key, err?.message || err);
      window.dispatchEvent(
        new CustomEvent('arena_system_sync_error', {
          detail: { key, error: err?.message || String(err) },
        })
      );
      return false;
    }
  };

  if (forceImmediate) {
    return await flushWrite();
  }

  // Debounce writes by 1000ms per key
  writeDebounceTimers[key] = setTimeout(() => { void flushWrite(); }, 1000);
  return true;
};

/**
 * Fetches full system state from /api/data.
 */
export const fetchSystemState = async () => {
  try {
    const res = await fetch(`/api/data?_t=${Date.now()}`, {
      headers: getAuthHeaders({
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      }),
    });
    if (res.ok) {
      const serverData = await res.json();
      if (serverData && Object.keys(serverData).length > 0) {
        setCachedSystemSnapshot(serverData);
        return serverData;
      }
    }
  } catch (e) {
    console.warn('[Cloud SQL]: Error fetching state from /api/data:', e);
  }
  return null;
};
