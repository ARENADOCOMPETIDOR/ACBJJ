import type { VercelRequest, VercelResponse } from '@vercel/node';
import express from 'express';

let app: express.Express | null = null;
let bootError: any = null;
let initPromise: Promise<express.Express> | null = null;

async function getOrInitApp(): Promise<express.Express> {
  if (app) return app;
  if (bootError) throw bootError;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const { dbRoutesRouter } = await import('../_lib/db-routes.js');
      const expressApp = express();

      // Mark pre-parsed body so body-parser doesn't hang
      expressApp.use((req, _res, next) => {
        if (typeof req.body === 'string') {
          try {
            req.body = JSON.parse(req.body);
          } catch {
            // ignore
          }
        }
        if (req.body && typeof req.body === 'object') {
          (req as any)._body = true;
        }
        next();
      });

      expressApp.use(express.json({ limit: '10mb' }));
      expressApp.use(express.urlencoded({ extended: true, limit: '10mb' }));

      // Set standard JSON headers
      expressApp.use((req, res, next) => {
        if (!req.path.includes('/avatar') && !req.path.includes('/documents/file')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
        next();
      });

      // Mount routes at both /api/cloudsql and /
      expressApp.use('/api/cloudsql', dbRoutesRouter);
      expressApp.use('/cloudsql', dbRoutesRouter);
      expressApp.use('/', dbRoutesRouter);

      // 404 Handler for unmatched routes to avoid hanging requests
      expressApp.use((req: express.Request, res: express.Response) => {
        if (!res.headersSent) {
          res.status(404).json({
            success: false,
            code: 'NOT_FOUND',
            error: `Rota não encontrada: ${req.method} ${req.originalUrl || req.url}`,
          });
        }
      });

      // Global Error Handler
      expressApp.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
        console.error('[CloudSQL API Error]:', err?.stack || err?.message || String(err));
        if (!res.headersSent) {
          if (err instanceof SyntaxError && 'body' in err) {
            return res.status(400).json({
              success: false,
              code: 'INVALID_JSON',
              error: 'JSON de entrada inválido.',
            });
          }
          res.status(500).json({
            success: false,
            code: 'INTERNAL_ERROR',
            error: 'Erro interno no servidor.',
          });
        }
      });

      app = expressApp;
      return expressApp;
    } catch (err) {
      bootError = err;
      console.error('[BOOT] Falha ao montar app cloudsql:', bootError);
      throw bootError;
    }
  })();

  return initPromise;
}

// Iniciar aquecimento de boot imediatamente em background
getOrInitApp().catch(() => {});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Global CORS Headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let currentApp: express.Express;
  try {
    currentApp = await getOrInitApp();
  } catch (err: any) {
    console.error('[BOOT] Falha ao atender requisição cloudsql:', err?.message || err);
    return res.status(500).json({
      success: false,
      code: 'BOOT_ERROR',
      error: 'Falha ao inicializar as rotas da API.',
      details: (bootError || err) instanceof Error ? (bootError || err).message : String(bootError || err),
    });
  }

  // Normalize path from Vercel catch-all parameter if present
  if (req.query?.path) {
    const segments = Array.isArray(req.query.path) ? req.query.path.join('/') : req.query.path;
    req.url = `/api/cloudsql/${segments.replace(/^\/+/, '')}`;
  }

  return new Promise<void>((resolve, reject) => {
    res.on('finish', resolve);
    res.on('close', resolve);
    res.on('error', reject);

    currentApp(req as any, res as any, (err: any) => {
      if (err) {
        console.error('[CloudSQL Handler Error]:', err?.stack || err?.message || err);
        if (!res.headersSent) {
          res.status(500).json({ success: false, code: 'INTERNAL_ERROR', error: 'Internal Server Error' });
        }
      } else if (!res.headersSent) {
        res.status(404).json({ success: false, code: 'NOT_FOUND', error: 'Endpoint não encontrado.' });
      }
      resolve();
    });
  });
}


