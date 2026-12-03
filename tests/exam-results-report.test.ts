import {
  consolidateExamResults,
  computeExamSummaryStats,
  formatIsoToPtBrDateTimeWithSeconds,
  DEFAULT_EXAM_RESULTS_FILTER,
  filterAndSortConsolidatedResults,
} from '../src/utils/examResultsConsolidation.js';
import { buildAuthorizedExamResultsReport } from '../api/_lib/exam-results-report-service.js';
import type { ServerExamAttempt } from '../api/_lib/exam-attempt-service.js';
import {
  buildExamResultsPdfFilename,
  formatObjectiveQuestionLabel,
  buildExamResultsPrintHtml,
  createExamResultsPdfDocument,
} from '../src/utils/examResultsReportPdf.js';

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
console.log('TESTES: CENTRAL CONSOLIDADA DE RESULTADOS DAS PROVAS + PDF OFICIAL');
console.log('================================================================================\n');

const nowMs = Date.UTC(2026, 11, 2, 18, 0, 0);

const timestampWithSeconds = formatIsoToPtBrDateTimeWithSeconds('2026-12-03T11:14:15.000Z');
check(
  timestampWithSeconds === '03/12/2026, 08:14:15',
  '0A. Data da realização mostra dia, hora, minuto e segundo no fuso de Brasília'
);

const objectiveChipTimed = formatObjectiveQuestionLabel({
  questionIndex: 10,
  questionNumber: 11,
  questionType: 'objetiva',
  pergunta: 'Questão de teste',
  pontuacaoMax: 1,
  chosenAnswer: 'B',
  correctAnswer: 'B',
  status: 'correta',
  statusLabel: 'Correta',
  shortSymbol: '✓',
  pointsAwarded: 1,
  timeLimitSeconds: 300,
  timeSpentSec: 308,
  hasTimingData: true,
});
const objectiveChipUntimed = formatObjectiveQuestionLabel({
  questionIndex: 1,
  questionNumber: 2,
  questionType: 'objetiva',
  pergunta: 'Questão sem cronômetro',
  pontuacaoMax: 1,
  chosenAnswer: 'C',
  correctAnswer: 'C',
  status: 'correta',
  statusLabel: 'Correta',
  shortSymbol: '✓',
  pointsAwarded: 1,
  timeLimitSeconds: null,
  timeSpentSec: null,
  hasTimingData: false,
});
const objectiveChipBlank = formatObjectiveQuestionLabel({
  questionIndex: 2,
  questionNumber: 3,
  questionType: 'objetiva',
  pergunta: 'Questão em branco',
  pontuacaoMax: 1,
  chosenAnswer: null,
  correctAnswer: 'A',
  status: 'nao_respondida',
  statusLabel: 'Não respondida',
  shortSymbol: '—',
  pointsAwarded: null,
  timeLimitSeconds: null,
  timeSpentSec: null,
  hasTimingData: false,
});
check(
  objectiveChipTimed === 'Q11: B | 5m8s | 1pt' &&
    objectiveChipUntimed === 'Q2: C | 1pt' &&
    objectiveChipBlank === 'Q3: — | 0pt',
  '0B. Marcadores objetivos usam apenas questão: resposta | tempo opcional | pontos, sem pontuação visual excedente'
);



const turmas = [
  { id: 't-juvenil', nome: 'Juvenil / Competição', professorId: 10, professor: 'Professor Marcos' },
  { id: 't-kids', nome: 'Infantil B', professorId: 20, professor: 'Professor Lucas' },
];

const turmaProfessoresRows = [
  { turmaId: 't-juvenil', professorId: '10' },
  { turmaId: 't-kids', professorId: '20' },
];

