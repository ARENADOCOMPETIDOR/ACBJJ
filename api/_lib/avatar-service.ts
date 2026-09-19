import { Request, Response } from 'express';
import { eq, or, desc, sql } from 'drizzle-orm';
import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { MASTER_ADMIN_USER_ID, MASTER_ADMIN_UID } from './master-admin-guard.js';

export const DEFAULT_AVATAR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
  <rect width="100" height="100" fill="#f1f5f9"/>
  <circle cx="50" cy="40" r="20" fill="#94a3b8"/>
  <path d="M 20 86 C 20 68 35 64 50 64 C 65 64 80 68 80 86 Z" fill="#94a3b8"/>
</svg>`;

export interface NormalizedAvatarResult {
  kind: 'buffer' | 'redirect';
  buffer?: Buffer;
  mime?: string;
  url?: string;
}

/**
 * Normaliza qualquer formato de foto de perfil (Base64, Data URL, URL HTTP, Buffer binário, JSON ou Objeto)
 * sem nunca lançar erro ou falhar com crash.
 */
export function normalizeAvatarData(raw: any): NormalizedAvatarResult | null {
  if (!raw) return null;

  let candidate: any = raw;

  // Se for objeto, tentar extrair propriedades conhecidas
  if (typeof candidate === 'object' && !Buffer.isBuffer(candidate) && !(candidate instanceof Uint8Array)) {
    candidate = candidate.fotoPerfil || candidate.url || candidate.foto || candidate.base64 || candidate.dataUrl || candidate.data || candidate.photo || null;
    if (!candidate) return null;
  }

  // Se for Buffer ou Uint8Array
  if (Buffer.isBuffer(candidate) || candidate instanceof Uint8Array) {
    const buf = Buffer.isBuffer(candidate) ? candidate : Buffer.from(candidate);
    if (buf.length === 0) return null;

    // Detectar assinaturas binárias (Magic Numbers)
    // JPEG: FF D8 FF
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { kind: 'buffer', buffer: buf, mime: 'image/jpeg' };
    }
    // PNG: 89 50 4E 47
    if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { kind: 'buffer', buffer: buf, mime: 'image/png' };
    }
    // GIF: GIF8
    if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
      return { kind: 'buffer', buffer: buf, mime: 'image/gif' };
    }
    // WEBP: RIFF....WEBP
    if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      return { kind: 'buffer', buffer: buf, mime: 'image/webp' };
    }
    // SVG em buffer
    const bufStr = buf.toString('utf-8', 0, Math.min(buf.length, 256)).trim();
    if (bufStr.startsWith('<svg') || bufStr.startsWith('<?xml')) {
      return { kind: 'buffer', buffer: buf, mime: 'image/svg+xml' };
    }

    // Se não tiver assinatura binária, converter para string UTF-8 e continuar normalização
    candidate = buf.toString('utf-8');
  }

  if (typeof candidate !== 'string') {
    return null;
  }

  let str = candidate.trim();
  if (!str) return null;

  // Remover aspas duplas ou simples que possam envolver a string JSON
  if ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) {
    str = str.slice(1, -1).trim();
  }

  // Tentar parsear se for uma string JSON serializada
  if (str.startsWith('{') && str.endsWith('}')) {
    try {
      const parsed = JSON.parse(str);
      return normalizeAvatarData(parsed);
    } catch {
      // continua
    }
  }

  // 1. URL externa HTTP / HTTPS
  if (str.startsWith('http://') || str.startsWith('https://')) {
    return { kind: 'redirect', url: str };
  }

  // 2. Data URL (ex: data:image/jpeg;base64,...)
  if (str.startsWith('data:')) {
    const commaIndex = str.indexOf(',');
    if (commaIndex > 5) {
      const meta = str.slice(0, commaIndex);
      const dataPayload = str.slice(commaIndex + 1);

      let mime = 'image/jpeg';
      const mimeMatch = meta.match(/data:([^;,]+)/i);
      if (mimeMatch && mimeMatch[1]) {
        mime = mimeMatch[1].trim().toLowerCase();
      }

      const isBase64 = meta.includes(';base64');
      try {
        const buffer = isBase64
          ? Buffer.from(dataPayload, 'base64')
          : Buffer.from(decodeURIComponent(dataPayload), 'utf-8');

        if (buffer && buffer.length > 0) {
          return { kind: 'buffer', buffer, mime };
        }
      } catch (decodeErr) {
        console.warn('[normalizeAvatarData] Falha ao decodificar data URL:', decodeErr);
        return null;
      }
    }
  }

  // 3. String de SVG pura
  if (str.startsWith('<svg') || (str.startsWith('<?xml') && str.includes('<svg'))) {
    return {
      kind: 'buffer',
      buffer: Buffer.from(str, 'utf-8'),
      mime: 'image/svg+xml',
    };
  }

  // 4. Base64 cru (sem prefixo data:)
  // Detectar se parece Base64 de imagem (JPEG: /9j/, PNG: iVBOR, GIF: R0lG)
  if (str.startsWith('/9j/') || str.startsWith('iVBOR') || str.startsWith('R0lG') || str.startsWith('UklGR')) {
    try {
      const buffer = Buffer.from(str, 'base64');
      if (buffer.length > 0) {
        let mime = 'image/jpeg';
        if (str.startsWith('iVBOR')) mime = 'image/png';
        else if (str.startsWith('R0lG')) mime = 'image/gif';
        else if (str.startsWith('UklGR')) mime = 'image/webp';
        return { kind: 'buffer', buffer, mime };
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Resolve a foto de perfil canônica a partir de um identificador (UID, ID numérico, alunoId ou carteirinha).
 * Prioridade:
 * 1. users por UID
 * 2. users por ID numérico
 * 3. alunos por ID ou userId
 * 4. carteirinhas por userId ou entityId
 */
export async function resolveCanonicalAvatarPhoto(
  cleanId: string,
  explicitType?: 'user' | 'student'
): Promise<{ foto: any; updatedAt?: Date | string | null; entityType: string; resolvedId: string } | null> {
  if (!cleanId) return null;

  // Remover prefixos comuns se vierem no parâmetro
  let rawLookup = cleanId.trim();
  let inferredType = explicitType;

  if (rawLookup.startsWith('student-')) {
    inferredType = 'student';
    rawLookup = rawLookup.slice('student-'.length);
  } else if (rawLookup.startsWith('user-')) {
    inferredType = 'user';
    rawLookup = rawLookup.slice('user-'.length);
  } else if (rawLookup.startsWith('cart-admin-')) {
    inferredType = 'user';
    rawLookup = rawLookup.slice('cart-admin-'.length);
  }

  const lookupId = rawLookup.trim();
  if (!lookupId) return null;

  // Caso especial Master Admin (ID 349 ou UID '1')
  if (lookupId === String(MASTER_ADMIN_USER_ID) || lookupId === MASTER_ADMIN_UID || lookupId === 'admin') {
    try {
      const masterUser = await db.select({
        fotoPerfil: schema.users.fotoPerfil,
        updatedAt: schema.users.updatedAt,
      })
      .from(schema.users)
      .where(or(eq(schema.users.uid, MASTER_ADMIN_UID), eq(schema.users.id, MASTER_ADMIN_USER_ID)))
      .limit(1)
      .catch(() => []);

      if (masterUser.length > 0 && masterUser[0].fotoPerfil) {
        return {
          foto: masterUser[0].fotoPerfil,
          updatedAt: masterUser[0].updatedAt,
          entityType: 'user',
          resolvedId: MASTER_ADMIN_UID,
        };
      }
    } catch {}
  }

  // 1. Se explicitType ou inferredType === 'user'
  if (inferredType === 'user') {
    try {
      const parsedNum = parseInt(lookupId, 10);
      const isNum = !isNaN(parsedNum) && String(parsedNum) === lookupId;

      const userRows = await db.select({
        fotoPerfil: schema.users.fotoPerfil,
        updatedAt: schema.users.updatedAt,
        uid: schema.users.uid,
      })
      .from(schema.users)
      .where(or(
        eq(schema.users.uid, lookupId),
        isNum ? eq(schema.users.id, parsedNum) : undefined
      ))
      .limit(1)
      .catch(() => []);

      if (userRows.length > 0 && userRows[0].fotoPerfil) {
        return {
          foto: userRows[0].fotoPerfil,
          updatedAt: userRows[0].updatedAt,
          entityType: 'user',
          resolvedId: userRows[0].uid || lookupId,
        };
      }
    } catch {}
  }

  // 2. Se explicitType ou inferredType === 'student'
  if (inferredType === 'student') {
    try {
      const studentRows = await db.select({
        fotoPerfil: schema.alunos.fotoPerfil,
        updatedAt: schema.alunos.updatedAt,
        id: schema.alunos.id,
      })
      .from(schema.alunos)
      .where(or(
        eq(schema.alunos.id, lookupId),
        eq(schema.alunos.userId, lookupId)
      ))
      .limit(1)
      .catch(() => []);

      if (studentRows.length > 0 && studentRows[0].fotoPerfil) {
        return {
          foto: studentRows[0].fotoPerfil,
          updatedAt: studentRows[0].updatedAt,
          entityType: 'student',
          resolvedId: studentRows[0].id,
        };
      }
    } catch {}
  }

  // 3. Resolução Genérica sem tipo explícito:
  // 3.1. Primeiro resolver por users (identidade canônica) por UID
  try {
    const userByUid = await db.select({
      fotoPerfil: schema.users.fotoPerfil,
      updatedAt: schema.users.updatedAt,
      uid: schema.users.uid,
    })
    .from(schema.users)
    .where(eq(schema.users.uid, lookupId))
    .limit(1)
    .catch(() => []);

    if (userByUid.length > 0 && userByUid[0].fotoPerfil) {
      return {
        foto: userByUid[0].fotoPerfil,
        updatedAt: userByUid[0].updatedAt,
        entityType: 'user',
        resolvedId: userByUid[0].uid || lookupId,
      };
    }
  } catch {}

  // 3.2. Segundo resolver por users por ID numérico (users.id)
  const parsedInt = parseInt(lookupId, 10);
  if (!isNaN(parsedInt) && String(parsedInt) === lookupId) {
    try {
      const userById = await db.select({
        fotoPerfil: schema.users.fotoPerfil,
        updatedAt: schema.users.updatedAt,
        uid: schema.users.uid,
      })
      .from(schema.users)
      .where(eq(schema.users.id, parsedInt))
      .limit(1)
      .catch(() => []);

      if (userById.length > 0 && userById[0].fotoPerfil) {
        return {
          foto: userById[0].fotoPerfil,
          updatedAt: userById[0].updatedAt,
          entityType: 'user',
          resolvedId: userById[0].uid || lookupId,
        };
      }
    } catch {}
  }

  // 3.3. Terceiro tentar alunos (por id ou userId)
  try {
    const alunoRows = await db.select({
      fotoPerfil: schema.alunos.fotoPerfil,
      updatedAt: schema.alunos.updatedAt,
      id: schema.alunos.id,
      userId: schema.alunos.userId,
    })
    .from(schema.alunos)
    .where(or(
      eq(schema.alunos.id, lookupId),
      eq(schema.alunos.userId, lookupId)
    ))
    .limit(1)
    .catch(() => []);

    if (alunoRows.length > 0 && alunoRows[0].fotoPerfil) {
      return {
        foto: alunoRows[0].fotoPerfil,
        updatedAt: alunoRows[0].updatedAt,
        entityType: 'student',
        resolvedId: alunoRows[0].id,
      };
    }
  } catch {}

  // 3.4. Quarto: carteirinhas apenas como fallback
  try {
    const carteirinhaRows = await db.select({
      fotoPerfil: schema.carteirinhas.fotoPerfil,
      updatedAt: schema.carteirinhas.updatedAt,
      id: schema.carteirinhas.id,
    })
    .from(schema.carteirinhas)
    .where(or(
      eq(schema.carteirinhas.userId, lookupId),
      eq(schema.carteirinhas.entityId, lookupId),
      eq(schema.carteirinhas.id, lookupId),
      eq(schema.carteirinhas.id, `user-${lookupId}`),
      eq(schema.carteirinhas.id, `student-${lookupId}`)
    ))
    .orderBy(desc(schema.carteirinhas.updatedAt))
    .limit(1)
    .catch(() => []);

    if (carteirinhaRows.length > 0 && carteirinhaRows[0].fotoPerfil) {
      return {
        foto: carteirinhaRows[0].fotoPerfil,
        updatedAt: carteirinhaRows[0].updatedAt,
        entityType: 'carteirinha',
        resolvedId: carteirinhaRows[0].id,
      };
    }
  } catch {}

  return null;
}

/**
 * Atende com segurança a requisição de avatar, garantindo:
 * - Nunca disparar HTTP 500
 * - Fallback para SVG padrão limpo
 * - Cache versionado quando v=query estiver presente
 * - Cache curto quando for fallback padrão
 */
export async function serveAvatar(
  req: Request | any,
  res: Response | any,
  explicitType?: 'user' | 'student'
): Promise<void> {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const rawId = req.params?.id || req.params?.uid || req.query?.id || '';
  const cleanId = typeof rawId === 'string' ? rawId.trim() : String(rawId || '').trim();
  const hasVersionParam = Boolean(req.query?.v || req.query?.t || req.query?.version);

  // Se não houver ID, servir SVG padrão imediatamente
  if (!cleanId) {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.status(200).send(DEFAULT_AVATAR_SVG);
    return;
  }

  try {
    const resolved = await resolveCanonicalAvatarPhoto(cleanId, explicitType);

    if (resolved && resolved.foto) {
      const normalized = normalizeAvatarData(resolved.foto);

      if (normalized) {
        if (normalized.kind === 'redirect' && normalized.url) {
          res.redirect(302, normalized.url);
          return;
        }

        if (normalized.kind === 'buffer' && normalized.buffer) {
          res.setHeader('Content-Type', normalized.mime || 'image/jpeg');
          if (hasVersionParam) {
            // Versioned avatar: cache aggressively
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          } else {
            // Non-versioned avatar: short cache to prevent stale photos
            res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=1800');
          }
          res.status(200).send(normalized.buffer);
          return;
        }
      } else {
        console.warn(`[Avatar Service] Foto não normalizável para ID "${cleanId}". Servindo fallback padrão.`);
      }
    }
  } catch (err: any) {
    console.warn(`[Avatar Service Warning] Erro controlado ao resolver avatar para ID "${cleanId}":`, err?.message || err);
  }

  // Fallback SVG padrão (HTTP 200 sempre, nunca 500)
  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  res.status(200).send(DEFAULT_AVATAR_SVG);
}
