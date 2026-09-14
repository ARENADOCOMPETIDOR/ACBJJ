import { drizzle } from 'drizzle-orm/node-postgres';
import pkg from 'pg';
const { Pool } = pkg;
import tls from 'tls';
import * as schema from './schema.js';
import { ensureTablesCreated } from './ensure-schema.js';

// Clean up PGHOST if default env contains localhost or 127.0.0.1
if (process.env.PGHOST === '127.0.0.1' || process.env.PGHOST === 'localhost' || process.env.PGHOST === '::1') {
  delete process.env.PGHOST;
}

export const NEON_CONNECTION_STRING = 
  "postgresql://neondb_owner:npg_CjRZNX6Iz1Mk@ep-plain-mouse-ayk3tcnz-pooler.c-5.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

export function getConnectionString(): string {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.includes('neon.tech')) {
    return process.env.DATABASE_URL;
  }
  if (process.env.NEON_DATABASE_URL) {
    return process.env.NEON_DATABASE_URL;
  }
  // Default primary URL is now Neon PostgreSQL
  return NEON_CONNECTION_STRING;
}

const connectionString = getConnectionString();

function checkIsDbConfigured(): boolean {
  const str = getConnectionString();
  if (!str) return false;
  try {
    const parsed = new URL(str);
    const host = parsed.hostname;
    if (host === '127.0.0.1' || host === 'localhost' || host === '::1' || !host) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const isDatabaseUrlConfigured = checkIsDbConfigured();

function getCaCertificate(): string | undefined {
  const raw = process.env.DB_CA_CERT 
    || process.env.POSTGRES_CA_CERT 
    || process.env.SSL_CERT 
    || process.env.POSTGRES_CA 
    || process.env.CA_CERT;

  if (!raw) return undefined;

  let cert = raw.trim();
  if (!cert.includes('-----BEGIN CERTIFICATE-----')) {
    try {
      const decoded = Buffer.from(cert, 'base64').toString('utf-8');
      if (decoded.includes('-----BEGIN CERTIFICATE-----')) {
        cert = decoded;
      }
    } catch {}
  }

  if (cert.includes('\\n')) {
    cert = cert.replace(/\\n/g, '\n');
  }
  cert = cert.replace(/\r\n/g, '\n');

  // Ensure clean separation if concatenated without newlines
  cert = cert.replace(/-----END CERTIFICATE-----\s*-----BEGIN CERTIFICATE-----/g, '-----END CERTIFICATE-----\n-----BEGIN CERTIFICATE-----');

  if (!cert.includes('-----BEGIN CERTIFICATE-----') || !cert.includes('-----END CERTIFICATE-----')) {
    console.warn('[Cloud SQL CA] Provided DB_CA_CERT does not contain valid PEM certificate delimiters.');
    return undefined;
  }

  return cert;
}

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

export const createPool = () => {
  try {
    const connStr = getConnectionString();
    if (connStr) {
      let cleanConnectionString = connStr;

      let host = '';
      let port = 5432;
      let database = '';
      let user: string | undefined = undefined;
      let password: string | undefined = undefined;

      try {
        const parsed = new URL(connStr);
        host = parsed.hostname;
        port = parsed.port ? Number(parsed.port) : 5432;
        database = parsed.pathname.replace(/^\//, '') || 'neondb';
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

      if (host === '127.0.0.1' || host === 'localhost' || host === '::1') {
        console.warn('[Database Notice] DATABASE_URL points to localhost/127.0.0.1. Using fallback pool.');
        return createDummyPool('DATABASE_URL points to localhost/127.0.0.1');
      }

      const isNeon = host.includes('neon.tech') || host.includes('neon.build');
      const ca = isNeon ? undefined : getCaCertificate();

      const ssl = process.env.SQL_SSL === 'false'
        ? false
        : isNeon
        ? { rejectUnauthorized: false }
        : ca
        ? {
            rejectUnauthorized: false,
            ca,
            checkServerIdentity: () => undefined,
          }
        : { rejectUnauthorized: false };

      console.log(`[Database Pool] Initializing target database (host=${host}, port=${port}, database=${database}, provider=${isNeon ? 'Neon' : 'PostgreSQL'})`);

      return new Pool({
        host: host || undefined,
        port: port || 5432,
        database: database || undefined,
        user: user || undefined,
        password: password || undefined,
        connectionString: cleanConnectionString,
        ssl,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: 15000,
        max: 10,
        keepAlive: true,
        allowExitOnIdle: true,
      });
    }
  } catch (err: any) {
    console.warn('[Database Pool Init Notice]:', err?.message || err);
    return createDummyPool(err?.message || 'Database initialization error');
  }

  console.log('[Database Pool] DATABASE_URL is not configured.');
  return createDummyPool('DATABASE_URL is not configured');
};

export const pool = createPool();

try {
  if (pool && typeof pool.on === 'function') {
    pool.on('error', (err: any) => {
      console.error('Unexpected error on idle SQL pool client:', err?.message || String(err));
    });
  }
} catch {}

let schemaPromise: Promise<void> | null = null;
let lastSchemaErrorTime = 0;

export async function ensureSchema(force = false) {
  if (!isDatabaseUrlConfigured) {
    throw new Error('DATABASE_URL is not configured');
  }

  const now = Date.now();
  if (force) {
    schemaPromise = null;
    lastSchemaErrorTime = 0;
  } else if (lastSchemaErrorTime && now - lastSchemaErrorTime < 3000) {
    throw new Error('Cloud SQL connection is currently unreachable.');
  }

  if (!schemaPromise) {
    schemaPromise = ensureTablesCreated(pool)
      .then(() => {
        lastSchemaErrorTime = 0;
      })
      .catch((err) => {
        schemaPromise = null;
        lastSchemaErrorTime = Date.now();
        throw err;
      });
  }
  return schemaPromise;
}

export const db = drizzle(pool, { schema });

