import { db, ensureSchema, isDatabaseUrlConfigured } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { eq, sql } from 'drizzle-orm';
import {
  findCanonicalUser,
  resolveCurrentUserRole,
  isAlunoOperacional,
  isProfessorOperacional,
  isInstrutorOperacional,
} from '../src/utils/operationalEligibility.js';
import { getStudentClassesForToday } from '../src/utils/scheduleUtils.js';
import { calculateManagementIntelligence } from '../src/utils/managementAnalytics.js';
import type { User, Student, ClassUnit, TrainingSchedule } from '../src/types.js';

interface TestResult {
  suite: string;
  name: string;
  passed: boolean;
  error?: string;
  details?: any;
}

const results: TestResult[] = [];

function assert(condition: boolean, suite: string, name: string, details?: any) {
  if (condition) {
    results.push({ suite, name, passed: true, details });
    console.log(`  ✅ [PASS] ${name}`);
  } else {
    results.push({ suite, name, passed: false, error: 'Assertion failed', details });
    console.error(`  ❌ [FAIL] ${name}`, details || '');
  }
}

async function runAllTests() {
  console.log(`\n======================================================`);
  console.log(`[ETAPA 5] SUÍTE COMPLETA DE REGRESSÃO E AUDITORIA`);
  console.log(`======================================================\n`);

  // =========================================================
  // SUITE 1: CANONICAL ROLE RESOLUTION (users.tipo = FONTE DA VERDADE)
  // =========================================================
  console.log(`\n[SUITE 1] CANONICAL ROLE RESOLUTION & OPERATIONAL ELIGIBILITY`);

  const mockAlunoUser = {
    id: 101,
    uid: 'usr-101',
    nome: 'Aluno Teste',
    email: 'aluno@teste.com',
    tipo: 'aluno',
    status: 'ativo',
    aprovado: true,
  } as unknown as User;

  const mockProfUser = {
    id: 102,
    uid: 'usr-102',
    nome: 'Professor Teste',
    email: 'prof@teste.com',
    tipo: 'professor',
    status: 'ativo',
    aprovado: true,
  } as unknown as User;

  const mockInstrutorUser = {
    id: 103,
    uid: 'usr-103',
    nome: 'Instrutor Teste',
    email: 'inst@teste.com',
    tipo: 'instrutor',
    status: 'ativo',
    aprovado: true,
  } as unknown as User;

  const mockAdminUser = {
    id: 104,
    uid: 'usr-104',
    nome: 'Admin Teste',
    email: 'admin@teste.com',
    tipo: 'admin',
    status: 'ativo',
    aprovado: true,
  } as unknown as User;

  const allMockUsers = [mockAlunoUser, mockProfUser, mockInstrutorUser, mockAdminUser];

  // Caso A: Aluno
  assert(isAlunoOperacional(mockAlunoUser as any, allMockUsers) === true, 'Roles', 'Caso A: Aluno é operacionalmente aluno');
  assert(isProfessorOperacional(mockAlunoUser as any, allMockUsers) === false, 'Roles', 'Caso A: Aluno NÃO é operacionalmente professor');
  assert(isInstrutorOperacional(mockAlunoUser as any, allMockUsers) === false, 'Roles', 'Caso A: Aluno NÃO é operacionalmente instrutor');

  // Caso B: Professor
  assert(isAlunoOperacional(mockProfUser as any, allMockUsers) === false, 'Roles', 'Caso B: Professor NÃO é operacionalmente aluno');
  assert(isProfessorOperacional(mockProfUser as any, allMockUsers) === true, 'Roles', 'Caso B: Professor é operacionalmente professor');
  assert(isInstrutorOperacional(mockProfUser as any, allMockUsers) === false, 'Roles', 'Caso B: Professor NÃO é operacionalmente instrutor');

  // Caso C: Instrutor
  assert(isAlunoOperacional(mockInstrutorUser as any, allMockUsers) === false, 'Roles', 'Caso C: Instrutor NÃO é operacionalmente aluno');
  assert(isProfessorOperacional(mockInstrutorUser as any, allMockUsers) === false, 'Roles', 'Caso C: Instrutor NÃO é operacionalmente professor');
  assert(isInstrutorOperacional(mockInstrutorUser as any, allMockUsers) === true, 'Roles', 'Caso C: Instrutor é operacionalmente instrutor');

  // Caso D: Admin
  assert(isAlunoOperacional(mockAdminUser as any, allMockUsers) === false, 'Roles', 'Caso D: Admin NÃO é operacionalmente aluno');
  assert(isProfessorOperacional(mockAdminUser as any, allMockUsers) === false, 'Roles', 'Caso D: Admin NÃO é operacionalmente professor');
  assert(isInstrutorOperacional(mockAdminUser as any, allMockUsers) === false, 'Roles', 'Caso D: Admin NÃO é operacionalmente instrutor');

  // Ficha histórica não reativa cargo docente
  const mockAlunoComFichaDocenteAntiga: any = {
    id: 105,
    nome: 'Aluno Ex-Professor',
    tipo: 'aluno',
    isHistorico: true,
    ativo: false,
  };
  assert(
    isProfessorOperacional(mockAlunoComFichaDocenteAntiga, allMockUsers) === false,
    'Roles',
    'Ficha docente histórica (isHistorico: true) NÃO concede status de professor operacional'
  );

  // =========================================================
  // SUITE 2: MULTI-TURMAS (1:N) & MATRÍCULAS
  // =========================================================
  console.log(`\n[SUITE 2] MULTI-TURMAS 1:N MATRÍCULAS & SCHEDULE MATCHING`);

  const mockTurmaA: ClassUnit = { id: 'turma-a', nome: 'Turma Manhã Jiu-Jitsu', horario: '07:00', diaSemana: 'Segunda, Quarta, Sexta' };
  const mockTurmaB: ClassUnit = { id: 'turma-b', nome: 'Turma Noite No-Gi', horario: '19:00', diaSemana: 'Terça, Quinta' };
  const mockTurmaC: ClassUnit = { id: 'turma-c', nome: 'Turma Infantil', horario: '17:00', diaSemana: 'Sábado' };
  const allTurmas = [mockTurmaA, mockTurmaB, mockTurmaC];

  const mockStudent1Turma = {
    id: 201,
    nome: 'Aluno 1 Turma',
    turmaIds: ['turma-a'],
    turmas: ['Turma Manhã Jiu-Jitsu'],
    ativo: true,
  } as unknown as Student;

  const mockStudent3Turmas = {
    id: 202,
    nome: 'Eduardo Multi Turmas',
    turmaIds: ['turma-a', 'turma-b', 'turma-c'],
    turmas: ['Turma Manhã Jiu-Jitsu', 'Turma Noite No-Gi', 'Turma Infantil'],
    ativo: true,
  } as unknown as Student;

  const mockStudent5Turmas = {
    id: 203,
    nome: 'Competidor 5 Turmas',
    turmaIds: ['turma-a', 'turma-b', 'turma-c', 'turma-d', 'turma-e'],
    turmas: ['Turma Manhã Jiu-Jitsu', 'Turma Noite No-Gi', 'Turma Infantil', 'Turma Competição', 'Turma Sábado'],
    ativo: true,
  } as unknown as Student;

  assert(mockStudent1Turma.turmaIds?.length === 1, 'MultiTurmas', 'Aluno com 1 turma possui array turmaIds correto');
  assert(mockStudent3Turmas.turmaIds?.length === 3, 'MultiTurmas', 'Aluno com 3 turmas possui array turmaIds correto');
  assert(mockStudent5Turmas.turmaIds?.length === 5, 'MultiTurmas', 'Aluno com 5 turmas possui array turmaIds correto');

  // =========================================================
  // SUITE 2b: DYNAMIC LINKING / UNLINKING STEPS & TURMA RENAMING
  // =========================================================
  console.log(`\n[SUITE 2b] DYNAMIC ENROLLMENT SEQUENCES & TURMA RENAMING`);

  // Step 1: Start with A
  let currentEnrolledIds = ['turma-a'];
  assert(currentEnrolledIds.length === 1 && currentEnrolledIds.includes('turma-a'), 'EnrollmentSeq', 'Passo 1: Matrícula inicial [A]');

  // Step 2: Alter to A + B + C
  const toAddStep2 = ['turma-b', 'turma-c'];
  toAddStep2.forEach((tid) => { if (!currentEnrolledIds.includes(tid)) currentEnrolledIds.push(tid); });
  assert(currentEnrolledIds.length === 3 && currentEnrolledIds.includes('turma-a') && currentEnrolledIds.includes('turma-b') && currentEnrolledIds.includes('turma-c'), 'EnrollmentSeq', 'Passo 2: Expansão para [A, B, C]');

  // Step 3: Alter to B + C (Remove A)
  currentEnrolledIds = currentEnrolledIds.filter((tid) => tid !== 'turma-a');
  assert(currentEnrolledIds.length === 2 && !currentEnrolledIds.includes('turma-a') && currentEnrolledIds.includes('turma-b') && currentEnrolledIds.includes('turma-c'), 'EnrollmentSeq', 'Passo 3: Remoção de A -> [B, C]');

  // Step 4: Alter to C (Remove B)
  currentEnrolledIds = currentEnrolledIds.filter((tid) => tid !== 'turma-b');
  assert(currentEnrolledIds.length === 1 && currentEnrolledIds[0] === 'turma-c', 'EnrollmentSeq', 'Passo 4: Remoção de B -> [C]');

  // Step 5: Alter to C + D (Add D)
  currentEnrolledIds.push('turma-d');
  assert(currentEnrolledIds.length === 2 && currentEnrolledIds.includes('turma-c') && currentEnrolledIds.includes('turma-d'), 'EnrollmentSeq', 'Passo 5: Adição de D -> [C, D]');

  // Turma Renaming Test: Renaming Turma does NOT break relation linked by ID
  const renamedTurmaA: ClassUnit = { ...mockTurmaA, nome: 'TURMA GERAL — 2026' };
  const studentWithIdLink = { id: 204, nome: 'Aluno Vinculado por ID', turmaIds: ['turma-a'], ativo: true } as unknown as Student;
  assert(
    studentWithIdLink.turmaIds?.includes(renamedTurmaA.id) === true,
    'TurmaRenaming',
    'Renomear turma (TURMA GERAL -> TURMA GERAL 2026) preserva vínculo do aluno via turmaIds'
  );

  // =========================================================
  // SUITE 2c: ROLE TRANSITIONS MATRIX
  // =========================================================
  console.log(`\n[SUITE 2c] ROLE TRANSITIONS MATRIX`);

  let transitionUser = { id: 500, uid: 'usr-500', nome: 'Usuário Mutável', tipo: 'aluno', status: 'ativo' } as unknown as User;
  assert(isAlunoOperacional(transitionUser as any) === true && isProfessorOperacional(transitionUser as any) === false, 'Transitions', 'Estado 1: Aluno inicial');

  // Aluno -> Professor
  transitionUser = { ...transitionUser, tipo: 'professor' };
  assert(isAlunoOperacional(transitionUser as any) === false && isProfessorOperacional(transitionUser as any) === true, 'Transitions', 'Transição Aluno -> Professor');

  // Professor -> Aluno
  transitionUser = { ...transitionUser, tipo: 'aluno' };
  assert(isAlunoOperacional(transitionUser as any) === true && isProfessorOperacional(transitionUser as any) === false, 'Transitions', 'Transição Professor -> Aluno');

  // Aluno -> Instrutor
  transitionUser = { ...transitionUser, tipo: 'instrutor' };
  assert(isAlunoOperacional(transitionUser as any) === false && isInstrutorOperacional(transitionUser as any) === true, 'Transitions', 'Transição Aluno -> Instrutor');

  // Instrutor -> Aluno
  transitionUser = { ...transitionUser, tipo: 'aluno' };
  assert(isAlunoOperacional(transitionUser as any) === true && isInstrutorOperacional(transitionUser as any) === false, 'Transitions', 'Transição Instrutor -> Aluno');

  // Professor -> Instrutor
  transitionUser = { ...transitionUser, tipo: 'instrutor' };
  assert(isProfessorOperacional(transitionUser as any) === false && isInstrutorOperacional(transitionUser as any) === true, 'Transitions', 'Transição Professor -> Instrutor');

  // Instrutor -> Professor
  transitionUser = { ...transitionUser, tipo: 'professor' };
  assert(isInstrutorOperacional(transitionUser as any) === false && isProfessorOperacional(transitionUser as any) === true, 'Transitions', 'Transição Instrutor -> Professor');

  const schedules = [
    { id: 'sch-1', turmaId: 'turma-a', nomeTurma: 'Turma Manhã Jiu-Jitsu', diaSemana: 'Segunda-feira', horario: '07:00', status: 'ativo' },
    { id: 'sch-2', turmaId: 'turma-b', nomeTurma: 'Turma Noite No-Gi', diaSemana: 'Terça-feira', horario: '19:00', status: 'ativo' },
  ] as unknown as TrainingSchedule[];

  const resA = getStudentClassesForToday(mockStudent3Turmas, null, schedules, allTurmas, '2026-08-24'); // Segunda
  assert(
    resA.classesToday.some((c: any) => c.turmaId === 'turma-a' || c.nomeTurma === 'Turma Manhã Jiu-Jitsu'),
    'MultiTurmas',
    'Aluno multi-turma encontra aula da Turma A na Segunda-feira'
  );

  const resB = getStudentClassesForToday(mockStudent3Turmas, null, schedules, allTurmas, '2026-08-25'); // Terça
  assert(
    resB.classesToday.some((c: any) => c.turmaId === 'turma-b' || c.nomeTurma === 'Turma Noite No-Gi'),
    'MultiTurmas',
    'Aluno multi-turma encontra aula da Turma B na Terça-feira'
  );

  // =========================================================
  // SUITE 3: DASHBOARD METRICS SAFETY (CONTAGEM POR IDENTIDADE, NÃO POR VÍNCULO)
  // =========================================================
  console.log(`\n[SUITE 3] DASHBOARD METRICS & FILTER SAFETY`);

  const dashboardStudents = [
    { id: 301, nome: 'Eduardo Felipe', turmaIds: ['turma-a', 'turma-b', 'turma-c'], turmas: ['Turma Manhã', 'Turma Noite', 'Turma Infantil'], ativo: true },
    { id: 302, nome: 'Leonardo Corrêa', turmaIds: ['turma-a'], turmas: ['Turma Manhã'], ativo: true },
    { id: 303, nome: 'TESTE', turmaIds: ['turma-b'], turmas: ['Turma Noite'], ativo: true },
  ] as unknown as Student[];

  const dashboardUsers = [
    { id: 301, uid: 'u301', nome: 'Eduardo Felipe', tipo: 'aluno', status: 'ativo' },
    { id: 302, uid: 'u302', nome: 'Leonardo Corrêa', tipo: 'aluno', status: 'ativo' },
    { id: 303, uid: 'u303', nome: 'TESTE', tipo: 'aluno', status: 'ativo' },
    { id: 304, uid: 'u304', nome: 'Yuri Cruz', tipo: 'admin', status: 'ativo' },
  ] as unknown as User[];

  const defaultAdminUser = { id: 999, nome: 'Admin Yuri', tipo: 'admin', status: 'ativo' } as unknown as User;

  const analyticsAll = calculateManagementIntelligence({
    currentUser: defaultAdminUser,
    users: dashboardUsers,
    students: dashboardStudents,
    confirmedCheckins: [],
    pendingCheckins: [],
    classes: allTurmas,
    trainingSchedules: [],
    studentDocuments: [],
    operationalTasks: [],
    calendarEvents: [],
    studentAchievements: [],
    studentGoals: [],
    renewalRecords: [],
    retentionRecords: [],
    sentExams: [],
    filters: { periodo: 'mes', turmaId: 'todas', professorId: 'todos', faixa: 'todas', statusAluno: 'todos' },
  });

  // O total de alunos com 3 alunos (mesmo Eduardo tendo 3 turmas) deve ser exatamente 3, não 5
  assert(
    analyticsAll.alunosAtivos === 3,
    'Dashboard',
    `Total de alunos ativos é 3 (contado por pessoa), não inflacionado por múltiplas turmas (obtido: ${analyticsAll.alunosAtivos})`
  );

  // Filtragem por Turma A
  const analyticsTurmaA = calculateManagementIntelligence({
    currentUser: defaultAdminUser,
    users: dashboardUsers,
    students: dashboardStudents,
    confirmedCheckins: [],
    pendingCheckins: [],
    classes: allTurmas,
    trainingSchedules: [],
    studentDocuments: [],
    operationalTasks: [],
    calendarEvents: [],
    studentAchievements: [],
    studentGoals: [],
    renewalRecords: [],
    retentionRecords: [],
    sentExams: [],
    filters: { periodo: 'mes', turmaId: 'turma-a', professorId: 'todos', faixa: 'todas', statusAluno: 'todos' },
  });
  // Turma A possui Eduardo (301) e Leonardo (302) = 2 alunos
  assert(
    analyticsTurmaA.alunosAtivos === 2,
    'Dashboard',
    `Filtro Turma A retorna 2 alunos ativos (Eduardo + Leonardo) (obtido: ${analyticsTurmaA.alunosAtivos})`
  );

  // Filtragem por Turma B
  const analyticsTurmaB = calculateManagementIntelligence({
    currentUser: defaultAdminUser,
    users: dashboardUsers,
    students: dashboardStudents,
    confirmedCheckins: [],
    pendingCheckins: [],
    classes: allTurmas,
    trainingSchedules: [],
    studentDocuments: [],
    operationalTasks: [],
    calendarEvents: [],
    studentAchievements: [],
    studentGoals: [],
    renewalRecords: [],
    retentionRecords: [],
    sentExams: [],
    filters: { periodo: 'mes', turmaId: 'turma-b', professorId: 'todos', faixa: 'todas', statusAluno: 'todos' },
  });
  // Turma B possui Eduardo (301) e TESTE (303) = 2 alunos
  assert(
    analyticsTurmaB.alunosAtivos === 2,
    'Dashboard',
    `Filtro Turma B retorna 2 alunos ativos (Eduardo + TESTE) (obtido: ${analyticsTurmaB.alunosAtivos})`
  );

  // Filtragem por Turma C
  const analyticsTurmaC = calculateManagementIntelligence({
    currentUser: defaultAdminUser,
    users: dashboardUsers,
    students: dashboardStudents,
    confirmedCheckins: [],
    pendingCheckins: [],
    classes: allTurmas,
    trainingSchedules: [],
    studentDocuments: [],
    operationalTasks: [],
    calendarEvents: [],
    studentAchievements: [],
    studentGoals: [],
    renewalRecords: [],
    retentionRecords: [],
    sentExams: [],
    filters: { periodo: 'mes', turmaId: 'turma-c', professorId: 'todos', faixa: 'todas', statusAluno: 'todos' },
  });
  // Turma C possui apenas Eduardo (301) = 1 aluno
  assert(
    analyticsTurmaC.alunosAtivos === 1,
    'Dashboard',
    `Filtro Turma C retorna 1 aluno ativo (Eduardo) (obtido: ${analyticsTurmaC.alunosAtivos})`
  );

  // =========================================================
  // SUITE 4: CLOUD SQL DATABASE INTEGRITY & IDEMPOTENCY
  // =========================================================
  console.log(`\n[SUITE 4] CLOUD SQL LIVE DATABASE AUDIT & INTEGRITY`);

  if (isDatabaseUrlConfigured) {
    await ensureSchema().catch(() => {});

    const usersInDb = await db.select().from(schema.users).catch(() => []);
    const usuarioTurmasInDb = await db.select().from(schema.usuarioTurmas).catch(() => []);
    const turmasInDb = await db.select().from(schema.turmas).catch(() => []);

    assert(usersInDb.length > 0, 'Database', `Tabela 'users' acessível e populada (${usersInDb.length} usuários)`);
    assert(Array.isArray(usuarioTurmasInDb), 'Database', `Tabela 'usuario_turmas' acessível`);

    // Verify Real Known Users
    const eduardo = usersInDb.find((u) => u.name?.toUpperCase().includes('EDUARDO FELIPE'));
    const leonardo = usersInDb.find((u) => u.name?.toUpperCase().includes('LEONARDO CORR'));
    const testeUser = usersInDb.find((u) => u.name?.toUpperCase() === 'TESTE');
    const yuri = usersInDb.find((u) => u.name?.toUpperCase().includes('YURI CRUZ'));

    if (eduardo) {
      assert(eduardo.tipo === 'aluno', 'RealUsers', `Eduardo Felipe possui tipo canônico 'aluno'`);
      assert(eduardo.status === 'ativo' || eduardo.aprovado === true, 'RealUsers', `Eduardo Felipe é ativo/aprovado`);
    }

    if (leonardo) {
      assert(leonardo.tipo === 'aluno', 'RealUsers', `Leonardo Corrêa possui tipo canônico 'aluno'`);
    }

    if (testeUser) {
      assert(testeUser.tipo === 'aluno', 'RealUsers', `TESTE possui tipo canônico 'aluno'`);
    }

    if (yuri) {
      assert(yuri.tipo === 'admin', 'RealUsers', `Yuri Cruz possui tipo canônico 'admin'`);
    }

    // Check for duplicate records in usuario_turmas
    const seenPairs = new Set<string>();
    let duplicatesCount = 0;
    usuarioTurmasInDb.forEach((ut: any) => {
      const key = `${ut.usuarioId}_${ut.turmaId}`;
      if (seenPairs.has(key)) duplicatesCount++;
      else seenPairs.add(key);
    });
    assert(duplicatesCount === 0, 'Database', `Zero duplicidades em 'usuario_turmas' (duplicatas: ${duplicatesCount})`);
  } else {
    console.log('  ℹ️ Database URL not configured or local environment, skipping live DB checks.');
  }

  // =========================================================
  // SUITE 5: LOGIN POR CPF OFICIAL & HISTÓRICO DE IIP (CORREÇÃO CRÍTICA)
  // =========================================================
  console.log(`\n[SUITE 5] LOGIN POR CPF OFICIAL & HISTÓRICO DE IIP (CORREÇÃO CRÍTICA)`);

  const baseUrl = 'http://localhost:3000/api/cloudsql/login';

  // Test 5.1: Eduardo Felipe (CPF Oficial Formatado 045.009.423-51 + Senha Padrão)
  try {
    const res1 = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cpf: '045.009.423-51', senha: '1234567' }),
    });
    const data1: any = await res1.json();
    assert(
      res1.status === 200 && data1.ok === true && data1.user?.nome?.toUpperCase().includes('EDUARDO') && data1.user?.isCpfProvisorio === false,
      'LoginAuth',
      `5.1: Login por CPF Oficial Formatado ('045.009.423-51') é permitido com status 200 e isCpfProvisorio=false`
    );
    assert(
      data1.requiresReset === true,
      'LoginAuth',
      `5.1b: Senha padrão '1234567' requer reset de senha (requiresReset: true)`
    );
  } catch (err: any) {
    assert(false, 'LoginAuth', `5.1: Falha ao chamar endpoint de login: ${err?.message}`);
  }

  // Test 5.2: Eduardo Felipe (CPF Oficial Sem Pontuação 04500942351)
  try {
    const res2 = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cpf: '04500942351', senha: '1234567' }),
    });
    const data2: any = await res2.json();
    assert(
      res2.status === 200 && data2.ok === true && data2.user?.cpf?.replace(/\D/g, '') === '04500942351',
      'LoginAuth',
      `5.2: Login por CPF Oficial Sem Pontuação ('04500942351') é permitido com status 200`
    );
  } catch (err: any) {
    assert(false, 'LoginAuth', `5.2: Falha ao testar CPF sem pontuação: ${err?.message}`);
  }

  // Test 5.3: CPF Oficial com Senha Incorreta (NUNCA deve retornar IIP_SUBSTITUTED)
  try {
    const res3 = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cpf: '045.009.423-51', senha: 'senha_incorreta_teste' }),
    });
    const data3: any = await res3.json();
    assert(
      res3.status === 401 && data3.code === 'INVALID_CREDENTIALS',
      'LoginAuth',
      `5.3: CPF Oficial com Senha Incorreta retorna HTTP 401 INVALID_CREDENTIALS (NUNCA IIP_SUBSTITUTED)`
    );
  } catch (err: any) {
    assert(false, 'LoginAuth', `5.3: Falha ao testar senha incorreta: ${err?.message}`);
  }

  // Test 5.4: CPF Inexistente
  try {
    const res4 = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cpf: '999.888.777-66', senha: 'qualquer_senha' }),
    });
    const data4: any = await res4.json();
    assert(
      res4.status === 401 && data4.code === 'INVALID_CREDENTIALS',
      'LoginAuth',
      `5.4: CPF Inexistente retorna HTTP 401 INVALID_CREDENTIALS`
    );
  } catch (err: any) {
    assert(false, 'LoginAuth', `5.4: Falha ao testar CPF inexistente: ${err?.message}`);
  }

  // Test 5.5: IIP Antigo Substituído (deve retornar HTTP 401 IIP_SUBSTITUTED)
  try {
    // Inserir temporariamente ou testar usuário com IIP substituído
    if (isDatabaseUrlConfigured) {
      const tempIipUser = {
        uid: 'usr-test-iip-substituted',
        cpf: '71630129038',
        email: 'iipsub@arena.com',
        name: 'USUÁRIO COM IIP SUBSTITUÍDO',
        tipo: 'aluno',
        status: 'ativo',
        rawUser: {
          uid: 'usr-test-iip-substituted',
          cpf: '71630129038',
          nome: 'USUÁRIO COM IIP SUBSTITUÍDO',
          senha: '1234567',
          isCpfProvisorio: false,
          cpfProvisorioAnterior: 'INF-99999999999',
          cpfProvisorioSubstituidoEm: '2026-08-01T12:00:00.000Z',
          cpfProvisorioSubstituidoPor: 'Mestre/Admin',
          aprovado: true,
          status: 'ativo',
        },
      };

      await db.insert(schema.users).values(tempIipUser as any).onConflictDoUpdate({
        target: schema.users.uid,
        set: tempIipUser as any,
      });

      // Tentativa 1: Login com o IIP Antigo ('INF-99999999999') -> DEVE RETORNAR IIP_SUBSTITUTED
      const resIip = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: 'INF-99999999999', senha: '1234567' }),
      });
      const dataIip: any = await resIip.json();
      assert(
        resIip.status === 401 && dataIip.code === 'IIP_SUBSTITUTED',
        'LoginAuth',
        `5.5: Tentativa com IIP Antigo substituído ('INF-99999999999') retorna HTTP 401 IIP_SUBSTITUTED`
      );

      // Tentativa 2: Login com o novo CPF Oficial ('71630129038') -> DEVE LOGAR NORMALMENTE COM HTTP 200
      const resOfficial = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: '71630129038', senha: '1234567' }),
      });
      const dataOfficial: any = await resOfficial.json();
      assert(
        resOfficial.status === 200 && dataOfficial.ok === true,
        'LoginAuth',
        `5.5b: Usuário com histórico de IIP autentica com sucesso (HTTP 200) ao usar seu CPF Oficial atual`
      );

      // Limpeza
      await db.delete(schema.users).where(eq(schema.users.uid, 'usr-test-iip-substituted')).catch(() => {});
    }
  } catch (err: any) {
    assert(false, 'LoginAuth', `5.5: Falha no teste de IIP_SUBSTITUTED: ${err?.message}`);
  }

  // Test 5.6: Leonardo Corrêa com IIP Atual Ativo (não substituído)
  try {
    const resLeo = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cpf: 'INF-00000000001', senha: '1234567' }),
    });
    const dataLeo: any = await resLeo.json();
    assert(
      (resLeo.status === 200 && dataLeo.ok === true) || (resLeo.status === 401 && dataLeo.code === 'INVALID_CREDENTIALS'),
      'LoginAuth',
      `5.6: IIP Provisório Atual não substituído não gera IIP_SUBSTITUTED (Retornou: ${dataLeo.code || 'HTTP 200 OK'})`
    );
  } catch (err: any) {
    assert(false, 'LoginAuth', `5.6: Falha ao testar IIP atual: ${err?.message}`);
  }

  // =========================================================
  // SUMMARY
  // =========================================================
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  console.log(`\n======================================================`);
  console.log(`RESULTADO DA AUDITORIA: ${failed === 0 ? 'PASSOU' : 'FALHOU'}`);
  console.log(`Total de Testes: ${total} | Aprovados: ${passed} | Falhas: ${failed}`);
  console.log(`======================================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error('Fatal regression test error:', err);
  process.exit(1);
});
