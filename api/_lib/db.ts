import 'dotenv/config';
import { drizzle as drizzlePostgres } from 'drizzle-orm/node-postgres';
import { drizzle as drizzleSqliteProxy } from 'drizzle-orm/sqlite-proxy';
import { d1Call, d1Health, getDatabaseDiagnostics, isD1Configured } from './d1-client.js';
import pkg from 'pg';
const { Pool } = pkg;
import tls from 'tls';
import * as schema from './schema.js';
import { ensureTablesCreated, ensureProvasEnviadasSchema as ensurePgProvasEnviadasSchema, ensureProvaTentativasSchema as ensurePgProvaTentativasSchema } from './ensure-schema.js';

// Every application runtime (development and production) uses Cloudflare D1.
// PostgreSQL is permitted only for the isolated automated-test environment.
const USE_D1 = process.env.NODE_ENV !== 'test' || process.env.VERCEL_ENV === 'production' || process.env.ACBJJ_DATABASE_DRIVER === 'd1';

// Clean up PGHOST if default env contains localhost or 127.0.0.1
if (process.env.PGHOST === '127.0.0.1' || process.env.PGHOST === 'localhost' || process.env.PGHOST === '::1') {
  delete process.env.PGHOST;
}

export function getConnectionString(): string {
  if (USE_D1 || process.env.NODE_ENV !== 'test') return String(process.env.ACBJJ_D1_API_URL || '').trim();
  // Only CI may connect to its disposable local PostgreSQL service.
  return String(process.env.ACBJJ_TEST_DATABASE_URL || '').trim();
}

function isAllowedCiLocalTestDatabase(): boolean {
  return process.env.NODE_ENV === 'test' &&
    process.env.GITHUB_ACTIONS === 'true' &&
    Boolean(String(process.env.ACBJJ_TEST_DATABASE_URL || '').trim());
}

export function isConnectionError(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  const code = String(err.code || '').toUpperCase();
  
  return (
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ENETUNREACH' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENOTFOUND' ||
    code === '28P01' ||
    code === '28000' ||
    code === '08001' ||
    code === '08006' ||
    code === '08003' ||
    code === '08004' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === 'CONNECTION_TIMEOUT' ||
    msg.includes('connection timeout') ||
    msg.includes('timeout') ||
    msg.includes('connection terminated') ||
    msg.includes('connection refused') ||
    msg.includes('connection closed') ||
    msg.includes('could not connect') ||
    msg.includes('client has encountered a connection error') ||
    msg.includes('database_url is not configured') ||
    msg.includes('database is currently unreachable')
  );
}

function checkIsDbConfigured(): boolean {
  if (USE_D1) return isD1Configured();
  const str = getConnectionString();
  if (!str) return false;
  try {
    const parsed = new URL(str);
    const host = parsed.hostname;
    if ((host === '127.0.0.1' || host === 'localhost' || host === '::1') && !isAllowedCiLocalTestDatabase()) {
      return false;
    }
    if (!host) return false;
    return true;
  } catch {
    return false;
  }
}

export const isDatabaseConfigured = checkIsDbConfigured();
// Legacy symbol compatibility for internal services; this does not read any legacy URL.
export const isDatabaseUrlConfigured = isDatabaseConfigured;

function createDummyPool(reason: string) {
  const dummy: any = {
    options: {},
    on: () => dummy,
    removeListener: () => dummy,
    query: () => Promise.reject(new Error(reason)),
    connect: () => Promise.reject(new Error(reason)),
    end: () => Promise.resolve(),
  };
  return dummy;
}

declare global {
  var __arena_pg_pool__: any;
}

