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
