import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createHash } from 'crypto';
import { createServer as createViteServer } from 'vite';
import dbRouter, { handleAvatarRequest } from './src/server/db-routes';
import { migrateDataToCloudSQL } from './src/server/migration';
import { db, ensureSchema, isDatabaseUrlConfigured, checkSchemaExists, pool, isD1Driver } from './src/db/index';
import * as schema from './src/db/schema';
import { eq } from 'drizzle-orm';
import championshipOgHandler from './api/championship-og/[id].js';
import campeonatoAssetsHandler from './api/campeonato-assets/[id].js';
import {
  findChampionshipByUrlKey,
  resolveChampionshipBanner,
  renderChampionshipOgHtml,
  buildChampionshipOgData,
} from './api/_lib/championship-slug.js';
import { resolveExamCaller, sanitizeExamsForCaller } from './api/_lib/exam-schedule-service.js';

let viteInstance: any = null;

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));

// Serve PWA assets with correct headers
app.get('/.well-known/assetlinks.json', (req, res) => {
  let filePath = path.join(process.cwd(), 'public', '.well-known', 'assetlinks.json');
  if (!fs.existsSync(filePath)) {
    filePath = path.join(process.cwd(), 'dist', '.well-known', 'assetlinks.json');
  }
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(filePath);
  }
  res.status(404).json({ error: 'assetlinks.json not found' });
});

app.get('/sw.js', (req, res, next) => {
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Content-Type', 'application/javascript; charset=UTF-8');
  next();
});

app.get(['/manifest.json', '/site.webmanifest'], (req, res, next) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=UTF-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  next();
});

// Serve APK download directly from 'ACBJJ.apk'
app.get(['/ACBJJ.apk', '/Arena%20ACBJJ.apk', '/Arena ACBJJ.apk', '/download/apk'], (req, res) => {
  let apkPath = path.join(process.cwd(), 'ACBJJ.apk');
  if (!fs.existsSync(apkPath)) {
    apkPath = path.join(process.cwd(), 'public', 'ACBJJ.apk');
  }
  if (fs.existsSync(apkPath)) {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="ACBJJ.apk"');
    return res.sendFile(apkPath);
  }
  res.status(404).send('Arquivo APK não encontrado na raiz do projeto.');
});

app.use('/api', (req, res, next) => {
  if (!req.path.includes('/avatar') && !req.path.includes('/documents/file')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
  }
  next();
});

// Health check endpoints for proxy and container orchestrators
app.get(['/api/health', '/healthz'], async (req, res) => {
  const environment = process.env.VERCEL_ENV || process.env.NODE_ENV || 'development';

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
});

// Dedicated Avatar serving (bypasses router middleware to ensure fast response)
app.get([
  '/api/avatar/user/:uid',
  '/api/avatar/user/:id',
  '/api/avatar/student/:id',
  '/api/avatar/:id',
  '/api/avatar/:id/photo',
  '/api/cloudsql/avatar/user/:uid',
  '/api/cloudsql/avatar/user/:id',
  '/api/cloudsql/avatar/student/:id',
  '/api/cloudsql/avatar/:id',
  '/api/cloudsql/avatar/:id/photo',
  '/avatar/user/:uid',
  '/avatar/user/:id',
  '/avatar/student/:id',
  '/avatar/:id',
  '/avatar/:id/photo',
], handleAvatarRequest);

import contractLogoHandler from './api/contract-logo.js';

app.all(['/api/contract-logo', '/api/contract-logo/image', '/contract-logo', '/contract-logo/image'], (req: any, res: any) => {
  return contractLogoHandler(req, res);
});

app.use('/api/cloudsql', dbRouter);
app.use('/api/documents', dbRouter);
app.use('/api', dbRouter);

import aiChatHandler from './api/ai-chat.js';
import { fetchStateFromCloudSQL, defaultState } from './src/server/cloudsql-state';
import crypto from 'crypto';

