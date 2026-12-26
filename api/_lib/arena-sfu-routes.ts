import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import { desc, eq, inArray } from 'drizzle-orm';
import { db, pool, isDatabaseUrlConfigured, isD1Driver } from './db.js';
import * as schema from './schema.js';
import { requireAuth, type AuthRequest } from './auth.js';
import { appendLiveChatMessage, saveLiveStreamRecord } from './live-stream-persistence.js';
import { ARENA_LIVE_TERMS_TEXT, ARENA_LIVE_TERMS_VERSION } from '../../src/utils/arenaLiveTerms.js';

const router = Router();
const SFU_BASE_URL = 'https://rtc.live.cloudflare.com/v1';
const VIEWER_LIMIT = 50;
const MONTHLY_SAFETY_LIMIT_BYTES = 970 * 1_000_000_000;
const MONTHLY_ALLOWANCE_BYTES = 1000 * 1_000_000_000;
const USAGE_OVERHEAD_FACTOR = 1.10;

type AnyUser = NonNullable<AuthRequest['user']>;
type LiveStream = {
  id: string;
  titulo?: string;
  descricao?: string;
  status?: string;
  tipoProvedor?: string;
  streamUrl?: string;
  meetUrl?: string;
  professorNome?: string;
  publicoAlvo?: string;
  turmaTarget?: string;
  visibilidade?: 'publica' | 'privada' | string;
  arenaSfuRoom?: any;
  [key: string]: any;
};

function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header) return next();
  return requireAuth(req as AuthRequest, res, next);
}

function getSfuConfig() {
  const appId = String(process.env.ARENA_SFU_APP_ID || '').trim();
  const secret = String(process.env.ARENA_SFU_APP_SECRET || '').trim();
  if (!appId || !secret) {
    const error: any = new Error('O Estúdio Arena ainda não está configurado neste ambiente.');
    error.status = 503;
    throw error;
  }
  return { appId, secret };
}

