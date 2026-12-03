import assert from 'node:assert';
import {
  prepareExamForSave,
  sanitizeExamForCaller,
  sanitizeExamsForCaller,
  isStaffOnlyExamServer,
  isStaffCallerTargetedByExam,
  computeExamTimingSummaryServer,
  type ExamCallerContext,
} from '../api/_lib/exam-schedule-service.js';
import {
  createInitialAttemptRecord,
  initializeQuestionTimingOnAttempt,
  recordAttemptQuestionAnswer,
  expireAttemptQuestionOnServer,
  finalizeAttemptOnServer,
  reconcileAttemptOnResume,
  computeStaffResultsOverview,
  selectLatestAttemptRecord,
  dbRowToAttempt,
  authorizeTeacherStudentAttemptAccess,
  type AttemptParticipantIdentity,
  type ServerExamAttempt,
} from '../api/_lib/exam-attempt-service.js';
import {
  CHECK_SCHEMA_EXISTS_SQL,
  checkSchemaExists,
} from '../api/_lib/db.js';
import {
  PROVA_TENTATIVAS_REQUIRED_COLUMNS,
  PROVA_TENTATIVAS_DDL_STATEMENTS,
  ensureProvaTentativasSchema,
} from '../api/_lib/ensure-schema.js';
import {
  resolveExamPresentationFormat,
  getQuestionTimeLimitSeconds,
  getExamEstimatedDurationSummary,
  isStaffOnlyExam,
  isExamAssignedToStudent,
  isExamAssignedToStaffUser,
  applyExpiredExamZeroGrades,
  classifyStudentQuestionOutcome,
} from '../src/utils/examUtils.js';
import { calculateTeoriaConceitosGrade } from '../src/components/avaliacoes/evaluationUtils.js';
import { calculateManagementIntelligence } from '../src/utils/managementAnalytics.js';
import type { SentExam, Student, User } from '../src/types.js';

let passed = 0;
let failed = 0;

function check(condition: boolean, label: string) {
  if (condition) {
    console.log(`✅ [PASS] ${label}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${label}`);
    failed++;
  }
}

console.log('\n================================================================================');
console.log('--- SUÍTE DE TESTES: EXECUÇÃO SEQUENCIAL, CRONÔMETRO POR QUESTÃO E EQUIPE ---');
console.log('================================================================================\n');

const NOW_BASE = Date.parse('2026-12-01T15:00:00.000Z');

const twoTimedQuestions = [
  {
    numero: 1,
    tipo: 'objetiva' as const,
    pergunta: 'Pontuação de passagem de guarda?',
    opcaoA: '2 pts',
    opcaoB: '3 pts',
    opcaoC: '4 pts',
    opcaoD: '1 pt',
    opcaoE: '0 pt',
    respostaCorreta: 'B',
    pontuacao: 5,
    tempoSegundos: 30,
  },
  {
    numero: 2,
    tipo: 'objetiva' as const,
    pergunta: 'Pontuação das costas com ganchos?',
    opcaoA: '2 pts',
    opcaoB: '3 pts',
    opcaoC: '4 pts',
    opcaoD: '1 pt',
    opcaoE: '5 pts',
    respostaCorreta: 'C',
    pontuacao: 5,
    tempoSegundos: 45,
  },
];

// 1. Presentation format defaults & legacy preservation
{
  const newExam = prepareExamForSave(
    {
      id: 20001,
      alunoId: 'todos',
      tituloProva: 'Nova Prova Padrão',
      tipo: 'objetiva',
      prazoDias: 5,
      questoes: twoTimedQuestions,
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: '1', isStrictAdmin: true },
    NOW_BASE
  );
  check(
    newExam.ok && newExam.exam.formatoApresentacao === 'sequencial',
    '1.1 Nova prova sem formato explícito recebe formatoApresentacao = "sequencial" por padrão'
  );

  const explicitList = prepareExamForSave(
    {
      id: 20002,
      alunoId: 'todos',
      tituloProva: 'Prova Lista Tradicional',
      tipo: 'objetiva',
      formatoApresentacao: 'lista',
      prazoDias: 5,
      questoes: twoTimedQuestions,
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: '1', isStrictAdmin: true },
    NOW_BASE
  );
  check(
    explicitList.ok && explicitList.exam.formatoApresentacao === 'lista',
    '1.2 Professor pode optar explicitamente por formatoApresentacao = "lista"'
  );

  const legacyExam = { id: 99, alunoId: 'todos', tituloProva: 'Legado' } as SentExam;
  check(
    resolveExamPresentationFormat(legacyExam) === 'lista',
    '1.3 Prova legada sem campo formatoApresentacao preserva renderização em "lista"'
  );
}

