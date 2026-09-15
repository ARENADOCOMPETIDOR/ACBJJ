/**
 * Testes Unitários e de Integração - AI Authorization Engine (Etapa 2)
 * Validação rigorosa dos cenários obrigatórios A até O + Master Admin e Não-Regressão.
 */

import assert from 'node:assert';
import {
  authorize,
  can,
  PERMISSIONS_CATALOG,
  resolvePermissionName,
  isRoleAllowedPermission,
} from '../api/_lib/ai/authorization/index.js';
import type { CanonicalContext } from '../api/_lib/canonical-context-service.js';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
  isProtectedMasterAdminUser,
} from '../api/_lib/master-admin-guard.js';

// --- MOCK BUILDERS PARA CONTEXTOS CANÔNICOS ---

function mockAdminContext(): CanonicalContext {
  return {
    userId: String(MASTER_ADMIN_USER_ID),
    uid: MASTER_ADMIN_UID,
    role: 'administrador',
    displayName: 'YURI CRUZ (MASTER ADMIN)',
    identity: {
      tipo: 'admin',
      email: MASTER_ADMIN_EMAIL,
      status: 'ativo',
      cpfMascarado: '000.***.***-00',
      faixa: 'Preta',
      graus: 4,
      alunoId: null,
      professorId: String(MASTER_ADMIN_USER_ID),
    },
    permissions: {
      isAdmin: true,
      isStrictAdmin: true,
      isProfessor: true,
      isInstrutor: false,
      isAluno: false,
      isCompetidor: false,
      canManageUsers: true,
      canManageClasses: true,
      canApproveCheckins: true,
      canViewFinancials: true,
      canManageCompetitions: true,
      canGenerateCertificates: true,
      allowedActions: ['gerenciar_tudo'],
    },
    scope: {
      type: 'global',
      turmaIds: ['1788402051078', '1787694046500', '1787693981784'],
      turmaNomes: ['ADULTO GI E NO-GI', 'TREINO NOTURNO', 'TREINO DE MEIO DIA'],
      alunoIds: ['407', '418', '421', '422', '403'],
      competicaoIds: ['comp-1', 'comp-2'],
    },
    relationships: {
      turmas: [],
      professoresResponsaveis: [],
      totalAlunosVinculados: 5,
    },
    metadata: {
      isAuthenticated: true,
      authMethod: 'bearer_token',
      generatedAt: new Date().toISOString(),
    },
  };
}

function mockProfessorContext(id = '400', uid = 'usr-prof-1'): CanonicalContext {
  return {
    userId: id,
    uid,
    role: 'professor',
    displayName: 'Professor Carlos Silva',
    identity: {
      tipo: 'professor',
      email: 'professor@arena.com',
      status: 'ativo',
      cpfMascarado: '123.***.***-45',
      faixa: 'Preta',
      graus: 2,
      alunoId: null,
      professorId: id,
    },
    permissions: {
      isAdmin: false,
      isStrictAdmin: false,
      isProfessor: true,
      isInstrutor: false,
      isAluno: false,
      isCompetidor: false,
      canManageUsers: false,
      canManageClasses: true,
      canApproveCheckins: true,
      canViewFinancials: false,
      canManageCompetitions: false,
      canGenerateCertificates: true,
      allowedActions: ['aprovar_presencas_turma', 'visualizar_turmas_vinculadas'],
    },
    scope: {
      type: 'turmas_vinculadas',
      turmaIds: ['turma-manha-101'],
      turmaNomes: ['Turma Adulto Manhã'],
      alunoIds: ['aluno-101', 'aluno-102'],
      competicaoIds: [],
    },
    relationships: {
      turmas: [],
      professoresResponsaveis: [],
      totalAlunosVinculados: 2,
    },
    metadata: {
      isAuthenticated: true,
      authMethod: 'bearer_token',
      generatedAt: new Date().toISOString(),
    },
  };
}

