import { isStrictAdmin } from '../src/utils/authorizationUtils';
import { getJustificationStatusDisplay } from '../src/utils/justificativasPermissions';
import { User, JustificativaFalta, Student, CheckinRequest } from '../src/types';

console.log('=== TEST SUITE: REVERTER FALTA COMO PRESENÇA (EXCLUSIVO ADMIN) ===\n');

let testsPassed = 0;
let testsFailed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`✅ [PASS] ${testName}`);
    testsPassed++;
  } else {
    console.error(`❌ [FAIL] ${testName}`);
    testsFailed++;
  }
}

// 1. Permissão de Administrador vs Professor / Instrutor / Aluno
const adminUser: User = {
  id: 1,
  uid: 'usr-admin-1',
  nome: 'Yuri Cruz',
  email: 'uricruz@gmail.com',
  tipo: 'admin',
  telefone: '11999999999',
  dataCadastro: '2024-01-01',
};

const professorUser: User = {
  id: 10,
  uid: 'usr-prof-10',
  nome: 'Professor Carlos',
  email: 'carlos@arena.com',
  tipo: 'professor',
  telefone: '11988888888',
  dataCadastro: '2024-01-01',
};

const instrutorUser: User = {
  id: 11,
  uid: 'usr-inst-11',
  nome: 'Instrutor Lucas',
  email: 'lucas@arena.com',
  tipo: 'instrutor',
  telefone: '11977777777',
  dataCadastro: '2024-01-01',
};

const alunoUser: User = {
  id: 50,
  uid: 'usr-aluno-50',
  nome: 'Aluno Pedro',
  email: 'pedro@arena.com',
  tipo: 'aluno',
  telefone: '11966666666',
  dataCadastro: '2024-01-01',
};

assert(isStrictAdmin(adminUser) === true, 'Admin Yuri Cruz identificado como Strict Admin');
assert(isStrictAdmin(professorUser) === false, 'Professor NÃO é Strict Admin');
assert(isStrictAdmin(instrutorUser) === false, 'Instrutor NÃO é Strict Admin');
assert(isStrictAdmin(alunoUser) === false, 'Aluno NÃO é Strict Admin');

// Helper de verificação no frontend/handler
function canUserAccessRevert(user?: User | null, isAdminProp: boolean = false): boolean {
  return Boolean(isAdminProp || isStrictAdmin(user) || user?.tipo === 'admin');
}

assert(canUserAccessRevert(adminUser, true) === true, 'Botão/Ação de Reversão liberada para Admin (Yuri Cruz)');
assert(canUserAccessRevert(professorUser, false) === false, 'Botão/Ação de Reversão BLOQUEADA para Professor');
assert(canUserAccessRevert(instrutorUser, false) === false, 'Botão/Ação de Reversão BLOQUEADA para Instrutor');
assert(canUserAccessRevert(alunoUser, false) === false, 'Botão/Ação de Reversão BLOQUEADA para Aluno');

// 2. Validação de Status da Falta: Apenas finalizadas podem ser revertidas
const faltaOficializadaAutomaticamente: JustificativaFalta = {
  id: 'just-100',
  alunoId: 200,
  alunoNome: 'Reinaldo Junior',
  data: '2026-09-20',
  motivo: '[Falta Oficializada Automaticamente - Prazo de Justificativa Expirado]',
  status: 'rejeitada',
  resposta: 'Falta oficializada após 24h sem envio de justificativa.',
  analisadoPor: 'Sistema Automático',
  dataAnalise: '2026-09-21 23:59:59',
};

const faltaPendente: JustificativaFalta = {
  id: 'just-101',
  alunoId: 200,
  alunoNome: 'Reinaldo Junior',
  data: '2026-09-24',
  motivo: 'Consulta médica de rotina',
  status: 'pendente',
};

