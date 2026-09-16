import { validateCPF } from '../api/_lib/input-validation.js';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
  MASTER_ADMIN_NAME,
  isCanonicalMasterAdminUser,
  isProtectedMasterAdminUser,
  isMasterAdminReservedCpf,
} from '../api/_lib/master-admin-guard.js';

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

console.log('--- TESTANDO INTEGRACAO VALIDATE_CPF E MASTER ADMIN IN USERS/SAVE ---');

// 1. validateCPF com flag isMasterAdminCanonicalReservedAllowed
assert(
  validateCPF('00000000000', false, true).isValid === true,
  'validateCPF permite 00000000000 quando isMasterAdminCanonicalReservedAllowed é true'
);

assert(
  validateCPF('000.000.000-00', false, true).isValid === true,
  'validateCPF permite 000.000.000-00 formatado quando isMasterAdminCanonicalReservedAllowed é true'
);

assert(
  validateCPF('00000000000', false, false).isValid === false,
  'validateCPF REJEITA 00000000000 para usuários normais ou admins não-canônicos'
);

assert(
  validateCPF('11111111111', false, true).isValid === false,
  'validateCPF REJEITA qualquer outro dígito repetido (ex: 11111111111) mesmo com flag de Master Admin'
);

assert(
  validateCPF('22222222222', false, true).isValid === false,
  'validateCPF REJEITA 22222222222 mesmo com flag de Master Admin'
);

// 2. Validação canônica estrita: não conceder a exceção para qualquer admin
const regularAdminUser = {
  id: 888,
  uid: 'user-888',
  email: 'admin.secundario@arena.com',
  nome: 'ADMIN SECUNDARIO',
  tipo: 'admin',
};

assert(
  isCanonicalMasterAdminUser(regularAdminUser) === false,
  'Outro usuário do tipo admin NÃO é considerado Master Admin canônico'
);

assert(
  isMasterAdminReservedCpf(regularAdminUser, '00000000000') === false,
  'isMasterAdminReservedCpf retorna false para admin que não é o Master Admin canônico'
);

// 3. Validação canônica estrita: não conceder a exceção apenas por nome
const imposterByName = {
  id: 777,
  uid: 'user-777',
  email: 'outro@arena.com',
  nome: 'YURI CRUZ',
  tipo: 'professor',
};

assert(
  isCanonicalMasterAdminUser(imposterByName) === false,
  'Usuário com mesmo nome mas IDs/emails divergentes NÃO é Master Admin canônico'
);

assert(
  isMasterAdminReservedCpf(imposterByName, '00000000000') === false,
  'isMasterAdminReservedCpf retorna false para usuário com mesmo nome mas IDs divergentes'
);

// 4. Validação canônica para o Master Admin real
const canonicalMaster = {
  id: MASTER_ADMIN_USER_ID,
  uid: MASTER_ADMIN_UID,
  email: MASTER_ADMIN_EMAIL,
  nome: MASTER_ADMIN_NAME,
  tipo: 'admin',
};

assert(
  isCanonicalMasterAdminUser(canonicalMaster) === true,
  'Master Admin real com ID 349 e UID 1 é canônico'
);

assert(
  isMasterAdminReservedCpf(canonicalMaster, '00000000000') === true,
  'isMasterAdminReservedCpf retorna true para o Master Admin real com 00000000000'
);

// 5. Simulação da lógica de /users/save para payload de edição do Master Admin
function simulateUsersSaveValidation(existingUserRecord: any, userPayload: any): { ok: boolean; status: number; error?: string } {
  const incomingUid = userPayload.uid ? String(userPayload.uid) : '';
  const incomingId = userPayload.id !== undefined && userPayload.id !== null ? String(userPayload.id) : '';

  const isTargetCanonicalMaster = Boolean(
    (existingUserRecord && isCanonicalMasterAdminUser(existingUserRecord)) ||
    (!existingUserRecord && isCanonicalMasterAdminUser(userPayload))
  );

  const candidateCpf = userPayload.cpf || userPayload.rawUser?.cpf;
  let isMasterAdminReserved = false;

  if (candidateCpf) {
    const cleanCandidateDigits = String(candidateCpf).replace(/\D/g, '');
    const isProvisorio = Boolean(
      userPayload.isCpfProvisorio ||
      String(candidateCpf).startsWith('INF-') ||
      String(candidateCpf).startsWith('IIP-')
    );

    isMasterAdminReserved = Boolean(
      isTargetCanonicalMaster &&
      cleanCandidateDigits === '00000000000' &&
      isMasterAdminReservedCpf(existingUserRecord || userPayload, candidateCpf)
    );

    const cpfVal = validateCPF(candidateCpf, isProvisorio, isMasterAdminReserved);
    if (!cpfVal.isValid) {
      return { ok: false, status: 400, error: cpfVal.errorMessage };
    }
  }

  return { ok: true, status: 200 };
}

// Teste do cenário do bug confirmado pelo usuário:
const existingMasterInDb = {
  id: 349,
  uid: '1',
  email: 'admin@admin.com',
  nome: 'YURI CRUZ',
  tipo: 'admin',
  cpf: '00000000000',
};

const masterAdminSavePayload = {
  id: 349,
  uid: '1',
  nome: 'YURI CRUZ',
  email: 'admin@admin.com',
  cpf: '00000000000',
  tipo: 'admin',
  turmaIds: ['1', '2'],
  turmas: ['Turma No-Gi', 'Turma Manhã'],
};

const masterResult = simulateUsersSaveValidation(existingMasterInDb, masterAdminSavePayload);
assert(
  masterResult.ok === true && masterResult.status === 200,
  'Salvar conta Master Admin YURI CRUZ (ID 349) com CPF 00000000000 passa na validação com sucesso (HTTP 200)'
);

// Teste de usuário comum tentando salvar 00000000000
const normalUserInDb = {
  id: 500,
  uid: '500',
  email: 'aluno@arena.com',
  nome: 'ALUNO TESTE',
  tipo: 'aluno',
};

const normalUserSavePayload = {
  id: 500,
  uid: '500',
  nome: 'ALUNO TESTE',
  email: 'aluno@arena.com',
  cpf: '00000000000',
  tipo: 'aluno',
};

const normalResult = simulateUsersSaveValidation(normalUserInDb, normalUserSavePayload);
assert(
  normalResult.ok === false && normalResult.status === 400,
  'Tentativa de usuário comum salvar CPF 00000000000 é rejeitada com HTTP 400'
);

// Teste de outro admin tentando salvar 00000000000
const otherAdminSavePayload = {
  id: 888,
  uid: '888',
  nome: 'OUTRO ADMIN',
  email: 'outro.admin@arena.com',
  cpf: '00000000000',
  tipo: 'admin',
};

const otherAdminResult = simulateUsersSaveValidation(regularAdminUser, otherAdminSavePayload);
assert(
  otherAdminResult.ok === false && otherAdminResult.status === 400,
  'Tentativa de outro admin não-canônico salvar CPF 00000000000 é rejeitada com HTTP 400'
);

console.log(`\nResultado dos testes: ${passed} passaram, ${failed} falharam.`);
if (failed > 0) {
  process.exit(1);
} else {
  console.log('Todos os testes de validação do users/save foram concluídos com sucesso!');
}
