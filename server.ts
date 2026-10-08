import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createHash } from 'crypto';
import { createServer as createViteServer } from 'vite';
import dbRouter, { handleAvatarRequest } from './src/server/db-routes';
import { migrateDataToCloudSQL } from './src/server/migration';
import { db, ensureSchema, isDatabaseUrlConfigured, checkSchemaExists, pool } from './src/db/index';
import * as schema from './src/db/schema';
import { eq } from 'drizzle-orm';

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

    // Run unpenalized absences ledger sync on startup to guarantee full coverage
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

    const existingUsers = await db.select().from(schema.users);
    const existingConfigs = await db.select().from(schema.systemConfigs);
    if (existingUsers.length === 0 && existingConfigs.length === 0) {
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
      error: 'Banco de dados não configurado. Defina NEON_DATABASE_URL ou DATABASE_URL no ambiente.',
    });
  }

  try {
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

    const bodyStr = JSON.stringify(state);
    const etag = `"${crypto.createHash('md5').update(bodyStr).digest('hex')}"`;

    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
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
app.get(['/api/public/campeonato/:id/banner', '/api/campeonato/:id/banner', '/api/cloudsql/campeonato/:id/banner', '/api/cloudsql/public/campeonato/:id/banner'], async (req, res) => {
  try {
    const champId = String(req.params.id || '').trim();
    if (!champId) {
      return res.status(400).send('ID do campeonato não fornecido');
    }

    if (!isDatabaseUrlConfigured) {
      return res.status(503).send('Database not configured');
    }

    const records = await db
      .select()
      .from(schema.campeonatos)
      .where(eq(schema.campeonatos.id, champId))
      .limit(1);

    if (records.length === 0) {
      return res.status(404).send('Campeonato não encontrado');
    }

    const c = records[0];
    const raw = (c.rawCampeonato as any) || {};
    const rawBanner = c.bannerUrl || raw.banner || raw.bannerUrl || raw.imagem;

    if (!rawBanner || typeof rawBanner !== 'string' || !rawBanner.trim()) {
      return res.status(404).send('Banner não cadastrado para este campeonato');
    }

    const trimmed = rawBanner.trim();

    // 1. Caso Base64 data URL: data:image/jpeg;base64,...
    if (trimmed.startsWith('data:')) {
      const match = trimmed.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        const mimeType = match[1] || 'image/jpeg';
        const base64Data = match[2];
        const buffer = Buffer.from(base64Data, 'base64');
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Length', buffer.length);
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
        return res.end(buffer);
      }
    }

    // 2. Caso seja URL externa HTTP / HTTPS
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.redirect(302, trimmed);
    }

    // 3. Caso seja caminho relativo local público
    if (trimmed.startsWith('/')) {
      const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'arena.acbjj.com.br';
      const proto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.redirect(302, `${proto}://${host}${trimmed}`);
    }

    return res.status(404).send('Formato de banner inválido');
  } catch (err: any) {
    console.error('[Public Banner Route Error]:', err);
    return res.status(500).send('Erro ao processar banner');
  }
});

