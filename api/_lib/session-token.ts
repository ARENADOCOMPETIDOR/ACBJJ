import crypto from 'crypto';

export interface ArenaSessionClaims {
  uid: string;
  id?: string;
  email?: string;
  name?: string;
  tipo?: string;
  iat: number;
  exp: number;
  jti: string;
}

function getSessionSecret(): string {
  const secret = String(process.env.ACBJJ_SESSION_SECRET || '').trim();
  if (secret.length < 40) {
    throw new Error('ACBJJ_SESSION_SECRET não está configurado corretamente.');
  }
  return secret;
}

export function createSessionToken(input: {
  uid: string;
  id?: string | number | null;
  email?: string | null;
  name?: string | null;
  tipo?: string | null;
}): string {
  const uid = String(input.uid || '').trim();
  if (!uid) throw new Error('Não foi possível emitir sessão sem UID.');

  const now = Math.floor(Date.now() / 1000);
  const claims: ArenaSessionClaims = {
    uid,
    ...(input.id == null ? {} : { id: String(input.id) }),
    ...(input.email ? { email: String(input.email).trim().toLowerCase() } : {}),
    ...(input.name ? { name: String(input.name).trim() } : {}),
    ...(input.tipo ? { tipo: String(input.tipo).trim().toLowerCase() } : {}),
    iat: now,
    exp: now + 7 * 24 * 60 * 60,
    jti: crypto.randomBytes(18).toString('base64url'),
  };

  const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const message = `acbjj.v1.${encoded}`;
  const signature = crypto.createHmac('sha256', getSessionSecret()).update(message).digest('base64url');
  return `${message}.${signature}`;
}

export function verifySessionToken(tokenInput: unknown): ArenaSessionClaims | null {
  const token = String(tokenInput || '').trim();
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'acbjj' || parts[1] !== 'v1') return null;

  try {
    const message = `acbjj.v1.${parts[2]}`;
    const expected = crypto.createHmac('sha256', getSessionSecret()).update(message).digest();
    const actual = Buffer.from(parts[3], 'base64url');
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;

    const claims = JSON.parse(Buffer.from(parts[2], 'base64url').toString('utf8')) as ArenaSessionClaims;
    const now = Math.floor(Date.now() / 1000);
    if (
      !claims ||
      typeof claims.uid !== 'string' ||
      !claims.uid.trim() ||
      !Number.isFinite(claims.iat) ||
      !Number.isFinite(claims.exp) ||
      claims.iat > now + 60 ||
      claims.exp <= now ||
      claims.exp - claims.iat > 7 * 24 * 60 * 60 ||
      typeof claims.jti !== 'string' ||
      claims.jti.length < 16
    ) {
      return null;
    }

    return claims;
  } catch {
    return null;
  }
}
