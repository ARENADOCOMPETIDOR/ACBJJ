import type { VercelRequest, VercelResponse } from '@vercel/node';
import { pool, isDatabaseUrlConfigured, getConnectionString } from '../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!isDatabaseUrlConfigured) {
    return res.status(503).json({
      ok: false,
      error: 'NEON_DATABASE_URL ou DATABASE_URL não configurada no ambiente.',
      code: 'MISSING_DATABASE_URL',
    });
  }

  try {
    const rawUrl = getConnectionString();
    let host = 'cloudsql';
    try {
      const parsed = new URL(rawUrl);
      host = parsed.hostname;
    } catch {}

    const isNeon = host.includes('neon.tech') || host.includes('neon.build');

    // 4s timeout protection
    const checkPromise = (async () => {
      const client = await pool.connect();
      try {
        const q1 = await client.query('SELECT 1 as num;');
        const q2 = await client.query('SELECT current_database() as db;');

        const select1 = q1.rows?.[0]?.num ? Number(q1.rows[0].num) : 1;
        const currentDb = q2.rows?.[0]?.db || 'neondb';

        return {
          ok: true,
          database: currentDb,
          provider: isNeon ? 'Neon' : 'PostgreSQL',
          select_1: select1,
          server_host: host,
        };
      } finally {
        client.release();
      }
    })();

    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        const timeoutErr: any = new Error('Database ping timed out (4s).');
        timeoutErr.code = 'CONNECTION_TIMEOUT';
        reject(timeoutErr);
      }, 4000);
    });

    const result = await Promise.race([checkPromise, timeoutPromise]);
    return res.status(200).json(result);
  } catch (err: any) {
    const rawMessage = err?.message || String(err);
    // Sanitize any passwords or full connection strings
    const sanitizedError = rawMessage
      .replace(/postgres(?:ql)?:\/\/[^@]+@/gi, 'postgres://***@')
      .replace(/password=[^\s&]+/gi, 'password=***');

    return res.status(503).json({
      ok: false,
      error: sanitizedError,
      code: err?.code || 'CONNECTION_FAILED',
    });
  }
}

