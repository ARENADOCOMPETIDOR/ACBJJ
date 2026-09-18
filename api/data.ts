import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { fetchStateFromCloudSQL } from './_lib/cloudsql-state.js';
import { isDatabaseUrlConfigured } from './_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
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
    // Ensures controlled 503 instead of edge 504 Gateway Timeout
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

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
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

    return res.status(200).send(bodyStr);
  } catch (err: any) {
    const isTimeout = err?.code === 'DATABASE_TIMEOUT';
    const errCode = isTimeout ? 'DATABASE_TIMEOUT' : (err?.code || 'DATABASE_UNAVAILABLE');
    console.error(`[API /api/data] Database error (${errCode}):`, err?.message || err);

    return res.status(503).json({
      success: false,
      code: errCode,
      error: isTimeout
        ? 'Tempo limite de conexão ao banco de dados excedido.'
        : 'Banco de dados temporariamente indisponível.',
    });
  }
}