const users = [
  { id: 10, uid: 'uid-prof-10', nome: 'Professor Marcos', email: 'marcos@acbjj.com', tipo: 'professor', aprovado: true, ativo: true },
  { id: 20, uid: 'uid-prof-20', nome: 'Professor Lucas', email: 'lucas@acbjj.com', tipo: 'professor', aprovado: true, ativo: true },
  { id: 30, uid: 'uid-inst-30', nome: 'Instrutor Pedro', email: 'pedro@acbjj.com', tipo: 'instrutor', aprovado: true, ativo: true },
  { id: 101, uid: 'uid-alu-101', nome: 'Ana Clara Silva', email: 'ana@acbjj.com', tipo: 'aluno', aprovado: true, ativo: true },
  { id: 102, uid: 'uid-alu-102', nome: 'Bruno Oliveira', email: 'bruno@acbjj.com', tipo: 'aluno', aprovado: true, ativo: true },
  { id: 103, uid: 'uid-alu-103', nome: 'Carlos Eduardo', email: 'carlos@acbjj.com', tipo: 'aluno', aprovado: true, ativo: true },
  { id: 104, uid: 'uid-alu-104', nome: 'Daniela Costa', email: 'daniela@acbjj.com', tipo: 'aluno', aprovado: true, ativo: true },
  { id: 105, uid: 'uid-alu-105', nome: 'Eduardo Lima', email: 'eduardo@acbjj.com', tipo: 'aluno', aprovado: true, ativo: true },
  { id: 106, uid: 'uid-alu-106', nome: 'Fernanda Kids', email: 'fernanda@acbjj.com', tipo: 'aluno', aprovado: true, ativo: true },
  { id: 107, uid: 'uid-alu-107', nome: 'Gabriel Pendente', email: 'gabriel@acbjj.com', tipo: 'aluno', aprovado: false, ativo: true },
];

const students = [
  { id: '1001', userId: 'uid-alu-101', nome: 'Ana Clara Silva', faixa: 'Azul', grau: '2º Grau', turmaIds: ['t-juvenil'], ativo: true },
  { id: '1002', userId: 'uid-alu-102', nome: 'Bruno Oliveira', faixa: 'Branca', grau: '3º Grau', turmaIds: ['t-juvenil'], ativo: true },
  { id: '1003', userId: 'uid-alu-103', nome: 'Carlos Eduardo', faixa: 'Roxa', grau: '1º Grau', turmaIds: ['t-juvenil'], ativo: true },
  { id: '1004', userId: 'uid-alu-104', nome: 'Daniela Costa', faixa: 'Branca', grau: '1º Grau', turmaIds: ['t-juvenil'], ativo: true },
  { id: '1005', userId: 'uid-alu-105', nome: 'Eduardo Lima', faixa: 'Azul', grau: '1º Grau', turmaIds: [], ativo: true }, // via usuario_turmas
  { id: '1006', userId: 'uid-alu-106', nome: 'Fernanda Kids', faixa: 'Cinza', grau: '1º Grau', turmaIds: ['t-kids'], ativo: true },
  { id: '1007', userId: 'uid-alu-107', nome: 'Gabriel Pendente', faixa: 'Branca', grau: '0º Grau', turmaIds: ['t-juvenil'], ativo: true },
];

const usuarioTurmasRows = [
  { usuarioId: 'uid-alu-105', turmaId: 't-juvenil' },
  { usuarioId: 'uid-alu-106', turmaId: 't-kids' },
];

const sequentialExam = {
  id: '500',
  tituloProva: 'Regras CBJJ & Pontuação Oficial',
  tipo: 'objetiva',
  formatoApresentacao: 'sequencial',
  publicoAlvoTipo: 'todos_alunos',
  alunoId: 'todos',
  enviadoPor: 'Professor Marcos',
  professorId: 10,
  pontuacaoTotal: 10,
  tempoPadraoSegundos: 30,
  data: '02/12/2026',
  dataLiberacaoEfetivaISO: '2026-12-01T12:00:00.000Z',
  dataLimiteISO: '2026-12-10T23:59:59.000Z',
  statusLiberacao: 'LIBERADA',
  questoes: [
    { numero: 1, tipo: 'objetiva', pergunta: 'Quantos pontos vale uma queda?', pontuacao: 2.5, respostaCorreta: 'A', opcaoA: '2 pts', opcaoB: '3 pts', tempoSegundos: 30 },
    { numero: 2, tipo: 'objetiva', pergunta: 'Quantos pontos vale a passagem de guarda?', pontuacao: 2.5, respostaCorreta: 'B', opcaoA: '2 pts', opcaoB: '3 pts', tempoSegundos: 30 },
    { numero: 3, tipo: 'objetiva', pergunta: 'Quantos pontos vale a montada?', pontuacao: 2.5, respostaCorreta: 'C', opcaoA: '2 pts', opcaoB: '3 pts', opcaoC: '4 pts', tempoSegundos: 30 },
    { numero: 4, tipo: 'objetiva', pergunta: 'Quantos pontos vale o joelho na barriga?', pontuacao: 2.5, respostaCorreta: 'A', opcaoA: '2 pts', opcaoB: '4 pts', tempoSegundos: 30 },
  ],
  respostas: {},
  notas: {},
  antifraudeFlags: {},
  refazerLiberadoFlags: {
    '1005': {
      liberadoEm: '02/12/2026 14:00:00',
      liberadoPor: 'Professor Marcos',
      vezesLiberadas: 1,
    },
  },
};