export const createPool = () => {
  if (globalThis.__arena_pg_pool__) {
    return globalThis.__arena_pg_pool__;
  }

  try {
    const connStr = getConnectionString();
    if (connStr) {
      let cleanConnectionString = connStr;
      let requestedSslMode = '';

      let host = '';
      let port = 5432;
      let database = '';
      let user: string | undefined = undefined;
      let password: string | undefined = undefined;

      try {
        const parsed = new URL(connStr);
        requestedSslMode = String(parsed.searchParams.get('sslmode') || '').toLowerCase();
        host = parsed.hostname;
        port = parsed.port ? Number(parsed.port) : 5432;
        database = parsed.pathname.replace(/^\//, '') || 'postgres';
        user = parsed.username ? decodeURIComponent(parsed.username) : undefined;
        password = parsed.password ? decodeURIComponent(parsed.password) : undefined;

        const paramsToDelete: string[] = [];
        for (const key of parsed.searchParams.keys()) {
          if (key.toLowerCase().startsWith('ssl')) {
            paramsToDelete.push(key);
          }
        }
        for (const param of paramsToDelete) {
          parsed.searchParams.delete(param);
        }
        cleanConnectionString = parsed.toString();
      } catch {}

      if ((host === '127.0.0.1' || host === 'localhost' || host === '::1') && !isAllowedCiLocalTestDatabase()) {
        console.warn('[Database Notice] ACBJJ_TEST_DATABASE_URL points to a local host outside the isolated GitHub Actions test environment. Using fallback pool.');
        return createDummyPool('Local test database is only allowed inside isolated GitHub Actions tests.');
      }

      const ssl = requestedSslMode === 'disable' ? false : { rejectUnauthorized: false };

      console.log(`[Database Pool] Initializing local/development PostgreSQL compatibility pool (host=${host}, port=${port}, database=${database}).`);

      const newPool = new Pool({
        host: host || undefined,
        port: port || 5432,
        database: database || undefined,
        user: user || undefined,
        password: password || undefined,
        connectionString: cleanConnectionString,
        ssl,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 15000,
        max: 10,
        keepAlive: true,
        allowExitOnIdle: true,
      });

      globalThis.__arena_pg_pool__ = newPool;
      return newPool;
    }
  } catch (err: any) {
    console.warn('[Database Pool Init Notice]:', err?.message || err);
    return createDummyPool(err?.message || 'Database initialization error');
  }

  console.log('[Database Pool] ACBJJ_TEST_DATABASE_URL is not configured.');
  return createDummyPool('ACBJJ_TEST_DATABASE_URL is not configured');
};

function createD1PoolShim() {
  const query = async (text: string, params: any[] = []) => {
    const result = await d1Call('query', { sql: text, params, method: 'all' });
    return { rows: result.rowObjects || [], rowCount: Number(result.meta?.changes || 0) };
  };
  const shim: any = {
    options: {},
    on: () => shim,
    removeListener: () => shim,
    query,
    connect: async () => ({ query, release: () => undefined }),
    end: async () => undefined,
  };
  return shim;
}

export const pool = USE_D1 ? createD1PoolShim() : createPool();

try {
  if (pool && typeof pool.on === 'function') {
    pool.on('error', (err: any) => {
      console.error('Unexpected error on idle SQL pool client:', err?.message || String(err));
    });
  }
} catch {}

let schemaPromise: Promise<void> | null = null;
let lastSchemaErrorTime = 0;
let isSchemaVerified = false;

export function resetSchemaVerification() {
  isSchemaVerified = false;
  schemaPromise = null;
  lastSchemaErrorTime = 0;
}

export const CHECK_SCHEMA_EXISTS_SQL = `SELECT 
        EXISTS (
          SELECT 1 FROM information_schema.tables 
          WHERE table_schema = 'public' AND table_name = 'users'
        ) AS has_users,
        EXISTS (
          SELECT 1 FROM information_schema.columns 
          WHERE table_schema = 'public' AND table_name = 'contrato_aceites' AND column_name = 'versao'
        ) AS has_contrato_versao,
        EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'campeonato_inscricoes'
        ) AS has_campeonato_inscricoes,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'campeonato_inscricoes'
            AND column_name = 'payment_intent_method'
        ) AS has_payment_intent_method,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'campeonato_inscricoes'
            AND column_name = 'payment_analysis_started_at'
        ) AS has_payment_analysis_started_at,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'campeonato_inscricoes'
            AND column_name = 'payment_analysis_expires_at'
        ) AS has_payment_analysis_expires_at,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'campeonato_inscricoes'
            AND column_name = 'payment_analysis_attempt_count'
        ) AS has_payment_analysis_attempt_count,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'campeonato_inscricoes'
            AND column_name = 'payment_analysis_last_expired_at'
        ) AS has_payment_analysis_last_expired_at,
        EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'provas_enviadas'
        ) AS has_provas_enviadas,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'provas_enviadas'
            AND column_name = 'data_liberacao_programada'
        ) AS has_provas_data_liberacao_programada,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'provas_enviadas'
            AND column_name = 'data_liberacao_efetiva'
        ) AS has_provas_data_liberacao_efetiva,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'provas_enviadas'
            AND column_name = 'status_liberacao'
        ) AS has_provas_status_liberacao,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'provas_enviadas'
            AND column_name = 'prazo_dias'
        ) AS has_provas_prazo_dias,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'provas_enviadas'
            AND column_name = 'data_encerramento'
        ) AS has_provas_data_encerramento,
        EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'prova_tentativas'
        ) AS has_prova_tentativas;`;

export async function checkSchemaExists(clientOrPool: any): Promise<boolean> {
  if (USE_D1) {
    try { const health = await d1Health(); return Boolean(health?.ok && health?.schemaAvailable); }
    catch (err) { if (isConnectionError(err)) throw err; return false; }
  }
  try {
    const res = await clientOrPool.query(CHECK_SCHEMA_EXISTS_SQL);
    const row = res.rows?.[0] || {};
    return Boolean(
      row.has_users &&
      row.has_contrato_versao &&
      row.has_campeonato_inscricoes &&
      row.has_payment_intent_method &&
      row.has_payment_analysis_started_at &&
      row.has_payment_analysis_expires_at &&
      row.has_payment_analysis_attempt_count &&
      row.has_payment_analysis_last_expired_at &&
      row.has_provas_enviadas &&
      row.has_provas_data_liberacao_programada &&
      row.has_provas_data_liberacao_efetiva &&
      row.has_provas_status_liberacao &&
      row.has_provas_prazo_dias &&
      row.has_provas_data_encerramento &&
      row.has_prova_tentativas
    );
  } catch (err: any) {
    if (isConnectionError(err)) {
      throw err;
    }
    return false;
  }
}

export async function ensureSchema(force = false) {
  if (USE_D1) {
    if (!isDatabaseConfigured) throw new Error('Cloudflare D1 não configurado.');
    if (force) resetSchemaVerification();
    if (isSchemaVerified) return;
    const health = await d1Health();
    if (!health?.ok || !health?.schemaAvailable) {
      const missing = [
        ...(health?.missingTables || []),
        ...(health?.missingColumns || []),
      ];
      throw new Error('Cloudflare D1 indisponível ou com estrutura obrigatória ausente: ' + missing.join(', '));
    }
    isSchemaVerified = true;
    lastSchemaErrorTime = 0;
    return;
  }
  if (!isDatabaseConfigured) {
    const err: any = new Error('ACBJJ_TEST_DATABASE_URL is not configured');
    err.code = 'MISSING_D1_CONFIGURATION';
    throw err;
  }

  const now = Date.now();
  if (force) {
    resetSchemaVerification();
  } else if (isSchemaVerified) {
    return;
  } else if (lastSchemaErrorTime && now - lastSchemaErrorTime < 10000) {
    const err: any = new Error('Database connection is currently unreachable.');
    err.code = 'CONNECTION_FAILED';
    throw err;
  }

  if (!schemaPromise) {
    schemaPromise = (async () => {
      try {
        const forceBootstrap = process.env.RUN_SCHEMA_BOOTSTRAP === 'true' || force;
        if (!forceBootstrap) {
          const exists = await checkSchemaExists(pool);
          if (exists) {
            isSchemaVerified = true;
            lastSchemaErrorTime = 0;
            return;
          }
        }

        await ensureTablesCreated(pool, forceBootstrap);
        await ensurePgProvasEnviadasSchema(pool, forceBootstrap);
        await ensurePgProvaTentativasSchema(pool, forceBootstrap);
        isSchemaVerified = true;
        lastSchemaErrorTime = 0;
      } catch (err: any) {
        schemaPromise = null;
        lastSchemaErrorTime = Date.now();
        throw err;
      }
    })();
  }

  return schemaPromise;
}

const d1Db: any = USE_D1
  ? drizzleSqliteProxy(
      async (query, params, method) => {
        const result = await d1Call('query', { sql: query, params, method });
        return { rows: result.rows || [] };
      },
      async (queries) => {
        const response = await d1Call('batch', { queries });
        return (response.results || []).map((result: any) => ({ rows: result.rows || [] }));
      },
      { schema } as any,
    )
  : null;

// Node/PostgreSQL code frequently calls db.execute() and expects pg-style
// row objects. SQLite Proxy exposes all()/get()/run() instead, so provide a
// compatible execute() method without changing the SQL produced by Drizzle.
if (USE_D1) {
  d1Db.execute = async (query: any) => {
    const compiled = d1Db.dialect.sqlToQuery(query);
    const result = await d1Call('query', {
      sql: compiled.sql,
      params: compiled.params || [],
      method: 'all',
    });
    return {
      rows: result.rowObjects || [],
      rowCount: Number(result.meta?.changes || 0),
      meta: result.meta,
    };
  };
}

export const db: any = USE_D1 ? d1Db : drizzlePostgres(pool, { schema } as any);

export function isD1Driver(): boolean {
  return USE_D1;
}

export async function ensureProvasEnviadasSchema(forceOrPool: any = false, maybeForce?: boolean) {
  const force = typeof forceOrPool === 'boolean' ? forceOrPool : Boolean(maybeForce);
  if (USE_D1) return ensureSchema(force);
  return ensurePgProvasEnviadasSchema(pool, force);
}

export async function ensureProvaTentativasSchema(forceOrPool: any = false, maybeForce?: boolean) {
  const force = typeof forceOrPool === 'boolean' ? forceOrPool : Boolean(maybeForce);
  if (USE_D1) return ensureSchema(force);
  return ensurePgProvaTentativasSchema(pool, force);
}

export { schema, getDatabaseDiagnostics };

