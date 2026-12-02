// [ACBJJ Oficial] Proteções de Estado Global e Bloqueio de Gravação Direta de Aceites
import type { Request, Response } from 'express';
import crypto from 'crypto';
import { pool, isDatabaseUrlConfigured, checkSchemaExists } from './db.js';
import { fetchStateFromCloudSQL, defaultState } from './cloudsql-state.js';
import { migrateDataToCloudSQL } from './migration.js';
import { resolveRequestAuth } from './campeonato-admin-service.js';
import {
  filterChampionshipsForOrganizer,
  filterInscricoesForOrganizer,
} from './campeonato-isolation-shield.js';
import { resolveExamCaller, sanitizeExamsForCaller } from './exam-schedule-service.js';

/**
 * Handler consolidado para /api/health e /api/cloudsql/health
 */
export async function handleHealthRoute(req: Request, res: Response) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const environment = process.env.VERCEL_ENV || process.env.NODE_ENV || 'production';

  if (!isDatabaseUrlConfigured) {
    return res.status(503).json({
      ok: false,
      code: 'MISSING_DATABASE_URL',
      environment,
      databaseConfigured: false,
      databaseReachable: false,
      schemaAvailable: false,
      stateApi: false,
    });
  }

  try {
    const healthCheckPromise = (async () => {
      const client = await pool.connect();
      try {
        await client.query('SELECT 1;');
        const schemaAvailable = await checkSchemaExists(client);
        return {
          ok: true,
          environment,
          databaseConfigured: true,
          databaseReachable: true,
          schemaAvailable,
          stateApi: true,
        };
      } finally {
        client.release();
      }
    })();

    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        const err: any = new Error('Database connection check timed out (4s).');
        err.code = 'CONNECTION_TIMEOUT';
        reject(err);
      }, 4000);
    });

    const result: any = await Promise.race([healthCheckPromise, timeoutPromise]);
    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(503).json({
      ok: false,
      code: err?.code || 'CONNECTION_FAILED',
      environment,
      databaseConfigured: true,
      databaseReachable: false,
      schemaAvailable: false,
      stateApi: false,
    });
  }
}

/**
 * Handler consolidado para /api/data e /api/cloudsql/data
 */
