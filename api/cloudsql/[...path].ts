import type { VercelRequest, VercelResponse } from '@vercel/node';
import express from 'express';
import { dbRoutesRouter } from '../_lib/db-routes.js';

let app: express.Express | null = null;

function getApp(): express.Express {
  if (app) return app;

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

  expressApp.use(express.json({ limit: '20mb' }));
  expressApp.use(express.urlencoded({ extended: true, limit: '20mb' }));

  // Set standard JSON headers (excluding images, files, and OpenGraph HTML preview)
  expressApp.use((req, res, next) => {
    if (
      !req.path.includes('/avatar') &&
      !req.path.includes('/documents/file') &&
      !req.path.includes('/banner') &&
      !req.path.includes('/og')
    ) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
    next();
  });

  // Mount routes at /api/cloudsql, /cloudsql and /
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
}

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

  // Normalize path from Vercel catch-all parameter if present
  const rawUrl = typeof req.url === 'string' ? req.url : '';
  if (req.query?.path) {
    const segments = Array.isArray(req.query.path) ? req.query.path.join('/') : String(req.query.path);
    const queryIndex = rawUrl.indexOf('?');
    const queryString = queryIndex !== -1 ? rawUrl.substring(queryIndex) : '';
    req.url = `/api/cloudsql/${segments.replace(/^\/+/, '')}${queryString}`;
  } else if (!req.url) {
    req.url = '/api/cloudsql';
  }

  let currentApp: express.Express;
  try {
    currentApp = getApp();
  } catch (err: any) {
    console.error('[BOOT] Falha ao obter app express:', err?.message || err);
    return res.status(500).json({
      success: false,
      code: 'BOOT_ERROR',
      error: 'Falha ao inicializar o servidor de rotas.',
      details: err instanceof Error ? err.message : String(err),
    });
  }

  const responsePath = String(req.url || '').split('?')[0];
  const originalSend = res.send.bind(res);
  (res as any).send = (body: any) => {
    if (req.method === 'GET' && responsePath.endsWith('/data') && typeof body === 'string') {
      try {
        const payload = JSON.parse(body);
        if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
          const authenticatedUser = (req as any).user;
          const isVerifiedAdmin =
            authenticatedUser?.isAdmin === true &&
            String(authenticatedUser?.tipo || '').trim().toLowerCase() === 'admin';
          payload.__acbjjDataScope = isVerifiedAdmin
            ? 'admin'
            : authenticatedUser
              ? 'scoped'
              : 'public';
          body = JSON.stringify(payload);
        }
      } catch (error) {
        console.error('[API data] Falha ao marcar escopo da resposta:', error);
      }
    }
    return originalSend(body);
  };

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
