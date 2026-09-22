import type { VercelRequest, VercelResponse } from '@vercel/node';
import express from 'express';
import { dbRoutesRouter } from '../_lib/db-routes.js';

const app = express();

// Mark pre-parsed body so body-parser doesn't hang
app.use((req, _res, next) => {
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

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Set standard JSON headers
app.use((req, res, next) => {
  if (!req.path.includes('/avatar') && !req.path.includes('/documents/file')) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
  next();
});

// Mount routes at both /api/cloudsql and /
app.use('/api/cloudsql', dbRoutesRouter);
app.use('/cloudsql', dbRoutesRouter);
app.use('/', dbRoutesRouter);

// 404 Handler for unmatched routes to avoid hanging requests
app.use((req: express.Request, res: express.Response) => {
  if (!res.headersSent) {
    res.status(404).json({
      success: false,
      code: 'NOT_FOUND',
      error: `Rota não encontrada: ${req.method} ${req.originalUrl || req.url}`,
    });
  }
});

// Global Error Handler
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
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
  if (req.query?.path) {
    const segments = Array.isArray(req.query.path) ? req.query.path.join('/') : req.query.path;
    req.url = `/api/cloudsql/${segments.replace(/^\/+/, '')}`;
  }

  return new Promise<void>((resolve, reject) => {
    res.on('finish', resolve);
    res.on('close', resolve);
    res.on('error', reject);

    app(req as any, res as any, (err: any) => {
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