const attempts: ServerExamAttempt[] = [
  // Ana: 100% (10.0)
  {
    id: 'att-ana-1',
    examId: '500',
    participantType: 'aluno',
    participantId: '1001',
    alunoId: '1001',
    userId: 'uid-alu-101',
    attemptNumber: 1,
    formatoApresentacao: 'sequencial',
    currentQuestionIndex: 3,
    totalQuestions: 4,
    respostas: { 0: 'A', 1: 'B', 2: 'C', 3: 'A' },
    confirmedQuestions: { 0: true, 1: true, 2: true, 3: true },
    expiredQuestions: {},
    questionTimings: {
      0: { questionIndex: 0, questionNumber: 1, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 80000, deadlineAtMs: nowMs - 50000, finishedAtMs: nowMs - 70000, timeSpentSec: 10, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'A', isCorrect: true, pointsAwarded: 2.5 },
      1: { questionIndex: 1, questionNumber: 2, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 70000, deadlineAtMs: nowMs - 40000, finishedAtMs: nowMs - 58000, timeSpentSec: 12, status: 'respondida', chosenAnswer: 'B', correctAnswer: 'B', isCorrect: true, pointsAwarded: 2.5 },
      2: { questionIndex: 2, questionNumber: 3, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 58000, deadlineAtMs: nowMs - 28000, finishedAtMs: nowMs - 44000, timeSpentSec: 14, status: 'respondida', chosenAnswer: 'C', correctAnswer: 'C', isCorrect: true, pointsAwarded: 2.5 },
      3: { questionIndex: 3, questionNumber: 4, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 44000, deadlineAtMs: nowMs - 14000, finishedAtMs: nowMs - 36000, timeSpentSec: 8, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'A', isCorrect: true, pointsAwarded: 2.5 },
    },
    startedAtISO: '2026-12-02T14:00:00.000Z',
    finishedAtISO: '2026-12-02T14:00:44.000Z',
    totalTimeSpentSec: 44,
    status: 'concluida',
    score: 10,
    maxScore: 10,
    antifraudeTriggered: false,
  },
  // Bruno: mixed (1 right, 1 wrong, 1 expired, 1 right) -> 5.0
  {
    id: 'att-bruno-1',
    examId: '500',
    participantType: 'aluno',
    participantId: '1002',
    alunoId: '1002',
    attemptNumber: 1,
    formatoApresentacao: 'sequencial',
    currentQuestionIndex: 3,
    totalQuestions: 4,
    respostas: { 0: 'A', 1: 'A', 2: '', 3: 'A' },
    confirmedQuestions: { 0: true, 1: true, 3: true },
    expiredQuestions: { 2: true },
    questionTimings: {
      0: { questionIndex: 0, questionNumber: 1, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 90000, deadlineAtMs: nowMs - 60000, finishedAtMs: nowMs - 75000, timeSpentSec: 15, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'A', isCorrect: true, pointsAwarded: 2.5 },
      1: { questionIndex: 1, questionNumber: 2, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 75000, deadlineAtMs: nowMs - 45000, finishedAtMs: nowMs - 65000, timeSpentSec: 10, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'B', isCorrect: false, pointsAwarded: 0 },
      2: { questionIndex: 2, questionNumber: 3, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 65000, deadlineAtMs: nowMs - 35000, finishedAtMs: nowMs - 35000, timeSpentSec: 30, status: 'expirada', chosenAnswer: null, correctAnswer: 'C', isCorrect: false, pointsAwarded: 0 },
      3: { questionIndex: 3, questionNumber: 4, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 35000, deadlineAtMs: nowMs - 5000, finishedAtMs: nowMs - 20000, timeSpentSec: 15, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'A', isCorrect: true, pointsAwarded: 2.5 },
    },
    startedAtISO: '2026-12-02T15:00:00.000Z',
    finishedAtISO: '2026-12-02T15:01:10.000Z',
    totalTimeSpentSec: 70,
    status: 'concluida',
    score: 5,
    maxScore: 10,
    antifraudeTriggered: false,
  },
  // Carlos: Attempt #1 had antifraud (0), Attempt #2 is finalized all-wrong (0.0) -> single row showing Attempt #2!
  {
    id: 'att-carlos-1',
    examId: '500',
    participantType: 'aluno',
    participantId: '1003',
    alunoId: '1003',
    attemptNumber: 1,
    formatoApresentacao: 'sequencial',
    currentQuestionIndex: 1,
    totalQuestions: 4,
    respostas: { 0: 'A' },
    confirmedQuestions: { 0: true },
    expiredQuestions: {},
    questionTimings: {},
    startedAtISO: '2026-12-02T12:00:00.000Z',
    finishedAtISO: '2026-12-02T12:01:00.000Z',
    totalTimeSpentSec: 60,
    status: 'antifraude',
    score: 0,
    maxScore: 10,
    antifraudeTriggered: true,
    antifraudeDetail: 'Troca de aba na 1ª tentativa',
  },
  {
    id: 'att-carlos-2',
    examId: '500',
    participantType: 'aluno',
    participantId: '1003',
    alunoId: '1003',
    attemptNumber: 2,
    formatoApresentacao: 'sequencial',
    currentQuestionIndex: 3,
    totalQuestions: 4,
    respostas: { 0: 'B', 1: 'A', 2: 'A', 3: 'B' },
    confirmedQuestions: { 0: true, 1: true, 2: true, 3: true },
    expiredQuestions: {},
    questionTimings: {
      0: { questionIndex: 0, questionNumber: 1, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 50000, deadlineAtMs: nowMs - 20000, finishedAtMs: nowMs - 40000, timeSpentSec: 10, status: 'respondida', chosenAnswer: 'B', correctAnswer: 'A', isCorrect: false, pointsAwarded: 0 },
      1: { questionIndex: 1, questionNumber: 2, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 40000, deadlineAtMs: nowMs - 10000, finishedAtMs: nowMs - 30000, timeSpentSec: 10, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'B', isCorrect: false, pointsAwarded: 0 },
      2: { questionIndex: 2, questionNumber: 3, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 30000, deadlineAtMs: nowMs, finishedAtMs: nowMs - 20000, timeSpentSec: 10, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'C', isCorrect: false, pointsAwarded: 0 },
      3: { questionIndex: 3, questionNumber: 4, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 20000, deadlineAtMs: nowMs + 10000, finishedAtMs: nowMs - 10000, timeSpentSec: 10, status: 'respondida', chosenAnswer: 'B', correctAnswer: 'A', isCorrect: false, pointsAwarded: 0 },
    },
    startedAtISO: '2026-12-02T16:00:00.000Z',
    finishedAtISO: '2026-12-02T16:00:40.000Z',
    totalTimeSpentSec: 40,
    status: 'concluida',
    score: 0,
    maxScore: 10,
    antifraudeTriggered: false,
  },
  // Daniela: em_andamento (question 1 answered, question 2 currently active)
  {
    id: 'att-daniela-1',
    examId: '500',
    participantType: 'aluno',
    participantId: '1004',
    alunoId: '1004',
    attemptNumber: 1,
    formatoApresentacao: 'sequencial',
    currentQuestionIndex: 1,
    totalQuestions: 4,
    respostas: { 0: 'A' },
    confirmedQuestions: { 0: true },
    expiredQuestions: {},
    questionTimings: {
      0: { questionIndex: 0, questionNumber: 1, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 15000, deadlineAtMs: nowMs + 15000, finishedAtMs: nowMs - 5000, timeSpentSec: 10, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'A', isCorrect: true, pointsAwarded: 2.5 },
      1: { questionIndex: 1, questionNumber: 2, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 5000, deadlineAtMs: nowMs + 25000, finishedAtMs: null, timeSpentSec: 0, status: 'em_andamento' },
    },
    startedAtISO: '2026-12-02T17:59:45.000Z',
    finishedAtISO: null,
    totalTimeSpentSec: 10,
    status: 'em_andamento',
    score: null,
    maxScore: 10,
    antifraudeTriggered: false,
  },
  // Eduardo (1005): had Attempt #1 interrupted by antifraud at 13:00, retake liberated at 14:00, NOT yet started Attempt #2!
  {
    id: 'att-eduardo-1',
    examId: '500',
    participantType: 'aluno',
    participantId: '1005',
    alunoId: '1005',
    attemptNumber: 1,
    formatoApresentacao: 'sequencial',
    currentQuestionIndex: 0,
    totalQuestions: 4,
    respostas: {},
    confirmedQuestions: {},
    expiredQuestions: {},
    questionTimings: {},
    startedAtISO: '2026-12-02T13:00:00.000Z',
    finishedAtISO: '2026-12-02T13:00:20.000Z',
    totalTimeSpentSec: 20,
    status: 'antifraude',
    score: 0,
    maxScore: 10,
    antifraudeTriggered: true,
  },
  // Fernanda (1006): antifraude finalized on attempt #1 (NOT reset) -> counts as antifraude with 0
  {
    id: 'att-fernanda-1',
    examId: '500',
    participantType: 'aluno',
    participantId: '1006',
    alunoId: '1006',
    attemptNumber: 1,
    formatoApresentacao: 'sequencial',
    currentQuestionIndex: 1,
    totalQuestions: 4,
    respostas: { 0: 'A' },
    confirmedQuestions: { 0: true },
    expiredQuestions: {},
    questionTimings: {
      0: { questionIndex: 0, questionNumber: 1, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 40000, deadlineAtMs: nowMs - 10000, finishedAtMs: nowMs - 32000, timeSpentSec: 8, status: 'respondida', chosenAnswer: 'A', correctAnswer: 'A', isCorrect: true, pointsAwarded: 2.5 },
      1: { questionIndex: 1, questionNumber: 2, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: nowMs - 32000, deadlineAtMs: nowMs - 2000, finishedAtMs: nowMs - 25000, timeSpentSec: 7, status: 'antifraude', chosenAnswer: null, correctAnswer: 'B', isCorrect: false, pointsAwarded: 0 },
      2: { questionIndex: 2, questionNumber: 3, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: null, deadlineAtMs: null, finishedAtMs: nowMs - 25000, timeSpentSec: 0, status: 'antifraude', chosenAnswer: null, correctAnswer: 'C', isCorrect: false, pointsAwarded: 0 },
      3: { questionIndex: 3, questionNumber: 4, questionType: 'objetiva', pontuacaoMax: 2.5, timeLimitSeconds: 30, startedAtMs: null, deadlineAtMs: null, finishedAtMs: nowMs - 25000, timeSpentSec: 0, status: 'antifraude', chosenAnswer: null, correctAnswer: 'A', isCorrect: false, pointsAwarded: 0 },
    },
    startedAtISO: '2026-12-02T15:30:00.000Z',
    finishedAtISO: '2026-12-02T15:30:15.000Z',
    totalTimeSpentSec: 15,
    status: 'antifraude',
    score: 0,
    maxScore: 10,
    antifraudeTriggered: true,
    antifraudeDetail: 'Saiu da tela cheia durante a Q2',
  },
];

