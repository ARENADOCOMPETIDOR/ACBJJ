import { useState, useEffect } from 'react';

/**
 * ============================================================================
 * SERVIÇO DE RELÓGIO COMPARTILHADO COM O SERVIDOR (Horário de Brasília)
 * Sincronização única por sessão via /api/absence/deadline-status?timeOnly=1
 * Ticker de 1 segundo compartilhado (um só setInterval global)
 * Sem SSE, sem polling contínuo, sem tocar no banco de dados.
 * ============================================================================
 */

let serverOffsetMs = 0;
let lastSyncTime = 0;
let syncPromise: Promise<number> | null = null;
const SYNC_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutos de intervalo mínimo entre re-sincronizações

/**
 * Retorna o delta em milissegundos entre o relógio do servidor e o relógio local.
 */
export function getServerOffsetMs(): number {
  return serverOffsetMs;
}

/**
 * Retorna o timestamp atual calibrado com o servidor (Date.now() + offset).
 */
export function getServerNow(): number {
  return Date.now() + serverOffsetMs;
}

/**
 * Dispara sincronização atômica única com o servidor.
 * Retorna a mesma promise em andamento caso já esteja sincronizando.
 */
export async function syncServerClock(force = false): Promise<number> {
  const now = Date.now();
  if (!force && lastSyncTime > 0 && now - lastSyncTime < SYNC_COOLDOWN_MS) {
    return serverOffsetMs;
  }

  if (syncPromise) {
    return syncPromise;
  }

  syncPromise = (async () => {
    try {
      const startTime = Date.now();
      const res = await fetch('/api/absence/deadline-status?timeOnly=1', {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.serverTimeMs && typeof data.serverTimeMs === 'number') {
          const endTime = Date.now();
          const latency = Math.max(0, Math.floor((endTime - startTime) / 2));
          serverOffsetMs = data.serverTimeMs + latency - endTime;
          lastSyncTime = Date.now();
        }
      }
    } catch {
      // Fallback silencioso para relógio local em caso de instabilidade na rede
    } finally {
      syncPromise = null;
    }
    return serverOffsetMs;
  })();

  return syncPromise;
}

// Ouvinte do ciclo de visibilidade da aba: re-sincroniza somente no retorno da visibilidade (respeitando o cooldown)
if (typeof window !== 'undefined') {
  syncServerClock();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      syncServerClock();
    }
  });
}

// Hub global de ouvintes para o ticker de 1 segundo compartilhado
type ClockListener = (now: number) => void;
const listeners = new Set<ClockListener>();
let globalTimer: any = null;

function startGlobalTimerIfNeeded() {
  if (!globalTimer && listeners.size > 0) {
    globalTimer = setInterval(() => {
      const currentNow = getServerNow();
      listeners.forEach((listener) => {
        try {
          listener(currentNow);
        } catch {
          // Ignorar erros em ouvintes individuais
        }
      });
    }, 1000);
  }
}

function stopGlobalTimerIfNoListeners() {
  if (globalTimer && listeners.size === 0) {
    clearInterval(globalTimer);
    globalTimer = null;
  }
}

/**
 * Hook React que fornece o timestamp atual do servidor atualizado a cada 1 segundo.
 * Todos os componentes compartilham uma única instância de setInterval global.
 */
export function useServerNow(): number {
  const [now, setNow] = useState<number>(() => getServerNow());

  useEffect(() => {
    syncServerClock();

    const listener: ClockListener = (currentNow) => {
      setNow(currentNow);
    };

    listeners.add(listener);
    startGlobalTimerIfNeeded();

    return () => {
      listeners.delete(listener);
      stopGlobalTimerIfNoListeners();
    };
  }, []);

  return now;
}
