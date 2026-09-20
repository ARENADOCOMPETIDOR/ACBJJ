/**
 * AI Tools Test Suite - Central de Atendimento com IA
 * ARENA DO COMPETIDOR (ACBJJ)
 *
 * Validações de Segurança Obrigatórias:
 * 1. Aluno consultando outro aluno -> DENY
 * 2. Professor consultando aluno fora da sua turma -> DENY
 * 3. Professor consultando aluno da sua turma -> ALLOW
 * 4. Consulta de aluno terceiro nunca retornar CPF completo
 * 5. Aluno sem alunoId nas Tools "MY" -> resposta segura, sem quebra
 * 6. Instrutor -> approve_checkin -> DENY
 * 7. Professor -> approve_checkin fora do escopo -> DENY
 * 8. Aluno buscando ticket que não é dele -> sem vazamento de existência
 * 9. Falha interna simulada em Tool -> sem stack trace, sem SQL, sem mensagem crua
 */

import assert from 'node:assert';
import { runToolPipeline } from '../api/_lib/ai/tools/base.js';
import { getStudentTool } from '../api/_lib/ai/tools/student/get_student.js';
import { approveCheckinTool } from '../api/_lib/ai/tools/attendance/approve_checkin.js';
import { getTicketTool } from '../api/_lib/ai/tools/ticket/get_ticket.js';
import { getMyFinancialStatusTool } from '../api/_lib/ai/tools/financial/get_my_financial_status.js';
import { getMyChampionshipsTool } from '../api/_lib/ai/tools/championship/get_my_championships.js';
import { getMyCertificatesTool } from '../api/_lib/ai/tools/certificate/get_my_certificates.js';
import { getMyGraduationTool } from '../api/_lib/ai/tools/graduation/get_my_graduation.js';
import { getMyMatchesTool } from '../api/_lib/ai/tools/championship/get_my_matches.js';
import { getMyAttendanceTool } from '../api/_lib/ai/tools/attendance/get_my_attendance.js';
import { sanitizeStudent, sanitizeUserProfile } from '../api/_lib/ai/tools/sanitizer.js';
import { authorize } from '../api/_lib/ai/authorization/engine.js';
import type { CanonicalContext } from '../api/_lib/canonical-context-service.js';
import type { AIToolDefinition } from '../api/_lib/ai/tools/types.js';

