import { db } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { isTurmaOwnedByProfessor, isTurmaOwnedByInstructor, resolveTurmasForCadastro, canUserViewTurma, isStrictAdmin } from '../src/utils/authorizationUtils.js';
import { isTurmaOwnedByProfessorServer, isTurmaOwnedByInstructorServer } from '../api/_lib/db-routes.js';
import { User, ClassUnit } from '../src/types.js';

interface TestResult {
  id: number;
  scenario: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function recordTest(id: number, scenario: string, passed: boolean, details: string) {
  results.push({ id, scenario, passed, details });
  console.log(`${passed ? '✅ [PASSOU]' : '❌ [FALHOU]'} CENÁRIO ${id}: ${scenario}`);
  console.log(`   Detalhes: ${details}\n`);
}

async function runValidation() {
  console.log('======================================================');
  console.log('[VALIDAÇÃO FUNCIONAL] SEPARAÇÃO DE OWNERSHIP OPERACIONAL');
  console.log('======================================================\n');

  // Load real data from DB
  const dbUsers = await db.select().from(schema.users);
  const dbTurmas = await db.select().from(schema.turmas);

  console.log(`[DB Data Loaded] Usuários no banco: ${dbUsers.length} | Turmas no banco: ${dbTurmas.length}`);
  console.log('Usuários:', dbUsers.map(u => ({ id: u.id, uid: u.uid, name: u.name, tipo: u.tipo })));
  console.log('Turmas:', dbTurmas.map(t => ({ id: t.id, nome: t.nome, professorId: (t.rawTurma as any)?.professorId, instrutorId: (t.rawTurma as any)?.instrutorId, professorNome: (t.rawTurma as any)?.professorNome, instrutorNome: (t.rawTurma as any)?.instrutorNome })));

  // Construct canonical mock/real users representing the system profiles
  const yuriCruz: any = {
    id: 349,
    uid: '1',
    nome: 'YURI CRUZ',
    email: 'admin@admin.com',
    tipo: 'admin',
    status: 'ativo',
    perfil: 'Administrador',
    isSuperAdmin: true,
  };

  const paulaMarini: any = {
    id: 380,
    uid: 'usr-paula-marini',
    nome: 'PAULA MARINI',
    email: 'paula.marini@acbjj.com',
    tipo: 'instrutor',
    status: 'ativo',
    perfil: 'Instrutor',
  };

  const outroProfessor: any = {
    id: 381,
    uid: 'usr-outro-prof',
    nome: 'CARLOS GRACIE',
    email: 'carlos@acbjj.com',
    tipo: 'professor',
    status: 'ativo',
    perfil: 'Professor',
  };

  const professorSemTurma: any = {
    id: 382,
    uid: 'usr-prof-sem-turma',
    nome: 'MARCOS SEM TURMA',
    email: 'marcos@acbjj.com',
    tipo: 'professor',
    status: 'ativo',
    perfil: 'Professor',
  };

  const allUsers: User[] = [yuriCruz, paulaMarini, outroProfessor, professorSemTurma] as User[];

  // Real world / canonical sample test turmas
  const turmaYuriNoturno: ClassUnit = {
    id: 'turma-yuri-1',
    nome: 'TREINO NOTURNO',
    horario: '19:30',
    diaSemana: 'Segunda, Quarta, Sexta',
    professorId: 349,
    professorNome: 'YURI CRUZ',
  };

  const turmaYuriCompeticao: ClassUnit = {
    id: 'turma-yuri-2',
    nome: 'TREINO DE COMPETIÇÃO',
    horario: '21:00',
    diaSemana: 'Terça, Quinta',
    professorId: 349,
    professorNome: 'YURI CRUZ',
  };

  // Turma de Meio-Dia da Paula Marini (supervisionada por Yuri, mas operacionalmente da Paula)
  const turmaPaulaMeioDia: ClassUnit = {
    id: 'turma-paula-1',
    nome: 'TREINO DE MEIO DIA',
    horario: '12:00',
    diaSemana: 'Segunda, Quarta, Sexta',
    professorId: 349, // supervisor / vínculo hierárquico
    professorNome: 'YURI CRUZ',
    instrutorId: 380, // titular operacional
    instrutorNome: 'PAULA MARINI',
  };

  const turmaOutroProf: ClassUnit = {
    id: 'turma-outro-1',
    nome: 'JIU-JITSU FUNDAMENTOS',
    horario: '08:00',
    diaSemana: 'Terça, Quinta',
    professorId: 381,
    professorNome: 'CARLOS GRACIE',
  };


  const mockTurmasDataset: ClassUnit[] = [
    turmaYuriNoturno,
    turmaYuriCompeticao,
    turmaPaulaMeioDia,
    turmaOutroProf,
  ];

  // ----------------------------------------------------
  // TESTE 1: Selecionar PROFESSOR YURI CRUZ no cadastro
  // ----------------------------------------------------
  const turmasYuri = resolveTurmasForCadastro(349, mockTurmasDataset, allUsers);
  const yuriHasNoturno = turmasYuri.some(t => t.id === 'turma-yuri-1');
  const yuriHasCompeticao = turmasYuri.some(t => t.id === 'turma-yuri-2');
  const yuriHasPaula = turmasYuri.some(t => t.id === 'turma-paula-1');
  const yuriHasOutro = turmasYuri.some(t => t.id === 'turma-outro-1');

  const test1Passed = yuriHasNoturno && yuriHasCompeticao && !yuriHasPaula && !yuriHasOutro && turmasYuri.length === 2;
  recordTest(
    1,
    'Selecionar PROFESSOR YURI CRUZ no cadastro',
    test1Passed,
    `Retornou ${turmasYuri.length} turmas (${turmasYuri.map(t => t.nome).join(', ')}). Contém Noturno: ${yuriHasNoturno}, Competição: ${yuriHasCompeticao}, Não contém Meio Dia da Paula: ${!yuriHasPaula}, Não contém turma de terceiros: ${!yuriHasOutro}.`
  );

  // ----------------------------------------------------
  // TESTE 2: Selecionar PAULA MARINI no cadastro
  // ----------------------------------------------------
  const turmasPaula = resolveTurmasForCadastro(380, mockTurmasDataset, allUsers);
  const paulaHasMeioDia = turmasPaula.some(t => t.id === 'turma-paula-1');
  const paulaHasYuriNoturno = turmasPaula.some(t => t.id === 'turma-yuri-1');
  const paulaHasYuriComp = turmasPaula.some(t => t.id === 'turma-yuri-2');
  const paulaHasOutro = turmasPaula.some(t => t.id === 'turma-outro-1');

  const test2Passed = paulaHasMeioDia && !paulaHasYuriNoturno && !paulaHasYuriComp && !paulaHasOutro && turmasPaula.length === 1;
  recordTest(
    2,
    'Selecionar PAULA MARINI no cadastro',
    test2Passed,
    `Retornou ${turmasPaula.length} turmas (${turmasPaula.map(t => t.nome).join(', ')}). Contém Treino de Meio Dia: ${paulaHasMeioDia}, Não contém turmas do Yuri: ${!paulaHasYuriNoturno && !paulaHasYuriComp}.`
  );

  // ----------------------------------------------------
  // TESTE 3: Confirmar identidade canônica do Master Admin Yuri
  // ----------------------------------------------------
  const dbUser349 = dbUsers.find(u => u.id === 349);
  const test3Passed =
    dbUser349?.id === 349 &&
    dbUser349?.uid === '1' &&
    dbUser349?.name === 'YURI CRUZ' &&
    dbUser349?.email === 'admin@admin.com' &&
    dbUser349?.tipo === 'admin' &&
    isStrictAdmin(yuriCruz);

  recordTest(
    3,
    'Confirmar identidade canônica do Master Admin Yuri Cruz',
    test3Passed,
    `Banco Cloud SQL -> ID: ${dbUser349?.id}, UID: ${dbUser349?.uid}, Nome: ${dbUser349?.name}, Email: ${dbUser349?.email}, Tipo: ${dbUser349?.tipo}. isStrictAdmin = ${isStrictAdmin(yuriCruz)}.`
  );

  // ----------------------------------------------------
  // TESTE 4: Confirmar acesso administrativo global do Yuri nas telas de gestão
  // ----------------------------------------------------
  const yuriCanViewNoturno = canUserViewTurma(turmaYuriNoturno, yuriCruz);
  const yuriCanViewPaula = canUserViewTurma(turmaPaulaMeioDia, yuriCruz);
  const yuriCanViewOutro = canUserViewTurma(turmaOutroProf, yuriCruz);

  const test4Passed = yuriCanViewNoturno && yuriCanViewPaula && yuriCanViewOutro;
  recordTest(
    4,
    'Confirmar que acesso administrativo global do Yuri está preservado (canUserViewTurma)',
    test4Passed,
    `Como Admin global, canUserViewTurma retorna TRUE para todas as turmas (Noturno: ${yuriCanViewNoturno}, Paula Meio-Dia: ${yuriCanViewPaula}, Outro: ${yuriCanViewOutro}).`
  );

  // ----------------------------------------------------
  // TESTE 5: Turma com professorId = Yuri + instrutorId = Paula
  // ----------------------------------------------------
  const isYuriOwnerClient = isTurmaOwnedByProfessor(turmaPaulaMeioDia, yuriCruz);
  const isPaulaOwnerClient = isTurmaOwnedByInstructor(turmaPaulaMeioDia, paulaMarini);
  const isYuriOwnerServer = isTurmaOwnedByProfessorServer(turmaPaulaMeioDia, yuriCruz);
  const isPaulaOwnerServer = isTurmaOwnedByInstructorServer(turmaPaulaMeioDia, paulaMarini);

  const test5Passed = !isYuriOwnerClient && isPaulaOwnerClient && !isYuriOwnerServer && isPaulaOwnerServer;
  recordTest(
    5,
    'Turma com professorId (Yuri) e instrutorId (Paula) separa ownership operacional',
    test5Passed,
    `Frontend: isYuriOwner=${isYuriOwnerClient} (esperado false), isPaulaOwner=${isPaulaOwnerClient} (esperado true). Backend: isYuriOwnerServer=${isYuriOwnerServer} (esperado false), isPaulaOwnerServer=${isPaulaOwnerServer} (esperado true).`
  );

  // ----------------------------------------------------
  // TESTE 6: Testar professor diferente (Carlos Gracie)
  // ----------------------------------------------------
  const turmasOutro = resolveTurmasForCadastro(381, mockTurmasDataset, allUsers);
  const outroHasFundamentos = turmasOutro.some(t => t.id === 'turma-outro-1');
  const outroHasYuri = turmasOutro.some(t => t.id === 'turma-yuri-1' || t.id === 'turma-yuri-2');
  const outroHasPaula = turmasOutro.some(t => t.id === 'turma-paula-1');

  const test6Passed = outroHasFundamentos && !outroHasYuri && !outroHasPaula && turmasOutro.length === 1;
  recordTest(
    6,
    'Professor diferente recebe apenas suas próprias turmas',
    test6Passed,
    `Carlos Gracie recebeu ${turmasOutro.length} turma (${turmasOutro.map(t => t.nome).join(', ')}). Não recebeu turmas do Yuri ou Paula.`
  );

  // ----------------------------------------------------
  // TESTE 7: Testar responsável sem nenhuma turma (Retorno [])
  // ----------------------------------------------------
  const turmasVazias = resolveTurmasForCadastro(382, mockTurmasDataset, allUsers);
  const test7Passed = Array.isArray(turmasVazias) && turmasVazias.length === 0;
  recordTest(
    7,
    'Responsável sem nenhuma turma retorna [] e sem fallback indevido',
    test7Passed,
    `Resultado retornado: [${turmasVazias.map(t => t.nome).join(', ')}] (tamanho: ${turmasVazias.length}). Fallback proibido não vazou turmas.`
  );

  // ----------------------------------------------------
  // TESTE 8: Validação do Backend (endpoints e funções de servidor)
  // ----------------------------------------------------
  const serverYuriNoturno = isTurmaOwnedByProfessorServer(turmaYuriNoturno, yuriCruz);
  const serverYuriPaula = isTurmaOwnedByProfessorServer(turmaPaulaMeioDia, yuriCruz);
  const serverPaulaPaula = isTurmaOwnedByInstructorServer(turmaPaulaMeioDia, paulaMarini);
  const serverPaulaNoturno = isTurmaOwnedByInstructorServer(turmaYuriNoturno, paulaMarini);

  const test8Passed = serverYuriNoturno && !serverYuriPaula && serverPaulaPaula && !serverPaulaNoturno;
  recordTest(
    8,
    'Validação do Backend (isTurmaOwnedByProfessorServer e isTurmaOwnedByInstructorServer)',
    test8Passed,
    `Backend Yuri em Noturno: ${serverYuriNoturno}, Backend Yuri em Turma Paula: ${serverYuriPaula} (esperado false), Backend Paula em Turma Paula: ${serverPaulaPaula}, Backend Paula em Noturno: ${serverPaulaNoturno} (esperado false).`
  );

  // ----------------------------------------------------
  // TESTE 9: Validação com os Dados REAIS do Cloud SQL
  // ----------------------------------------------------
  const liveTurmasFormatted: ClassUnit[] = dbTurmas.map(t => {
    const raw = (t.rawTurma as any) || {};
    return {
      id: t.id,
      nome: (raw.nome || raw.name || t.nome || 'Turma') as string,
      horario: raw.horario || '12:00',
      diaSemana: raw.diaSemana || raw.dias || 'Segunda',
      professorId: raw.professorId,
      professorNome: raw.professorNome,
      instrutorId: raw.instrutorId,
      instrutorNome: raw.instrutorNome,
      rawTurma: raw,
    } as any;
  });

  const liveUsersFormatted: User[] = dbUsers.map(u => ({
    id: u.id,
    uid: u.uid,
    nome: u.name,
    email: u.email,
    tipo: u.tipo as any,
    status: u.status as any,
    perfil: (u.rawUser as any)?.perfil || u.tipo,
  })) as any;


  // Test Yuri on live DB data
  const liveYuriTurmas = resolveTurmasForCadastro(349, liveTurmasFormatted, liveUsersFormatted);
  // Test Paula (id 385) on live DB data
  const livePaulaTurmas = resolveTurmasForCadastro(385, liveTurmasFormatted, liveUsersFormatted);

  const livePaulaClassId = '1787693981784';
  const yuriHasLivePaula = liveYuriTurmas.some(t => t.id === livePaulaClassId);
  const paulaHasLivePaula = livePaulaTurmas.some(t => t.id === livePaulaClassId);

  const test9Passed = !yuriHasLivePaula && paulaHasLivePaula && liveYuriTurmas.length === 3 && livePaulaTurmas.length === 1;
  recordTest(
    9,
    'Validação com os registros REAIS do Banco Cloud SQL (Paula Marini ID: 385 vs Yuri Cruz ID: 349)',
    test9Passed,
    `Yuri recebeu ${liveYuriTurmas.length} turmas no Cloud SQL (Não contém a turma 1787693981784 da Paula: ${!yuriHasLivePaula}). Paula recebeu ${livePaulaTurmas.length} turma no Cloud SQL (Contém sua turma 1787693981784: ${paulaHasLivePaula}).`
  );


  // ----------------------------------------------------
  // RESUMO GERAL
  // ----------------------------------------------------
  const totalTests = results.length;
  const passedTests = results.filter(r => r.passed).length;
  const failedTests = totalTests - passedTests;

  console.log('======================================================');
  console.log(`[RELATÓRIO GERAL DE VALIDAÇÃO FUNCIONAL]`);
  console.log(`Total: ${totalTests} | Aprovados: ${passedTests} | Falhas: ${failedTests}`);
  console.log('======================================================');

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runValidation().catch((err) => {
  console.error('[ERRO CRÍTICO NA VALIDAÇÃO]', err);
  process.exit(1);
});