// 1. Admin global consolidation across all eligible approved students
const adminAuthRes = buildAuthorizedExamResultsReport({
  caller: { id: 1, uid: 'uid-admin', name: 'Mestre Yuri Cruz', tipo: 'admin', isStrictAdmin: true },
  exam: sequentialExam,
  students,
  users,
  turmas,
  turmaProfessoresRows,
  usuarioTurmasRows,
  attempts,
  nowMs,
});

check(adminAuthRes.ok === true, '1. Administrador Geral obtém relatório consolidado com sucesso');
if (adminAuthRes.ok) {
  const rep = adminAuthRes.report;
  // Student 1007 has aprovado: false -> MUST be excluded; 1001..1006 = 6 students
  check(rep.results.length === 6, `2. Exclui aluno não aprovado e consolida 6 alunos elegíveis (recebido ${rep.results.length})`);
  check(rep.results.filter((r) => r.studentId === '1003').length === 1, '3. Deduplica 2ª tentativa (Carlos aparece 1 única vez)');
  const carlos = rep.results.find((r) => r.studentId === '1003')!;
  check(carlos.attemptNumber === 2 && carlos.situacao === 'concluida' && carlos.erros === 4, '4. Carlos exibe 2ª tentativa (todos erros, nota 0) e não tentativa #1');

  const timestampFallbackAttempt = {
    ...attempts[0],
    finishedAtISO: undefined,
    questionTimings: {
      ...attempts[0].questionTimings,
      3: {
        ...attempts[0].questionTimings[3],
        finishedAtMs: nowMs - 36000,
      },
    },
  };
  const timestampFallbackReport = consolidateExamResults({
    exam: sequentialExam,
    students: students.filter((student) => student.id === '1001'),
    users,
    turmas,
    attempts: [timestampFallbackAttempt],
    nowMs,
  });
  check(
    timestampFallbackReport.results[0].dataRealizacaoISO === new Date(nowMs - 36000).toISOString(),
    '5A. Quando finishedAtISO está ausente, o relatório recupera a data/hora pelo término da última questão'
  );

  const bruno = rep.results.find((r) => r.studentId === '1002')!;
  check(
    bruno.acertos === 2 && bruno.erros === 1 && bruno.tempoEsgotadoCount === 1 && bruno.notaObtida === 5,
    '5. Bruno contabiliza 2 acertos, 1 erro, 1 tempo esgotado e nota 5.0'
  );
  const eduardo = rep.results.find((r) => r.studentId === '1005')!;
  check(
    eduardo.situacao === 'nao_realizou' && eduardo.retakeWaitingStart && eduardo.notaObtida === null,
    '6. Eduardo com 2ª tentativa liberada e não iniciada aparece como nao_realizou (nota Não atribuída)'
  );
  const daniela = rep.results.find((r) => r.studentId === '1004')!;
  check(daniela.situacao === 'em_andamento' && daniela.notaObtida === null, '7. Daniela em andamento não recebe nota zero prematura');
  const fernanda = rep.results.find((r) => r.studentId === '1006')!;
  check(
    fernanda.situacao === 'antifraude' && fernanda.antifraudeCount === 3 && fernanda.notaObtida === 0,
    '8. Fernanda interrompida por antifraude registra status antifraude e questões bloqueadas'
  );

  // Average check: finalized graded are Ana (10), Bruno (5), Carlos (0), Fernanda (0) => 15 / 4 = 3.75 (Eduardo nao_realizou & Daniela em_andamento MUST NOT enter!)
  check(
    rep.summary.mediaGeral === 3.75 && rep.summary.corrigidas === 4 && rep.summary.naoRealizadas === 1 && rep.summary.emAndamento === 1,
    `9. Média geral ignora nao_realizou/em_andamento e calcula sobre 4 corrigidas (3.75, obtido ${rep.summary.mediaGeral})`
  );
}