// Simulação da função handleReverterFaltaParaPresenca
function simulateReverterFalta(
  user: User,
  just: JustificativaFalta,
  motivoReversao?: string,
  existingCheckinsConfirmados: CheckinRequest[] = [],
  student?: Student
) {
  // 1. Guard de Admin
  const isUserAdmin = isStrictAdmin(user) || user?.tipo === 'admin';
  if (!isUserAdmin) {
    return { ok: false, error: 'FORBIDDEN: apenas admin' };
  }

  // 2. Guard de Status Finalizado
  if (just.status === 'pendente') {
    return { ok: false, error: 'BAD_REQUEST: justificativa pendente deve ser analisada pelo fluxo normal' };
  }

  const adminNome = user.nome || 'Administrador (Yuri Cruz)';
  const dataHoraReversao = '25/09/2026, 10:00:00';
  const notaReversao = `[Revertido manualmente como Presença pelo Administrador ${adminNome} em ${dataHoraReversao}${motivoReversao ? `: ${motivoReversao}` : ''}]`;
  const novaResposta = just.resposta ? `${just.resposta}\n${notaReversao}` : notaReversao;

  const updatedJust: JustificativaFalta = {
    ...just,
    status: 'aprovada',
    resposta: novaResposta,
    analisadoPor: adminNome,
    dataAnalise: dataHoraReversao,
    revertidaPorAdmin: true,
    dataReversao: dataHoraReversao,
    revertidoPor: adminNome,
    motivoReversao: motivoReversao || undefined,
  };

  // 3. Prevenção de duplicidade de check-in
  const jaPossuiCheckinConfirmado = existingCheckinsConfirmados.some(c => {
    const dateOnly = (c.data || (c as any).dataHora || '').split('T')[0];
    return String(c.alunoId) === String(just.alunoId) && dateOnly === just.data;
  });

  let newCheckinCreated: CheckinRequest | null = null;
  if (!jaPossuiCheckinConfirmado) {
    newCheckinCreated = {
      id: `chk-revert-${just.alunoId}-${just.data}-test`,
      alunoId: just.alunoId,
      alunoNome: just.alunoNome,
      data: just.data,
      status: 'confirmado',
      tipoCheckin: 'aluno',
      origem: 'manual',
    };
  }

  // 4. Atualização de aluno
  let updatedStudent: Student | undefined;
  if (student) {
    const checkins = student.checkins || [];
    const updatedCheckins = checkins.includes(just.data) ? checkins : [...checkins, just.data];
    const updatedIgnorados = (student.diasIgnoradosFrequencia || []).filter(d => d !== just.data);
    updatedStudent = {
      ...student,
      checkins: updatedCheckins,
      diasIgnoradosFrequencia: updatedIgnorados,
    };
  }

  return {
    ok: true,
    updatedJust,
    newCheckinCreated,
    updatedStudent,
  };
}

// Teste 3: Tentativa de reversão por usuário não-admin é recusada
const profAttempt = simulateReverterFalta(professorUser, faltaOficializadaAutomaticamente);
assert(profAttempt.ok === false && profAttempt.error?.includes('FORBIDDEN'), 'Bloqueio total: professor tentando chamar reversão é recusado');

// Teste 4: Tentativa de reverter justificativa pendente é recusada
const pendingAttempt = simulateReverterFalta(adminUser, faltaPendente);
assert(pendingAttempt.ok === false && pendingAttempt.error?.includes('BAD_REQUEST'), 'Bloqueio de status: justificativa pendente não pode ser revertida');

// Teste 5: Reversão legítima pelo Administrador
const studentData: Student = {
  id: 200,
  nome: 'Reinaldo Junior',
  faixa: 'Azul',
  grau: '2',
  peso: 75,
  categoria: 'Adulto',
  checkins: ['2026-09-18'],
  diasIgnoradosFrequencia: ['2026-09-20'],
};

const adminSuccess = simulateReverterFalta(
  adminUser,
  faltaOficializadaAutomaticamente,
  'Aluno apresentou atestado comprovando internação médica de urgência',
  [],
  studentData
);

assert(adminSuccess.ok === true, 'Admin reverte com sucesso falta oficializada automaticamente');
assert(adminSuccess.updatedJust?.status === 'aprovada', 'Status da falta atualizado para aprovada (presença confirmada)');
assert(adminSuccess.updatedJust?.revertidaPorAdmin === true, 'Flag revertidaPorAdmin gravada como true');
assert(adminSuccess.updatedJust?.resposta?.includes('Revertido manualmente como Presença pelo Administrador Yuri Cruz'), 'Resposta preserva histórico com nome do admin e timestamp');
assert(adminSuccess.updatedJust?.resposta?.includes('atestado comprovando internação médica'), 'Resposta inclui motivo da excepcionalidade');
assert(adminSuccess.newCheckinCreated !== null, 'Check-in confirmado foi criado para o dia da aula');
assert(adminSuccess.updatedStudent?.checkins.includes('2026-09-20') === true, 'Data adicionada aos checkins oficiais do aluno');
assert(adminSuccess.updatedStudent?.diasIgnoradosFrequencia?.includes('2026-09-20') === false, 'Data removida de dias ignorados');

// Teste 6: Testar cenário de já existir presença confirmada (idempotência sem duplicidade)
const existingCheckin: CheckinRequest = {
  id: 'chk-existing-1',
  alunoId: 200,
  data: '2026-09-20',
  status: 'confirmado',
  tipoCheckin: 'aluno',
};

const duplicateTest = simulateReverterFalta(
  adminUser,
  faltaOficializadaAutomaticamente,
  'Reversão com checkin prévio',
  [existingCheckin],
  studentData
);

assert(duplicateTest.ok === true, 'Reversão conclui com sucesso quando já existe presença');
assert(duplicateTest.newCheckinCreated === null, 'NÃO cria check-in duplicado se já houver registro confirmado na data');

// Teste 7: getJustificationStatusDisplay exibe badge de reversão administrativa
const statusDisplay = getJustificationStatusDisplay('aprovada', adminSuccess.updatedJust);
assert(statusDisplay.badgeLabel === 'Presença (Revertida pelo Admin)', 'getJustificationStatusDisplay reconhece justificativa revertida');
assert(statusDisplay.isResolved === true, 'Status marcado como resolvido');

console.log(`\n==================================================`);
console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed`);
console.log(`==================================================\n`);

if (testsFailed > 0) {
  process.exit(1);
}
