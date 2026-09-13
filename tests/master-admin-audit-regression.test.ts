/**
 * Testes de Regressão da Regra Arquitetural do Master Admin (ID 349 / UID 1)
 * na Auditoria e Integridade Relacional do Sistema ACBJJ.
 */

import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_NAME,
  MASTER_ADMIN_EMAIL,
  isCanonicalMasterAdminUser,
  isEmbeddedMasterAdminProfessorReference,
  isMasterAdminReservedCpf,
} from '../api/_lib/master-admin-guard.js';

import {
  isCanonicalMasterAdminUser as isCanonicalClient,
  isEmbeddedMasterAdminProfessorReference as isEmbeddedClient,
  isMasterAdminReservedCpf as isReservedCpfClient,
} from '../src/utils/masterAdminConstants.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`✅ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`❌ FAIL: ${testName}`);
    failed++;
  }
}

console.log('--- TESTANDO CONSTANTES E REGRAS DO MASTER ADMIN ---');

// 1. Identificação canônica do Master Admin
const validMasterUser = {
  id: 349,
  uid: '1',
  email: 'admin@admin.com',
  name: 'YURI CRUZ',
  role: 'admin',
};

const fakeMasterUserBadId = {
  id: 999,
  uid: '1',
  email: 'admin@admin.com',
  name: 'YURI CRUZ',
  role: 'admin',
};

const fakeMasterUserBadEmail = {
  id: 349,
  uid: '1',
  email: 'fake@impostor.com',
  name: 'YURI CRUZ',
  role: 'admin',
};

assert(isCanonicalMasterAdminUser(validMasterUser), 'Valida Master Admin canônico real');
assert(!isCanonicalMasterAdminUser(fakeMasterUserBadId), 'Rejeita usuário com ID diferente mesmo com mesmo UID e e-mail');
assert(!isCanonicalMasterAdminUser(fakeMasterUserBadEmail), 'Rejeita usuário com mesmo ID mas e-mail divergente');
assert(isCanonicalClient(validMasterUser), 'Versão do cliente valida Master Admin canônico');

// 2. Validação de CPF reservado 00000000000
assert(isMasterAdminReservedCpf(validMasterUser, '00000000000'), 'Aceita CPF 00000000000 para o Master Admin');
assert(isMasterAdminReservedCpf(validMasterUser, '000.000.000-00'), 'Aceita CPF 000.000.000-00 com formatação para o Master Admin');
assert(!isMasterAdminReservedCpf(fakeMasterUserBadId, '00000000000'), 'Rejeita CPF 00000000000 para outro usuário qualquer (é dado corrompido!)');
assert(!isMasterAdminReservedCpf(validMasterUser, '11111111111'), 'Rejeita CPF não reservado');
assert(isReservedCpfClient(validMasterUser, '00000000000'), 'Versão do cliente valida CPF reservado');

// 3. Validação de referências de professor embutido (Turmas e Turma_Professores)
const usersRows = [
  validMasterUser,
  { id: 10, uid: 'user-10', name: 'Professor Carlos', role: 'professor' },
  { id: 20, uid: 'user-20', name: 'Aluno João', role: 'aluno' },
];

assert(isEmbeddedMasterAdminProfessorReference('349', usersRows), 'Reconhece ID "349" como professor embutido');
assert(isEmbeddedMasterAdminProfessorReference(349, usersRows), 'Reconhece ID numérico 349 como professor embutido');
assert(isEmbeddedMasterAdminProfessorReference('1', usersRows), 'Reconhece UID "1" como professor embutido');
assert(isEmbeddedMasterAdminProfessorReference('user-349', usersRows), 'Reconhece "user-349" como professor embutido');
assert(isEmbeddedMasterAdminProfessorReference('user-1', usersRows), 'Reconhece "user-1" como professor embutido');
assert(isEmbeddedMasterAdminProfessorReference('YURI CRUZ', usersRows), 'Reconhece nome "YURI CRUZ" com usuário canônico ativo');

// Testes negativos: outros IDs não devem passar pela regra de exceção
assert(!isEmbeddedMasterAdminProfessorReference('10', usersRows), 'Não marca outro professor legítimo como exceção especial do Master Admin');
assert(!isEmbeddedMasterAdminProfessorReference('99999', usersRows), 'Não marca ID inexistente como Master Admin');
assert(!isEmbeddedMasterAdminProfessorReference('aluno-20', usersRows), 'Não marca aluno como Master Admin');

// Testes no cliente
assert(isEmbeddedClient('349', [validMasterUser]), 'Cliente reconhece ID 349 como professor embutido');
assert(isEmbeddedClient('1', [validMasterUser]), 'Cliente reconhece UID 1 como professor embutido');
assert(!isEmbeddedClient('999', [validMasterUser]), 'Cliente rejeita ID inexistente');

console.log('\n--- TESTANDO LOGICA DE VARREDURA (SCANS) ---');

// 4. Teste de lógica de verificação em turmas
function checkTurmaProfessor(profId: string, users: any[], profRows: any[]) {
  const validProfIds = new Set(profRows.map((p) => String(p.id)));
  const isNormalValid = validProfIds.has(profId);
  const isMaster = isEmbeddedMasterAdminProfessorReference(profId, users);
  return isMaster || isNormalValid;
}

const mockProfessores = [{ id: 10, nome: 'Professor Carlos' }];

assert(checkTurmaProfessor('349', usersRows, mockProfessores), 'Turma com professor_id 349 é considerada válida');
assert(checkTurmaProfessor('1', usersRows, mockProfessores), 'Turma com professor_id 1 é considerada válida');
assert(checkTurmaProfessor('10', usersRows, mockProfessores), 'Turma com professor_id 10 (professor regular) é válida');
assert(!checkTurmaProfessor('99999', usersRows, mockProfessores), 'Turma com professor_id 99999 inexistente é INVÁLIDA (gera issue)');

// 5. Teste de detecção de anomalia de CPF
function checkUserCpfIssue(user: any) {
  const clean = String(user.cpf || '').replace(/\D/g, '');
  const isMaster = isCanonicalMasterAdminUser(user);
  if (isMaster && clean === '00000000000') {
    return { isCorrupted: false, specialCase: true };
  }
  // All identical digits is invalid CPF for standard users
  if (/^(\d)\1{10}$/.test(clean)) {
    return { isCorrupted: true, specialCase: false };
  }
  return { isCorrupted: false, specialCase: false };
}

const masterAdminUserRow = { id: 349, uid: '1', email: 'admin@admin.com', name: 'YURI CRUZ', cpf: '00000000000' };
const corruptedUserRow = { id: 80, uid: 'user-80', email: 'user80@gmail.com', name: 'Usuario Fantasma', cpf: '00000000000' };

const masterCpfResult = checkUserCpfIssue(masterAdminUserRow);
assert(!masterCpfResult.isCorrupted && masterCpfResult.specialCase, 'Master Admin não gera issue de CPF corrompido');

const corruptedCpfResult = checkUserCpfIssue(corruptedUserRow);
assert(corruptedCpfResult.isCorrupted && !corruptedCpfResult.specialCase, 'Usuário comum com CPF 00000000000 continua gerando CORRUPTED_CPF');

console.log(`\nResultado dos testes: ${passed} passaram, ${failed} falharam.`);
if (failed > 0) {
  process.exit(1);
} else {
  console.log('Todos os testes de regressão foram concluídos com sucesso!');
}
