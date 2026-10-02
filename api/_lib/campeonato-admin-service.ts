// [ACBJJ Oficial] Serviço de Governança, Autenticação e Autorização de Administradores de Campeonatos (Terceiros)
import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { db, pool, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, and, or, sql } from 'drizzle-orm';
import { isStrictAdmin } from './auth.js';

export interface CampeonatoAdminRecord {
  id: string;
  cpf: string;
  nome: string;
  email: string;
  telefone?: string | null;
  dataNascimento?: string | null;
  projetoNome?: string | null;
  senhaHash: string;
  senhaSalt?: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado' | 'bloqueado' | 'inativo';
  limiteCampeonatos: number;
  token?: string | null;
  motivoRejeicao?: string | null;
  motivoBloqueio?: string | null;
  resetStatus?: string | null;
  resetToken?: string | null;
  resetTokenExpiresAt?: Date | null;
  aprovadoPor?: string | null;
  aprovadoEm?: Date | null;
  rawAdmin?: any;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface CampeonatoAdminAuthRequest extends Request {
  campeonatoAdmin?: CampeonatoAdminRecord;
  campeonatoAdminId?: string;
  isGeneralAdmin?: boolean;
}

/**
 * Utilitário de Hashing seguro com Salt para senhas de administradores terceiros
 */
export function hashAdminPassword(password: string, existingSalt?: string | null): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return { hash, salt };
}

export function verifyAdminPassword(password: string, storedHash: string, salt?: string | null): boolean {
  if (!password || !storedHash) return false;
  if (!salt) {
    // Fallback para SHA-256 simples se nenhum salt foi providenciado
    const simpleHash = crypto.createHash('sha256').update(password).digest('hex');
    return simpleHash === storedHash || password === storedHash;
  }
  const { hash } = hashAdminPassword(password, salt);
  return hash === storedHash;
}

export function generateAdminSessionToken(adminId: string): string {
  const randomSuffix = crypto.randomBytes(16).toString('hex');
  return `token-campadmin-${adminId}-${randomSuffix}`;
}

export function extractRequestToken(req: Request): string {
  const authHeader = req.headers.authorization || (req.headers as any).Authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.split('Bearer ')[1]?.trim() || '';
  }
  if (req.query?.token && typeof req.query.token === 'string') {
    return req.query.token.trim();
  }
  return '';
}

export function extractClientNetwork(req: Request): { ip: string; userAgent: string } {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket?.remoteAddress || '127.0.0.1';
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'Unknown';
  return { ip, userAgent };
}

/**
 * Registra auditoria de ações no ecossistema de administradores de campeonatos
 */
export async function logCampeonatoAdminAction(data: {
  adminId?: string;
  adminNome?: string;
  acao: string;
  alvoTipo?: string;
  alvoId?: string;
  detalhe?: string;
  ip?: string;
  userAgent?: string;
  rawLog?: any;
}) {
  try {
    if (!isDatabaseUrlConfigured) return;
    await db.insert(schema.campeonatoAdminLogs).values({
      adminId: data.adminId || null,
      adminNome: data.adminNome || null,
      acao: data.acao,
      alvoTipo: data.alvoTipo || null,
      alvoId: data.alvoId || null,
      detalhe: data.detalhe || null,
      ip: data.ip || null,
      userAgent: data.userAgent || null,
      rawLog: data.rawLog || {},
    });
  } catch (err) {
    console.warn('[CampeonatoAdminLog] Notice inserting audit log:', err);
  }
}

/**
 * Middleware: Exige autenticação estrita de Administrador de Campeonato Aprovado
 */
