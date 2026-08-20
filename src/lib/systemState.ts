import { stableStringify } from '../utils/stableStringify';
import { getAuthHeaders } from '../utils/authHeaders';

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

  // Emit cached state if present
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

  // Fetch initial state directly from Cloud SQL via /api/data
  fetch('/api/data')
    .then((res) => res.json())
    .then((data) => {
      if (data && Object.keys(data).length > 0) {
        activeSnapshotData = { ...activeSnapshotData, ...data };
        if (targetKeys && targetKeys.length > 0) {
          const filtered: Record<string, any> = {};
          targetKeys.forEach((k) => {
            if (data[k] !== undefined) filtered[k] = data[k];
          });
          if (Object.keys(filtered).length > 0) onUpdate(filtered);
        } else {
          onUpdate(data);
        }
      }
    })
    .catch(() => {});

  return () => {
    globalCallbacks.delete(onUpdate);
  };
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
) => {
  if (!key || data === undefined) return;

  const cleanData = sanitizeForState(data);
  const dataStr = stableStringify(cleanData);

  // Skip writing if the value has not changed
  if (systemStateCache[key] === dataStr) {
    return;
  }

  systemStateCache[key] = dataStr;
  writeDebounceData[key] = cleanData;

  if (writeDebounceTimers[key]) {
    clearTimeout(writeDebounceTimers[key]);
    writeDebounceTimers[key] = null;
  }

  const flushWrite = async () => {
    const payloadToSave = writeDebounceData[key];
    if (payloadToSave === undefined) return;
    delete writeDebounceData[key];

    // Persist exclusively to Google Cloud SQL PostgreSQL via /api/update-state
    try {
      const res = await fetch('/api/update-state', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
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
    } catch (err: any) {
      console.error('Error persisting key to Cloud SQL:', key, err?.message || err);
      window.dispatchEvent(
        new CustomEvent('arena_system_sync_error', {
          detail: { key, error: err?.message || String(err) },
        })
      );
    }
  };

  if (forceImmediate) {
    await flushWrite();
  } else {
    // Debounce writes by 1000ms per key
    writeDebounceTimers[key] = setTimeout(flushWrite, 1000);
  }
};

/**
 * Fetches full system state from /api/data.
 */
export const fetchSystemState = async () => {
  try {
    const res = await fetch('/api/data');
    if (res.ok) {
      const serverData = await res.json();
      if (serverData && Object.keys(serverData).length > 0) {
        return serverData;
      }
    }
  } catch (e) {
    console.warn('[Cloud SQL]: Error fetching state from /api/data:', e);
  }
  return null;
};
