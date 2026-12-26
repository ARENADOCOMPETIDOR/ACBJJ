import { Request, Response, NextFunction } from 'express';
import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, or } from 'drizzle-orm';
import { verifySessionToken } from './session-token.js';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
  isProtectedMasterAdminUser,
} from './master-admin-guard.js';

export interface DecodedIdToken {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
  tipo?: string;
  isAdmin?: boolean;
  [key: string]: any;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken & {
    tipo?: string;
    isAdmin?: boolean;
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization || (req.headers as any).Authorization;
  const token = authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid authorization token', code: 'UNAUTHORIZED', reason: 'TOKEN_MISSING' });
  }

  const claims = verifySessionToken(token);
  if (!claims) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token', code: 'UNAUTHORIZED', reason: 'TOKEN_INVALID_OR_EXPIRED' });
  }

  try {
    let decodedToken: DecodedIdToken | null = null;

    if (isDatabaseUrlConfigured) {
      const dbUsers = await db.select().from(schema.users).where(eq(schema.users.uid, claims.uid)).limit(1);
      if (dbUsers.length > 0) {
        const userRow = dbUsers[0];
        const rawUser = (userRow.rawUser as any) || {};
        const tipo = String(userRow.tipo || rawUser.tipo || 'aluno').toLowerCase();
        const accountStatus = String(userRow.status || rawUser.status || '').trim().toLowerCase();
        const isApproved =
          accountStatus === 'ativo' ||
          accountStatus === 'aprovado' ||
          tipo === 'admin' ||
          isStrictAdmin(userRow);

        if (!isApproved) {
          return res.status(403).json({ error: 'Conta pendente de aprovação.', code: 'ACCOUNT_PENDING_APPROVAL' });
        }

        let alunoId: string | undefined;
        if (tipo === 'aluno') {
          const identifiers = [userRow.uid, String(userRow.id)].filter(Boolean).map(String);
          const alunoRows = await db.select().from(schema.alunos).where(
            or(
              ...identifiers.map((value) => eq(schema.alunos.userId, value)),
              ...identifiers.map((value) => eq(schema.alunos.id, value))
            )
          ).limit(1);
          if (alunoRows.length > 0) alunoId = String(alunoRows[0].id);
        }

        decodedToken = {
          uid: userRow.uid || String(userRow.id),
          id: userRow.id,
          userNumericId: userRow.id,
          userUid: userRow.uid || undefined,
          ...(alunoId ? { alunoId } : {}),
          email: userRow.email || rawUser.email,
          name: userRow.name || rawUser.nome || rawUser.name,
          tipo,
          isAdmin: tipo === 'admin' || isStrictAdmin(userRow),
        };
      } else {
        const dbAlunos = await db.select().from(schema.alunos).where(
          or(
            eq(schema.alunos.id, claims.uid),
            eq(schema.alunos.userId, claims.uid)
          )
        ).limit(1);

        if (dbAlunos.length > 0) {
          const alunoRow = dbAlunos[0];
          const status = String(alunoRow.status || 'ativo').trim().toLowerCase();
          if (!['ativo', 'aprovado'].includes(status)) {
            return res.status(403).json({ error: 'Conta pendente de aprovação.', code: 'ACCOUNT_PENDING_APPROVAL' });
          }
          decodedToken = {
            uid: alunoRow.userId || String(alunoRow.id),
            id: alunoRow.id,
            alunoId: alunoRow.id,
            email: alunoRow.email || undefined,
            name: alunoRow.nome || undefined,
            tipo: 'aluno',
            isAdmin: false,
          };
        }
      }

      if (!decodedToken) {
        return res.status(401).json({ error: 'Unauthorized: Session user no longer exists', code: 'UNAUTHORIZED', reason: 'SESSION_USER_NOT_FOUND' });
      }
    } else {
      decodedToken = {
        uid: claims.uid,
        id: claims.id,
        email: claims.email,
        name: claims.name,
        tipo: claims.tipo || 'aluno',
        isAdmin: claims.tipo === 'admin',
      };
    }

    req.user = decodedToken as any;
    next();
  } catch (error: any) {
    // A falha ao consultar a base não significa que a assinatura do token seja inválida.
    console.error('[requireAuth] Session/account lookup unavailable:', error?.message || String(error));
    return res.status(503).json({
      error: 'Serviço de validação de sessão temporariamente indisponível.',
      code: 'AUTH_VALIDATION_UNAVAILABLE',
    });
  }
};

export const isStrictAdmin = (user: any): boolean => {
  if (!user) return false;
  if (isProtectedMasterAdminUser(user)) return true;
  if (user.tipo === 'admin') return true;
  const email = String(user.email || '').trim().toLowerCase();
  if (
    email === MASTER_ADMIN_EMAIL.toLowerCase() ||
    email === 'uricruz@gmail.com' ||
    email === 'yuricruz@gmail.com' ||
    email === 'acbjj@acbjj.com.br'
  ) {
    return true;
  }
  const uid = String(user.uid || '').trim();
  const idNum = Number(user.id);
  if (uid === MASTER_ADMIN_UID || idNum === MASTER_ADMIN_USER_ID || uid === 'usr-admin' || uid === 'admin') {
    return true;
  }
  if (user.isAdmin === true && user.tipo !== 'professor' && user.tipo !== 'instrutor' && user.tipo !== 'aluno') {
    return true;
  }
  return false;
};

export const requireStrictAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return requireAuth(req, res, () => {
      if (!req.user || !isStrictAdmin(req.user)) {
        return res.status(403).json({ error: 'Forbidden: Acesso restrito ao Administrador Geral', code: 'FORBIDDEN' });
      }
      next();
    });
  }

  if (!isStrictAdmin(req.user)) {
    return res.status(403).json({ error: 'Forbidden: Acesso restrito ao Administrador Geral', code: 'FORBIDDEN' });
  }

  next();
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return requireAuth(req, res, () => {
      if (!req.user) {
        return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
      }

      const isPermitted = isStrictAdmin(req.user) ||
        req.user.tipo === 'admin' ||
        Boolean((req.user as any).admin);

      if (!isPermitted) {
        return res.status(403).json({ error: 'Forbidden: Acesso restrito a Administradores (ADM)', code: 'FORBIDDEN' });
      }

      next();
    });
  }

  const isPermitted = isStrictAdmin(req.user) ||
    req.user.tipo === 'admin' ||
    Boolean((req.user as any).admin);

  if (!isPermitted) {
    return res.status(403).json({ error: 'Forbidden: Acesso restrito a Administradores (ADM)', code: 'FORBIDDEN' });
  }

  next();
};

export const requireProfessorOrAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return requireAuth(req, res, () => {
      if (!req.user) {
        return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
      }

      const isPermitted = isStrictAdmin(req.user) ||
        req.user.tipo === 'professor' ||
        req.user.tipo === 'admin' ||
        Boolean((req.user as any).admin);

      if (!isPermitted) {
        return res.status(403).json({ error: 'Forbidden: Acesso restrito a Professores e Administradores (Instrutores não possuem permissão)', code: 'FORBIDDEN' });
      }

      next();
    });
  }

  const isPermitted = isStrictAdmin(req.user) ||
    req.user.tipo === 'professor' ||
    req.user.tipo === 'admin' ||
    Boolean((req.user as any).admin);

  if (!isPermitted) {
    return res.status(403).json({ error: 'Forbidden: Acesso restrito a Professores e Administradores (Instrutores não possuem permissão)', code: 'FORBIDDEN' });
  }

  next();
};


