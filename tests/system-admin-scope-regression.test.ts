import { applyVerifiedGeneralAdminScope, getSystemStateHydrationScope, isVerifiedGeneralAdminRequestUser } from '../api/_lib/system-state-auth.js';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log('PASS:', message);
}

const anonymous = {
  authenticated: false,
  isStrictAdmin: false,
  isProfessorOrAdmin: false,
  isInstrutor: false,
  isStudent: false,
};
const elevated = applyVerifiedGeneralAdminScope({ isGeneralAdmin: true }, anonymous);
assert(elevated.authenticated, 'administrador geral validado permanece autenticado no escopo do sistema');
assert(elevated.isStrictAdmin, 'administrador geral validado recebe escopo estrito de administrador');
assert(elevated.isProfessorOrAdmin && elevated.tipo === 'admin', 'escopo de provas e hidratação reconhece o administrador geral');

const student = { ...anonymous, authenticated: true, isStudent: true, tipo: 'aluno' };
const unchangedStudent = applyVerifiedGeneralAdminScope({ isGeneralAdmin: false }, student);
assert(unchangedStudent === student && !unchangedStudent.isStrictAdmin, 'perfil comum não é elevado sem validação administrativa');

const existingAdmin = { ...anonymous, authenticated: true, isStrictAdmin: true, tipo: 'admin' };
const unchangedAdmin = applyVerifiedGeneralAdminScope({ isGeneralAdmin: true }, existingAdmin);
assert(unchangedAdmin === existingAdmin, 'escopo administrativo já resolvido é preservado');

assert(getSystemStateHydrationSc���q�^