export async function handleDataRoute(req: Request, res: Response) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, If-None-Match, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!isDatabaseUrlConfigured) {
    return res.status(503).json({
      success: false,
      code: 'MISSING_DATABASE_URL',
      error: 'Banco de dados não configurado. Defina NEON_DATABASE_URL ou DATABASE_URL no ambiente.',
    });
  }

  try {
    // Timeout guard: 8.5s max (Vercel serverless default timeout is 10s)
    const statePromise = fetchStateFromCloudSQL();
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        const timeoutErr: any = new Error('Tempo limite de conexão ao banco de dados excedido.');
        timeoutErr.code = 'DATABASE_TIMEOUT';
        reject(timeoutErr);
      }, 8500);
    });

    const state: any = await Promise.race([statePromise, timeoutPromise]);

    if (state && Array.isArray(state.usuarios)) {
      state.usuarios = state.usuarios.map((u: any) => {
        if (!u || typeof u !== 'object') return u;
        const { password, senha, secret, token, ...safeUser } = u;
        return safeUser;
      });
    }
 
    // [ACBJJ Oficial] Proteção de Isolamento em /api/data para Campeonatos e Inscrições
    // FAIL-CLOSED: Organizador Terceiro recebe estritamente seus campeonatos e inscrições autorizadas.
    const auth = await resolveRequestAuth(req);

    if (auth.isGeneralAdmin) {
      // Administrador Geral (Yuri Cruz / admin): Mantém visão global autorizada
    } else if (auth.isThirdPartyAdmin && auth.campeonatoAdminId) {
      // Organizador Terceiro Aprovado: Retorna SOMENTE campeonatos e inscrições autorizadas do seu escopo
      const allChamps = Array.isArray(state.confrontoCampeonatos) ? state.confrontoCampeonatos : [];
      const ownedChamps = filterChampionshipsForOrganizer(allChamps, auth.campeonatoAdminId);
      
      const allInscs = Array.isArray(state.confrontoInscricoes) ? state.confrontoInscricoes : [];
      const ownedInscs = filterInscricoesForOrganizer(allInscs, ownedChamps);

      state.confrontoCampeonatos = ownedChamps;
      state.confrontoInscricoes = ownedInscs;
    } else {
      // Requisição sem autenticação ou com credencial de organizador inválida/em análise
      const rawAuthHeader = String(req.headers.authorization || (req.headers as any).Authorization || '');
      const hasCampAdminAttempt = rawAuthHeader.includes('campadmin') || req.query?.scope === 'admin';

      if (hasCampAdminAttempt) {
        // FAIL-CLOSED: Tentativa de escopo organizador com credencial não validada/pendente
        state.confrontoCampeonatos = [];
        state.confrontoInscricoes = [];
      } else {
        // Público (Visitante/Competidor):
        // Preserva a visualização dos campeonatos vigentes para inscrições públicas e chaves públicas,
        // mas sanitiza dados administrativos e dados sensíveis de inscrições
        if (Array.isArray(state.confrontoCampeonatos)) {
          state.confrontoCampeonatos = state.confrontoCampeonatos.map((c: any) => {
            if (!c || typeof c !== 'object') return c;
            const { campeonatoAdminId, ...publicChamp } = c;
            return publicChamp;
          });
        }
        if (Array.isArray(state.confrontoInscricoes)) {
          state.confrontoInscricoes = state.confrontoInscricoes.map((ins: any) => {
            if (!ins || typeof ins !== 'object') return ins;
            const { cpf, telefone, ...safeIns } = ins;
            return safeIns;
          });
        }
      }
    }

    // [ACBJJ Oficial] Proteção de Provas Programadas em /api/data
    // Antes do horário de liberação, questões e gabaritos são ocultados para alunos/visitantes/instrutores
    const examCaller = await resolveExamCaller(req);
    if (state && Array.isArray(state.provasEnviadas)) {
      state.provasEnviadas = sanitizeExamsForCaller(state.provasEnviadas, examCaller);
    }

    const bodyStr = JSON.stringify(state);
    const callerKey = `${examCaller.isStrictAdmin ? 'adm' : examCaller.isProfessorOrAdmin ? 'prof' : examCaller.tipo || 'pub'}:${examCaller.userId || 'anon'}`;
    const etag = `"${crypto.createHash('md5').update(`${callerKey}:${bodyStr}`).digest('hex')}"`;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.setHeader('Vary', 'Authorization');
    res.setHeader('ETag', etag);

    const clientEtag = req.headers['if-none-match'];
    if (clientEtag) {
      const cleanClient = String(clientEtag).trim().replace(/^W\//, '');
      const cleanServer = etag.replace(/^W\//, '');
      if (cleanClient === cleanServer || cleanClient === '*') {
        return res.status(304).end();
      }
    }

    return res.status(200).send(bodyStr);
  } catch (err: any) {
    const isTimeout = err?.code === 'DATABASE_TIMEOUT';
    const errCode = isTimeout ? 'DATABASE_TIMEOUT' : (err?.code || 'DATABASE_UNAVAILABLE');
    console.error(`[API data] Database error (${errCode}):`, err?.message || err);

    return res.status(503).json({
      success: false,
      code: errCode,
      error: isTimeout
        ? 'Tempo limite de conexão ao banco de dados excedido.'
        : 'Banco de dados temporariamente indisponível.',
    });
  }
}

/**
 * Handler consolidado para /api/reset e /api/cloudsql/reset
 */
export async function handleResetRoute(req: Request, res: Response) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const result = await migrateDataToCloudSQL(defaultState);
    if (!result.success) {
      return res.status(503).json({ success: false, error: result.error || 'Erro ao redefinir estado no Cloud SQL' });
    }
    return res.status(200).json({ success: true, dbState: defaultState });
  } catch (e: any) {
    return res.status(503).json({ success: false, error: e?.message || String(e) });
  }
}