// Trigger initial Cloud SQL data check/seeding ONLY if database is completely empty
(async () => {
  try {
    await ensureSchema();

    // Run turmas dedup check on startup to ensure no corrupted/duplicate classes linger
    try {
      const { runTurmasDedupScan } = await import('./api/_lib/turmas-dedup-service.js');
      const scanRes = await runTurmasDedupScan('DRY_RUN');
      if (scanRes.totalGruposDuplicados > 0) {
        console.log(`[Startup] Detected ${scanRes.totalGruposDuplicados} duplicate turmas groups. Executing automatic dedup...`);
        const execRes = await runTurmasDedupScan('EXECUTE');
        console.log(`[Startup] Auto-dedup completed: ${execRes.alteracoesExecutadas?.turmasRemovidas || 0} duplicate turmas removed.`);
      }
    } catch (dedupErr) {
      console.warn('[Startup] Turmas dedup check notice:', dedupErr);
    }

    // Neon retains its existing startup reconciliation. D1 starts with a deliberately
    // clean academic cycle, so do not recreate historical absence penalties at boot.
    if (!isD1Driver()) {
      try {
        const { syncUnpenalizedAbsencesToLedger } = await import('./api/_lib/gamification-ledger-service.js');
        const syncRes = await syncUnpenalizedAbsencesToLedger({
          authorId: 'startup_sync',
          authorNome: 'Sistema (Inicialização do Servidor)',
        });
        if (syncRes.penalidadesInseridas > 0) {
          console.log(`[Startup] Sincronização de faltas: ${syncRes.penalidadesInseridas} penalidades de -100 XP aplicadas no ledger.`);
        }
      } catch (syncErr) {
        console.warn('[Startup] Gamification absences sync check notice:', syncErr);
      }
    } else {
      console.log('[D1 startup] Sincronização histórica automática de faltas desativada para manter o ciclo limpo.');
    }

    const existingUsers = await db.select().from(schema.users);
    const existingConfigs = await db.select().from(schema.systemConfigs);
    if (existingUsers.length === 0 && existingConfigs.length === 0 && isD1Driver()) {
      console.warn('[D1 startup] Banco de destino está vazio. Seed automático bloqueado até validar a importação de dados.');
    } else if (existingUsers.length === 0 && existingConfigs.length === 0) {
      console.log('Cloud SQL is empty. Seeding initial data...');
      await migrateDataToCloudSQL(defaultState);
      console.log('Cloud SQL initial seeding complete!');
    } else {
      console.log(`Cloud SQL contains existing records (${existingUsers.length} users, ${existingConfigs.length} configs). Preserving database!`);
    }
  } catch (err: any) {
    console.warn('Initial Cloud SQL check notice:', err?.message || String(err));
  }
})();