function createMockAlunoContext(opts: {
  userId?: string;
  uid?: string;
  alunoId?: string | null;
  email?: string;
}): CanonicalContext {
  const alunoId = opts.alunoId === undefined ? 'aluno-101' : opts.alunoId;
  const userId = opts.userId || '500';
  const uid = opts.uid || 'usr-aluno-1';

  return {
    userId,
    uid,
    role: 'aluno',
    displayName: 'Aluno Teste',
    identity: {
      tipo: 'aluno',
      email: opts.email || 'aluno@arena.com',
      status: 'ativo',
      cpfMascarado: '123.***.***-00',
      faixa: 'Azul',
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
      isCompetidor: false,
      canManageUsers: false,
      canManageClasses: false,
      canApproveCheckins: false,
      canViewFinancials: false,
      canManageCompetitions: false,
      canGenerateCertificates: false,
      allowedActions: ['consultar_proprio_historico'],
    },
    scope: {
      type: 'proprio_usuario',
      turmaIds: ['turma-1'],
      turmaNomes: ['Turma Manhã'],
      alunoIds: alunoId ? [alunoId] : [],
      competicaoIds: [],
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

function createMockProfessorContext(opts: {
  userId?: string;
  uid?: string;
  turmaIds?: string[];
  alunoIds?: string[];
}): CanonicalContext {
  const userId = opts.userId || '400';
  const uid = opts.uid || 'usr-prof-1';
  const turmaIds = opts.turmaIds || ['turma-manha-101'];
  const alunoIds = opts.alunoIds || ['aluno-101', 'aluno-102'];

  return {
    userId,
    uid,
    role: 'professor',
    displayName: 'Professor Carlos',
    identity: {
      tipo: 'professor',
      email: 'carlos@arena.com',
      status: 'ativo',
      cpfMascarado: '456.***.***-99',
      faixa: 'Preta',
      graus: 2,
      alunoId: null,
      professorId: userId,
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
      turmaIds,
      turmaNomes: ['Turma Adulto Manhã'],
      alunoIds,
      competicaoIds: [],
    },
    relationships: {
      turmas: [],
      professoresResponsaveis: [],
      totalAlunosVinculados: alunoIds.length,
    },
    metadata: {
      isAuthenticated: true,
      authMethod: 'bearer_token',
      generatedAt: new Date().toISOString(),
    },
  };
}

function createMockInstrutorContext(): CanonicalContext {
  return {
    userId: '450',
    uid: 'usr-inst-1',
    role: 'instrutor',
    displayName: 'Instrutor Marcos',
    identity: {
      tipo: 'instrutor',
      email: 'marcos@arena.com',
      status: 'ativo',
      cpfMascarado: '789.***.***-11',
      faixa: 'Marrom',
      graus: 1,
      alunoId: null,
      professorId: '450',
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
      canApproveCheckins: false, // INSTRUTOR NUNCA APROVA CHECKIN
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

let passedTests = 0;
let failedTests = 0;

async function runTest(title: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`[PASS] ${title}`);
    passedTests++;
  } catch (err: any) {
    console.error(`[FAIL] ${title}`);
    console.error(`       Erro: ${err?.message || err}`);
    failedTests++;
  }
}

async function runAllTests() {
  console.log('====================================================');
  console.log('AI TOOLS - SUÍTE DE TESTES DE SEGURANÇA E AUDITORIA');
  console.log('====================================================');

  // 1. Aluno consultando outro aluno -> DENY
  await runTest('1. Aluno consultando outro aluno -> DENY', async () => {
    const aluno = createMockAlunoContext({ alunoId: 'aluno-101' });
    const result = await getStudentTool.execute({ alunoId: 'aluno-OUTRO-999' }, aluno);

    assert.strictEqual(result.success, false, 'Deveria negar execução');
    assert.strictEqual(result.error?.code, 'DENY_FOREIGN_STUDENT');
    assert.ok(result.error?.message?.includes('não possuem permissão'));
  });

  // 2. Professor consultando aluno fora da sua turma -> DENY
  await runTest('2. Professor consultando aluno fora da sua turma -> DENY', async () => {
    const prof = createMockProfessorContext({ alunoIds: ['aluno-101', 'aluno-102'] });
    const result = await getStudentTool.execute({ alunoId: 'aluno-FORA-ESCOPO' }, prof);

    assert.strictEqual(result.success, false, 'Deveria negar execução para aluno fora do escopo');
    assert.ok(
      result.error?.code === 'DENY_OUT_OF_SCOPE' || result.error?.code === 'DENY_FOREIGN_STUDENT',
      `Código retornado deve indicar negação de escopo/aluno: ${result.error?.code}`
    );
  });

  // 3. Professor consultando aluno da sua turma -> ALLOW (no nível do Authorization Engine)
  await runTest('3. Professor consultando aluno da sua turma -> ALLOW', async () => {
    const prof = createMockProfessorContext({ alunoIds: ['aluno-101', 'aluno-102'] });
    const target = getStudentTool.resolveTarget({ alunoId: 'aluno-101' }, prof);

    const decision = authorize({
      context: prof,
      resource: getStudentTool.resource,
      action: getStudentTool.action,
      target,
    });

    assert.strictEqual(decision.allowed, true, 'Professor deve ter acesso ao aluno da sua turma');
    assert.strictEqual(decision.code, 'ALLOW_LINKED_STUDENT');
  });

  // 4. Consulta de aluno terceiro nunca retornar CPF completo
  await runTest('4. Consulta de aluno terceiro nunca retornar CPF completo (Sanitizer)', () => {
    const rawStudent = {
      id: 'aluno-555',
      nome: 'Carlos Competidor',
      cpf: '12345678901',
      email: 'carlos@gmail.com',
      telefone: '11999998888',
      faixa: 'Roxa',
      graus: 2,
    };

    // Acesso como terceiro (isSelf = false)
    const sanitizedOther = sanitizeStudent(rawStudent, false);
    assert.notStrictEqual(sanitizedOther.cpf, '12345678901', 'CPF não pode ser exposto completo');
    assert.ok(sanitizedOther.cpf && sanitizedOther.cpf.includes('*'), 'CPF de terceiro deve conter máscara');

    // Sanitizer de usuário também
    const rawUser = {
      id: 'usr-888',
      nome: 'Usuario Terceiro',
      cpf: '98765432100',
      email: 'outro@arena.com',
    };
    const sanitizedUser = sanitizeUserProfile(rawUser, false);
    assert.notStrictEqual(sanitizedUser.cpf, '98765432100', 'CPF do usuário não pode ser exposto completo');
    assert.ok(sanitizedUser.cpf && sanitizedUser.cpf.includes('*'), 'CPF do usuário deve conter máscara');

    // Acesso próprio (isSelf = true) pode ver seu próprio CPF
    const sanitizedSelf = sanitizeStudent(rawStudent, true);
    assert.strictEqual(sanitizedSelf.cpf, '12345678901', 'Próprio usuário pode ver seu CPF');
  });

  // 5. Aluno sem alunoId nas Tools "MY" -> resposta segura, sem quebra
  await runTest('5. Aluno sem alunoId nas Tools "MY" -> resposta segura, sem quebra', async () => {
    const alunoSemId = createMockAlunoContext({ alunoId: null });

    // Financial
    const finRes = await getMyFinancialStatusTool.execute({}, alunoSemId);
    assert.strictEqual(finRes.success, true);
    assert.ok(finRes.data?.message?.includes('não possui registro de aluno associado'));

    // Championships
    const campRes = await getMyChampionshipsTool.execute({}, alunoSemId);
    assert.strictEqual(campRes.success, true);
    assert.ok(campRes.data?.message?.includes('não possui registro de aluno associado'));

    // Certificates
    const certRes = await getMyCertificatesTool.execute({}, alunoSemId);
    assert.strictEqual(certRes.success, true);
    assert.ok(certRes.data?.message?.includes('não possui registro de aluno associado'));

    // Graduation
    const gradRes = await getMyGraduationTool.execute({}, alunoSemId);
    assert.strictEqual(gradRes.success, true);
    assert.ok(gradRes.data?.message?.includes('não possui registro de aluno associado'));

    // Matches
    const matchRes = await getMyMatchesTool.execute({}, alunoSemId);
    assert.strictEqual(matchRes.success, true);
    assert.ok(matchRes.data?.message?.includes('não possui registro de aluno associado'));

    // Attendance
    const attRes = await getMyAttendanceTool.execute({}, alunoSemId);
    assert.strictEqual(attRes.success, true);
    assert.ok(attRes.data?.message?.includes('não possui registro de aluno associado'));
  });

  // 6. Instrutor -> approve_checkin -> DENY
  await runTest('6. Instrutor -> approve_checkin -> DENY', async () => {
    const instrutor = createMockInstrutorContext();

    // Na camada de autorização
    const decision = authorize({
      context: instrutor,
      resource: approveCheckinTool.resource,
      action: approveCheckinTool.action,
      target: { checkinId: 'chk-1', alunoId: 'aluno-201' },
    });
    assert.strictEqual(decision.allowed, false, 'Instrutor não pode aprovar check-in');
    assert.strictEqual(decision.code, 'DENY_ROLE_NOT_PERMITTED');

    // Na execução da tool via pipeline
    const toolRes = await approveCheckinTool.execute({ checkinId: 'chk-1' }, instrutor);
    assert.strictEqual(toolRes.success, false);
    assert.strictEqual(toolRes.error?.code, 'DENY_ROLE_NOT_PERMITTED');
  });

  // 7. Professor -> approve_checkin fora do escopo -> DENY
  await runTest('7. Professor -> approve_checkin fora do escopo -> DENY', () => {
    const prof = createMockProfessorContext({ alunoIds: ['aluno-101', 'aluno-102'] });

    const decision = authorize({
      context: prof,
      resource: approveCheckinTool.resource,
      action: approveCheckinTool.action,
      target: { checkinId: 'chk-999', alunoId: 'aluno-ESTRANHO-999' },
    });

    assert.strictEqual(decision.allowed, false, 'Professor não pode aprovar checkin de aluno fora do seu escopo');
    assert.ok(
      decision.code === 'DENY_OUT_OF_SCOPE' || decision.code === 'DENY_FOREIGN_STUDENT',
      `Código retornado deve indicar negação: ${decision.code}`
    );
  });

  // 8. Aluno buscando ticket que não é dele -> sem vazamento de existência
  await runTest('8. Aluno buscando ticket que não é dele -> sem vazamento de existência', async () => {
    const aluno = createMockAlunoContext({ userId: '500' });

    // Consulta de ticket inexistente ou de terceiro pelo aluno
    const result = await getTicketTool.execute({ ticketId: 'ticket-SECRETO-999' }, aluno);
    assert.strictEqual(result.success, true);
    assert.ok(!result.data?.ticket, 'Ticket de terceiro ou inexistente não deve ser retornado');
    assert.ok(
      result.data?.message?.includes('não foi localizado') || result.data?.message?.includes('não encontrado'),
      `Mensagem segura esperada: ${result.data?.message}`
    );
  });

  // 9. Falha interna simulada em Tool -> sem stack trace, sem SQL, sem mensagem crua
  await runTest('9. Falha interna simulada em Tool -> sem stack trace, sem SQL, sem mensagem crua', async () => {
    const adminContext = createMockAlunoContext({});
    // Torna admin com escopo global para passar autorização
    adminContext.role = 'administrador';
    adminContext.permissions.isAdmin = true;
    adminContext.scope.type = 'global';

    const simulatedTool: AIToolDefinition = {
      name: 'simulated_internal_error_tool',
      displayName: 'Ferramenta Simulada de Erro',
      description: 'Testa proteção contra vazamento de detalhes internos.',
      category: 'sistema',
      resource: 'system',
      action: 'read',
      parameters: { type: 'object', properties: {} },
      resolveTarget() {
        return {};
      },
      async execute(p, ctx) {
        return runToolPipeline(this, p, ctx, async () => {
          // Simula erro de driver com SQL sensível e stack trace interno
          const err = new Error('relation "secret_students_table" does not exist at character 42\nSELECT * FROM sensitive_data WHERE secret_key = 123');
          err.stack = 'Error: relation does not exist\n    at internalQueryHandler (/server/db/driver.js:456:78)';
          throw err;
        });
      },
    };

    const result = await simulatedTool.execute({}, adminContext);

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.error?.code, 'EXECUTION_ERROR');
    assert.strictEqual(result.error?.message, 'Falha interna durante a execução da ferramenta.');

    // Verifica que NENHUM detalhe interno vazou
    assert.strictEqual((result.error as any).details, undefined, 'details não deve existir');
    const jsonStr = JSON.stringify(result);
    assert.strictEqual(jsonStr.includes('secret_students_table'), false, 'Não deve conter tabela interna');
    assert.strictEqual(jsonStr.includes('SELECT *'), false, 'Não deve conter query SQL');
    assert.strictEqual(jsonStr.includes('internalQueryHandler'), false, 'Não deve conter stack trace');
  });

  console.log('====================================================');
  console.log(`TOTAL DE TESTES: ${passedTests + failedTests} | PASSOU: ${passedTests} | FALHOU: ${failedTests}`);
  console.log('====================================================');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runAllTests().catch((e) => {
  console.error('Erro fatal ao rodar testes:', e);
  process.exit(1);
});