async function sfuRequest(path: string, method: 'POST' | 'PUT', body?: any) {
  const { appId, secret } = getSfuConfig();
  const response = await fetch(`${SFU_BASE_URL}/apps/${encodeURIComponent(appId)}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.errorCode || data?.errorDescription) {
    const error: any = new Error(
      response.ok
        ? String(data?.errorDescription || 'A Cloudflare recusou a operação da transmissão.')
        : 'Não foi possível conectar ao serviço de transmissão. Tente novamente.'
    );
    error.status = response.status >= 400 && response.status < 500 ? response.status : 502;
    error.code = data?.errorCode || 'ARENA_SFU_REQUEST_FAILED';
    throw error;
  }
  if (Array.isArray(data?.tracks)) {
    const failed = data.tracks.find((item: any) => item?.errorCode || item?.errorDescription);
    if (failed) {
      const error: any = new Error(String(failed.errorDescription || 'Falha ao preparar uma faixa de áudio/vídeo.'));
      error.status = 502;
      error.code = failed.errorCode || 'ARENA_SFU_TRACK_FAILED';
      throw error;
    }
  }
  return data;
}

function safeVisibility(stream: LiveStream): 'publica' | 'privada' {
  if (stream.visibilidade === 'publica' || stream.visibilidade === 'privada') return stream.visibilidade;
  return stream.publicoAlvo === 'todos' ? 'publica' : 'privada';
}

function getUser(req: Request): AnyUser | null {
  return ((req as AuthRequest).user as AnyUser) || null;
}

function isStaff(user: AnyUser | null): boolean {
  return !!user && ['admin', 'professor', 'instrutor'].includes(String(user.tipo || '').toLowerCase());
}

function isAdmin(user: AnyUser | null): boolean {
  return !!user && String(user.tipo || '').toLowerCase() === 'admin';
}

async function audienceAllows(stream: LiveStream, user: AnyUser | null): Promise<boolean> {
  const audience = String(stream.publicoAlvo || 'todos');
  if (audience === 'todos') return true;
  if (!user) return false;
  const role = String(user.tipo || '').toLowerCase();
  if (audience === 'professores') return role === 'professor' || role === 'admin';
  if (audience === 'instrutores') return role === 'instrutor' || role === 'admin';
  if (audience === 'competidores') return role === 'aluno' || role === 'admin';
  if (audience === 'usuarios') return true;
  if (audience === 'turma') {
    const turmaId = String(stream.turmaTarget || '');
    if (!turmaId) return false;
    if (isAdmin(user)) return true;
    const uid = String(user.uid || '');
    if (!uid || !isDatabaseUrlConfigured) return false;
    const memberships = await db.select({ turmaId: schema.usuarioTurmas.turmaId })
      .from(schema.usuarioTurmas)
      .where(eq(schema.usuarioTurmas.usuarioId, uid))
      .limit(100);
    return memberships.some((membership: any) => String(membership.turmaId) === turmaId);
  }
  return false;
}

function deny(res: Response, status: number, error: string, code: string) {
  return res.status(status).json({ success: false, error, code });
}

async function getStream(streamId: string): Promise<LiveStream | null> {
  if (!isDatabaseUrlConfigured) return null;
  const rows = await db.select().from(schema.liveStreams).where(eq(schema.liveStreams.id, String(streamId))).limit(1);
  if (!rows.length) return null;
  const row = rows[0] as any;
  return { ...((row.rawLive as any) || {}), id: String(row.id), titulo: row.titulo || '', status: row.status || 'agendada' };
}

async function saveStream(stream: LiveStream) {
  await saveLiveStreamRecord(stream);
}

async function getRoom(stream: LiveStream) {
  const existing = stream.arenaSfuRoom;
  if (existing && typeof existing === 'object') return { ...existing, videoOrientation: existing.videoOrientation === 'landscape' ? 'landscape' : 'portrait' };
  return { publisherSessionId: null, publisherTracks: [], subscribers: {}, chatMessages: [], videoOrientation: 'portrait', startedAt: null, endedAt: null };
}

function monthKey(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

async function getUsage(month = monthKey()) {
  const key = `arena_sfu_usage_${month}`;
  const rows = await db.select().from(schema.systemConfigs).where(eq(schema.systemConfigs.key, key)).limit(1);
  const value: any = rows[0]?.value || {};
  return {
    month,
    totalBytes: Math.max(0, Number(value.totalBytes) || 0),
    updatedAt: value.updatedAt || null,
  };
}

async function saveUsage(usage: { month: string; totalBytes: number }) {
  const key = `arena_sfu_usage_${usage.month}`;
  const value = { totalBytes: Math.max(0, usage.totalBytes), updatedAt: new Date().toISOString() };
  await db.insert(schema.systemConfigs).values({ key, value }).onConflictDoUpdate({
    target: schema.systemConfigs.key,
    set: { value, updatedAt: new Date() },
  });
}

async function addUsageBytes(month: string, deltaBytes: number) {
  const key = `arena_sfu_usage_${month}`;
  const now = new Date().toISOString();
  const delta = Math.max(0, Math.floor(deltaBytes));
  if (isD1Driver()) {
    // D1 aplica o incremento em uma única instrução SQL para evitar perda de contagem
    // quando vários espectadores reportam tráfego no mesmo intervalo.
    await pool.query(
      `INSERT INTO system_configs (key, value, updated_at)
       VALUES (?, json_object('totalBytes', ?, 'updatedAt', ?), ?)
       ON CONFLICT(key) DO UPDATE SET
         value = json_object(
           'totalBytes', CAST(COALESCE(json_extract(system_configs.value, '$.totalBytes'), 0) AS REAL) + ?,
           'updatedAt', ?
         ),
         updated_at = ?`,
      [key, delta, now, now, delta, now, now]
    );
    return getUsage(month);
  }
  const current = await getUsage(month);
  current.totalBytes += delta;
  await saveUsage(current);
  return getUsage(month);
}

function usageSnapshot(totalBytes: number, month = monthKey()) {
  const percent = Math.min(100, (Math.max(0, totalBytes) / MONTHLY_ALLOWANCE_BYTES) * 100);
  return {
    month,
    usedBytes: Math.max(0, totalBytes),
    allowanceBytes: MONTHLY_ALLOWANCE_BYTES,
    safetyLimitBytes: MONTHLY_SAFETY_LIMIT_BYTES,
    percent: Number(percent.toFixed(2)),
    warning: percent >= 97 ? 'critical' : percent >= 85 ? 'high' : percent >= 70 ? 'attention' : 'normal',
    canStart: totalBytes < MONTHLY_SAFETY_LIMIT_BYTES,
  };
}

async function authorizeStreamAccess(stream: LiveStream, req: Request, res: Response): Promise<boolean> {
  const user = getUser(req);
  if (safeVisibility(stream) === 'privada' && !user) {
    deny(res, 401, 'Esta transmissão é privada. Entre na Arena com sua conta para acessar.', 'PRIVATE_STREAM_LOGIN_REQUIRED');
    return false;
  }
  if (!(await audienceAllows(stream, user))) {
    deny(res, 403, 'Sua conta não está autorizada a acessar esta transmissão.', 'STREAM_AUDIENCE_FORBIDDEN');
    return false;
  }
  return true;
}

async function ensureRequiredAuth(req: Request, res: Response): Promise<boolean> {
  if (getUser(req)) return true;
  if (!req.headers.authorization) {
    deny(res, 401, 'Entre na Arena para realizar esta ação.', 'UNAUTHORIZED');
    return false;
  }
  return await new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(false);
    };
    res.once('finish', finish);
    res.once('close', finish);
    requireAuth(req as AuthRequest, res, () => {
      if (settled) return;
      settled = true;
      res.removeListener('finish', finish);
      res.removeListener('close', finish);
      resolve(true);
    });
  });
}

router.get('/:streamId/ice-servers', optionalAuth, async (req: Request, res: Response) => {
  try {
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão do Estúdio Arena não encontrada.', 'STREAM_NOT_FOUND');
    if (!(await authorizeStreamAccess(stream, req, res))) return;

    const turnKeyId = String(process.env.ARENA_TURN_KEY_ID || '').trim();
    const turnKeySecret = String(process.env.ARENA_TURN_KEY_SECRET || '').trim();
    if (!turnKeyId || !turnKeySecret) {
      return deny(res, 503, 'O serviço de conectividade TURN ainda não está configurado neste ambiente.', 'TURN_NOT_CONFIGURED');
    }

    const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(turnKeyId)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${turnKeySecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ttl: 21600 }),
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(payload?.iceServers)) {
      return deny(res, 502, 'Não foi possível preparar a conectividade segura desta transmissão.', 'TURN_CREDENTIALS_FAILED');
    }
    return res.json({ success: true, iceServers: payload.iceServers, expiresInSeconds: 21600 });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível gerar os dados de conectividade da transmissão.', error.code || 'TURN_CREDENTIALS_FAILED');
  }
});

router.get('/:streamId/state', optionalAuth, async (req: Request, res: Response) => {
  try {
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão do Estúdio Arena não encontrada.', 'STREAM_NOT_FOUND');
    if (!(await authorizeStreamAccess(stream, req, res))) return;
    const room = await getRoom(stream);
    const now = Date.now();
    const activeSubscribers = Object.entries(room.subscribers || {}).filter(([, item]: [string, any]) => now - Number(item.lastSeenAt || 0) < 90_000);
    const usage = await getUsage();
    const participants = activeSubscribers.map(([, item]: [string, any]) => ({ name: String(item.userName || 'Espectador') }));
    let admissionLogs: any[] = [];
    if (isStaff(getUser(req))) {
      const auditRows = await db.select().from(schema.auditLogs)
        .where(inArray(schema.auditLogs.acao, ['ARENA_LIVE_VIEWER_TERMS_ACCEPTED', 'ARENA_LIVE_VIEWER_ENTERED']))
        .orderBy(desc(schema.auditLogs.createdAt)).limit(250);
      admissionLogs = auditRows.filter((row: any) => String((row.rawLog as any)?.streamId || '') === String(stream.id)).slice(0, 100).map((row: any) => ({
        id: String(row.id), viewerName: String((row.rawLog as any)?.viewerName || 'Espectador'),
        acceptedAt: (row.rawLog as any)?.acceptedAt || null, enteredAt: (row.rawLog as any)?.enteredAt || null,
        entryStatus: (row.rawLog as any)?.entryStatus || 'accepted',
      }));
    }
    return res.json({
      success: true,
      stream: { id: stream.id, titulo: stream.titulo, descricao: stream.descricao, professorNome: stream.professorNome, status: stream.status, visibilidade: safeVisibility(stream) },
      isLive: stream.status === 'ao_vivo' && !!room.publisherSessionId,
      videoOrientation: room.videoOrientation === 'landscape' ? 'landscape' : 'portrait',
      viewers: activeSubscribers.length, participants, admissionLogs,
      chatMessages: Array.isArray(room.chatMessages) ? room.chatMessages.slice(-150) : [],
      usage: usageSnapshot(usage.totalBytes, usage.month),
    });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Falha ao consultar o estado da transmissão.', error.code || 'ARENA_SFU_STATE_FAILED');
  }
});

router.post('/:streamId/chat', optionalAuth, async (req: Request, res: Response) => {
  try {
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão do Estúdio Arena não encontrada.', 'STREAM_NOT_FOUND');
    if (!(await authorizeStreamAccess(stream, req, res))) return;
    const text = String(req.body?.text || '').trim();
    if (!text) return deny(res, 400, 'Digite uma mensagem antes de enviar.', 'CHAT_MESSAGE_EMPTY');
    if (text.length > 500) return deny(res, 400, 'A mensagem deve ter no máximo 500 caracteres.', 'CHAT_MESSAGE_TOO_LONG');
    const user = getUser(req) as any;
    const message = {
      id: crypto.randomBytes(12).toString('hex'),
      sender: String(user?.nome || user?.name || 'Espectador').trim().slice(0, 80),
      text,
      createdAt: new Date().toISOString(),
      isAdmin: isAdmin(user),
    };
    await appendLiveChatMessage(String(stream.id), message);
    return res.json({ success: true, message });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível enviar a mensagem.', error.code || 'ARENA_SFU_CHAT_FAILED');
  }
});

router.post('/:streamId/publish', async (req: Request, res: Response) => {
  try {
    if (!(await ensureRequiredAuth(req, res))) return;
    const user = getUser(req);
    if (!isStaff(user)) return deny(res, 403, 'Somente professores, instrutores e administradores podem transmitir.', 'PUBLISH_FORBIDDEN');
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão do Estúdio Arena não encontrada.', 'STREAM_NOT_FOUND');
    if (stream.status === 'encerrada' || stream.status === 'cancelada') return deny(res, 409, 'Esta transmissão já foi encerrada.', 'STREAM_CLOSED');
    const offer = req.body?.sessionDescription;
    const tracks = Array.isArray(req.body?.tracks) ? req.body.tracks : [];
    if (!offer?.sdp || offer.type !== 'offer' || !tracks.length || tracks.length > 3) return deny(res, 400, 'Oferta WebRTC inválida.', 'INVALID_PUBLISH_OFFER');

    const currentRoom = await getRoom(stream);
    if (currentRoom.publisherSessionId && stream.status === 'ao_vivo') return deny(res, 409, 'Já existe uma transmissão ativa nesta sala.', 'PUBLISHER_ALREADY_ACTIVE');

    const usage = await getUsage();
    if (usage.totalBytes >= MONTHLY_SAFETY_LIMIT_BYTES) return deny(res, 429, 'A franquia segura mensal do Estúdio Arena foi atingida. Use o Google Meet para esta aula.', 'ARENA_SFU_MONTHLY_LIMIT');

    const session = await sfuRequest('/sessions/new', 'POST');
    const sessionId = String(session.sessionId || '');
    if (!sessionId) throw new Error('O serviço não retornou uma sessão válida.');
    const result = await sfuRequest(`/sessions/${encodeURIComponent(sessionId)}/tracks/new`, 'POST', {
      sessionDescription: offer,
      tracks: tracks.map((track: any) => ({
        location: 'local',
        mid: String(track.mid),
        trackName: String(track.trackName || track.kind),
      })),
    });
    const newRoom = {
      ...currentRoom,
      publisherSessionId: sessionId,
      publisherTracks: tracks.map((track: any) => ({ mid: String(track.mid), trackName: String(track.trackName || track.kind) })),
      subscribers: {},
      startedAt: new Date().toISOString(),
      endedAt: null,
      publisherUserId: user?.uid || String(user?.id || ''),
    };
    stream.arenaSfuRoom = newRoom;
    stream.status = 'ao_vivo';
    await saveStream(stream);
    return res.json({ success: true, sessionId, sessionDescription: result.sessionDescription, usage: usageSnapshot(usage.totalBytes, usage.month) });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível iniciar a transmissão.', error.code || 'ARENA_SFU_PUBLISH_FAILED');
  }
});

router.post('/:streamId/accept-terms', optionalAuth, async (req: Request, res: Response) => {
  try {
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão do Estúdio Arena não encontrada.', 'STREAM_NOT_FOUND');
    if (!(await authorizeStreamAccess(stream, req, res))) return;
    if (stream.status !== 'ao_vivo') return deny(res, 409, 'A transmissão ainda não está ao vivo.', 'STREAM_NOT_LIVE');
    if (req.body?.accepted !== true || String(req.body?.termsVersion || '') !== ARENA_LIVE_TERMS_VERSION) return deny(res, 400, 'Confirme a leitura das regras atuais para continuar.', 'LIVE_TERMS_NOT_ACCEPTED');
    const user = getUser(req) as any;
    const viewerName = String(user?.nome || user?.name || req.body?.userName || 'Visitante').trim().slice(0, 80) || 'Visitante';
    const acceptedAt = new Date().toISOString();
    const acceptanceId = crypto.randomBytes(24).toString('hex');
    const rawLog = { event:'arena_live_viewer_terms_accepted', acceptanceId, streamId:String(stream.id), streamTitle:String(stream.titulo || 'Transmissão da Arena'), viewerId:user?.uid ? String(user.uid) : null, viewerName, role:user?.tipo || 'visitante', accepted:true, termsVersion:ARENA_LIVE_TERMS_VERSION, termsText:ARENA_LIVE_TERMS_TEXT, acceptedAt, entryStatus:'accepted' };
    await db.insert(schema.auditLogs).values({ id:acceptanceId, userId:user?.uid ? String(user.uid) : null, acao:'ARENA_LIVE_VIEWER_TERMS_ACCEPTED', detalhe:viewerName + ' aceitou as regras de acesso da transmissão ' + String(stream.titulo || stream.id) + '.', rawLog, createdAt:new Date(acceptedAt) });
    return res.json({ success:true, acceptanceId, acceptedAt });
  } catch (error: any) { return deny(res, error.status || 500, error.message || 'Não foi possível registrar o aceite.', error.code || 'ARENA_LIVE_TERMS_ACCEPT_FAILED'); }
});

router.post('/:streamId/orientation', optionalAuth, async (req: Request, res: Response) => {
  try {
    if (!(await ensureRequiredAuth(req, res))) return;
    const user = getUser(req);
    if (!isStaff(user)) return deny(res, 403, 'Somente a equipe responsável pode alterar a orientação da transmissão.', 'STREAM_ORIENTATION_FORBIDDEN');
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão do Estúdio Arena não encontrada.', 'STREAM_NOT_FOUND');
    const room = await getRoom(stream);
    if (!isAdmin(user) && String(user?.uid || '') !== String(room.publisherUserId || '')) return deny(res, 403, 'Somente o administrador ou o responsável pela transmissão pode alterar a orientação.', 'STREAM_ORIENTATION_OWNER_REQUIRED');
    const orientation = String(req.body?.orientation || '');
    if (orientation !== 'portrait' && orientation !== 'landscape') return deny(res, 400, 'Orientação inválida.', 'STREAM_ORIENTATION_INVALID');
    room.videoOrientation = orientation; stream.arenaSfuRoom = room; await saveStream(stream);
    return res.json({ success:true, videoOrientation:orientation });
  } catch (error: any) { return deny(res, error.status || 500, error.message || 'Não foi possível atualizar a orientação.', error.code || 'STREAM_ORIENTATION_FAILED'); }
});

router.post('/:streamId/subscribe', optionalAuth, async (req: Request, res: Response) => {
  try {
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão do Estúdio Arena não encontrada.', 'STREAM_NOT_FOUND');
    if (!(await authorizeStreamAccess(stream, req, res))) return;
    const acceptanceId = String(req.body?.acceptanceId || '');
    if (!acceptanceId) return deny(res, 403, 'Antes de assistir, leia e aceite as regras de acesso.', 'LIVE_TERMS_ACCEPTANCE_REQUIRED');
    const acceptanceRows = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.id, acceptanceId)).limit(1);
    const acceptanceRow: any = acceptanceRows[0];
    const acceptanceLog: any = acceptanceRow?.rawLog || {};
    if (!acceptanceRow || !['ARENA_LIVE_VIEWER_TERMS_ACCEPTED', 'ARENA_LIVE_VIEWER_ENTERED'].includes(String(acceptanceRow.acao)) || acceptanceLog.accepted !== true || String(acceptanceLog.streamId || '') !== String(stream.id) || String(acceptanceLog.termsVersion || '') !== ARENA_LIVE_TERMS_VERSION) return deny(res, 403, 'O aceite não foi localizado ou não corresponde a esta transmissão.', 'LIVE_TERMS_ACCEPTANCE_INVALID');
    const authenticatedViewer = getUser(req) as any;
    if (acceptanceLog.viewerId && authenticatedViewer?.uid && String(acceptanceLog.viewerId) !== String(authenticatedViewer.uid)) return deny(res, 403, 'Este aceite pertence a outra conta.', 'LIVE_TERMS_ACCEPTANCE_USER_MISMATCH');
    const room = await getRoom(stream);
    if (stream.status !== 'ao_vivo' || !room.publisherSessionId) return deny(res, 409, 'A transmissão ainda não está ao vivo.', 'STREAM_NOT_LIVE');
    const now = Date.now();
    const activeSubscribers = Object.values(room.subscribers || {}).filter((item: any) => now - Number(item.lastSeenAt || 0) < 90_000) as any[];
    if (activeSubscribers.length >= VIEWER_LIMIT) return deny(res, 429, 'Esta transmissão atingiu o limite de 50 espectadores.', 'VIEWER_LIMIT_REACHED');
    const usage = await getUsage();
    if (usage.totalBytes >= MONTHLY_SAFETY_LIMIT_BYTES) return deny(res, 429, 'A franquia segura mensal do Estúdio Arena foi atingida. A transmissão foi bloqueada para proteger a conta.', 'ARENA_SFU_MONTHLY_LIMIT');

    const session = await sfuRequest('/sessions/new', 'POST');
    const sessionId = String(session.sessionId || '');
    if (!sessionId) throw new Error('O serviço não retornou uma sessão de espectador válida.');
    const requestedTracks = (room.publisherTracks || []).map((track: any) => ({
      location: 'remote',
      sessionId: room.publisherSessionId,
      trackName: String(track.trackName),
    }));
    if (!requestedTracks.length) return deny(res, 409, 'O professor ainda não publicou áudio ou vídeo.', 'NO_PUBLISHED_TRACKS');
    const result = await sfuRequest(`/sessions/${encodeURIComponent(sessionId)}/tracks/new`, 'POST', { tracks: requestedTracks });
    const viewerKey = crypto.randomBytes(18).toString('hex');
    const subscribers = { ...(room.subscribers || {}) };
    const viewerUser = getUser(req) as any;
    subscribers[sessionId] = { viewerKey, lastSeenAt: now, lastBytes: 0, userId: viewerUser?.uid || null, userName: String(viewerUser?.nome || viewerUser?.name || 'Espectador').trim().slice(0, 80), tracks: (result.tracks || []).filter((t: any) => !t.errorCode).map((t: any) => ({ mid: String(t.mid), trackName: String(t.trackName || '') })) };
    stream.arenaSfuRoom = { ...room, subscribers };
    await saveStream(stream);
    const enteredAt = new Date().toISOString();
    try {
      await db.update(schema.auditLogs).set({
        acao: 'ARENA_LIVE_VIEWER_ENTERED',
        detalhe: String(acceptanceLog.viewerName || 'Espectador') + ' aceitou as regras e entrou na transmissão ' + String(stream.titulo || stream.id) + '.',
        rawLog: { ...acceptanceLog, enteredAt, entryStatus: 'connected', viewerSessionId: sessionId },
      }).where(eq(schema.auditLogs.id, acceptanceId));
    } catch (auditError) { console.warn('[Arena Live Admission Audit] Falha ao atualizar o registro de entrada:', auditError); }
    return res.json({ success: true, sessionId, viewerKey, sessionDescription: result.sessionDescription, usage: usageSnapshot(usage.totalBytes, usage.month) });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível conectar à transmissão.', error.code || 'ARENA_SFU_SUBSCRIBE_FAILED');
  }
});

router.put('/:streamId/renegotiate', optionalAuth, async (req: Request, res: Response) => {
  try {
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão não encontrada.', 'STREAM_NOT_FOUND');
    if (!(await authorizeStreamAccess(stream, req, res))) return;
    const sessionId = String(req.body?.sessionId || '');
    const answer = req.body?.sessionDescription;
    if (!sessionId || answer?.type !== 'answer' || !answer?.sdp) return deny(res, 400, 'Resposta WebRTC inválida.', 'INVALID_RENEGOTIATION');
    const room = await getRoom(stream);
    if (!room.subscribers?.[sessionId]) return deny(res, 403, 'Esta sessão não pertence a um espectador autorizado desta sala.', 'VIEWER_SESSION_FORBIDDEN');
    await sfuRequest(`/sessions/${encodeURIComponent(sessionId)}/renegotiate`, 'PUT', { sessionDescription: answer });
    return res.json({ success: true });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível concluir a conexão da transmissão.', error.code || 'ARENA_SFU_RENEGOTIATE_FAILED');
  }
});

router.post('/:streamId/usage', optionalAuth, async (req: Request, res: Response) => {
  try {
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão não encontrada.', 'STREAM_NOT_FOUND');
    if (!(await authorizeStreamAccess(stream, req, res))) return;
    const sessionId = String(req.body?.sessionId || '');
    const viewerKey = String(req.body?.viewerKey || '');
    const cumulativeBytes = Math.max(0, Math.floor(Number(req.body?.cumulativeBytes) || 0));
    const room = await getRoom(stream);
    const subscriber = room.subscribers?.[sessionId];
    if (!subscriber || !viewerKey || subscriber.viewerKey !== viewerKey) return deny(res, 403, 'Sessão de espectador inválida.', 'VIEWER_SESSION_FORBIDDEN');
    const previous = Math.max(0, Number(subscriber.lastBytes) || 0);
    const rawDelta = Math.max(0, cumulativeBytes - previous);
    const delta = rawDelta;
    const chargedDelta = Math.ceil(delta * USAGE_OVERHEAD_FACTOR);
    subscriber.lastBytes = Math.max(previous, cumulativeBytes);
    subscriber.lastSeenAt = Date.now();
    room.subscribers[sessionId] = subscriber;
    stream.arenaSfuRoom = room;
    await saveStream(stream);
    const usage = await addUsageBytes(monthKey(), chargedDelta);
    const snapshot = usageSnapshot(usage.totalBytes, usage.month);
    if (!snapshot.canStart && room.publisherSessionId) {
      try {
        await sfuRequest(`/sessions/${encodeURIComponent(room.publisherSessionId)}/tracks/close`, 'PUT', {
          force: true,
          tracks: (room.publisherTracks || []).map((track: any) => ({ mid: String(track.mid) })),
        });
      } catch {}
      stream.status = 'encerrada';
      room.endedAt = new Date().toISOString();
      room.publisherSessionId = null;
      room.publisherTracks = [];
      stream.arenaSfuRoom = room;
      await saveStream(stream);
    }
    return res.json({ success: true, usage: snapshot, shouldEndStream: !snapshot.canStart });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível registrar o consumo da transmissão.', error.code || 'ARENA_SFU_USAGE_FAILED');
  }
});

router.post('/:streamId/leave', optionalAuth, async (req: Request, res: Response) => {
  try {
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão não encontrada.', 'STREAM_NOT_FOUND');
    const sessionId = String(req.body?.sessionId || '');
    const room = await getRoom(stream);
    const subscriber = room.subscribers?.[sessionId];
    if (subscriber) {
      if (req.body?.viewerKey && subscriber.viewerKey !== String(req.body.viewerKey)) return deny(res, 403, 'Sessão de espectador inválida.', 'VIEWER_SESSION_FORBIDDEN');
      try {
        await sfuRequest(`/sessions/${encodeURIComponent(sessionId)}/tracks/close`, 'PUT', { force: true, tracks: (subscriber.tracks || []).map((track: any) => ({ mid: String(track.mid) })) });
      } catch {}
      const subscribers = { ...(room.subscribers || {}) };
      delete subscribers[sessionId];
      stream.arenaSfuRoom = { ...room, subscribers };
      await saveStream(stream);
    }
    return res.json({ success: true });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível desconectar o espectador.', error.code || 'ARENA_SFU_LEAVE_FAILED');
  }
});

router.post('/:streamId/end', async (req: Request, res: Response) => {
  try {
    if (!(await ensureRequiredAuth(req, res))) return;
    if (!isStaff(getUser(req))) return deny(res, 403, 'Somente a equipe pode encerrar a transmissão.', 'END_STREAM_FORBIDDEN');
    const stream = await getStream(req.params.streamId);
    if (!stream || stream.tipoProvedor !== 'estudio_arena') return deny(res, 404, 'Transmissão não encontrada.', 'STREAM_NOT_FOUND');
    const room = await getRoom(stream);
    const user = getUser(req);
    if (!isAdmin(user) && String(user?.uid || '') !== String(room.publisherUserId || '')) {
      return deny(res, 403, 'Somente o responsável pela transmissão ou o administrador pode encerrá-la.', 'END_STREAM_OWNER_REQUIRED');
    }
    if (room.publisherSessionId && Array.isArray(room.publisherTracks) && room.publisherTracks.length) {
      try {
        await sfuRequest(`/sessions/${encodeURIComponent(room.publisherSessionId)}/tracks/close`, 'PUT', {
          force: true,
          tracks: room.publisherTracks.map((track: any) => ({ mid: String(track.mid) })),
        });
      } catch {}
    }
    room.endedAt = new Date().toISOString();
    room.publisherSessionId = null;
    room.publisherTracks = [];
    stream.arenaSfuRoom = room;
    stream.status = 'encerrada';
    await saveStream(stream);
    return res.json({ success: true });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível encerrar a transmissão.', error.code || 'ARENA_SFU_END_FAILED');
  }
});

router.get('/usage/month', async (req: Request, res: Response) => {
  try {
    if (!(await ensureRequiredAuth(req, res))) return;
    if (!isAdmin(getUser(req))) return deny(res, 403, 'Apenas o administrador pode consultar a franquia mensal.', 'USAGE_ADMIN_REQUIRED');
    const usage = await getUsage();
    return res.json({ success: true, usage: usageSnapshot(usage.totalBytes, usage.month) });
  } catch (error: any) {
    return deny(res, error.status || 500, error.message || 'Não foi possível consultar a franquia mensal.', error.code || 'ARENA_SFU_USAGE_QUERY_FAILED');
  }
});

export default router;