app.get(['/campeonato/:id', '/evento/:id'], async (req, res, next) => {
  const champId = req.params.id;
  try {
    const userAgent = req.headers['user-agent'] || '';
    const isBot = /bot|facebookexternalhit|WhatsApp|Twitterbot|Pinterest|Googlebot|TelegramBot|Discordbot|Slackbot|LinkedInBot|Applebot|Facebot/i.test(
      userAgent
    );

    // Para usuários comuns no dev, delega ao middleware SPA do Vite
    if (!isBot && process.env.NODE_ENV !== 'production') {
      return next();
    }

    // Para bots de redes sociais (WhatsApp/Facebook/Twitter/etc.) e no servidor de produção,
    // enriquece o HTML com OpenGraph tags reais e dados do campeonato
    let champTitle = 'Campeonato ACBJJ Pro - Inscrições Abertas';
    let champDesc = 'Acesse a arena oficial ACBJJ Pro, consulte detalhes e garanta sua vaga online.';
    let champImage: string | null = null;
    let bannerVersionSource = '';

    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'arena.acbjj.com.br';
    const proto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');
    const baseUrl = `${proto}://${host}`;
    const canonicalUrl = `${baseUrl}/campeonato/${encodeURIComponent(champId)}`;

    if (isDatabaseUrlConfigured) {
      try {
        const records = await db
          .select()
          .from(schema.campeonatos)
          .where(eq(schema.campeonatos.id, champId))
          .limit(1);

        if (records.length > 0) {
          const c: any = records[0];
          const raw = c.rawCampeonato || {};
          const accountKey = c.campeonatoAdminId || 'admin_geral';

          // Consultar configuração personalizada do organizador na conta
          let includeBanner = true;
          let includeSub = true;
          let includeDt = true;
          let includeLoc = true;
          try {
            const cfgRows = await db
              .select()
              .from(schema.systemConfigs)
              .where(eq(schema.systemConfigs.key, `share_config_${accountKey}`))
              .limit(1);
            if (cfgRows.length > 0 && cfgRows[0].value) {
              const cfg: any = cfgRows[0].value;
              if (cfg.includeBannerPreview === false) includeBanner = false;
              if (cfg.includeSubtitle === false) includeSub = false;
              if (cfg.includeDateTime === false) includeDt = false;
              if (cfg.includeLocation === false) includeLoc = false;
            }
          } catch {}

          const titleName = c.nome || raw.title || 'Campeonato ACBJJ';
          champTitle = `${titleName} | ACBJJ Pro`;

          const descParts: string[] = [];
          if (includeSub && (raw.subtitle || c.subtitulo)) {
            descParts.push(raw.subtitle || c.subtitulo);
          }
          if (includeDt && (c.data || raw.date)) {
            descParts.push(`📅 ${c.data || raw.date}${raw.horario ? ` às ${raw.horario}` : ''}`);
          }
          if (includeLoc && (c.local || raw.location || raw.city)) {
            descParts.push(`📍 ${[c.local || raw.location, raw.city].filter(Boolean).join(' - ')}`);
          }
          descParts.push('Garanta sua vaga na arena oficial ACBJJ Pro.');
          champDesc = descParts.join(' • ');

          if (includeBanner) {
            const realBanner = c.bannerUrl || raw.banner || raw.bannerUrl || raw.imagem;
            if (realBanner && typeof realBanner === 'string' && realBanner.trim()) {
              bannerVersionSource = realBanner.trim();
              champImage = `${baseUrl}/api/public/campeonato/${encodeURIComponent(champId)}/banner`;
            } else {
              champImage = null;
            }
          } else {
            champImage = null;
          }
        }
      } catch (dbErr) {
        console.warn('[Social Crawler Meta] Notice querying championship for OG meta:', dbErr);
      }
    }

    // Mantém o link público /campeonato/ch-... intacto e versiona apenas o og:image.
    // Assim, uma troca de banner gera uma URL de imagem nova e reduz cache antigo do WhatsApp.
    let imageVersion = '';
    if (champImage) {
      try {
        imageVersion = createHash('sha1')
          .update(bannerVersionSource || champImage)
          .digest('hex')
          .slice(0, 12);
      } catch {}
    }

    const absoluteImageUrl = champImage
      ? `${champImage}?v=${encodeURIComponent(imageVersion || '1')}`
      : '';

    const htmlPath = process.env.NODE_ENV === 'production'
      ? path.join(process.cwd(), 'dist', 'index.html')
      : path.join(process.cwd(), 'index.html');

    if (fs.existsSync(htmlPath)) {
      let html = fs.readFileSync(htmlPath, 'utf-8');

      // Atualiza tags fundamentais no <head> para que crawlers que leem apenas a primeira tag não vejam o padrão estático
      html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${champTitle}</title>`);
      html = html.replace(/<meta\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${champDesc}" />`);

      const escapeHtmlAttribute = (value: string) =>
        String(value)
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      const safeChampTitle = escapeHtmlAttribute(champTitle);
      const safeChampDesc = escapeHtmlAttribute(champDesc);
      const safeCanonicalUrl = escapeHtmlAttribute(canonicalUrl);
      const safeImageUrl = escapeHtmlAttribute(absoluteImageUrl);

      let imageType = '';
      const bannerForType = bannerVersionSource.trim();
      if (bannerForType.startsWith('data:')) {
        imageType = bannerForType.match(/^data:([^;,]+)/)?.[1] || '';
      } else if (/\.png(?:[?#]|$)/i.test(bannerForType)) {
        imageType = 'image/png';
      } else if (/\.webp(?:[?#]|$)/i.test(bannerForType)) {
        imageType = 'image/webp';
      } else if (/\.gif(?:[?#]|$)/i.test(bannerForType)) {
        imageType = 'image/gif';
      } else if (/\.avif(?:[?#]|$)/i.test(bannerForType)) {
        imageType = 'image/avif';
      } else if (/\.(?:jpe?g)(?:[?#]|$)/i.test(bannerForType)) {
        imageType = 'image/jpeg';
      }

      const safeImageType = escapeHtmlAttribute(imageType);

      const ogMeta = `
    <!-- Open Graph / WhatsApp Preview Tags -->
    <meta property="og:title" content="${safeChampTitle}" />
    <meta property="og:description" content="${safeChampDesc}" />
    <meta property="og:url" content="${safeCanonicalUrl}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Arena do Competidor ACBJJ" />
    ${safeImageUrl ? `
    <meta property="og:image" content="${safeImageUrl}" />
    <meta property="og:image:secure_url" content="${safeImageUrl}" />
    <meta property="og:image:alt" content="${safeChampTitle}" />
    ${safeImageType ? `<meta property="og:image:type" content="${safeImageType}" />` : ''}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content="${safeImageUrl}" />
    <link rel="image_src" href="${safeImageUrl}" />` : `
    <meta name="twitter:card" content="summary" />`}
    <meta name="twitter:title" content="${safeChampTitle}" />
    <meta name="twitter:description" content="${safeChampDesc}" />`;

      html = html.replace('</head>', `${ogMeta}\n  </head>`);
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(html);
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