export const requireCampeonatoAdmin = async (
  req: CampeonatoAdminAuthRequest,
  res: Response,
  next: NextFunction
) => {
  const token = extractRequestToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Unauthorized: Token de autorização não fornecido.',
      code: 'UNAUTHORIZED',
    });
  }

  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Database not available', code: 'DB_UNAVAILABLE' });
    }

    // Busca o administrador terceiro por token de sessão ou ID embutido
    let adminRecord: any = null;
    const directMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.token, token)).limit(1);
    if (directMatches.length > 0) {
      adminRecord = directMatches[0];
    } else if (token.startsWith('token-campadmin-')) {
      const parts = token.replace('token-campadmin-', '').split('-');
      const adminId = parts[0];
      if (adminId) {
        const idMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, adminId)).limit(1);
        if (idMatches.length > 0) {
          adminRecord = idMatches[0];
        }
      }
    }

    if (!adminRecord) {
      return res.status(401).json({
        error: 'Sessão inválida ou expirada. Efetue login novamente.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    // Verificação de Status
    if (adminRecord.status === 'pendente') {
      return res.status(403).json({
        error: 'Seu cadastro de Administrador de Campeonato está em análise pelo Administrador Geral do ACBJJ. Aguarde a aprovação.',
        code: 'ACCOUNT_PENDING_APPROVAL',
      });
    }

    if (adminRecord.status === 'rejeitado') {
      return res.status(403).json({
        error: `Seu cadastro de Administrador de Campeonato foi recusado. Motivo: ${adminRecord.motivoRejeicao || 'Não informado.'}`,
        code: 'ACCOUNT_REJECTED',
      });
    }

    if (adminRecord.status === 'bloqueado' || adminRecord.status === 'inativo') {
      return res.status(403).json({
        error: `Sua conta de Administrador de Campeonato está bloqueada ou inativa. Motivo: ${adminRecord.motivoBloqueio || 'Contate a administração geral.'}`,
        code: 'ACCOUNT_BLOCKED',
      });
    }

    if (adminRecord.status !== 'aprovado') {
      return res.status(403).json({
        error: 'Acesso não autorizado para este status de conta.',
        code: 'FORBIDDEN',
      });
    }

    req.campeonatoAdmin = adminRecord as CampeonatoAdminRecord;
    req.campeonatoAdminId = adminRecord.id;
    req.isGeneralAdmin = false;
    next();
  } catch (err: any) {
    console.error('[requireCampeonatoAdmin] Erro na validação de sessão:', err);
    return res.status(500).json({ error: 'Erro interno ao validar autenticação', details: err?.message || String(err) });
  }
};

/**
 * Middleware Dual: Permite tanto o Administrador Geral quanto o Administrador de Campeonato
 */
export const requireCampeonatoAdminOrGeneralAdmin = async (
  req: CampeonatoAdminAuthRequest,
  res: Response,
  next: NextFunction
) => {
  const token = extractRequestToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Unauthorized: Token de autorização não fornecido.',
      code: 'UNAUTHORIZED',
    });
  }

  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Database not available', code: 'DB_UNAVAILABLE' });
    }

    // 1. Testa se é Admin Geral (via users table)
    const tokenUid = token.startsWith('token-') && !token.startsWith('token-campadmin-') ? token.replace('token-', '').trim() : token.trim();
    if (tokenUid) {
      const userMatches = await db.select().from(schema.users).where(eq(schema.users.uid, tokenUid)).limit(1);
      if (userMatches.length > 0) {
        const u = userMatches[0];
        const isGenAdmin = u.tipo === 'admin' || isStrictAdmin(u) || (u.rawUser as any)?.tipo === 'admin';
        if (isGenAdmin) {
          req.isGeneralAdmin = true;
          req.campeonatoAdminId = undefined;
          return next();
        }
      }
    }

    // 2. Testa se é Administrador de Campeonato aprovado
    let adminRecord: any = null;
    const directMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.token, token)).limit(1);
    if (directMatches.length > 0) {
      adminRecord = directMatches[0];
    } else if (token.startsWith('token-campadmin-')) {
      const parts = token.replace('token-campadmin-', '').split('-');
      const adminId = parts[0];
      if (adminId) {
        const idMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, adminId)).limit(1);
        if (idMatches.length > 0) {
          adminRecord = idMatches[0];
        }
      }
    }

    if (!adminRecord) {
      return res.status(401).json({
        error: 'Sessão inválida ou não autorizada para gestão de campeonatos.',
        code: 'UNAUTHORIZED',
      });
    }

    if (adminRecord.status !== 'aprovado') {
      return res.status(403).json({
        error: `Acesso negado: Administrador com status '${adminRecord.status}'.`,
        code: 'ACCOUNT_NOT_APPROVED',
      });
    }

    req.isGeneralAdmin = false;
    req.campeonatoAdmin = adminRecord as CampeonatoAdminRecord;
    req.campeonatoAdminId = adminRecord.id;
    return next();
  } catch (err: any) {
    console.error('[requireCampeonatoAdminOrGeneralAdmin] Erro na validação:', err);
    return res.status(500).json({ error: 'Erro interno ao validar autorização', details: err?.message || String(err) });
  }
};

/**
 * Validação de propriedade e autorização sobre um campeonato específico
 */
export async function assertChampionshipOwnership(
  campeonatoId: string,
  adminId: string | undefined,
  isGeneralAdmin: boolean | undefined
): Promise<{ allowed: boolean; campeonato?: any; reason?: string }> {
  if (isGeneralAdmin) {
    const list = await db.select().from(schema.campeonatos).where(eq(schema.campeonatos.id, campeonatoId)).limit(1);
    return { allowed: true, campeonato: list[0] || null };
  }

  if (!adminId) {
    return { allowed: false, reason: 'Identificador do administrador não fornecido' };
  }

  const list = await db.select().from(schema.campeonatos).where(eq(schema.campeonatos.id, campeonatoId)).limit(1);
  if (list.length === 0) {
    return { allowed: false, reason: 'Campeonato não encontrado' };
  }

  const champ = list[0];
  const champAdminId = champ.campeonatoAdminId || (champ.rawCampeonato as any)?.campeonatoAdminId;

  if (champAdminId && String(champAdminId) === String(adminId)) {
    return { allowed: true, campeonato: champ };
  }

  return {
    allowed: false,
    reason: 'Você não tem permissão para gerenciar este campeonato pertencente a outro organizador.',
  };
}

/**
 * Verifica se o administrador terceiro já atingiu o limite de campeonatos criados
 */
export async function checkChampionshipCreationLimit(adminId: string): Promise<{
  canCreate: boolean;
  currentCount: number;
  limit: number;
}> {
  const adminMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, adminId)).limit(1);
  if (adminMatches.length === 0) {
    return { canCreate: false, currentCount: 0, limit: 0 };
  }

  const limit = adminMatches[0].limiteCampeonatos ?? 1;

  // Conta quantos campeonatos estão vinculados a este adminId
  const allChamps = await db.select().from(schema.campeonatos);
  const currentCount = allChamps.filter((c) => {
    const ownerId = c.campeonatoAdminId || (c.rawCampeonato as any)?.campeonatoAdminId;
    return ownerId && String(ownerId) === String(adminId);
  }).length;

  return {
    canCreate: currentCount < limit,
    currentCount,
    limit,
  };
}
