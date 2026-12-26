import { ARENA_LIVE_TERMS_VERSION } from './arenaLiveTerms';
export type ArenaSfuUsage = {
  month: string;
  usedBytes: number;
  allowanceBytes: number;
  safetyLimitBytes: number;
  percent: number;
  warning: 'normal' | 'attention' | 'high' | 'critical';
  canStart: boolean;
};

export type ArenaStreamQuality = '1080p' | '720p' | '480p';

type ApiOptions = {
  token?: string | null;
  method?: 'GET' | 'POST' | 'PUT';
  body?: Record<string, unknown>;
  keepalive?: boolean;
};

const API_ROOT = '/api/cloudsql/arena-sfu';

function sessionToken(provided?: string | null): string {
  if (provided !== undefined) return provided || '';
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem('arena_auth_token') || '';
  } catch {
    return '';
  }
}

async function api<T>(streamId: string, suffix: string, options: ApiOptions = {}): Promise<T> {
  const token = sessionToken(options.token);
  const response = await fetch(`${API_ROOT}/${encodeURIComponent(streamId)}/${suffix}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    ...(options.keepalive ? { keepalive: true } : {}),
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) {
    const error = new Error(payload?.error || `Falha na conexão com o Estúdio Arena (HTTP ${response.status}).`);
    (error as any).code = payload?.code || 'ARENA_SFU_API_ERROR';
    (error as any).status = response.status;
    throw error;
  }
  return payload as T;
}

async function getIceServers(streamId: string, token?: string | null): Promise<RTCIceServer[]> {
  const result = await api<{ iceServers?: RTCIceServer[] }>(streamId, 'ice-servers', { token });
  if (!Array.isArray(result.iceServers) || result.iceServers.length === 0) {
    throw new Error('A Cloudflare não retornou servidores de conectividade para esta transmissão.');
  }
  return result.iceServers;
}

function waitForPeerConnected(pc: RTCPeerConnection, timeoutMs = 20000): Promise<void> {
  if (pc.connectionState === 'connected') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Não foi possível estabelecer a conexão de mídia. Verifique a rede e tente novamente.'));
    }, timeoutMs);
    const onChange = () => {
      if (pc.connectionState === 'connected') {
        cleanup();
        resolve();
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        cleanup();
        reject(new Error('A rede não conseguiu estabelecer a conexão de mídia.'));
      }
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      pc.removeEventListener('connectionstatechange', onChange);
    };
    pc.addEventListener('connectionstatechange', onChange);
    onChange();
  });
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 12000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('A conexão de rede demorou para preparar a transmissão. Tente novamente.'));
    }, timeoutMs);
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') {
        cleanup();
        resolve();
      }
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      pc.removeEventListener('icegatheringstatechange', onChange);
    };
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

export async function publishArenaMedia(
  streamId: string,
  media: MediaStream,
  token?: string | null,
  quality: ArenaStreamQuality = '720p',
  recover = false,
): Promise<{ pc: RTCPeerConnection; sessionId: string; publisherRevision?: number }> {
  const pc = new RTCPeerConnection({ iceServers: await getIceServers(streamId, token) });
  try {
    const videoTrack = media.getVideoTracks()[0];
    const audioTrack = media.getAudioTracks()[0];
    const videoTransceiver = videoTrack ? pc.addTransceiver(videoTrack, { direction: 'sendonly' }) : null;
    const audioTransceiver = audioTrack ? pc.addTransceiver(audioTrack, { direction: 'sendonly' }) : null;
    if (!videoTransceiver && !audioTransceiver) throw new Error('Ative a câmera ou o microfone antes de iniciar a transmissão.');

    // A qualidade escolhida controla o limite real de bitrate enviado ao SFU.
    const videoBitrate = quality === '1080p' ? 2_500_000 : quality === '480p' ? 650_000 : 1_250_000;
    for (const sender of pc.getSenders()) {
      const track = sender.track;
      if (!track) continue;
      const parameters = sender.getParameters();
      parameters.encodings = parameters.encodings?.length ? parameters.encodings : [{}];
      parameters.encodings[0].maxBitrate = track.kind === 'video' ? videoBitrate : 64_000;
      await sender.setParameters(parameters).catch(() => {});
    }

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);
    const tracks = [
      ...(videoTransceiver?.mid ? [{ mid: videoTransceiver.mid, kind: 'camera', trackName: 'camera' }] : []),
      ...(audioTransceiver?.mid ? [{ mid: audioTransceiver.mid, kind: 'microphone', trackName: 'microphone' }] : []),
    ];
    const result = await api<any>(streamId, 'publish', {
      method: 'POST',
      token,
      body: { sessionDescription: pc.localDescription, tracks, recover },
    });
    if (!result.sessionDescription) throw new Error('O servidor não concluiu a negociação de vídeo.');
    await pc.setRemoteDescription(result.sessionDescription);
    await waitForPeerConnected(pc);
    let publisherRevision = Number(result.publisherRevision) || 0;
    if (recover) {
      if (!result.recoveryId) throw new Error('O servidor não retornou a confirmação da nova sessão da live.');
      const completed = await api<{ publisherRevision?: number }>(streamId, 'recover-publisher/complete', {
        method: 'POST',
        token,
        body: { recoveryId: result.recoveryId },
      });
      publisherRevision = Number(completed.publisherRevision) || publisherRevision;
    }
    return { pc, sessionId: result.sessionId, publisherRevision };
  } catch (error) {
    pc.close();
    throw error;
  }
}

export type ArenaViewerConnection = { pc: RTCPeerConnection; sessionId: string; viewerKey: string; publisherRevision: number };

export async function subscribeArenaMedia(
  streamId: string,
  onRemoteStream: (stream: MediaStream) => void,
  token?: string | null,
  acceptanceId?: string | null,
): Promise<ArenaViewerConnection> {
  const pc = new RTCPeerConnection({ iceServers: await getIceServers(streamId, token) });
  let subscribedSession: { sessionId: string; viewerKey: string } | null = null;
  const remoteStream = new MediaStream();
  pc.ontrack = (event) => {
    if (!remoteStream.getTracks().some((track) => track.id === event.track.id)) {
      remoteStream.addTrack(event.track);
    }
    onRemoteStream(remoteStream);
  };

  try {
    const result = await api<any>(streamId, 'subscribe', { method: 'POST', token, body: { acceptanceId: acceptanceId || null } });
    subscribedSession = { sessionId: String(result.sessionId || ''), viewerKey: String(result.viewerKey || '') };
    if (!result.sessionDescription) throw new Error('A transmissão ainda não disponibilizou áudio ou vídeo.');
    await pc.setRemoteDescription(result.sessionDescription);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);
    await api(streamId, 'renegotiate', {
      method: 'PUT',
      token,
      body: { sessionId: result.sessionId, sessionDescription: pc.localDescription },
    });
    await waitForPeerConnected(pc);
    return { pc, sessionId: result.sessionId, viewerKey: result.viewerKey, publisherRevision: Number(result.publisherRevision) || 0 };
  } catch (error) {
    pc.close();
    if (subscribedSession?.sessionId && subscribedSession.viewerKey) void leaveArenaMedia(streamId, subscribedSession.sessionId, subscribedSession.viewerKey, token);
    throw error;
  }
}

export async function getArenaReceivedBytes(pc: RTCPeerConnection): Promise<number> {
  const stats = await pc.getStats();
  let total = 0;
  stats.forEach((report) => {
    if (report.type === 'inbound-rtp' && report.isRemote !== true && typeof report.bytesReceived === 'number') {
      total += report.bytesReceived;
    }
  });
  return Math.max(0, Math.floor(total));
}

export async function reportArenaUsage(
  streamId: string,
  sessionId: string,
  viewerKey: string,
  cumulativeBytes: number,
  token?: string | null,
): Promise<{ usage: ArenaSfuUsage; shouldEndStream: boolean }> {
  return api(streamId, 'usage', {
    method: 'POST',
    token,
    body: { sessionId, viewerKey, cumulativeBytes },
  });
}


type ArenaNetworkInfoTarget = {
  addEventListener?: (type: string, listener: EventListener) => void;
  removeEventListener?: (type: string, listener: EventListener) => void;
};

function addArenaNetworkChangeListener(listener: EventListener): () => void {
  if (typeof navigator === 'undefined') return () => {};
  const nav = navigator as Navigator & {
    connection?: ArenaNetworkInfoTarget;
    mozConnection?: ArenaNetworkInfoTarget;
    webkitConnection?: ArenaNetworkInfoTarget;
  };
  const networkInfo = nav.connection || nav.mozConnection || nav.webkitConnection;
  if (!networkInfo?.addEventListener) return () => {};
  networkInfo.addEventListener('change', listener);
  return () => networkInfo.removeEventListener?.('change', listener);
}
export function getArenaReconnectDelay(attempt: number): number {
  const normalizedAttempt = Math.max(1, Math.floor(Number(attempt) || 1));
  return Math.min(30_000, 1000 * (2 ** Math.min(5, normalizedAttempt - 1)));
}

export function hasArenaPublisherRevisionChanged(previous: number | null, next: unknown): boolean {
  if (previous === null || previous === undefined) return false;
  const previousRevision = Number(previous);
  const nextRevision = Number(next);
  return Number.isFinite(previousRevision) && Number.isFinite(nextRevision) && previousRevision !== nextRevision;
}

export type ArenaPublisherReconnectHandle = { stop: () => void; retry: () => void };

export function startArenaPublisherReconnect(
  streamId: string,
  media: MediaStream,
  token: string | null | undefined,
  quality: ArenaStreamQuality,
  initialConnection: { pc: RTCPeerConnection; sessionId: string },
  onStatus: (status: string) => void,
  onConnection: (connection: { pc: RTCPeerConnection; sessionId: string; publisherRevision?: number }) => void,
): ArenaPublisherReconnectHandle {
  let stopped = false;
  let attempts = 0;
  let retryTimer: number | null = null;
  let disconnectTimer: number | null = null;
  let networkChangeTimer: number | null = null;
  let healthTimer: number | null = null;
  let healthCheckRunning = false;
  let lastOutboundBytes: number | null = null;
  let lastOutboundProgressAt = Date.now();
  let reconnecting = false;
  let wasOffline = false;
  let hiddenAt: number | null = null;
  let current: { pc: RTCPeerConnection; sessionId: string; publisherRevision?: number } | null = initialConnection;

  const clearRetryTimer = () => {
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    retryTimer = null;
  };
  const clearDisconnectTimer = () => {
    if (disconnectTimer !== null) window.clearTimeout(disconnectTimer);
    disconnectTimer = null;
  };
  const clearNetworkChangeTimer = () => {
    if (networkChangeTimer !== null) window.clearTimeout(networkChangeTimer);
    networkChangeTimer = null;
  };
  const scheduleRetry = (message: string, immediate = false, force = false) => {
    if (stopped || retryTimer !== null) return;
    onStatus(message);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      wasOffline = true;
      onStatus('Sem conexão com a internet. A live será sincronizada automaticamente quando a rede voltar.');
      return;
    }
    if (!force && attempts >= 8) attempts = 0;
    const delay = immediate ? 0 : getArenaReconnectDelay(attempts + 1);
    attempts += 1;
    retryTimer = window.setTimeout(() => { retryTimer = null; void reconnect(); }, delay);
  };
  const monitor = (connection: { pc: RTCPeerConnection; sessionId: string }) => {
    const check = () => {
      if (stopped || current !== connection) return;
      const state = connection.pc.connectionState;
      if (state === 'connected') {
        clearDisconnectTimer();
        if (!reconnecting) {
          attempts = 0;
          onStatus('Transmissão conectada');
        }
      } else if (state === 'disconnected') {
        onStatus('Conexão instável. Aguardando a rede e preparando a sincronização automática...');
        if (disconnectTimer === null) {
          disconnectTimer = window.setTimeout(() => {
            disconnectTimer = null;
            if (connection.pc.connectionState === 'disconnected') scheduleRetry('Reconectando a publicação da live...', true);
          }, 5000);
        }
      } else if (state === 'failed') {
        clearDisconnectTimer();
        scheduleRetry('Sinal perdido. Recuperando a transmissão automaticamente...', true);
      }
    };
    connection.pc.addEventListener('connectionstatechange', check);
    connection.pc.addEventListener('iceconnectionstatechange', check);
    check();
  };
  const reconnect = async () => {
    if (stopped || reconnecting) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      wasOffline = true;
      onStatus('Sem conexão com a internet. A live será sincronizada automaticamente quando a rede voltar.');
      return;
    }
    reconnecting = true;
    clearDisconnectTimer();
    const previous = current;
    current = null;
    previous?.pc.close();
    onStatus('Reconectando a publicação da live...');
    let failed = false;
    try {
      const connection = await publishArenaMedia(streamId, media, token, quality, true);
      if (stopped) {
        connection.pc.close();
        return;
      }
      current = connection;
      attempts = 0;
      lastOutboundBytes = null;
      lastOutboundProgressAt = Date.now();
      onConnection(connection);
      onStatus('Transmissão reconectada e sincronizada.');
      monitor(connection);
    } catch {
      failed = true;
    } finally {
      reconnecting = false;
    }
    if (failed && !stopped) scheduleRetry('Falha temporária ao sincronizar a live. Nova tentativa automática será realizada.');
  };
  const handleOffline = () => {
    if (stopped) return;
    wasOffline = true;
    clearRetryTimer();
    onStatus('Sem conexão com a internet. A live será sincronizada automaticamente quando a rede voltar.');
  };
  const handleOnline = () => {
    if (stopped || !wasOffline) return;
    wasOffline = false;
    clearRetryTimer();
    scheduleRetry('Rede recuperada. Sincronizando novamente a publicação da live...', true, true);
  };
  const handleNetworkChange = () => {
    if (stopped) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      handleOffline();
      return;
    }
    wasOffline = false;
    clearNetworkChangeTimer();
    networkChangeTimer = window.setTimeout(() => {
      networkChangeTimer = null;
      clearRetryTimer();
      scheduleRetry('Mudança de rede detectada. Sincronizando a publicação da live...', true, true);
    }, 1200);
  };
  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (stopped) return;
    const resumedAfterBackground = hiddenAt !== null && Date.now() - hiddenAt >= 3000;
    hiddenAt = null;
    if (resumedAfterBackground) handleNetworkChange();
    else if (current?.pc.connectionState !== 'connected') scheduleRetry('Retomando a sincronização da transmissão...', true, true);
  };
  const checkPublisherTransportHealth = async () => {
    const connection = current;
    if (stopped || reconnecting || healthCheckRunning || !connection || connection.pc.connectionState !== 'connected') return;
    const activeSenders = connection.pc.getSenders().filter((sender) => sender.track?.readyState === 'live' && sender.track.enabled);
    if (activeSenders.length === 0) {
      lastOutboundBytes = null;
      lastOutboundProgressAt = Date.now();
      return;
    }
    healthCheckRunning = true;
    try {
      const stats = await connection.pc.getStats();
      let outboundBytes = 0;
      stats.forEach((report) => {
        if (report.type === 'outbound-rtp' && report.isRemote !== true && typeof report.bytesSent === 'number') {
          outboundBytes += report.bytesSent;
        }
      });
      if (lastOutboundBytes === null || outboundBytes > lastOutboundBytes) {
        lastOutboundBytes = outboundBytes;
        lastOutboundProgressAt = Date.now();
      } else if (Date.now() - lastOutboundProgressAt >= 22000) {
        scheduleRetry('O tráfego de mídia parou. Recuperando a transmissão na rede disponível...', true, true);
      }
    } catch {
      // A leitura de estatísticas é complementar; a negociação WebRTC continua responsável pela recuperação.
    } finally {
      healthCheckRunning = false;
    }
  };

  const removeNetworkChangeListener = addArenaNetworkChangeListener(handleNetworkChange);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibility);
  healthTimer = window.setInterval(() => void checkPublisherTransportHealth(), 7000);
  monitor(initialConnection);
  onStatus('Transmissão conectada');

  return {
    retry: () => {
      if (stopped) return;
      clearRetryTimer();
      scheduleRetry('Sincronização manual solicitada. Reconectando...', true, true);
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      clearRetryTimer();
      clearDisconnectTimer();
      clearNetworkChangeTimer();
      if (healthTimer !== null) window.clearInterval(healthTimer);
      healthTimer = null;
      removeNetworkChangeListener();
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      current?.pc.close();
      current = null;
    },
  };
}

export type ArenaViewerReconnectHandle = { stop: () => void; retry: () => void };

export function startArenaViewerReconnect(
  streamId: string,
  onRemoteStream: (stream: MediaStream) => void,
  token: string | null | undefined,
  acceptanceId: string,
  onStatus: (status: string) => void,
  onConnection: (connection: ArenaViewerConnection) => void,
): ArenaViewerReconnectHandle {
  let stopped = false;
  let attempts = 0;
  let retryTimer: number | null = null;
  let disconnectTimer: number | null = null;
  let statePollTimer: number | null = null;
  let networkChangeTimer: number | null = null;
  let connecting = false;
  let reconnectQueued = false;
  let hiddenAt: number | null = null;
  let current: ArenaViewerConnection | null = null;
  let publisherRevision: number | null = null;
  let wasOffline = false;

  const release = async (connection: ArenaViewerConnection | null): Promise<void> => {
    if (!connection) return;
    connection.pc.close();
    try {
      await leaveArenaMedia(streamId, connection.sessionId, connection.viewerKey, token, true);
    } catch {
      // A rede pode impedir a saída imediata; o servidor também expira sessões sem heartbeat.
    }
  };
  const releaseCurrent = () => {
    const connection = current;
    current = null;
    if (!connection) return;
    connection.pc.close();
    void leaveArenaMedia(streamId, connection.sessionId, connection.viewerKey, token, true);
  };
  const clearTimers = () => {
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    if (disconnectTimer !== null) window.clearTimeout(disconnectTimer);
    if (networkChangeTimer !== null) window.clearTimeout(networkChangeTimer);
    retryTimer = null;
    disconnectTimer = null;
    networkChangeTimer = null;
  };
  const handlePageHide = () => {
    if (stopped) return;
    clearTimers();
    releaseCurrent();
  };
  const handlePageShow = () => {
    if (stopped) return;
    scheduleRetry('Aba reativada. Sincronizando novamente a transmissão...', true, true);
  };
  const scheduleRetry = (message: string, immediate = false, force = false) => {
    if (stopped || retryTimer !== null) return;
    if (!force && attempts >= 8) attempts = 0;
    attempts += 1;
    onStatus(attempts >= 6
      ? 'Conexão perdida. Continuando tentativas automáticas de sincronização...'
      : message);
    const delay = immediate ? 0 : getArenaReconnectDelay(attempts);
    retryTimer = window.setTimeout(() => { retryTimer = null; void connect(true); }, delay);
  };
  const connect = async (isRetry: boolean) => {
    if (stopped) return;
    if (connecting) {
      reconnectQueued = true;
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      wasOffline = true;
      onStatus('Sem conexão com a internet. Aguardando a rede para reconectar...');
      return;
    }
    connecting = true;
    try {
      const previous = current;
      current = null;
      await release(previous);
      if (stopped) return;
      onStatus(isRetry ? 'Reconectando à transmissão...' : 'Conectando à transmissão...');
      const connection = await subscribeArenaMedia(streamId, onRemoteStream, token, acceptanceId);
      if (stopped) { void release(connection); return; }
      current = connection;
      publisherRevision = connection.publisherRevision;
      attempts = 0;
      onConnection(connection);
      const monitor = () => {
        if (stopped || current !== connection) return;
        if (connection.pc.connectionState === 'connected') {
          if (disconnectTimer !== null) window.clearTimeout(disconnectTimer);
          disconnectTimer = null;
          attempts = 0;
          onStatus('Assistindo ao vivo');
        } else if (connection.pc.connectionState === 'disconnected') {
          onStatus('Conexão instável. Tentando recuperar o sinal...');
          if (disconnectTimer !== null) window.clearTimeout(disconnectTimer);
          disconnectTimer = window.setTimeout(() => {
            disconnectTimer = null;
            if (connection.pc.connectionState === 'disconnected') scheduleRetry('Reconectando após perda de sinal...', true);
          }, 5000);
        } else if (connection.pc.connectionState === 'failed') {
          scheduleRetry('Sinal perdido. Reconectando...', true);
        }
      };
      connection.pc.addEventListener('connectionstatechange', monitor);
      monitor();
    } catch {
      if (!stopped) scheduleRetry('Falha temporária na conexão. Preparando nova tentativa...');
    } finally {
      connecting = false;
      if (reconnectQueued && !stopped) {
        reconnectQueued = false;
        scheduleRetry('Mudança de rede detectada. Reabrindo a conexão de vídeo...', true, true);
      }
    }
  };
  const handleOffline = () => {
    if (stopped) return;
    wasOffline = true;
    clearTimers();
    onStatus('Sem conexão com a internet. Aguardando a rede para reconectar...');
  };
  const handleOnline = () => {
    if (stopped || !wasOffline) return;
    wasOffline = false;
    clearTimers();
    scheduleRetry('Rede recuperada. Sincronizando a transmissão...', true, true);
  };
  const handleNetworkChange = () => {
    if (stopped) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      handleOffline();
      return;
    }
    wasOffline = false;
    if (networkChangeTimer !== null) window.clearTimeout(networkChangeTimer);
    networkChangeTimer = window.setTimeout(() => {
      networkChangeTimer = null;
      clearTimers();
      scheduleRetry('Mudança de rede detectada. Reconectando à transmissão...', true, true);
    }, 1200);
  };
  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    if (stopped) return;
    const resumedAfterBackground = hiddenAt !== null && Date.now() - hiddenAt >= 3000;
    hiddenAt = null;
    if (resumedAfterBackground) handleNetworkChange();
  };

  const removeNetworkChangeListener = addArenaNetworkChangeListener(handleNetworkChange);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('pageshow', handlePageShow);
  document.addEventListener('visibilitychange', handleVisibility);
  statePollTimer = window.setInterval(async () => {
    try {
      const latestState = await getArenaStreamState(streamId, token);
      const latestRevision = Number(latestState?.publisherRevision);
      if (!Number.isFinite(latestRevision)) return;
      if (publisherRevision === null) {
        publisherRevision = latestRevision;
      } else if (hasArenaPublisherRevisionChanged(publisherRevision, latestRevision)) {
        publisherRevision = latestRevision;
        if (current) scheduleRetry('O professor restabeleceu o sinal. Sincronizando sua imagem...', true, true);
      }
    } catch {
      // O monitor de revisão é complementar; falhas momentâneas não interrompem o ciclo de reconexão.
    }
  }, 4000);

  void connect(false);
  return {
    retry: () => {
      if (stopped) return;
      clearTimers();
      scheduleRetry('Nova tentativa solicitada. Reconectando à transmissão...', true, true);
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      clearTimers();
      if (statePollTimer !== null) window.clearInterval(statePollTimer);
      statePollTimer = null;
      removeNetworkChangeListener();
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibility);
      releaseCurrent();
    },
  };
}

export async function leaveArenaMedia(
  streamId: string,
  sessionId: string,
  viewerKey: string,
  token?: string | null,
  keepalive = true,
): Promise<void> {
  try {
    await api(streamId, 'leave', {
      method: 'POST',
      token,
      body: { sessionId, viewerKey },
      keepalive,
    });
  } catch {
    // A closed PeerConnection may already have removed its SFU resources.
  }
}

export async function endArenaStream(streamId: string, token?: string | null): Promise<void> {
  await api(streamId, 'end', { method: 'POST', token, body: {} });
}

export async function getArenaStreamState(streamId: string, token?: string | null): Promise<any> {
  return api(streamId, 'state', { token });
}

export async function acceptArenaLiveTerms(streamId: string, userName: string, token?: string | null): Promise<{ acceptanceId: string; acceptedAt: string }> {
  return api(streamId, 'accept-terms', { method: 'POST', token, body: { accepted: true, termsVersion: ARENA_LIVE_TERMS_VERSION, userName } });
}

export async function recordExternalLiveOpen(streamId: string, acceptanceId: string, token?: string | null): Promise<{ openedAt: string }> {
  return api(streamId, 'external-open', { method: 'POST', token, body: { acceptanceId } });
}

export async function setArenaStreamOrientation(streamId: string, orientation: 'portrait' | 'landscape', token?: string | null): Promise<{ videoOrientation: 'portrait' | 'landscape' }> {
  return api(streamId, 'orientation', { method: 'POST', token, body: { orientation } });
}

export async function sendArenaChatMessage(
  streamId: string,
  text: string,
  token?: string | null,
  acceptanceId?: string | null,
): Promise<{ message: { id: string; sender: string; text: string; color?: string | null; createdAt: string; isAdmin?: boolean } }> {
  return api(streamId, 'chat', { method: 'POST', token, body: { text, acceptanceId: acceptanceId || null } });
}

export async function getArenaMonthlyUsage(token?: string | null): Promise<ArenaSfuUsage> {
  const headers: Record<string, string> = {};
  const authToken = sessionToken(token);
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const response = await fetch(`${API_ROOT}/usage/month`, { headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false || !payload?.usage) {
    throw new Error(payload?.error || `Falha ao consultar a franquia mensal (HTTP ${response.status}).`);
  }
  return payload.usage as ArenaSfuUsage;
}