/**
 * Handler consolidado para /api/update-state e /api/cloudsql/update-state
 */
const PROTECTED_KEYS = new Set([
  'usuarios',
  'alunos',
  'professores',
  'noticias',
  'notificacoes',
  'videos',
  'liveStreams',
  'mensalidades',
  'auditLogs',
  'contratosOficiais',
  'contratoAceites',
  'provasEnviadas',
]);

const CRITICAL_COLLECTIONS = new Set([
  'usuarios',
  'alunos',
  'professores',
  'turmas',
  'trainingSchedules',
  'justificativasFaltas',
]);

export async function handleUpdateStateRoute(req: Request, res: Response) {
  try {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
    );
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    if (req.method === 'OPTIONS') {
      return res.status(200).end();
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (e) {
        // ignore parse error
      }
    }

    const { key, data } = body || {};

    if (!key || data === undefined) {
      return res.status(400).json({ error: 'Key and data are required' });
    }

    // Rejeição explícita de contratoAceites: aceites são server-owned e devem usar /api/cloudsql/contracts/accept
    if (key === 'contratoAceites' || key === 'contrato_aceites') {
      return res.status(403).json({
        success: false,
        error: 'Gravação genérica de contratoAceites rejeitada. Aceites oficiais devem ser registrados exclusivamente via /api/cloudsql/contracts/accept.',
        code: 'CANONICAL_ACCEPTANCE_REQUIRED',
      });
    }

    // Rejeição de gravação genérica de campeonatos: operações devem passar pelo endpoint canônico /api/cloudsql/campeonatos/save
    if (key === 'confrontoCampeonatos' || key === 'campeonatos') {
      return res.status(403).json({
        success: false,
        error: 'Sincronização genérica de campeonatos rejeitada. A criação, edição e exclusão de campeonatos devem utilizar exclusivamente o endpoint canônico protegido /api/cloudsql/campeonatos/save.',
        code: 'CANONICAL_CHAMPIONSHIP_ENDPOINT_REQUIRED',
      });
    }

    // Rejeição de gravação genérica de provas teóricas: operações devem usar /api/cloudsql/exams/*
    if (key === 'provasEnviadas' || key === 'arena_provas' || key === 'provas') {
      return res.status(403).json({
        success: false,
        error: 'Sincronização genérica de provas rejeitada. Utilize exclusivamente os endpoints oficiais /api/cloudsql/exams/*.',
        code: 'CANONICAL_EXAM_ENDPOINT_REQUIRED',
      });
    }

    // Safeguard against wiping critical collections with empty arrays
    if (CRITICAL_COLLECTIONS.has(String(key)) && Array.isArray(data) && data.length === 0) {
      console.warn(`[update-state] Refusing to wipe critical collection '${key}' with empty array`);
      return res.status(400).json({
        success: false,
        error: `Operação rejeitada: não é permitido zerar a coleção crítica '${key}' via sincronização genérica.`,
        code: 'PROTECTED_COLLECTION_WIPE_PREVENTED',
      });
    }

    // Protection check for protected/sensitive keys
    if (PROTECTED_KEYS.has(String(key))) {
      const authHeader = (req.headers.authorization || req.headers.Authorization) as string | undefined;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          error: 'Unauthorized: Missing or invalid token for protected state key',
          code: 'UNAUTHORIZED',
        });
      }
    }

    const result = await migrateDataToCloudSQL({ [key]: data });
    if (!result.success) {
      return res.status(503).json({ success: false, error: result.error || 'Erro ao persistir no Cloud SQL' });
    }
    return res.status(200).json({ success: true, key, cloudSynced: true });
  } catch (e: any) {
    console.error('Error in update-state handler:', e);
    return res.status(503).json({ success: false, error: 'Erro ao persistir no Cloud SQL', details: String(e?.message || e) });
  }
}