// 2. Timer calculations: default timer override vs mixed timed/untimed + schedule/deadline independence
{
  const withDefault = prepareExamForSave(
    {
      id: 20003,
      alunoId: 'todos',
      tituloProva: 'Prova Tempo Padrão 60s',
      tipo: 'objetiva',
      prazoDias: 7,
      dataAgendamento: '2026-12-10',
      horaAgendamento: '18:00',
      tempoPadraoSegundos: 60,
      questoes: twoTimedQuestions, // individual 30s and 45s must be overridden
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Mestre Yuri', uid: '1', isStrictAdmin: true },
    NOW_BASE
  );
  assert(withDefault.ok);
  const summaryDefault = computeExamTimingSummaryServer(withDefault.exam.questoes, withDefault.exam.tempoPadraoSegundos);
  check(
    summaryDefault.tempoTotalEstimadoSegundos === 120 && summaryDefault.possuiQuestoesSemTempo === false,
    '2.1 Tempo Padrão de 60s sobrescreve tempos individuais (2 x 60s = 120s)'
  );
  check(
    withDefault.exam.prazoDias === 7 && withDefault.exam.statusLiberacao === 'PROGRAMADA',
    '2.2 Agendamento e prazoDias permanecem independentes do cronômetro por questão'
  );

  const mixedQuestions = [
    { ...twoTimedQuestions[0], tempoSegundos: 40 },
    { ...twoTimedQuestions[1], tempoSegundos: null },
  ];
  const feMixed = getExamEstimatedDurationSummary(mixedQuestions, null);
  check(
    feMixed.totalSeconds === 40 && feMixed.hasUntimedQuestions === true && feMixed.untimedCount === 1,
    '2.3 Duração estimada sinaliza corretamente mistura de questões com tempo e sem limite'
  );
  check(
    getQuestionTimeLimitSeconds({ tempoPadraoSegundos: 90 } as SentExam, mixedQuestions[1]) === 90,
    '2.4 getQuestionTimeLimitSeconds prioriza tempoPadraoSegundos sobre tempo individual'
  );
}

// 3. Server-authoritative timer security, 2-second transition pause isolation & sequential rules
{
  const prepared = prepareExamForSave(
    {
      id: 20004,
      alunoId: 'todos',
      tituloProva: 'Sequencial Segura',
      tipo: 'objetiva',
      formatoApresentacao: 'sequencial',
      prazoDias: 5,
      questoes: twoTimedQuestions, // Q1=30s, Q2=45s
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: '1', isStrictAdmin: true },
    NOW_BASE
  );
  assert(prepared.ok);
  const exam = prepared.exam;

  const participant: AttemptParticipantIdentity = {
    participantType: 'aluno',
    participantId: '501',
    userId: 'u-501',
    userUid: 'u-501',
    alunoId: '501',
    participantName: 'Atleta Teste',
    participantRole: 'aluno',
  };

  let attempt = createInitialAttemptRecord(exam, participant, 1, NOW_BASE);
  const startQ0 = initializeQuestionTimingOnAttempt(attempt, exam, 0, NOW_BASE);
  assert(startQ0.ok);
  attempt = startQ0.attempt;

  // Simulate F5 / reload 12 seconds later: timestamp MUST NOT reset!
  const reloadQ0 = initializeQuestionTimingOnAttempt(attempt, exam, 0, NOW_BASE + 12_000);
  assert(reloadQ0.ok);
  check(
    reloadQ0.alreadyInitialized === true &&
      reloadQ0.attempt.questionTimings[0].deadlineAtMs === NOW_BASE + 30_000,
    '3.1 Recarregar página no meio da questão preserva deadline original do servidor (impossível burlar tempo)'
  );

  // Cannot skip directly to Q1 before Q0
  const skipTry = initializeQuestionTimingOnAttempt(attempt, exam, 1, NOW_BASE + 5_000);
  check(
    skipTry.ok === false && skipTry.code === 'OUT_OF_SEQUENCE_QUESTION',
    '3.2 Bloqueia pular diretamente para Q2 antes de responder/expirar Q1'
  );

  // Confirm Q0 at +10s
  const ans0 = recordAttemptQuestionAnswer(attempt, exam, 0, 'B', NOW_BASE + 10_000);
  assert(ans0.ok);
  check(
    ans0.expiredOnServer === false && ans0.feedback.isCorrect === true && ans0.feedback.pointsAwarded === 5,
    '3.3 Confirmação da Q1 corrige objetiva e soma pontuação exata'
  );
  check(
    ans0.attempt.currentQuestionIndex === 1 &&
      ans0.attempt.questionStartedAtISO === null &&
      ans0.attempt.questionDeadlineAtISO === null &&
      ans0.attempt.questionTimings[1].startedAtMs === null,
    '3.4 Avanço após resposta deixa cronômetro da Q2 em NULL durante os 2s de transição visual'
  );

  // Cannot go back and edit Q0
  const retryQ0 = recordAttemptQuestionAnswer(ans0.attempt, exam, 0, 'A', NOW_BASE + 11_000);
  check(
    retryQ0.ok === false && retryQ0.code === 'OUT_OF_SEQUENCE_QUESTION',
    '3.5 Impede voltar e alterar resposta já confirmada da Q1'
  );

  // 2 seconds later (+12_000), client enters Q1 -> Q1 timer starts NOW with full 45s
  const enterQ1 = initializeQuestionTimingOnAttempt(ans0.attempt, exam, 1, NOW_BASE + 12_000);
  assert(enterQ1.ok);
  check(
    enterQ1.attempt.questionTimings[1].startedAtMs === NOW_BASE + 12_000 &&
      enterQ1.attempt.questionTimings[1].deadlineAtMs === NOW_BASE + 12_000 + 45_000,
    '3.6 Cronômetro da Q2 (45s) só inicia após a pausa de 2 segundos do feedback'
  );

  // Simulate Q1 timer reaching 0s -> last question auto-finalizes immediately with 0 pts for Q1
  const expQ1 = expireAttemptQuestionOnServer(enterQ1.attempt, exam, 1, NOW_BASE + 12_000 + 45_500);
  assert(expQ1.ok);
  check(
    expQ1.autoFinalized === true &&
      expQ1.attempt.status === 'concluida' &&
      expQ1.attempt.questionTimings[1].status === 'expirada' &&
      expQ1.attempt.questionTimings[1].pointsAwarded === 0 &&
      expQ1.attempt.score === 5 &&
      expQ1.attempt.finishedAtISO === new Date(NOW_BASE + 12_000 + 45_500).toISOString(),
    '3.7 Expiração na última questão registra 0 pts nela, preserva acertos anteriores e finaliza prova automaticamente'
  );
}

// 4. Reload mid-expired question reconciles automatically on server & antifraud interruption
{
  const prepared = prepareExamForSave(
    {
      id: 20005,
      alunoId: 'todos',
      tituloProva: 'Prova Antifraude e Reconciliação',
      tipo: 'objetiva',
      formatoApresentacao: 'sequencial',
      prazoDias: 5,
      questoes: twoTimedQuestions,
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: '1', isStrictAdmin: true },
    NOW_BASE
  );
  assert(prepared.ok);
  const exam = prepared.exam;

  const staffPart: AttemptParticipantIdentity = {
    participantType: 'instrutor',
    participantId: '77',
    userId: '77',
    userUid: 'uid-inst-77',
    alunoId: null,
    participantName: 'Instrutor Paulo',
    participantRole: 'instrutor',
  };

  let att = createInitialAttemptRecord(exam, staffPart, 1, NOW_BASE);
  const init0 = initializeQuestionTimingOnAttempt(att, exam, 0, NOW_BASE);
  assert(init0.ok);
  att = init0.attempt;

  // User closed tab for 40 seconds while Q0 had 30s limit -> reconcile expires Q0 and moves to Q1
  const resumed = reconcileAttemptOnResume(att, exam, NOW_BASE + 40_000);
  check(
    resumed.changed === true &&
      resumed.attempt.questionTimings[0].status === 'expirada' &&
      resumed.attempt.currentQuestionIndex === 1 &&
      resumed.attempt.status === 'em_andamento',
    '4.1 Reconexão após tempo expirado na Q1 anula Q1 e posiciona exatamente na Q2'
  );

  // Now antifraud occurs on Q1 -> closes entire attempt with score 0
  const frauded = finalizeAttemptOnServer(
    resumed.attempt,
    exam,
    { isAntifraude: true, antifraudeDetail: 'Troca de aba' },
    NOW_BASE + 45_000
  );
  check(
    frauded.status === 'antifraude' &&
      frauded.antifraudeTriggered === true &&
      frauded.score === 0 &&
      frauded.questionTimings[1].status === 'antifraude' &&
      frauded.finishedAtISO === new Date(NOW_BASE + 45_000).toISOString(),
    '4.2 Interrupção por antifraude trava questões restantes, zera nota e registra data/hora exata do bloqueio'
  );

  const manuallyFinished = finalizeAttemptOnServer(
    resumed.attempt,
    exam,
    { isAntifraude: false },
    NOW_BASE + 50_000
  );
  check(
    manuallyFinished.status === 'concluida' &&
      manuallyFinished.finishedAtISO === new Date(NOW_BASE + 50_000).toISOString(),
    '4.3 Conclusão manual grava data, hora, minuto e segundo do encerramento'
  );

  const rawFinishedAtISO = new Date(NOW_BASE + 52_000).toISOString();
  const restoredAttempt = dbRowToAttempt({
    id: 'att-legacy-finish-ts',
    examId: '20005',
    participantType: 'aluno',
    participantId: '501',
    startedAt: new Date(NOW_BASE),
    finishedAt: null,
    rawTentativa: {
      status: 'antifraude',
      finishedAtISO: rawFinishedAtISO,
      questionTimings: {},
    },
  });
  check(
    restoredAttempt.finishedAtISO === rawFinishedAtISO,
    '4.4 Leitura recupera data/hora de conclusão do JSON quando a coluna finished_at está vazia'
  );
}

// 5. Staff targets, strict admin authorization, instructor permissions & 100% isolation from students
{
  const nonAdminProf = { name: 'Prof. Carlos', uid: 'prof-2', isStrictAdmin: false };
  const adminMaster = { name: 'Mestre Yuri Cruz', uid: '1', isStrictAdmin: true };

  const blockedSave = prepareExamForSave(
    {
      id: 20006,
      alunoId: 'professores_todos',
      publicoAlvoTipo: 'todos_professores',
      tituloProva: 'Prova Exclusiva Professores',
      tipo: 'objetiva',
      prazoDias: 5,
      questoes: twoTimedQuestions,
      pontuacaoTotal: 10,
    },
    null,
    nonAdminProf,
    NOW_BASE
  );
  check(
    blockedSave.ok === false && 'code' in blockedSave && blockedSave.status === 403 && blockedSave.code === 'FORBIDDEN_STAFF_EXAM',
    '5.1 Professor comum NÃO pode criar prova destinada a professores/instrutores (403)'
  );

  const staffExamAll = prepareExamForSave(
    {
      id: 20007,
      alunoId: 'equipe_todos',
      publicoAlvoTipo: 'todos_professores_instrutores',
      tituloProva: 'Reciclagem Regras CBJJ Equipe',
      tipo: 'objetiva',
      prazoDias: 5,
      questoes: twoTimedQuestions,
      pontuacaoTotal: 10,
    },
    null,
    adminMaster,
    NOW_BASE
  );
  assert(staffExamAll.ok);

  const staffExamSelected = prepareExamForSave(
    {
      id: 20008,
      alunoId: 'profissionais_selecionados',
      publicoAlvoTipo: 'profissionais_selecionados',
      destinatariosIds: ['77'],
      destinatariosMeta: [{ id: '77', nome: 'Instrutor Paulo', cargo: 'instrutor' }],
      tituloProva: 'Prova Específica Instrutor 77',
      tipo: 'discursiva',
      prazoDias: 5,
      questoes: [
        {
          numero: 1,
          tipo: 'discursiva',
          pergunta: 'Explique a progressão pedagógica de queda.',
          respostaCorreta: 'Kuzushi, Tsukuri, Kake',
          pontuacao: 10,
          tempoSegundos: 120,
        },
      ],
      pontuacaoTotal: 10,
    },
    null,
    adminMaster,
    NOW_BASE
  );
  assert(staffExamSelected.ok);

  check(
    isStaffOnlyExam(staffExamAll.exam as SentExam) && isStaffOnlyExamServer(staffExamSelected.exam),
    '5.2 Provas de equipe são identificadas como isStaffOnlyExam tanto no frontend quanto no backend'
  );

  // Target visibility checks
  const instrutor77: Partial<User> = { id: 77, uid: 'uid-77', tipo: 'instrutor', nome: 'Instrutor Paulo' };
  const instrutor88: Partial<User> = { id: 88, uid: 'uid-88', tipo: 'instrutor', nome: 'Instrutor Outro' };
  const prof55: Partial<User> = { id: 55, uid: 'uid-55', tipo: 'professor', nome: 'Prof. Carlos' };
  const aluno101: Partial<Student> = { id: 101, nome: 'Aluno João', turmaIds: ['t1'] };

  check(
    isExamAssignedToStaffUser(staffExamAll.exam as SentExam, instrutor77) &&
      isExamAssignedToStaffUser(staffExamAll.exam as SentExam, prof55),
    '5.3 Prova equipe_todos é atribuída tanto a professores quanto a instrutores'
  );
  check(
    isExamAssignedToStaffUser(staffExamSelected.exam as SentExam, instrutor77) &&
      !isExamAssignedToStaffUser(staffExamSelected.exam as SentExam, instrutor88) &&
      !isExamAssignedToStaffUser(staffExamSelected.exam as SentExam, prof55),
    '5.4 Prova profissionais_selecionados [77] só aparece para o profissional ID 77'
  );
  check(
    !isExamAssignedToStudent(staffExamAll.exam as SentExam, aluno101),
    '5.5 Prova destinada à equipe NUNCA aparece para alunos'
  );

  // Backend caller sanitization isolates staff exams from students & untargeted staff
  const studentCaller: ExamCallerContext = {
    authenticated: true,
    isStrictAdmin: false,
    isProfessorOrAdmin: false,
    isInstrutor: false,
    isStudent: true,
    alunoId: '101',
    tipo: 'aluno',
  };
  const instrutor88Caller: ExamCallerContext = {
    authenticated: true,
    isStrictAdmin: false,
    isProfessorOrAdmin: false,
    isInstrutor: true,
    isStudent: false,
    userId: '88',
    userNumericId: 88,
    userUid: 'uid-88',
    tipo: 'instrutor',
  };
  const instrutor77Caller: ExamCallerContext = {
    authenticated: true,
    isStrictAdmin: false,
    isProfessorOrAdmin: false,
    isInstrutor: true,
    isStudent: false,
    userId: '77',
    userNumericId: 77,
    userUid: 'uid-77',
    tipo: 'instrutor',
  };

  const sanitizedForStudent = sanitizeExamsForCaller(
    [staffExamAll.exam, staffExamSelected.exam],
    studentCaller,
    NOW_BASE
  );
  check(
    sanitizedForStudent.length === 0,
    '5.6 sanitizeExamsForCaller oculta 100% das provas da equipe para alunos'
  );
  check(
    !isStaffCallerTargetedByExam(staffExamSelected.exam, instrutor88Caller) &&
      sanitizeExamForCaller(staffExamSelected.exam, instrutor88Caller, NOW_BASE) === null,
    '5.7 Instrutor não selecionado não enxerga prova específica de outro profissional'
  );
  const forTargetInstrutor = sanitizeExamForCaller(staffExamSelected.exam, instrutor77Caller, NOW_BASE);
  check(
    forTargetInstrutor !== null &&
      forTargetInstrutor.questoes[0].respostaCorreta === undefined &&
      !('respostaCorreta' in forTargetInstrutor.questoes[0]),
    '5.8 Instrutor selecionado recebe sua prova, mas com respostaCorreta protegida antes da conclusão'
  );

  // Complete isolation from Student Evaluation Grade, Auto-Zero & Management Analytics
  const staffGradeForStudent = calculateTeoriaConceitosGrade(
    101,
    [staffExamAll.exam as SentExam],
    { id: 'ciclo-2026-2', dataInicio: '2026-08-01', dataFim: '2026-12-31' }
  );
  check(
    staffGradeForStudent.totalProvasCiclo === 0,
    '5.9 calculateTeoriaConceitosGrade exclui provas da equipe da nota de Teoria e Conceitos dos alunos'
  );

  const expiredStaffExam: SentExam = {
    ...(staffExamAll.exam as SentExam),
    dataLimiteISO: new Date(NOW_BASE - 10_000).toISOString(),
  };
  let zeroCalls = 0;
  const zeroRes = applyExpiredExamZeroGrades(
    [expiredStaffExam],
    [{ id: 101, nome: 'Aluno' } as Student],
    () => {
      zeroCalls++;
    },
    [],
    NOW_BASE
  );
  check(
    zeroRes.changesMade === false && zeroCalls === 0,
    '5.10 applyExpiredExamZeroGrades nunca aplica nota zero em alunos por provas de equipe'
  );

  const analytics = calculateManagementIntelligence({
    currentUser: { id: 1, nome: 'Yuri Cruz', tipo: 'admin', email: 'admin@admin.com', senha: '', aprovado: true },
    students: [{ id: 101, nome: 'Aluno', faixa: 'Branca', ativo: true, usuarioId: 501 } as any],
    users: [{ id: 501, nome: 'Aluno', tipo: 'aluno', email: 'a@a.com', senha: '', aprovado: true }],
    confirmedCheckins: [],
    pendingCheckins: [],
    classes: [],
    trainingSchedules: [],
    studentDocuments: [],
    operationalTasks: [],
    calendarEvents: [],
    studentAchievements: [],
    studentGoals: [],
    renewalRecords: [],
    retentionRecords: [],
    sentExams: [staffExamAll.exam as SentExam],
    filters: {
      periodo: 'mes',
      turmaId: 'todas',
      professorId: 'todos',
      faixa: 'todas',
      statusAluno: 'todos',
    },
  });
  check(
    analytics.avaliacoesRealizadas === 0 && analytics.avaliacoesPendentes === 0,
    '5.11 managementAnalytics não contabiliza provas da equipe nos indicadores de avaliação discente'
  );
}

// 6. Staff Results Overview KPIs & Schema Self-Heal Checks
async function runAsyncChecks() {
  const examsMap = new Map<string, any>();
  examsMap.set('20007', { id: '20007', tituloProva: 'Reciclagem Regras CBJJ Equipe', tipo: 'objetiva' });
  examsMap.set('20008', { id: '20008', tituloProva: 'Discursiva Metodologia', tipo: 'discursiva' });

  const attProf = createInitialAttemptRecord(
    { id: '20007', tituloProva: 'Reciclagem Regras CBJJ Equipe', tipo: 'objetiva', pontuacaoTotal: 10, questoes: twoTimedQuestions },
    { participantType: 'professor', participantId: '55', userId: '55', userUid: 'u55', alunoId: null, participantName: 'Prof. Carlos', participantRole: 'professor' },
    1,
    NOW_BASE
  );
  attProf.status = 'concluida';
  attProf.score = 8;
  attProf.maxScore = 10;
  attProf.totalTimeSpentSec = 40;
  attProf.finishedAtISO = new Date(NOW_BASE + 40_000).toISOString();

  const attInst = createInitialAttemptRecord(
    { id: '20008', tituloProva: 'Discursiva Metodologia', tipo: 'discursiva', pontuacaoTotal: 10, questoes: [{ numero: 1, tipo: 'discursiva', pontuacao: 10 }] },
    { participantType: 'instrutor', participantId: '77', userId: '77', userUid: 'u77', alunoId: null, participantName: 'Inst. Paulo', participantRole: 'instrutor' },
    1,
    NOW_BASE
  );
  attInst.status = 'concluida';
  attInst.score = null;
  attInst.maxScore = 10;
  attInst.totalTimeSpentSec = 80;
  attInst.finishedAtISO = new Date(NOW_BASE + 80_000).toISOString();

  const overview = computeStaffResultsOverview([attProf, attInst], examsMap);
  check(
    overview.kpis.totalRealizadas === 2 &&
      overview.kpis.mediaGeral === 8 &&
      overview.kpis.taxaAproveitamento === 80 &&
      overview.kpis.tempoMedioSegundos === 60 &&
      overview.kpis.pendentesCorrecao === 1,
    '6.1 computeStaffResultsOverview calcula KPIs reais de professores e instrutores corretamente'
  );

  // Verify prova_tentativas schema bootstrap & self-heal
  const joinedTentativasDdl = PROVA_TENTATIVAS_DDL_STATEMENTS.join('\n');
  check(
    CHECK_SCHEMA_EXISTS_SQL.includes("table_name = 'prova_tentativas'"),
    '6.2a CHECK_SCHEMA_EXISTS_SQL monitora tabela prova_tentativas'
  );
  for (const col of PROVA_TENTATIVAS_REQUIRED_COLUMNS) {
    check(
      joinedTentativasDdl.includes(col),
      `6.2b PROVA_TENTATIVAS_DDL_STATEMENTS define coluna "${col}" de prova_tentativas`
    );
  }

  const missingTentativasPool: any = {
    query: async () => ({
      rows: [
        {
          has_users: true,
          has_contrato_versao: true,
          has_campeonato_inscricoes: true,
          has_payment_intent_method: true,
          has_payment_analysis_started_at: true,
          has_payment_analysis_expires_at: true,
          has_payment_analysis_attempt_count: true,
          has_payment_analysis_last_expired_at: true,
          has_provas_enviadas: true,
          has_provas_data_liberacao_programada: true,
          has_provas_data_liberacao_efetiva: true,
          has_provas_status_liberacao: true,
          has_provas_prazo_dias: true,
          has_provas_data_encerramento: true,
          has_prova_tentativas: false,
        },
      ],
    }),
  };
  const schemaOk = await checkSchemaExists(missingTentativasPool);
  check(schemaOk === false, '6.3 checkSchemaExists detecta ausência da tabela prova_tentativas');

  const ddlExecuted: string[] = [];
  const healPool: any = {
    query: async (sql: string) => {
      ddlExecuted.push(sql);
      if (sql.includes('information_schema.columns')) {
        return { rows: [{ column_name: 'id' }] };
      }
      return { rows: [] };
    },
  };
  await ensureProvaTentativasSchema(healPool, true);
  check(
    ddlExecuted.some((s) => s.includes('CREATE TABLE IF NOT EXISTS prova_tentativas')),
    '6.4 ensureProvaTentativasSchema cria e auto-repara tabela prova_tentativas no Neon'
  );

  // 7. Teacher Answer-Key Per-Question Timing, 3-Way Unanswered Classification, Retake #2 & Authorization
  const seqExamObj: Partial<SentExam> = {
    id: 30001,
    alunoId: 'todos',
    tituloProva: 'Prova Sequencial Gabarito e Tempos',
    tipo: 'objetiva',
    formatoApresentacao: 'sequencial',
    professorId: 'prof-10',
    professor: 'Prof. Marcos',
    questoes: [
      { ...twoTimedQuestions[0], tempoSegundos: 45 },
      { ...twoTimedQuestions[1], tempoSegundos: null },
      {
        numero: 3,
        tipo: 'objetiva',
        pergunta: 'Pontuação de raspagem?',
        opcaoA: '2 pts',
        opcaoB: '3 pts',
        opcaoC: '4 pts',
        opcaoD: '1 pt',
        opcaoE: '0 pt',
        respostaCorreta: 'A',
        pontuacao: 5,
        tempoSegundos: 30,
      },
      {
        numero: 4,
        tipo: 'objetiva',
        pergunta: 'Pontuação de queda?',
        opcaoA: '2 pts',
        opcaoB: '3 pts',
        opcaoC: '4 pts',
        opcaoD: '1 pt',
        opcaoE: '0 pt',
        respostaCorreta: 'A',
        pontuacao: 5,
        tempoSegundos: 30,
      },
    ],
  };

  const attemptWithMixedTimings: ServerExamAttempt = {
    id: 'att-mix-1',
    examId: '30001',
    participantType: 'aluno',
    participantId: '101',
    alunoId: '101',
    attemptNumber: 1,
    formatoApresentacao: 'sequencial',
    currentQuestionIndex: 3,
    totalQuestions: 4,
    respostas: { 0: 'B', 1: 'A' },
    confirmedQuestions: { 0: true, 1: true },
    expiredQuestions: { 2: true },
    startedAtISO: new Date(NOW_BASE).toISOString(),
    finishedAtISO: new Date(NOW_BASE + 75_000).toISOString(),
    totalTimeSpentSec: 75,
    status: 'antifraude',
    score: 0,
    maxScore: 20,
    antifraudeTriggered: true,
    questionTimings: {
      0: {
        questionIndex: 0,
        questionNumber: 1,
        questionType: 'objetiva',
        pontuacaoMax: 5,
        timeLimitSeconds: 45,
        startedAtMs: NOW_BASE,
        deadlineAtMs: NOW_BASE + 45_000,
        finishedAtMs: NOW_BASE + 18_000,
        timeSpentSec: 18,
        status: 'respondida',
        chosenAnswer: 'B',
        correctAnswer: 'B',
        isCorrect: true,
        pointsAwarded: 5,
      },
      1: {
        questionIndex: 1,
        questionNumber: 2,
        questionType: 'objetiva',
        pontuacaoMax: 5,
        timeLimitSeconds: null,
        startedAtMs: NOW_BASE + 20_000,
        deadlineAtMs: null,
        finishedAtMs: NOW_BASE + 47_000,
        timeSpentSec: 27,
        status: 'respondida',
        chosenAnswer: 'A',
        correctAnswer: 'C',
        isCorrect: false,
        pointsAwarded: 0,
      },
      2: {
        questionIndex: 2,
        questionNumber: 3,
        questionType: 'objetiva',
        pontuacaoMax: 5,
        timeLimitSeconds: 30,
        startedAtMs: NOW_BASE + 49_000,
        deadlineAtMs: NOW_BASE + 79_000,
        finishedAtMs: NOW_BASE + 79_000,
        timeSpentSec: 30,
        status: 'expirada',
        chosenAnswer: null,
        correctAnswer: 'A',
        isCorrect: false,
        pointsAwarded: 0,
      },
      3: {
        questionIndex: 3,
        questionNumber: 4,
        questionType: 'objetiva',
        pontuacaoMax: 5,
        timeLimitSeconds: 30,
        startedAtMs: null,
        deadlineAtMs: null,
        finishedAtMs: NOW_BASE + 82_000,
        timeSpentSec: 0,
        status: 'antifraude',
        chosenAnswer: null,
        correctAnswer: 'A',
        isCorrect: false,
        pointsAwarded: 0,
      },
    },
  };

  // 7.1 Answered timed question
  const outQ0 = classifyStudentQuestionOutcome({
    exam: seqExamObj,
    question: seqExamObj.questoes![0],
    questionIndex: 0,
    answer: 'B',
    isExamAntifraude: true,
    attempt: attemptWithMixedTimings,
  });
  check(
    outQ0.hasAnswer === true &&
      outQ0.isCorrect === true &&
      outQ0.hasAttemptTiming === true &&
      outQ0.timeSpentFormatted === '00:18' &&
      outQ0.timeLimitFormatted === '00:45' &&
      outQ0.isUntimedQuestion === false,
    '7.1 Gabarito exibe tempo real (00:18) e limite (00:45) em questão respondida com cronômetro'
  );

  // 7.2 Answered untimed sequential question
  const outQ1 = classifyStudentQuestionOutcome({
    exam: seqExamObj,
    question: seqExamObj.questoes![1],
    questionIndex: 1,
    answer: 'A',
    isExamAntifraude: true,
    attempt: attemptWithMixedTimings,
  });
  check(
    outQ1.hasAttemptTiming === true &&
      outQ1.timeSpentFormatted === '00:27' &&
      outQ1.timeLimitFormatted === null &&
      outQ1.isUntimedQuestion === true,
    '7.2 Questão sequencial sem limite de tempo exibe tempo gasto (00:27) e sinaliza isUntimedQuestion=true'
  );

  // 7.3 Expired by timer in sequential mode (even if later question triggered antifraud!)
  const outQ2 = classifyStudentQuestionOutcome({
    exam: seqExamObj,
    question: seqExamObj.questoes![2],
    questionIndex: 2,
    answer: undefined,
    isExamAntifraude: true,
    attempt: attemptWithMixedTimings,
  });
  check(
    outQ2.unansweredReason === 'tempo_esgotado' &&
      outQ2.timeSpentFormatted === '00:30' &&
      outQ2.timeLimitFormatted === '00:30',
    '7.3 Questão sequencial expirada no cronômetro é classificada como "tempo_esgotado" com tempo consumido 00:30 e limite 00:30'
  );

  // 7.4 Antifraud blocked question
  const outQ3 = classifyStudentQuestionOutcome({
    exam: seqExamObj,
    question: seqExamObj.questoes![3],
    questionIndex: 3,
    answer: undefined,
    isExamAntifraude: true,
    attempt: attemptWithMixedTimings,
  });
  check(
    outQ3.unansweredReason === 'antifraude' && outQ3.hasStartedQuestionTiming === false,
    '7.4 Questão bloqueada por violação antifraude preserva classificação estrita "antifraude"'
  );

  // 7.5 Traditional list format blank question is NEVER classified as tempo_esgotado
  const listExamObj: Partial<SentExam> = {
    id: 30002,
    alunoId: 'todos',
    tituloProva: 'Prova Lista Tradicional',
    tipo: 'objetiva',
    formatoApresentacao: 'lista',
    questoes: twoTimedQuestions,
  };
  const outListBlank = classifyStudentQuestionOutcome({
    exam: listExamObj,
    question: listExamObj.questoes![0],
    questionIndex: 0,
    answer: '',
    isExamAntifraude: false,
    attempt: null,
  });
  check(
    outListBlank.unansweredReason === 'em_branco' &&
      outListBlank.hasAttemptTiming === false &&
      outListBlank.timeSpentSec === null,
    '7.5 Prova tradicional em lista deixada em branco mantém "em_branco" e NÃO inventa tempos'
  );

  // 7.6 Legacy sequential exam without attempt record never invents times
  const outLegacyNoAttempt = classifyStudentQuestionOutcome({
    exam: seqExamObj,
    question: seqExamObj.questoes![0],
    questionIndex: 0,
    answer: 'B',
    isExamAntifraude: false,
    attempt: null,
  });
  check(
    outLegacyNoAttempt.hasAttemptTiming === false &&
      outLegacyNoAttempt.timeSpentFormatted === null &&
      outLegacyNoAttempt.timeLimitFormatted === null,
    '7.6 Registro legado ou sem tentativa no banco não fabrica tempos fictícios'
  );

  // 7.7 Retake (#2) strictly supersedes Attempt #1
  const attempt1: ServerExamAttempt = {
    ...attemptWithMixedTimings,
    id: 'att-1',
    attemptNumber: 1,
    totalTimeSpentSec: 90,
  };
  const attempt2: ServerExamAttempt = {
    ...attemptWithMixedTimings,
    id: 'att-2',
    attemptNumber: 2,
    status: 'concluida',
    antifraudeTriggered: false,
    totalTimeSpentSec: 22,
    questionTimings: {
      0: {
        ...attemptWithMixedTimings.questionTimings[0],
        timeSpentSec: 11,
      },
    },
  };
  const chosenAttempt = selectLatestAttemptRecord([attempt1, attempt2]);
  check(
    chosenAttempt !== null && chosenAttempt.id === 'att-2' && chosenAttempt.attemptNumber === 2 && chosenAttempt.questionTimings[0].timeSpentSec === 11,
    '7.7 Após refazer prova, selectLatestAttemptRecord seleciona exclusivamente a Tentativa #2 (nunca mistura #1)'
  );

  // 7.8 Authorization rules for GET /exams/:examId/student-attempt/:alunoId
  const studentStub = {
    id: '101',
    professorResponsavelId: 'prof-10',
    turmaIds: ['turma-a'],
  };
  const turmasStub = [{ id: 'turma-a', nome: 'Adulto Noite', professorId: 'prof-10' }];

  const authUnauth = authorizeTeacherStudentAttemptAccess({
    caller: null,
    exam: seqExamObj,
    student: studentStub,
    turmas: turmasStub,
  });
  const authStudent = authorizeTeacherStudentAttemptAccess({
    caller: { uid: 'u-101', userNumericId: 101, tipo: 'aluno', name: 'Atleta' },
    exam: seqExamObj,
    student: studentStub,
    turmas: turmasStub,
  });
  const authInstrutor = authorizeTeacherStudentAttemptAccess({
    caller: { uid: 'u-77', userNumericId: 77, tipo: 'instrutor', name: 'Inst. Paulo' },
    exam: seqExamObj,
    student: studentStub,
    turmas: turmasStub,
  });
  const authOtherProf = authorizeTeacherStudentAttemptAccess({
    caller: { uid: 'prof-99', userNumericId: 99, tipo: 'professor', name: 'Prof. Outro' },
    exam: { ...seqExamObj, professorId: 'prof-10', professor: 'Prof. Marcos' },
    student: studentStub,
    turmas: turmasStub,
  });
  const authLinkedProf = authorizeTeacherStudentAttemptAccess({
    caller: { uid: 'prof-10', userNumericId: 10, tipo: 'professor', name: 'Prof. Marcos' },
    exam: seqExamObj,
    student: studentStub,
    turmas: turmasStub,
  });
  const authAdmin = authorizeTeacherStudentAttemptAccess({
    caller: { uid: '1', userNumericId: 1, tipo: 'admin', isStrictAdmin: true, name: 'Mestre Yuri' },
    exam: seqExamObj,
    student: { id: '999', professorResponsavelId: 'prof-99' },
    turmas: [],
  });
  const authStaffExamDenied = authorizeTeacherStudentAttemptAccess({
    caller: { uid: '1', userNumericId: 1, tipo: 'admin', isStrictAdmin: true, name: 'Mestre Yuri' },
    exam: { ...seqExamObj, publicoAlvoTipo: 'todos_professores', alunoId: 'professores_todos' },
    student: studentStub,
    turmas: turmasStub,
  });

  check(
    !authUnauth.allowed &&
      !authStudent.allowed &&
      !authInstrutor.allowed &&
      !authOtherProf.allowed &&
      authLinkedProf.allowed &&
      authAdmin.allowed &&
      !authStaffExamDenied.allowed,
    '7.8 Autorização docente bloqueia anônimo/aluno/instrutor/professor sem vínculo e libera professor vinculado e Admin Geral'
  );
}

runAsyncChecks()
  .then(() => {
    console.log('\n================================================================================');
    console.log(`RESULTADO FINAL: ${passed} passaram | ${failed} falharam`);
    console.log('================================================================================\n');
    if (failed > 0) process.exit(1);
  })
  .catch((err) => {
    console.error('Erro inesperado na suíte:', err);
    process.exit(1);
  });