// 2. Teacher scoping: Professor Marcos (id 10) teaches t-juvenil (1001..1005), NOT Fernanda (t-kids, Prof Lucas)
const profMarcosRes = buildAuthorizedExamResultsReport({
  caller: { id: 10, uid: 'uid-prof-10', name: 'Professor Marcos', tipo: 'professor' },
  exam: sequentialExam,
  students,
  users,
  turmas,
  turmaProfessoresRows,
  usuarioTurmasRows,
  attempts,
  nowMs,
});
check(profMarcosRes.ok === true, '10. Professor Marcos acessa relatório com escopo restrito às suas turmas');
if (profMarcosRes.ok) {
  const ids = profMarcosRes.report.results.map((r) => r.studentId);
  check(!ids.includes('1006') && ids.includes('1005') && ids.length === 5, '11. Professor Marcos vê Eduardo (usuario_turmas) e não vê Fernanda (outra turma)');
}

// 3. Teacher unauthorized on single-student / other-class exam
const kidsOnlyExam = {
  ...sequentialExam,
  id: '501',
  publicoAlvoTipo: 'turma',
  turmaId: 't-kids',
  turmaNome: 'Infantil B',
  professorId: 20,
  enviadoPor: 'Professor Lucas',
};
const profMarcosKidsRes = buildAuthorizedExamResultsReport({
  caller: { id: 10, uid: 'uid-prof-10', name: 'Professor Marcos', tipo: 'professor' },
  exam: kidsOnlyExam,
  students,
  users,
  turmas,
  turmaProfessoresRows,
  usuarioTurmasRows,
  attempts,
  nowMs,
});
check(!profMarcosKidsRes.ok && profMarcosKidsRes.status === 403, '12. Professor sem vínculo na turma/prova recebe 403 FORBIDDEN');

