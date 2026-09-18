import type { VercelRequest, VercelResponse } from '@vercel/node';
import { pool, isDatabaseUrlConfigured, checkSchemaExists } from './_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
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