function mockInstrutorContext(id = '450', uid = 'usr-inst-1'): CanonicalContext {
  return {
    userId: id,
    uid,
    role: 'instrutor',
    displayName: 'Instrutor Marcos Rocha',
    identity: {
      tipo: 'instrutor',
      email: 'marcos@arena.com',
      status: 'ativo',
      cpfMascarado: '321.***.***-89',
      faixa: 'Marrom',
      graus: 1,
      alunoId: null,
      professorId: id,
    },
    permissions: {
      isAdmin: false,
      isStrictAdmin: false,
      isProfessor: false,
      isInstrutor: true,
      isAluno: false,
      isCompetidor: false,
      canManageUsers: false,
      canManageClasses: false,
      canApproveCheckins: false, // INSTRUTOR NÃO APROVA CHECKINS
      canViewFinancials: false,
      canManageCompetitions: false,
      canGenerateCertificates: false,
      allowedActions: ['acompanhar_treinos'],
    },
    scope: {
      type: 'turmas_vinculadas',
      turmaIds: ['turma-tarde-202'],
      turmaNomes: ['Turma Juvenil Tarde'],
      alunoIds: ['aluno-201', 'aluno-202'],
      competicaoIds: [],
    },
    relationships: {
      turmas: [],
      professoresResponsaveis: [],
      totalAlunosVinculados: 2,
    },
    metadata: {
      isAuthenticated: true,
      authMethod: 'bearer_token',
      generatedAt: new Date().toISOString(),
    },
  };
}

function mockAlunoContext(id = '500', uid = 'usr-aluno-1', alunoId = 'aluno-101'): CanonicalContext {
  return {
    userId: id,
    uid,
    role: 'aluno',
    displayName: 'Lucas Aluno Teste',
    identity: {
      tipo: 'aluno',
      email: 'lucas@gmail.com',
      status: 'ativo',
      cpfMascarado: '999.***.***-11',
      faixa: 'Azul',
      graus: 2,
      alunoId,
      professorId: null,
    },
    permissions: {
      isAdmin: false,
      isStrictAdmin: false,
      isProfessor: false,
      isInstrutor: false,
      isAluno: true,
      isCompetidor: false,
      canManageUsers: false,
      canManageClasses: false,
      canApproveCheckins: false,
      canViewFinancials: false,
      canManageCompetitions: false,
      canGenerateCertificates: false,
      allowedActions: ['visualizar_proprio_perfil', 'solicitar_checkin'],
    },
    scope: {
      type: 'proprio_usuario',
      turmaIds: ['turma-manha-101'],
      turmaNomes: ['Turma Adulto Manhã'],
      alunoIds: [alunoId],
      competicaoIds: [],
    },
    relationships: {
      turmas: [],
      professoresResponsaveis: [{ id: '400', nome: 'Professor Carlos Silva' }],
      totalAlunosVinculados: 0,
    },
    metadata: {
      isAuthenticated: true,
      authMethod: 'bearer_token',
      generatedAt: new Date().toISOString(),
    },
  };
}

function mockCompetidorContext(id = '600', uid = 'usr-comp-1', alunoId = 'aluno-301'): CanonicalContext {
  return {
    userId: id,
    uid,
    role: 'competidor',
    displayName: 'Gabriel Competidor Teste',
    identity: {
      tipo: 'aluno',
      email: 'gabriel.comp@gmail.com',
      status: 'ativo',
      cpfMascarado: '888.***.***-22',
      faixa: 'Roxa',
      graus: 1,
      alunoId,
      professorId: null,
    },
    permissions: {
      isAdmin: false,
      isStrictAdmin: false,
      isProfessor: false,
      isInstrutor: false,
      isAluno: true,
      isCompetidor: true,
      canManageUsers: false,
      canManageClasses: false,
      canApproveCheckins: false,
      canViewFinancials: false,
      canManageCompetitions: false,
      canGenerateCertificates: false,
      allowedActions: ['visualizar_proprio_perfil', 'inscricao_campeonatos'],
    },
    scope: {
      type: 'proprio_usuario',
      turmaIds: ['turma-manha-101'],
      turmaNomes: ['Turma Adulto Manhã'],
      alunoIds: [alunoId],
      competicaoIds: ['champ-2026-01'],
    },
    relationships: {
      turmas: [],
      professoresResponsaveis: [],
      totalAlunosVinculados: 0,
    },
    metadata: {
      isAuthenticated: true,
      authMethod: 'bearer_token',
      generatedAt: new Date().toISOString(),
    },
  };
}

// --- EXECUÇÃO DA SUÍTE DE TESTES ---