// 4. Instrutor, Aluno, and Staff-only exam must be blocked (403)
const instrutorRes = buildAuthorizedExamResultsReport({
  caller: { id: 30, uid: 'uid-inst-30', name: 'Instrutor Pedro', tipo: 'instrutor' },
  exam: sequentialExam,
  students,
  users,
  turmas,
  turmaProfessoresRows,
  usuarioTurmasRows,
  attempts,
  nowMs,
});
const alunoRes = buildAuthorizedExamResultsReport({
  caller: { id: 101, uid: 'uid-alu-101', name: 'Ana Clara', tipo: 'aluno' },
  exam: sequentialExam,
  students,
  users,
  turmas,
  turmaProfessoresRows,
  usuarioTurmasRows,
  attempts,
  nowMs,
});
const staffExamRes = buildAuthorizedExamResultsReport({
  caller: { id: 1, uid: 'uid-admin', name: 'Mestre Yuri Cruz', tipo: 'admin', isStrictAdmin: true },
  exam: { ...sequentialExam, publicoAlvoTipo: 'todos_professores', alunoId: 'professores_todos' },
  students,
  users,
  turmas,
  turmaProfessoresRows,
  usuarioTurmasRows,
  attempts,
  nowMs,
});
check(!instrutorRes.ok && instrutorRes.status === 403, '13. Instrutor bloqueado com 403');
check(!alunoRes.ok && alunoRes.status === 403, '14. Aluno bloqueado com 403');
check(!staffExamRes.ok && staffExamRes.status === 403, '15. Prova exclusiva da equipe bloqueada nesta central com 403');