app.get('/api/data', async (req, res) => {
  if (!isDatabaseUrlConfigured) {
    return res.status(503).json({
      success: false,
      code: 'MISSING_DATABASE_URL',
      error: isD1Driver() ? 'Cloudflare D1 não configurado. Defina ACBJJ_D1_API_URL e ACBJJ_D1_API_TOKEN no ambiente privado do servidor.' : 'Banco de dados não configurado. Defina NEON_DATABASE_URL ou DATABASE_URL no ambiente.',
    });
  }

  try {
    const statePromise = fetchStateFromCloudSQL();
    // Cloudflare D1 has a higher cold-start/read fan-out than the Neon pool.
    // Give D1 reads more room while keeping the existing Neon timeout unchanged.
    const dataTimeoutMs = isD1Driver() ? 15000 : 8500;
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        const timeoutErr: any = new Error('Tempo limite de conexão ao banco de dados excedido.');
        timeoutErr.code = 'DATABASE_TIMEOUT';
        reject(timeoutErr);
      }, dataTimeoutMs);
    });

    const state: any = await Promise.race([statePromise, timeoutPromise]);

    if (state && Array.isArray(state.usuarios)) {
      state.usuarios = state.usuarios.map((u: any) => {
        if (!u || typeof u !== 'object') return u;
        const { password, senha, secret, token, ...safeUser } = u;
        return safeUser;
      });
    }

    const examCaller = await resolveExamCaller(req);
    if (state && Array.isArray(state.provasEnviadas)) {
      state.provasEnviadas = sanitizeExamsForCaller(state.provasEnviadas, examCaller);
    }

    const bodyStr = JSON.stringify(state);
    const etag = `"${crypto.createHash('md5').update(`${examCaller.isProfessorOrAdmin ? 'prof' : 'pub'}:${bodyStr}`).digest('hex')}"`;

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

    res.send(bodyStr);
  } catch (err: any) {
    const isTimeout = err?.code === 'DATABASE_TIMEOUT';
    const errCode = isTimeout ? 'DATABASE_TIMEOUT' : (err?.code || 'DATABASE_UNAVAILABLE');
    console.error(`[Express /api/data] Database error (${errCode}):`, err?.message || err);

    return res.status(503).json({
      success: false,
      code: errCode,
      error: isTimeout
        ? 'Tempo limite de conexão ao banco de dados excedido.'
        : 'Banco de dados temporariamente indisponível.',
    });
  }
});

app.post('/api/update-state', async (req, res) => {
  const { key, data } = req.body || {};
  if (!key || data === undefined) {
    return res.status(400).json({ error: 'Key and data are required' });
  }

  if (key === 'provasEnviadas' || key === 'arena_provas' || key === 'provas') {
    return res.status(403).json({
      success: false,
      error: 'Sincronização genérica de provas rejeitada. Utilize exclusivamente os endpoints oficiais /api/cloudsql/exams/*.',
      code: 'CANONICAL_EXAM_ENDPOINT_REQUIRED',
    });
  }

  // Safeguard against wiping critical collections with empty arrays
  const CRITICAL_COLLECTIONS = new Set([
    'usuarios',
    'alunos',
    'professores',
    'turmas',
    'trainingSchedules',
    'justificativasFaltas',
  ]);
  if (CRITICAL_COLLECTIONS.has(String(key)) && Array.isArray(data) && data.length === 0) {
    console.warn(`[update-state] Refusing to wipe critical collection '${key}' with empty array`);
    return res.status(400).json({
      success: false,
      error: `Operação rejeitada: não é permitido zerar a coleção crítica '${key}' via sincronização genérica.`,
      code: 'PROTECTED_COLLECTION_WIPE_PREVENTED',
    });
  }

  try {
    const result = await migrateDataToCloudSQL({ [key]: data });
    if (!result.success) {
      return res.status(503).json({ success: false, error: result.error || 'Erro ao persistir no Cloud SQL' });
    }
    return res.json({ success: true, key, cloudSynced: true });
  } catch (err) {
    console.error('Failed to update Cloud SQL for key', key, err);
    return res.status(503).json({ success: false, error: String(err) });
  }
});

app.post('/api/reset', async (req, res) => {
  try {
    const result = await migrateDataToCloudSQL(defaultState);
    if (!result.success) {
      return res.status(503).json({ success: false, error: result.error || 'Erro ao redefinir estado no Cloud SQL' });
    }
    res.json({ success: true, dbState: defaultState });
  } catch (err) {
    res.status(503).json({ success: false, error: String(err) });
  }
});