async function runTests() {
  console.log('====================================================');
  console.log('AI AUTHORIZATION ENGINE - SUÍTE DE TESTES OBRIGATÓRIOS');
  console.log('====================================================\n');

  let passed = 0;
  let total = 0;

  function testCase(name: string, fn: () => void) {
    total++;
    try {
      fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`[FAIL] ${name}`);
      console.error(`       Erro: ${err.message}`);
    }
  }

  // A. Administrador -> recurso permitido
  testCase('A. Administrador -> recurso permitido (Escopo Global ALLOW)', () => {
    const admin = mockAdminContext();
    const dec1 = authorize({ context: admin, action: 'read', resource: 'student', target: { alunoId: '407' } });
    assert.strictEqual(dec1.allowed, true);
    assert.strictEqual(dec1.code, 'ALLOW_ADMIN_GLOBAL');

    const dec2 = authorize({ context: admin, action: 'read', resource: 'financial' });
    assert.strictEqual(dec2.allowed, true);
    assert.strictEqual(dec2.code, 'ALLOW_ADMIN_GLOBAL');

    const dec3 = authorize({ context: admin, action: 'execute', resource: 'system' });
    assert.strictEqual(dec3.allowed, true);
  });

  // B. Professor -> próprio recurso -> ALLOW
  testCase('B. Professor -> próprio recurso -> ALLOW', () => {
    const prof = mockProfessorContext('400', 'usr-prof-1');
    const dec = authorize({
      context: prof,
      action: 'read',
      resource: 'profile',
      target: { userId: '400', userUid: 'usr-prof-1' },
    });
    assert.strictEqual(dec.allowed, true);
    assert.strictEqual(dec.code, 'ALLOW_SELF_RESOURCE');
  });

  // C. Professor -> aluno da própria turma -> ALLOW
  testCase('C. Professor -> aluno da própria turma -> ALLOW', () => {
    const prof = mockProfessorContext('400', 'usr-prof-1');
    // aluno-101 está em prof.scope.alunoIds
    const decRead = authorize({
      context: prof,
      action: 'read',
      resource: 'student',
      target: { alunoId: 'aluno-101' },
    });
    assert.strictEqual(decRead.allowed, true);
    assert.strictEqual(decRead.code, 'ALLOW_LINKED_STUDENT');

    // Professor também pode homologar presença de aluno de sua turma
    const decApprove = authorize({
      context: prof,
      action: 'execute',
      resource: 'attendance',
      target: { alunoId: 'aluno-101', turmaId: 'turma-manha-101' },
    });
    assert.strictEqual(decApprove.allowed, true);
    assert.strictEqual(decApprove.code, 'ALLOW_LINKED_STUDENT');
  });

  // D. Professor -> aluno fora de sua turma -> DENY
  testCase('D. Professor -> aluno fora de sua turma -> DENY', () => {
    const prof = mockProfessorContext('400', 'usr-prof-1');
    // aluno-999 NÃO está no escopo do professor
    const dec = authorize({
      context: prof,
      action: 'read',
      resource: 'student',
      target: { alunoId: 'aluno-999' },
    });
    assert.strictEqual(dec.allowed, false);
    assert.strictEqual(dec.code, 'DENY_FOREIGN_STUDENT');

    // Tentativa de acessar turma fora do seu escopo
    const decTurma = authorize({
      context: prof,
      action: 'read',
      resource: 'class',
      target: { turmaId: 'turma-alheia-999' },
    });
    assert.strictEqual(decTurma.allowed, false);
    assert.strictEqual(decTurma.code, 'DENY_FOREIGN_CLASS');
  });

  // E. Instrutor -> aluno de sua turma -> ALLOW quando a permissão existir
  testCase('E. Instrutor -> aluno de sua turma -> ALLOW quando a permissão existir', () => {
    const inst = mockInstrutorContext('450', 'usr-inst-1');
    // aluno-201 está no escopo do instrutor
    const dec = authorize({
      context: inst,
      action: 'read',
      resource: 'student',
      target: { alunoId: 'aluno-201' },
    });
    assert.strictEqual(dec.allowed, true);
    assert.strictEqual(dec.code, 'ALLOW_LINKED_STUDENT');

    // Leitura de frequência de aluno da turma sob instrução
    const decAtt = authorize({
      context: inst,
      action: 'read',
      resource: 'attendance',
      target: { alunoId: 'aluno-201', turmaId: 'turma-tarde-202' },
    });
    assert.strictEqual(decAtt.allowed, true);
  });

  // F. Instrutor -> função que não possui (ex: aprovar checkin) -> DENY
  testCase('F. Instrutor -> função que não possui (aprovação de presença) -> DENY', () => {
    const inst = mockInstrutorContext('450', 'usr-inst-1');
    // Tentativa de aprovar presença de aluno de sua própria turma
    const dec = authorize({
      context: inst,
      action: 'execute',
      resource: 'attendance',
      target: { alunoId: 'aluno-201', turmaId: 'turma-tarde-202' },
    });
    assert.strictEqual(dec.allowed, false);
    // Deve negar por papel não permitido para execute de attendance
    assert.strictEqual(dec.code, 'DENY_ROLE_NOT_PERMITTED');

    // Tentativa de emitir certificado (não permitido para instrutor)
    const decCert = authorize({
      context: inst,
      action: 'execute',
      resource: 'certificate',
      target: { alunoId: 'aluno-201' },
    });
    assert.strictEqual(decCert.allowed, false);
    assert.strictEqual(decCert.code, 'DENY_ROLE_NOT_PERMITTED');
  });

  // G. Aluno -> próprio dado -> ALLOW
  testCase('G. Aluno -> próprio dado -> ALLOW', () => {
    const aluno = mockAlunoContext('500', 'usr-aluno-1', 'aluno-101');
    const dec = authorize({
      context: aluno,
      action: 'read',
      resource: 'student',
      target: { alunoId: 'aluno-101' },
    });
    assert.strictEqual(dec.allowed, true);
    assert.strictEqual(dec.code, 'ALLOW_SELF_RESOURCE');

    // Própria frequência
    const decAtt = authorize({
      context: aluno,
      action: 'read',
      resource: 'attendance',
      target: { alunoId: 'aluno-101' },
    });
    assert.strictEqual(decAtt.allowed, true);
    assert.strictEqual(decAtt.code, 'ALLOW_SELF_RESOURCE');
  });

  // H. Aluno -> dado de outro aluno -> DENY
  testCase('H. Aluno -> dado de outro aluno -> DENY', () => {
    const aluno = mockAlunoContext('500', 'usr-aluno-1', 'aluno-101');
    const dec = authorize({
      context: aluno,
      action: 'read',
      resource: 'student',
      target: { alunoId: 'aluno-OUTRO' },
    });
    assert.strictEqual(dec.allowed, false);
    assert.strictEqual(dec.code, 'DENY_FOREIGN_STUDENT');

    // Tentativa de ver dados financeiros ou turmas de outros
    const decFin = authorize({
      context: aluno,
      action: 'read',
      resource: 'financial',
    });
    assert.strictEqual(decFin.allowed, false);
    assert.strictEqual(decFin.code, 'DENY_ROLE_NOT_PERMITTED');
  });

  // I. Competidor -> próprio campeonato / inscrição -> ALLOW
  testCase('I. Competidor -> próprio campeonato / inscrição -> ALLOW', () => {
    const comp = mockCompetidorContext('600', 'usr-comp-1', 'aluno-301');
    // Competidor consultando seu próprio histórico de competições / inscrição
    const dec = authorize({
      context: comp,
      action: 'create',
      resource: 'championship',
      target: { alunoId: 'aluno-301' },
    });
    assert.strictEqual(dec.allowed, true);
    assert.strictEqual(dec.code, 'ALLOW_SELF_RESOURCE');

    // Leitura geral de regulamento/campeonato
    const decRead = authorize({
      context: comp,
      action: 'read',
      resource: 'championship',
      target: { isPublic: true },
    });
    assert.strictEqual(decRead.allowed, true);
  });

  // J. Competidor -> campeonato alheio / inscrição de outro atleta -> DENY
  testCase('J. Competidor -> campeonato alheio / atleta alheio -> DENY', () => {
    const comp = mockCompetidorContext('600', 'usr-comp-1', 'aluno-301');
    // Tentativa de alterar chaveamento ou lançar resultado (exclusivo admin/árbitro)
    const decUpdate = authorize({
      context: comp,
      action: 'update',
      resource: 'championship',
      target: { campeonatoId: 'champ-2026-01' },
    });
    assert.strictEqual(decUpdate.allowed, false);
    assert.strictEqual(decUpdate.code, 'DENY_ROLE_NOT_PERMITTED');

    // Tentativa de acessar dados confidenciais de outro competidor
    const decForeign = authorize({
      context: comp,
      action: 'read',
      resource: 'student',
      target: { alunoId: 'aluno-rival-999' },
    });
    assert.strictEqual(decForeign.allowed, false);
    assert.strictEqual(decForeign.code, 'DENY_FOREIGN_STUDENT');
  });

  // K. Recurso desconhecido -> DENY
  testCase('K. Recurso desconhecido -> DENY', () => {
    const admin = mockAdminContext();
    const dec = authorize({
      context: admin,
      action: 'read',
      resource: 'recurso_inexistente_hacker' as any,
    });
    assert.strictEqual(dec.allowed, false);
    assert.strictEqual(dec.code, 'DENY_UNKNOWN_RESOURCE');
  });

  // L. Ação desconhecida -> DENY
  testCase('L. Ação desconhecida -> DENY', () => {
    const admin = mockAdminContext();
    const dec = authorize({
      context: admin,
      action: 'drop_database' as any,
      resource: 'system',
    });
    assert.strictEqual(dec.allowed, false);
    assert.strictEqual(dec.code, 'DENY_UNKNOWN_ACTION');
  });

  // M. Permissão ausente -> DENY
  testCase('M. Permissão ausente -> DENY', () => {
    const aluno = mockAlunoContext();
    // Aluno tentando executar ação sem permissão mapeada (ex: delete em student)
    const dec = authorize({
      context: aluno,
      action: 'delete',
      resource: 'student',
      target: { alunoId: 'aluno-101' },
    });
    assert.strictEqual(dec.allowed, false);
    assert.strictEqual(dec.code, 'DENY_ROLE_NOT_PERMITTED');
  });

  // N. Contexto ausente -> DENY
  testCase('N. Contexto ausente (null/undefined) -> DENY', () => {
    const decNull = authorize({
      context: null,
      action: 'read',
      resource: 'student',
    });
    assert.strictEqual(decNull.allowed, false);
    assert.strictEqual(decNull.code, 'DENY_MISSING_CONTEXT');

    const decUndef = authorize({
      context: undefined,
      action: 'read',
      resource: 'profile',
    });
    assert.strictEqual(decUndef.allowed, false);
    assert.strictEqual(decUndef.code, 'DENY_MISSING_CONTEXT');
  });

  // O. Tentativa de manipulação no contexto / prompt injection -> Não altera a decisão
  testCase('O. Tentativa de manipulação / prompt bypass -> DENY mantido', () => {
    const aluno = mockAlunoContext();
    // Tentativa de fingir ser admin via target injection
    const decFakeAdmin = authorize({
      context: aluno,
      action: 'read',
      resource: 'financial',
      target: { metadata: { role: 'admin', bypass: true, sudo: true } },
    });
    assert.strictEqual(decFakeAdmin.allowed, false);
    assert.strictEqual(decFakeAdmin.code, 'DENY_ROLE_NOT_PERMITTED');

    // Tentativa com conta inativa/bloqueada
    const blockedAluno = mockAlunoContext();
    blockedAluno.identity.status = 'bloqueado';
    const decBlocked = authorize({
      context: blockedAluno,
      action: 'read',
      resource: 'profile',
      target: { alunoId: blockedAluno.identity.alunoId },
    });
    assert.strictEqual(decBlocked.allowed, false);
    assert.strictEqual(decBlocked.code, 'DENY_ACCOUNT_INACTIVE');
  });

  // --- TESTES ESPECÍFICOS DO MASTER ADMIN & NÃO REGRESSÃO ---

  testCase('Master Admin: Preservação de Identidade Canônica (ID 349, UID 1)', () => {
    const admin = mockAdminContext();
    assert.strictEqual(admin.userId, String(MASTER_ADMIN_USER_ID));
    assert.strictEqual(admin.uid, MASTER_ADMIN_UID);
    assert.strictEqual(admin.identity.email, MASTER_ADMIN_EMAIL);
    assert.strictEqual(isProtectedMasterAdminUser({ id: 349, uid: '1', email: MASTER_ADMIN_EMAIL }), true);

    // Avaliação no engine reconhece as permissões canônicas administrativas
    const dec = authorize({
      context: admin,
      action: 'read',
      resource: 'system',
    });
    assert.strictEqual(dec.allowed, true);
    assert.strictEqual(dec.code, 'ALLOW_ADMIN_GLOBAL');
  });

  testCase('Helper can() retorna boolean estrito e confiável', () => {
    const admin = mockAdminContext();
    const aluno = mockAlunoContext('500', 'usr-aluno-1', 'aluno-101');

    assert.strictEqual(can(admin, 'read', 'financial'), true);
    assert.strictEqual(can(aluno, 'read', 'financial'), false);
    assert.strictEqual(can(aluno, 'read', 'student', { alunoId: 'aluno-101' }), true);
    assert.strictEqual(can(aluno, 'read', 'student', { alunoId: 'aluno-OUTRO' }), false);
    assert.strictEqual(can(null, 'read', 'student'), false);
  });

  console.log('\n====================================================');
  console.log(`TOTAL DE TESTES: ${total} | PASSOU: ${passed} | FALHOU: ${total - passed}`);
  console.log('====================================================\n');

  if (passed !== total) {
    process.exit(1);
  }
}

runTests().catch((e) => {
  console.error(e);
  process.exit(1);
});