// 5. Legacy / Traditional exam + Discursive pending correction excluded from average
const discursiveLegacyExam = {
  id: '600',
  tituloProva: 'Filosofia & História do Jiu-Jitsu',
  tipo: 'discursiva',
  formatoApresentacao: 'lista',
  publicoAlvoTipo: 'turma',
  turmaId: 't-juvenil',
  turmaNome: 'Juvenil / Competição',
  enviadoPor: 'Professor Marcos',
  professorId: 10,
  pontuacaoTotal: 10,
  data: '15/11/2026',
  statusLiberacao: 'LIBERADA',
  questoes: [
    { numero: 1, tipo: 'discursiva', pergunta: 'Explique a diferença entre defesa pessoal e esportivo.', pontuacao: 10, respostaCorreta: 'Critério docente' },
  ],
  respostas: {
    '1001': { 0: 'Resposta completa da Ana.' },
    '1002': { 0: 'Resposta do Bruno ainda não corrigida.' },
  },
  notas: {
    '1001': 9.5,
  },
  antifraudeFlags: {},
};

const legacyReport = consolidateExamResults({
  exam: discursiveLegacyExam,
  students,
  users,
  turmas,
  attempts: [],
  nowMs,
});
const legacyAna = legacyReport.results.find((r) => r.studentId === '1001')!;
const legacyBruno = legacyReport.results.find((r) => r.studentId === '1002')!;
const legacyCarlos = legacyReport.results.find((r) => r.studentId === '1003')!;

const blankObjectiveExam = {
  ...sequentialExam,
  id: '650',
  formatoApresentacao: 'lista',
  respostas: {
    '1001': { 0: '', 1: '', 2: '', 3: '' },
  },
  notas: {},
  antifraudeFlags: {},
};
const blankObjectiveReport = consolidateExamResults({
  exam: blankObjectiveExam,
  students,
  users,
  turmas,
  attempts: [],
  nowMs,
});
const blankObjectiveStudent = blankObjectiveReport.results.find((r) => r.studentId === '1001')!;
check(
  blankObjectiveStudent.situacao === 'sem_respostas' && blankObjectiveStudent.notaObtida === 0,
  '18A. Prova enviada sem nenhuma alternativa marcada fica como sem_respostas, não como concluída'
);
check(
  blankObjectiveReport.summary.concluidas === 0 && blankObjectiveReport.summary.naoRealizadas >= 1,
  '18B. Envio totalmente em branco não entra em concluídas e aparece no agrupamento de não realizadas/sem respostas'
);


check(
  legacyAna.situacao === 'concluida' && legacyAna.notaObtida === 9.5 && !legacyAna.hasTimingData,
  '16. Prova tradicional legada preserva nota sem fabricar dados de cronômetro'
);
check(
  legacyBruno.situacao === 'aguardando_correcao' && legacyBruno.notaObtida === null,
  '17. Prova discursiva enviada sem nota fica como aguardando_correcao'
);
check(
  legacyCarlos.situacao === 'nao_realizou' && legacyReport.summary.mediaGeral === 9.5,
  '18. Média geral da prova discursiva ignora aguardando_correcao e nao_realizou (9.5)'
);

const legacyDiscursivePrint = buildExamResultsPrintHtml({
  report: legacyReport,
  filteredResults: legacyReport.results,
  filters: DEFAULT_EXAM_RESULTS_FILTER,
  nowMs,
});
check(
  legacyDiscursivePrint.includes('discursive-question') &&
    legacyDiscursivePrint.includes('Enunciado:') &&
    legacyDiscursivePrint.includes('Resposta do aluno:'),
  '18C. Relatório de questões discursivas mantém enunciado e resposta textual completa'
);


// 6. Specific student exam
const specificExam = {
  ...sequentialExam,
  id: '700',
  publicoAlvoTipo: 'aluno_especifico',
  alunoId: '1001',
};
const specificReport = consolidateExamResults({
  exam: specificExam,
  students,
  users,
  turmas,
  attempts: [],
  nowMs,
});
check(
  specificReport.results.length === 1 && specificReport.results[0].studentId === '1001',
  '19. Prova enviada para aluno_especifico consolida apenas o aluno selecionado por ID'
);

