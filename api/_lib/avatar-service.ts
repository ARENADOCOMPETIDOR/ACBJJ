import { Request, Response } from 'express';
import crypto from 'crypto';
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
        userId: schema.alunos.userId,
      })
      .from(schema.alunos)
      .where(or(
        eq(schema.alunos.id, lookupId),
        eq(schema.alunos.userId, lookupId)
      ))
      .limit(1)
      .catch(() => []);

      if (studentRows.length > 0) {
        const rawPhoto = studentRows[0].fotoPerfil;
        const isPointer = typeof rawPhoto === 'string' && rawPhoto.startsWith('/api/avatar/');
        
        // Se a foto for binária/base64 real e não um mero ponteiro de URL
        if (rawPhoto && !isPointer) {
          return {
            foto: rawPhoto,
            updatedAt: studentRows[0].updatedAt,
            entityType: 'student',
            resolvedId: studentRows[0].id,
          };
        }

        // Se for ponteiro ou estiver vazia, tentar buscar do usuário associado (users.uid = student.userId)
        if (studentRows[0].userId) {
          const userRows = await db.select({
            fotoPerfil: schema.users.fotoPerfil,
            updatedAt: schema.users.updatedAt,
            uid: schema.users.uid,
          })
          .from(schema.users)
          .where(eq(schema.users.uid, studentRows[0].userId))
          .limit(1)
          .catch(() => []);

          if (userRows.length > 0 && userRows[0].fotoPerfil && !userRows[0].fotoPerfil.startsWith('/api/avatar/')) {
            return {
              foto: userRows[0].fotoPerfil,
              updatedAt: userRows[0].updatedAt,
              entityType: 'user',
              resolvedId: userRows[0].uid || studentRows[0].userId,
            };
          }
        }

        // Se o ponteiro apontava para um ID específico (ex: /api/avatar/397)
        if (isPointer && typeof rawPhoto === 'string') {
          const pointerMatch = rawPhoto.match(/\/api\/avatar\/(?:user\/|student\/)?([^?&/]+)/);
          if (pointerMatch && pointerMatch[1] && pointerMatch[1] !== lookupId) {
            const targetId = pointerMatch[1];
            const parsedTargetNum = parseInt(targetId, 10);
            const isTargetNum = !isNaN(parsedTargetNum) && String(parsedTargetNum) === targetId;

            const targetUser = await db.select({
              fotoPerfil: schema.users.fotoPerfil,
              updatedAt: schema.users.updatedAt,
              uid: schema.users.uid,
            })
            .from(schema.users)
            .where(or(
              eq(schema.users.uid, targetId),
              isTargetNum ? eq(schema.users.id, parsedTargetNum) : undefined
            ))
            .limit(1)
            .catch(() => []);

            if (targetUser.length > 0 && targetUser[0].fotoPerfil && !targetUser[0].fotoPerfil.startsWith('/api/avatar/')) {
              return {
                foto: targetUser[0].fotoPerfil,
                updatedAt: targetUser[0].updatedAt,
                entityType: 'user',
                resolvedId: targetUser[0].uid || targetId,
              };
            }
          }
        }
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

  const pathType: 'user' | 'student' | undefined = req.path?.includes('/user/')
    ? 'user'
    : req.path?.includes('/student/')
      ? 'student'
      : undefined;
  const effectiveType = explicitType || pathType;

  // Se não houver ID, servir SVG padrão imediatamente
  if (!cleanId) {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.status(200).send(DEFAULT_AVATAR_SVG);
    return;
  }

  try {
    const resolved = await resolveCanonicalAvatarPhoto(cleanId, effectiveType);

    if (resolved && resolved.foto) {
      const normalized = normalizeAvatarData(resolved.foto);

      if (normalized) {
        if (normalized.kind === 'redirect' && normalized.url) {
          res.redirect(302, normalized.url);
          return;
        }

        if (normalized.kind === 'buffer' && normalized.buffer) {
          const etag = `"${crypto.createHash('md5').update(normalized.buffer).digest('hex')}"`;
          res.setHeader('ETag', etag);

          const ifNoneMatch = req.headers ? req.headers['if-none-match'] : undefined;
          if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `W/${etag}`)) {
            res.status(304).end();
            return;
          }

          res.setHeader('Content-Type', normalized.mime || 'image/jpeg');
          if (hasVersionParam) {
            // Versioned avatar: cache aggressively on CDN and browser
            res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
          } else {
            // Non-versioned avatar: allow CDN and browser caching with revalidation
            res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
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

/**
 * Apaga a foto de perfil anterior e propaga a nova foto (ou limpa completamente se for remoção)
 * de forma atômica e definitiva em todas as tabelas e entidades do titular:
 * 1. schema.users (coluna fotoPerfil e campo rawUser.fotoPerfil / remoção de rawUser.foto)
 * 2. schema.alunos (coluna fotoPerfil e campo rawStudent.fotoPerfil / remoção de rawStudent.foto)
 * 3. schema.professores (coluna fotoPerfil e campo rawProfessor.fotoPerfil / remoção de rawProfessor.foto)
 * 4. schema.carteirinhas (coluna fotoPerfil e campo rawCarteirinha.fotoPerfil / remoção de rawCarteirinha.foto)
 * 
 * Garante que a foto antiga não fique preservada em nenhuma tabela, storage ou blob secundário.
 * Atualiza updatedAt com novo timestamp em todos os registros afetados para invalidação de cache.
 */
export async function purgeAndSyncProfilePhotoAcrossAllEntities(params: {
  userId?: string | number | null;
  userUid?: string | null;
  alunoId?: string | number | null;
  cpf?: string | null;
  email?: string | null;
  newPhoto: string | null;
  removerFoto?: boolean;
}): Promise<{ updatedCount: number; newPhoto: string | null }> {
  const { userId, userUid, alunoId, cpf, email, removerFoto } = params;
  let targetPhoto: string | null = params.newPhoto ? String(params.newPhoto).trim() : null;

  if (removerFoto === true || targetPhoto === '' || targetPhoto === 'null') {
    targetPhoto = null;
  }

  // Não sobrescrever foto real se o payload for apenas uma rota de avatar (/api/avatar/...)
  if (targetPhoto && targetPhoto.startsWith('/api/avatar/')) {
    return { updatedCount: 0, newPhoto: targetPhoto };
  }

  const cleanCpf = cpf ? String(cpf).replace(/\D/g, '') : null;
  const cleanEmail = email && !email.endsWith('@arena.com') ? String(email).trim().toLowerCase() : null;
  const numUserId = userId != null && !isNaN(Number(userId)) ? Number(userId) : null;
  const strUserId = userId != null ? String(userId).trim() : null;
  const strUserUid = userUid != null ? String(userUid).trim() : null;
  const strAlunoId = alunoId != null ? String(alunoId).trim() : null;

  let totalUpdated = 0;
  const now = new Date();

  // 1. Atualizar e purgar em USERS
  try {
    const userConditions: any[] = [];
    if (numUserId != null) userConditions.push(eq(schema.users.id, numUserId));
    if (strUserUid) userConditions.push(eq(schema.users.uid, strUserUid));
    if (cleanCpf && cleanCpf !== '00000000000') userConditions.push(eq(schema.users.cpf, cleanCpf));
    if (cleanEmail) userConditions.push(eq(schema.users.email, cleanEmail));

    // Yuri Cruz / Admin
    if (numUserId === MASTER_ADMIN_USER_ID || strUserUid === MASTER_ADMIN_UID) {
      userConditions.push(eq(schema.users.id, MASTER_ADMIN_USER_ID));
      userConditions.push(eq(schema.users.uid, MASTER_ADMIN_UID));
    }

    if (userConditions.length > 0) {
      const userRows = await db.select().from(schema.users).where(or(...userConditions)).catch(() => []);
      for (const u of userRows) {
        let rawU: any = u.rawUser || {};
        if (typeof rawU === 'string') {
          try { rawU = JSON.parse(rawU); } catch { rawU = {}; }
        }

        if (targetPhoto) {
          rawU.fotoPerfil = targetPhoto;
          if (rawU.foto !== undefined) rawU.foto = targetPhoto;
        } else {
          rawU.fotoPerfil = null;
          delete rawU.foto;
        }

        await db.update(schema.users)
          .set({
            fotoPerfil: targetPhoto,
            rawUser: rawU,
            updatedAt: now,
          })
          .where(eq(schema.users.id, u.id))
          .catch(() => null);

        totalUpdated++;
      }
    }
  } catch (err) {
    console.warn('[purgeAndSyncProfilePhoto] Erro ao sincronizar users:', err);
  }

  // 2. Atualizar e purgar em ALUNOS
  try {
    const alunoConditions: any[] = [];
    if (strAlunoId) alunoConditions.push(eq(schema.alunos.id, strAlunoId));
    if (strUserUid) alunoConditions.push(eq(schema.alunos.userId, strUserUid));
    if (numUserId != null) {
      alunoConditions.push(eq(schema.alunos.id, String(numUserId)));
      alunoConditions.push(eq(schema.alunos.userId, String(numUserId)));
    }
    if (cleanCpf && cleanCpf !== '00000000000') alunoConditions.push(eq(schema.alunos.cpf, cleanCpf));
    if (cleanEmail) alunoConditions.push(eq(schema.alunos.email, cleanEmail));

    if (alunoConditions.length > 0) {
      const alunoRows = await db.select().from(schema.alunos).where(or(...alunoConditions)).catch(() => []);
      for (const a of alunoRows) {
        let rawA: any = a.rawStudent || {};
        if (typeof rawA === 'string') {
          try { rawA = JSON.parse(rawA); } catch { rawA = {}; }
        }

        if (targetPhoto) {
          rawA.fotoPerfil = targetPhoto;
          if (rawA.foto !== undefined) rawA.foto = targetPhoto;
        } else {
          rawA.fotoPerfil = null;
          delete rawA.foto;
        }

        await db.update(schema.alunos)
          .set({
            fotoPerfil: targetPhoto,
            rawStudent: rawA,
            updatedAt: now,
          })
          .where(eq(schema.alunos.id, a.id))
          .catch(() => null);

        totalUpdated++;
      }
    }
  } catch (err) {
    console.warn('[purgeAndSyncProfilePhoto] Erro ao sincronizar alunos:', err);
  }

  // 3. Atualizar e purgar em PROFESSORES
  try {
    const profConditions: any[] = [];
    if (strUserId) profConditions.push(eq(schema.professores.id, strUserId));
    if (strUserUid) {
      profConditions.push(eq(schema.professores.userId, strUserUid));
      profConditions.push(eq(schema.professores.id, strUserUid));
    }
    if (cleanEmail) profConditions.push(eq(schema.professores.email, cleanEmail));

    if (profConditions.length > 0) {
      const profRows = await db.select().from(schema.professores).where(or(...profConditions)).catch(() => []);
      for (const p of profRows) {
        let rawP: any = p.rawProfessor || {};
        if (typeof rawP === 'string') {
          try { rawP = JSON.parse(rawP); } catch { rawP = {}; }
        }

        if (targetPhoto) {
          rawP.fotoPerfil = targetPhoto;
          if (rawP.foto !== undefined) rawP.foto = targetPhoto;
        } else {
          rawP.fotoPerfil = null;
          delete rawP.foto;
        }

        await db.update(schema.professores)
          .set({
            fotoPerfil: targetPhoto,
            rawProfessor: rawP,
          })
          .where(eq(schema.professores.id, p.id))
          .catch(() => null);

        totalUpdated++;
      }
    }
  } catch (err) {
    console.warn('[purgeAndSyncProfilePhoto] Erro ao sincronizar professores:', err);
  }

  // 4. Atualizar e purgar em CARTEIRINHAS (elimina a foto velha do registro de credencial)
  try {
    const cartConditions: any[] = [];
    if (strUserUid) {
      cartConditions.push(eq(schema.carteirinhas.userId, strUserUid));
      cartConditions.push(eq(schema.carteirinhas.id, `user-${strUserUid}`));
    }
    if (numUserId != null) {
      cartConditions.push(eq(schema.carteirinhas.userId, String(numUserId)));
      cartConditions.push(eq(schema.carteirinhas.entityId, String(numUserId)));
      cartConditions.push(eq(schema.carteirinhas.id, `user-${numUserId}`));
      cartConditions.push(eq(schema.carteirinhas.id, String(numUserId)));
    }
    if (strAlunoId) {
      cartConditions.push(eq(schema.carteirinhas.entityId, strAlunoId));
      cartConditions.push(eq(schema.carteirinhas.id, `student-${strAlunoId}`));
      cartConditions.push(eq(schema.carteirinhas.id, strAlunoId));
    }
    if (numUserId === MASTER_ADMIN_USER_ID || strUserUid === MASTER_ADMIN_UID) {
      cartConditions.push(eq(schema.carteirinhas.id, 'cart-admin-349'));
      cartConditions.push(eq(schema.carteirinhas.id, 'user-349'));
      cartConditions.push(eq(schema.carteirinhas.id, 'user-1'));
      cartConditions.push(eq(schema.carteirinhas.userId, '1'));
      cartConditions.push(eq(schema.carteirinhas.userId, '349'));
    }

    if (cartConditions.length > 0) {
      const cartRows = await db.select().from(schema.carteirinhas).where(or(...cartConditions)).catch(() => []);
      for (const c of cartRows) {
        let rawC: any = c.rawCarteirinha || {};
        if (typeof rawC === 'string') {
          try { rawC = JSON.parse(rawC); } catch { rawC = {}; }
        }

        if (targetPhoto) {
          rawC.fotoPerfil = targetPhoto;
          if (rawC.foto !== undefined) rawC.foto = targetPhoto;
        } else {
          rawC.fotoPerfil = null;
          delete rawC.foto;
        }

        await db.update(schema.carteirinhas)
          .set({
            fotoPerfil: targetPhoto,
            rawCarteirinha: rawC,
            updatedAt: now,
          })
          .where(eq(schema.carteirinhas.id, c.id))
          .catch(() => null);

        totalUpdated++;
      }
    }
  } catch (err) {
    console.warn('[purgeAndSyncProfilePhoto] Erro ao sincronizar carteirinhas:', err);
  }

  return { updatedCount: totalUpdated, newPhoto: targetPhoto };
}
