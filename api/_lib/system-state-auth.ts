import type { ExamCallerContext } from './exam-schedule-service.js';

/**
 * A autorização administrativa geral já foi validada no servidor.
 * Evita que uma segunda resolução independente rebaixe o administrador
 * ao escopo público durante a hidratação ou sanitização de provas.
 */
export function applyVerifiedGeneralAdminScope(
  auth: { isGeneralAdmin: boolean },
  caller: ExamCallerContext
): ExamCallerContext {
  if (!auth.isGeneralAdmin || caller.isStrictAdmin) return caller;
  return {
    ...caller,
    authenticated: true,
    isStrictAdmin: true,
    isProfessorOrAdmin: true,
    isInstrutor: false,
    isStudent: false,
    tipo: 'admin',
  };
}


/**
 * req.user é preenchido pelo middleware requireAuth após validar o token
 * assinado e consultar o usuário canônico no banco. Preserva a decisão de
 * administrador que o middleware já calculou, sem confiar em dados do cliente.
 */
export function isVerifiedGeneralAdminRequestUser(user: unknown): boolean {
  if (!user || typeof user !== 'object') return false;
  const requestUser = user as { uid?: unknown; tipo?: unknown; isAdmin?: unknown };
  if (!String(requestUser.uid || '').trim()) return false;
  return requestUser.isAdmin === true ||
    String(requestUser.tipo || '').trim().toLowerCase() === 'admin';
}

export type SystemStateHydrationScope = 'admin' | 'organizer' | 'scoped';

/**
 * Produz o escopo de hidratação a partir da autorização já validada no servidor.
 * Esse valor é enviado c���q�^