// 7. Filters & Sorting + Screen-to-PDF parity + Large dataset multi-page PDF + Print XSS check
if (adminAuthRes.ok) {
  const rep = adminAuthRes.report;
  const filteredOnlyJuvenil = filterAndSortConsolidatedResults(rep.results, {
    ...DEFAULT_EXAM_RESULTS_FILTER,
    turmaId: 't-juvenil',
    sortBy: 'nota_desc',
  });
  const filteredSummary = computeExamSummaryStats(filteredOnlyJuvenil);
  check(
    filteredOnlyJuvenil[0].studentId === '1001' && filteredSummary.totalVinculados === 5 && filteredSummary.mediaGeral === 5,
    `20. Filtro por turma + ordenação maior nota recalcula média consistente (5.0, obtido ${filteredSummary.mediaGeral})`
  );

  // Small PDF
  const smallPdf = createExamResultsPdfDocument({
    report: rep,
    filteredResults: filteredOnlyJuvenil,
    filters: { ...DEFAULT_EXAM_RESULTS_FILTER, turmaId: 't-juvenil', sortBy: 'nota_desc' },
    nowMs,
  });
  const pdfHeader = Buffer.from(smallPdf.arrayBuffer).subarray(0, 5).toString('ascii');
  check(
    pdfHeader === '%PDF-' && smallPdf.pageCount >= 2 && smallPdf.filename.startsWith('Relatorio_Resultados_Regras_CBJJ'),
    `21. PDF oficial inicia o detalhamento em página separada do resumo e mantém nome organizado (${smallPdf.pageCount} páginas)`
  );

  // Large volume PDF (45 students x 10 questions)
  const manyStudents = Array.from({ length: 45 }, (_, idx) => ({
    id: String(2000 + idx),
    userId: `uid-many-${idx}`,
    nome: `Competidor Teste ${String(idx + 1).padStart(2, '0')} da Silva`,
    faixa: idx % 2 === 0 ? 'Azul' : 'Roxa',
    grau: '1º Grau',
    turmaIds: ['t-juvenil'],
    ativo: true,
  }));
  const tenQuestions = Array.from({ length: 10 }, (_, qIdx) => ({
    numero: qIdx + 1,
    tipo: 'objetiva',
    pergunta: `Questão teórica número ${qIdx + 1} sobre regras oficiais de pontuação e punições na CBJJ.`,
    pontuacao: 1,
    respostaCorreta: 'A',
    opcaoA: 'Alternativa correta A',
    opcaoB: 'Alternativa incorreta B',
    tempoSegundos: 30,
  }));
  const largeExam = {
    ...sequentialExam,
    id: '800',
    tituloProva: 'Simulado Completo <script>alert(1)</script>',
    questoes: tenQuestions,
    respostas: Object.fromEntries(
      manyStudents.slice(0, 35).map((s) => [s.id, { 0: 'A', 1: 'B', 2: 'A', 3: 'A', 4: 'C' }])
    ),
    notas: Object.fromEntries(manyStudents.slice(0, 35).map((s, i) => [s.id, (i % 10) + 1])),
  };
  const largeReport = consolidateExamResults({
    exam: largeExam,
    students: manyStudents,
    users: [],
    turmas,
    attempts: [],
    nowMs,
  });
  const largePdf = createExamResultsPdfDocument({
    report: largeReport,
    filteredResults: largeReport.results,
    filters: DEFAULT_EXAM_RESULTS_FILTER,
    nowMs,
  });
  check(
    largePdf.pageCount >= 4 && largePdf.arrayBuffer.byteLength > 10000,
    `22. PDF com grande volume (45 alunos x 10 questões) pagina automaticamente sem cortes (${largePdf.pageCount} páginas)`
  );

  const printHtml = buildExamResultsPrintHtml({
    report: largeReport,
    filteredResults: largeReport.results,
    filters: DEFAULT_EXAM_RESULTS_FILTER,
    nowMs,
  });
  check(
    !printHtml.includes('<script>alert(1)</script>') &&
      printHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;') &&
      printHtml.includes('Competidor Teste 45 da Silva') &&
      printHtml.includes('<section class="detail-section">') &&
      printHtml.includes('page-break-before: always') &&
      !printHtml.includes('chip-metric'),
    `23. Impressão separa o detalhamento em nova página, usa marcadores compactos e escapa conteúdo contra XSS`
  );
  check(
    buildExamResultsPdfFilename('Prova Avançada — CBJJ!', nowMs).startsWith('Relatorio_Resultados_Prova_Avancada_CBJJ_'),
    '24. Sanitização do nome do arquivo PDF remove acentos e caracteres inválidos'
  );
}

console.log('\n================================================================================');
console.log(`RESULTADO FINAL: ${passed} passaram, ${failed} falharam`);
console.log('================================================================================\n');

if (failed > 0) {
  process.exit(1);
}