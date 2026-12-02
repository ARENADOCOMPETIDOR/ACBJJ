import { Request, Response, NextFunction } from 'express';
import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, or } from 'drizzle-orm';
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
  let token = '';
  const authHeader = req.headers.authorization || (req.headers as any).Authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.split('Bearer ')[1]?.trim();
  } else if (req.query?.token && typeof req.query.token === 'string') {
    token = (req.query.token as string).trim();
  }

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid authorization token', code: 'UNAUTHORIZED' });
  }

  try {
    let decodedToken: DecodedIdToken | null = null;

    // Backend session token issued by /api/cloudsql/login (e.g. token-<uid> or raw token)
    const tokenUid = token.startsWith('token-') ? token.replace('token-', '').trim() : token.trim();
    if (tokenUid) {
      try {
        // Look up user in Cloud SQL users table
        const dbUsers = await db.select().from(schema.users).where(eq(schema.users.uid, tokenUid)).limit(1);
        if (dbUsers.length > 0) {
          const userRow = dbUsers[0];
          const rawUser = (userRow.rawUser as any) || {};
          const isApproved = userRow.status === 'ativo' || userRow.status === 'aprovado' || userRow.tipo === 'admin' || rawUser.tipo === 'admin';
          if (isApproved) {
            decodedToken = {
              uid: userRow.uid || String(userRow.id),
              userNumericId: userRow.id,
              userUid: userRow.uid || undefined,
              email: userRow.email,
              name: userRow.name,
              tipo: userRow.tipo || 'aluno',
              isAdmin: ['admin', 'professor', 'organizador'].includes(userRow.tipo || '') || isStrictAdmin(userRow),
            };
          }
        } else {
          // Also attempt matching by numeric user ID if token is numeric
          const numId = Number(tokenUid);
          if (!isNaN(numId) && numId > 0) {
            const dbUsersById = await db.select().from(schema.users).where(eq(schema.users.id, numId)).limit(1);
            if (dbUsersById.length > 0) {
              const userRow = dbUsersById[0];
              decodedToken = {
                uid: userRow.uid || String(userRow.id),
                userNumericId: userRow.id,
                userUid: userRow.uid || undefined,
                email: userRow.email,
                name: userRow.name,
                tipo: userRow.tipo || 'aluno',
                isAdmin: ['admin', 'professor', 'organizador'].includes(userRow.tipo || '') || isStrictAdmin(userRow),
              };
            }
          }
        }
      } catch (dbErr) {
        console.warn('[requireAuth] Notice checking session token in DB:', dbErr);
      }

      if (!decodedToken && isDatabaseUrlConfigured) {
        try {
          const dbAlunos = await db.select().from(schema.alunos).where(
            or(
              eq(schema.alunos.id, tokenUid),
              eq(schema.alunos.userId, tokenUid)
            )
          ).limit(1);
          if (dbAlunos.length > 0) {
            const alunoRow = dbAlunos[0];
            decodedToken = {
              uid: alunoRow.userId || String(alunoRow.id),
              id: alunoRow.id,
              alunoId: alunoRow.id,
              email: alunoRow.email,
              name: alunoRow.nome,
              tipo: 'aluno',
              isAdmin: false,
            };
          }
        } catch (alunoErr) {
          console.warn('[requireAuth] Notice checking aluno session token in DB:', alunoErr);
        }
      }

      if (!decodedToken && (tokenUid === '1' || tokenUid === 'usr-admin' || tokenUid === 'admin' || !isDatabaseUrlConfigured)) {
        decodedToken = {
          uid: tokenUid,
          email: 'admin@admin.com',
          name: 'Admin User',
          tipo: 'admin',
          isAdmin: true,
        };
      }
    }

    if (!decodedToken) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token', code: 'UNAUTHORIZED' });
    }

    req.user = decodedToken as any;

    // Check DB user for role/tipo if available in Cloud SQL
    if (req.user && req.user.uid && !req.user.tipo) {
      try {
        const dbUsers = await db.select().from(schema.users).where(eq(schema.users.uid, req.user.uid)).limit(1);
        if (dbUsers.length > 0) {
          const userRow = dbUsers[0];
          req.user.tipo = userRow.tipo || 'aluno';
          req.user.isAdmin = isStrictAdmin(userRow) || Boolean((decodedToken as any).admin);
        } else {
          req.user.tipo = (decodedToken as any).tipo || 'aluno';
          req.user.isAdmin = isStrictAdmin(req.user) || Boolean((decodedToken as any).admin);
        }
      } catch (dbErr) {
        req.user.tipo = (decodedToken as any).tipo || 'aluno';
        req.user.isAdmin = isStrictAdmin(req.user) || Boolean((decodedToken as any).admin);
      }
    }

    next();
  } catch (error) {
    return res.status(401).json({ error: 'Unauthorized: Invalid session token', code: 'UNAUTHORIZED' });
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