app.post('/api/ai-chat', async (req, res) => {
  try {
    await aiChatHandler(req as any, res as any);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// Catch-all 404 for unhandled /api routes to prevent falling through to Vite SPA index.html
app.use('/api/*', (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(404).json({
    success: false,
    error: `API route not found: ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
});

// Ensure all API errors return JSON rather than Express default HTML error page
app.use('/api', (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[API Global Error]:', err?.message || String(err));
  if (!res.headersSent) {
    res.status(503).json({
      success: false,
      error: err?.message || 'Internal API Error',
    });
  }
});

// Rota pública para links compartilhados de campeonatos com suporte a OpenGraph para WhatsApp e redes sociais
// Rota pública para servir bytes reais do banner do campeonato (decodifica Base64)
// Rotas dedicadas para Open Graph e assets de campeonato
app.all(['/api/championship-og/:id', '/championship-og/:id'], (req: any, res: any) => {
  req.query = { ...req.query, id: req.params.id };
  return championshipOgHandler(req, res);
});

app.all([
  '/campeonato-assets/:id',
  '/api/campeonato-assets/:id',
  '/api/public/campeonato/:id/banner',
  '/api/campeonato/:id/banner',
  '/api/cloudsql/campeonato/:id/banner',
  '/api/cloudsql/public/campeonato/:id/banner'
], (req: any, res: any) => {
  req.query = { ...req.query, id: req.params.id };
  return campeonatoAssetsHandler(req, res);
});

app.get(['/campeonato/:id', '/evento/:id'], async (req, res, next) => {
  const champId = req.params.id;
  try {
    const userAgent = req.headers['user-agent'] || '';
    const isBot = /bot|facebookexternalhit|WhatsApp|Twitterbot|Pinterest|Googlebot|TelegramBot|Discordbot|Slackbot|LinkedInBot|Applebot|Facebot/i.test(
      userAgent
    );

    let records: any[] = [];
    if (isDatabaseUrlConfigured) {
      records = await db.select().from(schema.campeonatos);
    }
    const c = findChampionshipByUrlKey(champId, records);

    if (c) {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
      const proto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');
      const baseUrl = `${proto}://${host}`;
      const accountKey = c.campeonatoAdminId || 'admin_geral';
      let shareConfig: any = undefined;
      try {
        const cfgRows = await db
          .select()
          .from(schema.systemConfigs)
          .where(eq(schema.systemConfigs.key, `share_config_${accountKey}`))
          .limit(1);
        if (cfgRows.length > 0 && cfgRows[0].value) shareConfig = cfgRows[0].value;
      } catch {}

      const ogData = buildChampionshipOgData({
        champ: c,
        allChamps: records,
        baseUrl,
        shareConfig,
      });

      // Se for crawler/bot de rede social (WhatsApp, Facebook, etc.), devolve HTML Open Graph imediato
      if (isBot) {
        const html = renderChampionshipOgHtml({
          champ: c,
          allChamps: records,
          baseUrl,
          shareConfig,
        });

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');

        if (req.method === 'HEAD') {
          return res.status(200).end();
        }

        return res.send(html);
      }

      // Para usuários comuns em navegadores normais:
      // Injeta os metadados OG diretamente no HTML inicial da SPA (estilo AliExpress)
      // garantindo que document.querySelectorAll('meta[property^=\"og:\"]') funcione instantaneamente
      let templateHtml = '';
      if (process.env.NODE_ENV !== 'production') {
        const indexHtmlPath = path.join(process.cwd(), 'index.html');
        if (fs.existsSync(indexHtmlPath)) {
          templateHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
          if (viteInstance) {
            templateHtml = await viteInstance.transformIndexHtml(req.originalUrl, templateHtml);
          }
        }
      } else {
        const distHtmlPath = path.join(process.cwd(), 'dist', 'index.html');
        if (fs.existsSync(distHtmlPath)) {
          templateHtml = fs.readFileSync(distHtmlPath, 'utf-8');
        }
      }

      if (templateHtml) {
        let injectedHtml = templateHtml;
        injectedHtml = injectedHtml.replace(/<title>[\s\S]*?<\/title>/i, `<title>${ogData.safeTitle}</title>`);
        injectedHtml = injectedHtml.replace('</head>', `  ${ogData.metaTagsHtml}\n</head>`);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');
        return res.send(injectedHtml);
      }
    }

    return next();
  } catch (err) {
    return next();
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    viteInstance = vite;
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, { dotfiles: 'allow' }));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
