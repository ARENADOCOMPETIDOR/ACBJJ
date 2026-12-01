import assert from 'node:assert';
import {
  parseOfficialUtc3DateTimeToIso,
  normalizeExamLifecycle,
  prepareExamForSave,
  sanitizeExamForCaller,
  sanitizeExamsForCaller,
  syncAndNormalizeExamRows,
  type ExamCallerContext,
} from '../api/_lib/exam-schedule-service.js';
import {
  CHECK_SCHEMA_EXISTS_SQL,
  checkSchemaExists,
} from '../api/_lib/db.js';
import {
  PROVAS_ENVIADAS_REQUIRED_COLUMNS,
  ensureProvasEnviadasSchema,
} from '../api/_lib/ensure-schema.js';
import {
  parseOfficialDateTimeToIso,
  formatOfficialDateTime,
  getExamReleaseStatus,
  getExamDeadlineMs,
  isExamExpired,
  getExamDateRange,
  isExamAssignedToStudent,
  formatCountdownBreakdown,
  applyExpiredExamZeroGrades,
} from '../src/utils/examUtils.js';
import { calculateTeoriaConceitosGrade } from '../src/components/avaliacoes/evaluationUtils.js';
import type { SentExam, Student, ClassUnit } from '../src/types.js';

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

console.log('\n======================================================================');
console.log('--- SUÍTE DE TESTES: AGENDAMENTO DE PROVAS TEÓRICAS COM CONTAGEM REGRESSIVA ---');
console.log('======================================================================\n');

const NOW_FIXED = Date.parse('2026-12-01T15:00:00.000Z'); // 2026-12-01 12:00:00 UTC-3
const DAY_MS = 24 * 60 * 60 * 1000;

const sampleQuestions = [
  {
    numero: 1,
    tipo: 'objetiva' as const,
    pergunta: 'Qual pontuação de uma queda válida?',
    opcaoA: '2 pontos',
    opcaoB: '3 pontos',
    opcaoC: '4 pontos',
    opcaoD: '1 vantagem',
    opcaoE: 'Nenhuma',
    respostaCorreta: 'A',
    pontuacao: 5,
  },
  {
    numero: 2,
    tipo: 'objetiva' as const,
    pergunta: 'Qual pontuação da montada?',
    opcaoA: '2 pontos',
    opcaoB: '3 pontos',
    opcaoC: '4 pontos',
    opcaoD: '1 ponto',
    opcaoE: '5 pontos',
    respostaCorreta: 'C',
    pontuacao: 5,
  },
];

// 1. Immediate release (no schedule)
{
  const saved = prepareExamForSave(
    {
      id: 10001,
      alunoId: 'todos',
      tituloProva: 'Prova Imediata Padrão',
      tipo: 'objetiva',
      prazoDias: 7,
      questoes: sampleQuestions,
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED
  );

  check(saved.ok === true, '1.1 Prova sem agendamento é salva com sucesso');
  if (saved.ok) {
    check(saved.exam.statusLiberacao === 'LIBERADA', '1.2 Status imediato é LIBERADA');
    check(saved.exam.agendamentoAtivo === false, '1.3 agendamentoAtivo é false quando não agendada');
    check(saved.exam.dataLiberacaoProgramadaISO === null, '1.4 dataLiberacaoProgramadaISO é null');
    check(
      saved.exam.dataLiberacaoEfetivaISO === new Date(NOW_FIXED).toISOString(),
      '1.5 dataLiberacaoEfetivaISO reflete o envio imediato'
    );
    check(
      Date.parse(saved.exam.dataLimiteISO) === NOW_FIXED + 7 * DAY_MS,
      '1.6 Prazo de entrega conta 7 dias a partir da liberação imediata'
    );
  }
}

// 2. Scheduled release + UTC-3 timezone + deadline counted strictly from release time
{
  const isoUtc3 = parseOfficialUtc3DateTimeToIso('2026-12-15', '19:00');
  const feIsoUtc3 = parseOfficialDateTimeToIso('2026-12-15', '19:00');
  check(isoUtc3 === '2026-12-15T22:00:00.000Z', '2.1 Conversão UTC-3 backend 15/12/2026 19:00 -> 22:00Z');
  check(feIsoUtc3 === isoUtc3, '2.2 Conversão UTC-3 frontend idêntica ao backend');

  const saved = prepareExamForSave(
    {
      id: 10002,
      alunoId: 'todos',
      tituloProva: 'Simulado IBJJF Noturno',
      tipo: 'objetiva',
      prazoDias: 7,
      dataAgendamento: '2026-12-15',
      horaAgendamento: '19:00',
      questoes: sampleQuestions,
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED
  );

  check(saved.ok === true, '2.3 Prova agendada no futuro é aceita e preparada');
  if (saved.ok) {
    const releaseMs = Date.parse('2026-12-15T22:00:00.000Z');
    const expectedLimitMs = releaseMs + 7 * DAY_MS; // 2026-12-22 19:00 UTC-3
    const formattedLimit = formatOfficialDateTime(expectedLimitMs);

    check(saved.exam.statusLiberacao === 'PROGRAMADA', '2.4 Status inicial é PROGRAMADA');
    check(saved.exam.agendamentoAtivo === true, '2.5 agendamentoAtivo é true');
    check(saved.exam.dataLiberacaoEfetivaISO === null, '2.6 dataLiberacaoEfetivaISO permanece null antes da liberação');
    check(
      Date.parse(saved.exam.dataLimiteISO) === expectedLimitMs,
      '2.7 Prazo de resposta conta exatamente 7 dias a partir da data/hora de liberação (22/12/2026 19:00)'
    );
    check(formattedLimit?.formatted === '22/12/2026 às 19:00', '2.8 Formatação oficial do prazo confere com 22/12/2026 às 19:00');
    check(
      getExamDeadlineMs(saved.exam as SentExam) === expectedLimitMs,
      '2.9 getExamDeadlineMs frontend usa a liberação agendada como base'
    );
    check(
      isExamExpired(saved.exam as SentExam, NOW_FIXED + 10 * DAY_MS) === false,
      '2.10 Prova PROGRAMADA nunca é considerada expirada antes da liberação'
    );
  }
}

// 3. Past date, incomplete fields & invalid calendar date rejection
{
  const pastRes = prepareExamForSave(
    {
      id: 10003,
      tituloProva: 'Prova Passado',
      prazoDias: 5,
      dataAgendamento: '2026-11-30',
      horaAgendamento: '10:00',
      questoes: sampleQuestions,
    },
    null,
    { name: 'Prof. Teste' },
    NOW_FIXED
  );
  check(pastRes.ok === false && pastRes.code === 'SCHEDULE_IN_PAST', '3.1 Rejeita data/horário de liberação no passado');

  const partialRes = prepareExamForSave(
    {
      id: 10004,
      tituloProva: 'Prova Incompleta',
      prazoDias: 5,
      dataAgendamento: '2026-12-20',
      questoes: sampleQuestions,
    },
    null,
    { name: 'Prof. Teste' },
    NOW_FIXED
  );
  check(partialRes.ok === false && partialRes.code === 'INCOMPLETE_SCHEDULE', '3.2 Rejeita agendamento com data sem horário');

  const rolloverIso = parseOfficialUtc3DateTimeToIso('2026-02-31', '14:00');
  check(rolloverIso === null, '3.3 Rejeita data inexistente no calendário (31/02)');
}

// 4. Pre-release security isolation (questions stripped for student/anon/instructor, kept for prof/admin)
{
  const scheduled = prepareExamForSave(
    {
      id: 10005,
      alunoId: 'todos',
      tituloProva: 'Prova Sigilosa',
      tipo: 'objetiva',
      prazoDias: 3,
      dataAgendamento: '2026-12-10',
      horaAgendamento: '20:00',
      questoes: sampleQuestions,
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED
  );
  assert(scheduled.ok);

  const studentCaller: ExamCallerContext = {
    authenticated: true,
    isProfessorOrAdmin: false,
    isInstrutor: false,
    isStudent: true,
    alunoId: '101',
    tipo: 'aluno',
  };
  const instructorCaller: ExamCallerContext = {
    authenticated: true,
    isProfessorOrAdmin: false,
    isInstrutor: true,
    isStudent: false,
    userId: 'inst-1',
    tipo: 'instrutor',
  };
  const profCaller: ExamCallerContext = {
    authenticated: true,
    isProfessorOrAdmin: true,
    isInstrutor: false,
    isStudent: false,
    userId: 'prof-1',
    tipo: 'professor',
  };

  const forStudent = sanitizeExamForCaller(scheduled.exam, studentCaller, NOW_FIXED);
  const forInstructor = sanitizeExamForCaller(scheduled.exam, instructorCaller, NOW_FIXED);
  const forProf = sanitizeExamForCaller(scheduled.exam, profCaller, NOW_FIXED);

  check(
    Array.isArray(forStudent.questoes) && forStudent.questoes.length === 0 && forStudent.questoesCount === 2,
    '4.1 Aluno NÃO recebe questões/gabarito antes da liberação, mas recebe questoesCount=2'
  );
  check(
    Array.isArray(forInstructor.questoes) && forInstructor.questoes.length === 0,
    '4.2 Instrutor NÃO recebe questões/gabarito de prova PROGRAMADA'
  );
  check(
    Array.isArray(forProf.questoes) && forProf.questoes.length === 2,
    '4.3 Professor/Admin continua visualizando questões e gabarito da prova PROGRAMADA'
  );
}

// 5. Automatic lifecycle transition (PROGRAMADA -> LIBERADA -> ENCERRADA)
{
  const releaseIso = '2026-12-10T23:00:00.000Z';
  const releaseMs = Date.parse(releaseIso);
  const rawExam = {
    id: 10006,
    alunoId: 'todos',
    tituloProva: 'Prova Auto-Liberação',
    tipo: 'objetiva',
    prazoDias: 2,
    dataLiberacaoProgramadaISO: releaseIso,
    dataLiberacaoEfetivaISO: null,
    statusLiberacao: 'PROGRAMADA',
    agendamentoAtivo: true,
    dataLimiteISO: new Date(releaseMs + 2 * DAY_MS).toISOString(),
    questoes: sampleQuestions,
    pontuacaoTotal: 10,
  };

  const before = normalizeExamLifecycle(rawExam, null, releaseMs - 1000);
  check(before.statusLiberacao === 'PROGRAMADA' && before.needsDbSync === false, '5.1 Antes do horário mantém PROGRAMADA');

  const atRelease = normalizeExamLifecycle(rawExam, null, releaseMs + 500);
  check(atRelease.statusLiberacao === 'LIBERADA', '5.2 Ao atingir o horário transiciona automaticamente para LIBERADA');
  check(atRelease.dataLiberacaoEfetivaISO === releaseIso, '5.3 Preenche dataLiberacaoEfetivaISO automaticamente');
  check(atRelease.exam.agendamentoAtivo === false, '5.4 Desativa agendamentoAtivo ao liberar');
  check(atRelease.needsDbSync === true, '5.5 Sinaliza needsDbSync=true para persistir transição no banco');

  const studentAfterRelease = sanitizeExamsForCaller(
    [atRelease.exam],
    {
      authenticated: true,
      isProfessorOrAdmin: false,
      isInstrutor: false,
      isStudent: true,
    },
    releaseMs + 500
  )[0];
  check(
    Array.isArray(studentAfterRelease.questoes) && studentAfterRelease.questoes.length === 2,
    '5.6 Após liberação, sanitizeExamsForCaller entrega as questões ao aluno'
  );

  const afterDeadline = normalizeExamLifecycle(atRelease.exam, null, releaseMs + 2 * DAY_MS + 1000);
  check(afterDeadline.statusLiberacao === 'ENCERRADA', '5.7 Após término do prazo transiciona para ENCERRADA');
}

// 6. Target audience isolation (todos, turma, aluno específico)
{
  const turmas: ClassUnit[] = [
    { id: 't1', nome: 'Adulto Noite', horario: '19:30', dias: 'Seg/Qua', professor: 'Prof. Yuri' },
    { id: 't2', nome: 'Infantil Manhã', horario: '09:00', dias: 'Ter/Qui', professor: 'Prof. Yuri' },
  ];
  const studentA = { id: 101, nome: 'Aluno A', turmaIds: ['t1'], turmas: ['Adulto Noite'] } as unknown as Student;
  const studentB = { id: 202, nome: 'Aluno B', turmaIds: ['t2'], turmas: ['Infantil Manhã'] } as unknown as Student;

  const examTodos = { id: 1, alunoId: 'todos' } as SentExam;
  const examTurma = { id: 2, alunoId: 'turma:t1', turmaId: 't1', turmaNome: 'Adulto Noite' } as SentExam;
  const examIndividual = { id: 3, alunoId: 202 } as SentExam;

  check(isExamAssignedToStudent(examTodos, studentA, turmas) && isExamAssignedToStudent(examTodos, studentB, turmas), '6.1 Prova "todos" aparece para ambos os alunos');
  check(isExamAssignedToStudent(examTurma, studentA, turmas) && !isExamAssignedToStudent(examTurma, studentB, turmas), '6.2 Prova por turma aparece apenas para alunos daquela turma');
  check(!isExamAssignedToStudent(examIndividual, studentA, turmas) && isExamAssignedToStudent(examIndividual, studentB, turmas), '6.3 Prova individual aparece apenas para o atleta selecionado');
}

// 7. Countdown formatting
{
  const delta = 2 * DAY_MS + 5 * 3600 * 1000 + 9 * 60 * 1000 + 7 * 1000;
  const parts = formatCountdownBreakdown(delta);
  check(
    parts.formattedLong === '02 dias : 05 horas : 09 minutos : 07 segundos',
    '7.1 Contagem regressiva formata exatamente DD dias : HH horas : MM minutos : SS segundos'
  );
  check(formatCountdownBreakdown(-5000).formattedLong === '00 dias : 00 horas : 00 minutos : 00 segundos', '7.2 Contagem negativa trava em zeros');
}

// 8. Auto-zero grading ignores PROGRAMADA exams
{
  const futureReleaseIso = new Date(NOW_FIXED + 14 * DAY_MS).toISOString();
  const scheduledExam: SentExam = {
    id: 10008,
    alunoId: 101,
    tituloProva: 'Prova Futura',
    tipo: 'objetiva',
    data: '01/12/2026',
    dataEnvioISO: new Date(NOW_FIXED - 10 * DAY_MS).toISOString(),
    dataLiberacaoProgramadaISO: futureReleaseIso,
    statusLiberacao: 'PROGRAMADA',
    prazoDias: 5,
    questoes: sampleQuestions,
    pontuacaoTotal: 10,
    respostas: {},
    notas: {},
  };
  let savedZeroCalls = 0;
  const res = applyExpiredExamZeroGrades(
    [scheduledExam],
    [{ id: 101, nome: 'Aluno A' } as Student],
    () => {
      savedZeroCalls++;
    },
    [],
    NOW_FIXED
  );
  check(res.changesMade === false && savedZeroCalls === 0, '8.1 applyExpiredExamZeroGrades NÃO aplica nota 0 em prova PROGRAMADA');
}

// 9. Editing & canceling a scheduled exam vs blocking reschedule when answered
{
  const initial = prepareExamForSave(
    {
      id: 10009,
      alunoId: 'todos',
      tituloProva: 'Prova Editável',
      tipo: 'objetiva',
      prazoDias: 7,
      dataAgendamento: '2026-12-20',
      horaAgendamento: '18:00',
      questoes: sampleQuestions,
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED
  );
  assert(initial.ok);

  const rescheduled = prepareExamForSave(
    {
      ...initial.exam,
      dataAgendamento: '2026-12-21',
      horaAgendamento: '20:00',
    },
    initial.exam,
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED + 60_000
  );
  check(
    rescheduled.ok && rescheduled.exam.dataLiberacaoProgramadaISO === '2026-12-21T23:00:00.000Z',
    '9.1 Edição de prova PROGRAMADA atualiza data/hora de liberação'
  );

  const cleared = prepareExamForSave(
    {
      ...initial.exam,
      dataAgendamento: '',
      horaAgendamento: '',
      dataLiberacaoProgramadaISO: null,
      agendamentoAtivo: false,
    },
    initial.exam,
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED + 3600_000
  );
  check(
    cleared.ok &&
      cleared.exam.statusLiberacao === 'LIBERADA' &&
      cleared.exam.dataLiberacaoProgramadaISO === null &&
      cleared.exam.dataLiberacaoEfetivaISO === new Date(NOW_FIXED + 3600_000).toISOString(),
    '9.2 Remoção de agendamento converte prova PROGRAMADA em liberação imediata a partir do momento atual'
  );

  const answeredBlock = prepareExamForSave(
    {
      ...initial.exam,
      dataAgendamento: '2026-12-25',
      horaAgendamento: '18:00',
    },
    { ...initial.exam, respostas: { 101: { 0: 'A' } } },
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED + 60_000
  );
  check(
    answeredBlock.ok === false && answeredBlock.code === 'EXAM_ALREADY_IN_PROGRESS',
    '9.3 Bloqueia reagendamento se já houver respostas de alunos'
  );
}

// 10. Evaluation calculation skips PROGRAMADA and keeps legacy exam compatibility
{
  const legacyExam: SentExam = {
    id: 9001,
    alunoId: 'todos',
    tituloProva: 'Prova Legado Sem Colunas Novas',
    tipo: 'objetiva',
    data: '10/08/2026',
    prazoDias: 7,
    questoes: sampleQuestions,
    pontuacaoTotal: 10,
    respostas: { 101: { 0: 'A', 1: 'C' } },
    notas: { 101: 10 },
  };
  const futureExam: SentExam = {
    id: 9002,
    alunoId: 'todos',
    tituloProva: 'Prova Programada Futura',
    tipo: 'objetiva',
    data: '20/12/2026',
    dataLiberacaoProgramadaISO: '2099-12-20T22:00:00.000Z',
    statusLiberacao: 'PROGRAMADA',
    prazoDias: 7,
    questoes: sampleQuestions,
    pontuacaoTotal: 10,
    respostas: {},
    notas: {},
  };

  check(getExamReleaseStatus(legacyExam) !== 'PROGRAMADA', '10.1 Prova legada não é tratada como PROGRAMADA');
  const legacyRange = getExamDateRange(legacyExam);
  check(legacyRange.startIso === '2026-08-10' && legacyRange.endIso === '2026-08-17', '10.2 getExamDateRange preserva cálculo legado');

  const gradeResult = calculateTeoriaConceitosGrade(101, [legacyExam, futureExam], {
    id: 'ciclo-2026-2',
    dataInicio: '2026-08-01',
    dataFim: '2026-12-31',
  });
  check(
    gradeResult.totalProvasCiclo === 1 && gradeResult.notaMedia === 10 && gradeResult.estadoGeral === 'concluida',
    '10.3 calculateTeoriaConceitosGrade ignora provas PROGRAMADA e preserva média das provas já liberadas'
  );
}

// 11. Schema bootstrap detection & self-heal for existing Neon databases + round-trip DB persistence
async function runAsyncRegressionChecks() {
  for (const col of PROVAS_ENVIADAS_REQUIRED_COLUMNS) {
    check(
      CHECK_SCHEMA_EXISTS_SQL.includes(col),
      `11.1 CHECK_SCHEMA_EXISTS_SQL verifica a coluna "${col}" em provas_enviadas`
    );
  }

  // Simulate legacy Neon DB that has old tables/columns, but is MISSING provas_enviadas scheduling columns
  const legacyPoolMissingCols: any = {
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
          has_provas_data_liberacao_programada: false,
          has_provas_data_liberacao_efetiva: false,
          has_provas_status_liberacao: false,
          has_provas_prazo_dias: false,
          has_provas_data_encerramento: false,
        },
      ],
    }),
  };
  const legacySchemaOk = await checkSchemaExists(legacyPoolMissingCols);
  check(
    legacySchemaOk === false,
    '11.2 checkSchemaExists retorna false quando colunas de agendamento de provas_enviadas ainda não existem no Neon'
  );

  // Simulate self-heal execution via ensureProvasEnviadasSchema
  const executedSql: string[] = [];
  const selfHealPool: any = {
    query: async (sql: string) => {
      executedSql.push(sql);
      if (sql.includes('information_schema.columns')) {
        return { rows: [{ column_name: 'status_liberacao' }] }; // missing the other 4 columns
      }
      return { rows: [] };
    },
  };
  await ensureProvasEnviadasSchema(selfHealPool, true);
  check(
    executedSql.some((s) => s.includes('CREATE TABLE IF NOT EXISTS provas_enviadas')) &&
      PROVAS_ENVIADAS_REQUIRED_COLUMNS.every((col) =>
        executedSql.some((s) => s.includes(`ADD COLUMN IF NOT EXISTS ${col}`))
      ),
    '11.3 ensureProvasEnviadasSchema executa CREATE TABLE + ADD COLUMN IF NOT EXISTS para todas as 5 colunas'
  );

  // Round-trip persistence simulation: short numeric ID, turma switchback, and DB row reload
  const withTurma = prepareExamForSave(
    {
      id: 42,
      alunoId: 'turma:t1',
      turmaId: 't1',
      turmaNome: 'Adulto Noite',
      tituloProva: 'Prova Curta ID 42',
      tipo: 'objetiva',
      prazoDias: 5,
      questoes: sampleQuestions,
      pontuacaoTotal: 10,
    },
    null,
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED
  );
  assert(withTurma.ok);
  const switchedToTodos = prepareExamForSave(
    {
      id: 42,
      alunoId: 'todos',
      tituloProva: 'Prova Curta ID 42 Atualizada',
      tipo: 'objetiva',
      prazoDias: 5,
      questoes: sampleQuestions,
      pontuacaoTotal: 10,
    },
    withTurma.exam,
    { name: 'Prof. Yuri Cruz', uid: 'prof-1' },
    NOW_FIXED + 1000
  );
  assert(switchedToTodos.ok);
  check(
    switchedToTodos.exam.id === 42 && !switchedToTodos.exam.turmaId && !switchedToTodos.exam.turmaNome,
    '11.4 Preserva ID curto (42) na edição e limpa turmaId/turmaNome ao voltar para "todos"'
  );

  // Simulate DB row reload (with Date instances in dedicated columns + rawProva JSONB)
  const simulatedDbRow = {
    id: '42',
    alunoId: 'todos',
    userNome: switchedToTodos.exam.enviadoPor,
    modulo: switchedToTodos.exam.tituloProva,
    nota: JSON.stringify(switchedToTodos.exam.notas),
    status: switchedToTodos.exam.tipo,
    dataLiberacaoProgramada: switchedToTodos.dbFields.dataLiberacaoProgramada,
    dataLiberacaoEfetiva: switchedToTodos.dbFields.dataLiberacaoEfetiva,
    statusLiberacao: switchedToTodos.dbFields.statusLiberacao,
    prazoDias: switchedToTodos.dbFields.prazoDias,
    dataEncerramento: switchedToTodos.dbFields.dataEncerramento,
    rawProva: switchedToTodos.exam,
  };
  const reloaded = await syncAndNormalizeExamRows([simulatedDbRow], NOW_FIXED + 2000, false);
  check(
    reloaded.length === 1 &&
      reloaded[0].tituloProva === 'Prova Curta ID 42 Atualizada' &&
      Array.isArray(reloaded[0].questoes) &&
      reloaded[0].questoes.length === 2 &&
      reloaded[0].statusLiberacao === 'LIBERADA',
    '11.5 Reload completo a partir de linha simulada do PostgreSQL preserva questões, título e status'
  );
}

runAsyncRegressionChecks()
  .then(() => {
    console.log('\n======================================================================');
    console.log(`RESULTADO FINAL: ${passed} passaram | ${failed} falharam`);
    console.log('======================================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  })
  .catch((err) => {
    console.error('Erro inesperado na suíte assíncrona:', err);
    process.exit(1);
  });
