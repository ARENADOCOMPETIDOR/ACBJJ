export type ConsolidatedAttemptSituation =
  | 'concluida'
  | 'em_andamento'
  | 'sem_respostas'
  | 'nao_realizou'
  | 'expirada'
  | 'antifraude'
  | 'aguardando_correcao';

export type ConsolidatedQuestionStatus =
  | 'correta'
  | 'incorreta'
  | 'tempo_esgotado'
  | 'nao_respondida'
  | 'antifraude'
  | 'aguardando_correcao';

export type ExamResultsSortField =
  | 'nome_asc'
  | 'nome_desc'
  | 'nota_desc'
  | 'nota_asc'
  | 'acertos_desc';

export type ExamResultsPerformanceFilter =
  | 'todos'
  | 'aprovado_70'
  | 'abaixo_70'
  | 'gabaritou';

export interface ExamResultsFilterState {
  search: string;
  turmaId: string;
  situacao: 'todos' | ConsolidatedAttemptSituation;
  desempenho: ExamResultsPerformanceFilter;
  sortBy: ExamResultsSortField;
}

export const DEFAULT_EXAM_RESULTS_FILTER: ExamResultsFilterState = {
  search: '',
  turmaId: 'todas',
  situacao: 'todos',
  desempenho: 'todos',
  sortBy: 'nome_asc',
};

export interface ConsolidatedQuestionDefinition {
  index: number;
  numero: number;
  tipo: 'objetiva' | 'discursiva';
  pergunta: string;
  pontuacaoMax: number;
  respostaCorreta: string;
  opcoes: Record<string, string>;
  tempoSegundos: number | null;
}

export interface ConsolidatedQuestionResult {
  questionIndex: number;
  questionNumber: number;
  questionType: 'objetiva' | 'discursiva';
  pergunta: string;
  pontuacaoMax: number;
  chosenAnswer: string | null;
  correctAnswer: string;
  status: ConsolidatedQuestionStatus;
  statusLabel: string;
  shortSymbol: string;
  pointsAwarded: number | null;
  timeLimitSeconds: number | null;
  timeSpentSec: number | null;
  hasTimingData: boolean;
}

export interface ConsolidatedStudentExamResult {
  studentId: string;
  userId: string | null;
  nome: string;
  faixa: string;
  grau: string;
  turmaIds: string[];
  turmaNomes: string[];
  turmaDisplay: string;
  situacao: ConsolidatedAttemptSituation;
  situacaoLabel: string;
  acertos: number;
  erros: number;
  tempoEsgotadoCount: number;
  naoRespondidasCount: number;
  antifraudeCount: number;
  aguardandoCorrecaoCount: number;
  totalQuestoes: number;
  notaObtida: number | null;
  pontuacaoMaxima: number;
  percentualNota: number | null;
  dataRealizacaoISO: string | null;
  dataRealizacaoFormatada: string;
  fonteDados: 'tentativa_sequencial' | 'legado' | 'nao_iniciada';
  formatoTentativa: 'sequencial' | 'lista' | null;
  attemptNumber: number | null;
  hasTimingData: boolean;
  totalTimeSpentSec: number | null;
  antifraudeTriggered: boolean;
  antifraudeDetail: string | null;
  retakeWaitingStart: boolean;
  questoes: ConsolidatedQuestionResult[];
}

export interface ConsolidatedExamMetadata {
  examId: string;
  tituloProva: string;
  tipo: 'objetiva' | 'discursiva';
  formatoApresentacao: 'sequencial' | 'lista';
  professorResponsavel: string;
  professorId: string | null;
  publicoAlvoTipo: string;
  publicoAlvoLabel: string;
  turmaId: string | null;
  turmaNome: string | null;
  totalQuestoes: number;
  pontuacaoTotal: number;
  dataCriacaoISO: string | null;
  dataPublicacaoEfetivaISO: string | null;
  dataPublicacaoLabel: string;
  prazoDias: number | null;
  dataLimiteISO: string | null;
  dataLimiteLabel: string;
  statusLiberacao: 'PROGRAMADA' | 'LIBERADA' | 'ENCERRADA';
  tempoPadraoSegundos: number | null;
  tempoTotalEstimadoSegundos: number | null;
  questoes: ConsolidatedQuestionDefinition[];
}

export interface ConsolidatedExamSummaryStats {
  totalVinculados: number;
  iniciadas: number;
  concluidas: number;
  corrigidas: number;
  naoRealizadas: number;
  emAndamento: number;
  expiradas: number;
  antifraude: number;
  aguardandoCorrecao: number;
  mediaGeral: number | null;
  maiorNota: number | null;
  menorNota: number | null;
  taxaConclusaoPct: number;
  taxaAproveitamentoPct: number | null;
}

export interface ConsolidatedExamReport {
  exam: ConsolidatedExamMetadata;
  summary: ConsolidatedExamSummaryStats;
  results: ConsolidatedStudentExamResult[];
  availableTurmas: Array<{ id: string; nome: string }>;
  generatedAtISO: string;
  serverTimeMs: number;
}

function normalizeMatchText(value?: unknown): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function formatIsoToPtBrDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return String(iso);
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString('pt-BR');
  }
}

export function formatIsoToPtBrDateTimeWithSeconds(iso?: string | null): string {
  if (!iso) return 'Data não registrada';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return String(iso);
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
}

export function parseBrazilianOrIsoDateMs(raw?: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const m = str.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[,\s]+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    const [, dd, mm, yyyy, hh = '00', min = '00', ss = '00'] = m;
    const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(ss));
    if (Number.isFinite(d.getTime())) return d.getTime();
  }
  const isoMs = Date.parse(str);
  if (Number.isFinite(isoMs)) return isoMs;
  return null;
}

export function getQuestionStatusMeta(status: ConsolidatedQuestionStatus): {
  label: string;
  shortSymbol: string;
} {
  switch (status) {
    case 'correta':
      return { label: 'Correta', shortSymbol: '✓' };
    case 'incorreta':
      return { label: 'Incorreta', shortSymbol: '✕' };
    case 'tempo_esgotado':
      return { label: 'Tempo esgotado', shortSymbol: '⏱' };
    case 'antifraude':
      return { label: 'Bloqueio por antifraude', shortSymbol: '🛡' };
    case 'aguardando_correcao':
      return { label: 'Aguardando correção', shortSymbol: '⏳' };
    case 'nao_respondida':
    default:
      return { label: 'Não respondida', shortSymbol: '—' };
  }
}

export function getSituationLabel(situacao: ConsolidatedAttemptSituation): string {
  switch (situacao) {
    case 'concluida':
      return 'Concluída';
    case 'em_andamento':
      return 'Em andamento';
    case 'sem_respostas':
      return 'Sem respostas';
    case 'nao_realizou':
      return 'Não realizou';
    case 'expirada':
      return 'Expirada sem conclusão';
    case 'antifraude':
      return 'Interrompida por antifraude';
    case 'aguardando_correcao':
      return 'Aguardando correção';
    default:
      return 'Não realizou';
  }
}

export function isStaffOnlyExamClientOrServer(exam: any): boolean {
  if (!exam || typeof exam !== 'object') return false;
  const pType = String(exam.publicoAlvoTipo || '').trim();
  if (
    pType === 'todos_professores' ||
    pType === 'todos_instrutores' ||
    pType === 'todos_professores_instrutores' ||
    pType === 'profissionais_selecionados'
  ) {
    return true;
  }
  const targetVal = String(exam.alunoId || '').trim();
  return (
    targetVal === 'professores_todos' ||
    targetVal === 'instrutores_todos' ||
    targetVal === 'equipe_todos' ||
    targetVal === 'profissionais_selecionados' ||
    targetVal.startsWith('staff:')
  );
}

export function normalizeExamQuestionsForReport(exam: any): ConsolidatedQuestionDefinition[] {
  const rawQuestions = Array.isArray(exam?.questoes) ? exam.questoes : [];
  const totalCount = Math.max(1, rawQuestions.length);
  const defaultTotalPts = Number(exam?.pontuacaoTotal || 10);
  const globalTimeSec = Number(exam?.tempoPadraoSegundos || 0);
  const hasGlobalTime = Number.isFinite(globalTimeSec) && globalTimeSec > 0;

  return rawQuestions.map((q: any, idx: number) => {
    const qType: 'objetiva' | 'discursiva' =
      (q?.tipo || exam?.tipo || 'objetiva') === 'discursiva' ? 'discursiva' : 'objetiva';
    const explicitPts = Number(q?.pontuacao || 0);
    const pontuacaoMax =
      Number.isFinite(explicitPts) && explicitPts > 0
        ? Math.round(explicitPts * 100) / 100
        : Math.round((defaultTotalPts / totalCount) * 100) / 100;
    const qTimeSec = Number(q?.tempoSegundos || 0);
    const tempoSegundos = hasGlobalTime
      ? Math.round(globalTimeSec)
      : Number.isFinite(qTimeSec) && qTimeSec > 0
      ? Math.round(qTimeSec)
      : null;

    const opcoes: Record<string, string> = {};
    ['A', 'B', 'C', 'D', 'E'].forEach((letter) => {
      const val = q?.[`opcao${letter}`];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        opcoes[letter] = String(val);
      }
    });

    return {
      index: idx,
      numero: Number(q?.numero || idx + 1),
      tipo: qType,
      pergunta: String(q?.pergunta || `Questão ${idx + 1}`),
      pontuacaoMax,
      respostaCorreta: String(q?.respostaCorreta || ''),
      opcoes,
      tempoSegundos,
    };
  });
}

export function resolveExamMaxScoreForReport(exam: any, questoes: ConsolidatedQuestionDefinition[]): number {
  if (questoes.length > 0) {
    const sum = questoes.reduce((acc, q) => acc + Math.max(0, Number(q.pontuacaoMax || 0)), 0);
    if (sum > 0) return Math.round(sum * 100) / 100;
  }
  const rawTotal = Number(exam?.pontuacaoTotal || 10);
  return Number.isFinite(rawTotal) && rawTotal > 0 ? Math.round(rawTotal * 100) / 100 : 10;
}

export function isStudentOperationalEligibleForExams(student: any, linkedUser?: any | null): boolean {
  if (!student || student.id === undefined || student.id === null) return false;
  if (student.ativo === false && (student.userId != null || student.usuarioId != null)) {
    return false;
  }
  if (linkedUser) {
    const tipo = String(linkedUser.tipo || '').trim().toLowerCase();
    if (tipo && tipo !== 'aluno') return false;
    if (linkedUser.aprovado === false) return false;
  }
  const nomeUpper = String(student.nome || '').toUpperCase();
  const emailLower = String(student.email || '').toLowerCase();
  if (
    nomeUpper.includes('URI CRUZ') ||
    nomeUpper.includes('YURI CRUZ') ||
    nomeUpper.includes('ADMINISTRADOR') ||
    emailLower.includes('admin') ||
    emailLower.includes('uricruz')
  ) {
    return false;
  }
  return true;
}

export function extractStudentTurmaInfo(
  student: any,
  turmas: any[],
  usuarioTurmaIds: string[] = []
): { turmaIds: string[]; turmaNomes: string[]; turmaDisplay: string } {
  const turmaMapById = new Map<string, any>();
  const turmaMapByName = new Map<string, any>();
  for (const t of turmas || []) {
    if (!t) continue;
    const idStr = String(t.id ?? '').trim();
    const nomeStr = String(t.nome ?? '').trim();
    if (idStr) turmaMapById.set(idStr.toLowerCase(), t);
    if (nomeStr) turmaMapByName.set(normalizeMatchText(nomeStr), t);
  }

  const collectedIds = new Set<string>();
  const collectedNames = new Set<string>();

  const registerId = (rawId: unknown) => {
    const idStr = String(rawId ?? '').trim();
    if (!idStr) return;
    collectedIds.add(idStr);
    const found = turmaMapById.get(idStr.toLowerCase());
    if (found?.nome) collectedNames.add(String(found.nome).trim());
  };

  const registerName = (rawName: unknown) => {
    const nameStr = String(rawName ?? '').trim();
    if (!nameStr) return;
    const found = turmaMapByName.get(normalizeMatchText(nameStr));
    if (found) {
      if (found.id !== undefined && found.id !== null) collectedIds.add(String(found.id));
      collectedNames.add(String(found.nome || nameStr).trim());
    } else {
      collectedNames.add(nameStr);
    }
  };

  (usuarioTurmaIds || []).forEach(registerId);
  if (Array.isArray(student?.turmaIds)) {
    student.turmaIds.forEach(registerId);
  }
  if (student?.turmaId !== undefined && student?.turmaId !== null && String(student.turmaId).trim() !== '') {
    registerId(student.turmaId);
  }
  if (Array.isArray(student?.turmas)) {
    student.turmas.forEach(registerName);
  }
  if (typeof student?.turma === 'string' && student.turma.trim()) {
    student.turma
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean)
      .forEach(registerName);
  }

  const turmaIds = Array.from(collectedIds);
  const turmaNomes = Array.from(collectedNames);
  const turmaDisplay = turmaNomes.length > 0 ? turmaNomes.join(', ') : 'Sem turma';
  return { turmaIds, turmaNomes, turmaDisplay };
}

export function isStudentTargetedByExam(
  exam: any,
  student: any,
  turmas: any[],
  usuarioTurmaIds: string[] = []
): boolean {
  if (!exam || !student) return false;
  if (isStaffOnlyExamClientOrServer(exam)) return false;

  const targetVal = String(exam.alunoId ?? 'todos').trim();
  const pType = String(exam.publicoAlvoTipo || '').trim();

  if (pType === 'aluno_especifico') {
    const candidateIds = new Set<string>(
      [student.id, student.userId, student.usuarioId]
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        .map((v) => String(v).trim())
    );
    return candidateIds.has(targetVal);
  }

  if (pType === 'turma' || Boolean(exam.turmaId) || targetVal.startsWith('turma:')) {
    const rawTargetTurmaId = exam.turmaId
      ? String(exam.turmaId).trim()
      : targetVal.startsWith('turma:')
      ? targetVal.slice(6).trim()
      : '';
    const rawTargetTurmaNome = exam.turmaNome ? normalizeMatchText(exam.turmaNome) : '';
    const { turmaIds, turmaNomes } = extractStudentTurmaInfo(student, turmas, usuarioTurmaIds);

    if (
      rawTargetTurmaId &&
      turmaIds.some((id) => id.toLowerCase() === rawTargetTurmaId.toLowerCase())
    ) {
      return true;
    }

    const matchedTargetTurma = (turmas || []).find(
      (t) =>
        (rawTargetTurmaId && String(t.id).trim().toLowerCase() === rawTargetTurmaId.toLowerCase()) ||
        (rawTargetTurmaNome && normalizeMatchText(t.nome) === rawTargetTurmaNome)
    );
    const resolvedTargetNome = matchedTargetTurma?.nome
      ? normalizeMatchText(matchedTargetTurma.nome)
      : rawTargetTurmaNome;

    if (
      resolvedTargetNome &&
      turmaNomes.some((n) => normalizeMatchText(n) === resolvedTargetNome)
    ) {
      return true;
    }
    return false;
  }

  if (pType === 'todos_alunos' || targetVal === 'todos' || !targetVal) {
    return true;
  }

  // Specific student fallback (legacy exams without publicoAlvoTipo): strictly by canonical student/user IDs
  const candidateIds = new Set<string>(
    [student.id, student.userId, student.usuarioId]
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
      .map((v) => String(v).trim())
  );
  return candidateIds.has(targetVal);
}

export function selectLatestAttemptRecordForConsolidation<
  T extends { attemptNumber?: number | null; finishedAtISO?: string | null; startedAtISO?: string | null }
>(attempts: T[]): T | null {
  if (!Array.isArray(attempts) || attempts.length === 0) return null;
  const sorted = [...attempts].sort((a, b) => {
    const numDiff = Number(b.attemptNumber || 1) - Number(a.attemptNumber || 1);
    if (numDiff !== 0) return numDiff;
    const bTs = Date.parse(b.finishedAtISO || b.startedAtISO || '') || 0;
    const aTs = Date.parse(a.finishedAtISO || a.startedAtISO || '') || 0;
    return bTs - aTs;
  });
  return sorted[0] || null;
}

function getExamEntryForStudent(map: Record<string, any> | undefined, candidateIds: string[]): any {
  if (!map || typeof map !== 'object') return undefined;
  for (const id of candidateIds) {
    if (Object.prototype.hasOwnProperty.call(map, id) && map[id] !== undefined) {
      return map[id];
    }
  }
  return undefined;
}

function buildNotStartedResult(
  student: any,
  turmaInfo: { turmaIds: string[]; turmaNomes: string[]; turmaDisplay: string },
  questoes: ConsolidatedQuestionDefinition[],
  pontuacaoMaxima: number,
  retakeWaitingStart: boolean
): ConsolidatedStudentExamResult {
  const questionResults: ConsolidatedQuestionResult[] = questoes.map((q) => {
    const meta = getQuestionStatusMeta('nao_respondida');
    return {
      questionIndex: q.index,
      questionNumber: q.numero,
      questionType: q.tipo,
      pergunta: q.pergunta,
      pontuacaoMax: q.pontuacaoMax,
      chosenAnswer: null,
      correctAnswer: q.respostaCorreta,
      status: 'nao_respondida',
      statusLabel: meta.label,
      shortSymbol: meta.shortSymbol,
      pointsAwarded: null,
      timeLimitSeconds: q.tempoSegundos,
      timeSpentSec: null,
      hasTimingData: false,
    };
  });

  const userIdVal = student.userId ?? student.usuarioId ?? null;
  return {
    studentId: String(student.id),
    userId: userIdVal !== null && userIdVal !== undefined ? String(userIdVal) : null,
    nome: String(student.nome || `Aluno #${student.id}`),
    faixa: String(student.faixa || 'Branca'),
    grau: String(student.grau || '0º Grau'),
    turmaIds: turmaInfo.turmaIds,
    turmaNomes: turmaInfo.turmaNomes,
    turmaDisplay: turmaInfo.turmaDisplay,
    situacao: 'nao_realizou',
    situacaoLabel: getSituationLabel('nao_realizou'),
    acertos: 0,
    erros: 0,
    tempoEsgotadoCount: 0,
    naoRespondidasCount: questoes.length,
    antifraudeCount: 0,
    aguardandoCorrecaoCount: 0,
    totalQuestoes: questoes.length,
    notaObtida: null,
    pontuacaoMaxima,
    percentualNota: null,
    dataRealizacaoISO: null,
    dataRealizacaoFormatada: '—',
    fonteDados: 'nao_iniciada',
    formatoTentativa: null,
    attemptNumber: null,
    hasTimingData: false,
    totalTimeSpentSec: null,
    antifraudeTriggered: false,
    antifraudeDetail: null,
    retakeWaitingStart,
    questoes: questionResults,
  };
}

export function consolidateSingleStudentResult(params: {
  exam: any;
  questoes: ConsolidatedQuestionDefinition[];
  pontuacaoMaxima: number;
  student: any;
  turmas: any[];
  usuarioTurmaIds?: string[];
  attemptsForStudent?: any[];
  nowMs?: number;
}): ConsolidatedStudentExamResult {
  const {
    exam,
    questoes,
    pontuacaoMaxima,
    student,
    turmas,
    usuarioTurmaIds = [],
    attemptsForStudent = [],
    nowMs = Date.now(),
  } = params;

  const candidateIds = Array.from(
    new Set(
      [student.id, student.userId, student.usuarioId]
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        .map((v) => String(v).trim())
    )
  );
  const turmaInfo = extractStudentTurmaInfo(student, turmas, usuarioTurmaIds);
  const legacyRespostas = getExamEntryForStudent(exam?.respostas, candidateIds);
  const legacyNotaRaw = getExamEntryForStudent(exam?.notas, candidateIds);
  const legacyNota =
    legacyNotaRaw !== undefined && legacyNotaRaw !== null && Number.isFinite(Number(legacyNotaRaw))
      ? Math.round(Number(legacyNotaRaw) * 100) / 100
      : null;
  const legacyAntifraude = getExamEntryForStudent(exam?.antifraudeFlags, candidateIds);
  const retakeFlag = getExamEntryForStudent(exam?.refazerLiberadoFlags, candidateIds);
  const hasLegacyAnswers = Boolean(
    legacyRespostas && typeof legacyRespostas === 'object' && Object.keys(legacyRespostas).length > 0
  );
  const hasAnyLegacySubmission = hasLegacyAnswers || legacyNota !== null || Boolean(legacyAntifraude);

  const latestAttempt = selectLatestAttemptRecordForConsolidation(attemptsForStudent || []);

  // Detect retake liberated where student has NOT started the new attempt yet:
  // reset-attempt deletes legacy respostas/notas/antifraude and increments vezesLiberadas,
  // while previous closed rows remain in prova_tentativas with attemptNumber <= vezesLiberadas.
  const isRetakeAwaitingAttemptStart = Boolean(
    retakeFlag &&
      Number(retakeFlag.vezesLiberadas || 0) >= 1 &&
      !hasAnyLegacySubmission &&
      (!latestAttempt ||
        (latestAttempt.status !== 'em_andamento' &&
          Number(latestAttempt.attemptNumber || 1) <= Number(retakeFlag.vezesLiberadas || 1)))
  );

  if (isRetakeAwaitingAttemptStart) {
    return buildNotStartedResult(student, turmaInfo, questoes, pontuacaoMaxima, true);
  }

  // 1. Authoritative sequential/persisted attempt path
  if (latestAttempt) {
    const attemptStatus = String(latestAttempt.status || 'em_andamento');
    const examDeadlineMs = exam?.dataLimiteISO ? Date.parse(String(exam.dataLimiteISO)) : NaN;
    const attemptDeadlinePassed =
      attemptStatus === 'em_andamento' &&
      Number.isFinite(examDeadlineMs) &&
      nowMs > examDeadlineMs;

    const isSequentialAttempt = latestAttempt.formatoApresentacao === 'sequencial';
    const hasTimingData =
      isSequentialAttempt ||
      Object.values(latestAttempt.questionTimings || {}).some(
        (t: any) => t && (t.startedAtMs != null || Number(t.timeSpentSec || 0) > 0 || t.timeLimitSeconds != null)
      );

    let acertos = 0;
    let erros = 0;
    let tempoEsgotadoCount = 0;
    let naoRespondidasCount = 0;
    let antifraudeCount = 0;
    let aguardandoCorrecaoCount = 0;

    const questionResults: ConsolidatedQuestionResult[] = questoes.map((q) => {
      const timing =
        latestAttempt.questionTimings?.[q.index] ?? latestAttempt.questionTimings?.[String(q.index)];
      const rawAttemptAns =
        timing?.chosenAnswer ??
        latestAttempt.respostas?.[q.index] ??
        latestAttempt.respostas?.[String(q.index)] ??
        legacyRespostas?.[q.index] ??
        legacyRespostas?.[String(q.index)] ??
        null;
      const chosenAnswer =
        rawAttemptAns !== undefined && rawAttemptAns !== null && String(rawAttemptAns).trim() !== ''
          ? String(rawAttemptAns).trim()
          : null;
      const isExpired = Boolean(
        timing?.status === 'expirada' ||
          latestAttempt.expiredQuestions?.[q.index] ||
          latestAttempt.expiredQuestions?.[String(q.index)]
      );
      const isQuestionAntifraude = Boolean(
        timing?.status === 'antifraude' ||
          ((attemptStatus === 'antifraude' || latestAttempt.antifraudeTriggered) && !chosenAnswer && !isExpired)
      );

      let qStatus: ConsolidatedQuestionStatus;
      let pointsAwarded: number | null =
        timing?.pointsAwarded !== undefined && timing?.pointsAwarded !== null
          ? Number(timing.pointsAwarded)
          : null;

      if (isQuestionAntifraude) {
        qStatus = 'antifraude';
        antifraudeCount += 1;
        pointsAwarded = pointsAwarded ?? 0;
      } else if (isExpired) {
        qStatus = 'tempo_esgotado';
        tempoEsgotadoCount += 1;
        pointsAwarded = pointsAwarded ?? 0;
      } else if (chosenAnswer !== null) {
        if (q.tipo === 'objetiva') {
          const isRight =
            typeof timing?.isCorrect === 'boolean'
              ? timing.isCorrect
              : Boolean(q.respostaCorreta && chosenAnswer.toUpperCase() === q.respostaCorreta.trim().toUpperCase());
          if (isRight) {
            qStatus = 'correta';
            acertos += 1;
            pointsAwarded = pointsAwarded ?? q.pontuacaoMax;
          } else {
            qStatus = 'incorreta';
            erros += 1;
            pointsAwarded = pointsAwarded ?? 0;
          }
        } else {
          // Discursiva question answered
          const resolvedScore =
            latestAttempt.score !== null && latestAttempt.score !== undefined
              ? Number(latestAttempt.score)
              : legacyNota;
          if (resolvedScore !== null && resolvedScore !== undefined) {
            // Graded manually at exam level or question level
            qStatus = pointsAwarded !== null && pointsAwarded <= 0 ? 'incorreta' : 'correta';
            if (qStatus === 'correta') acertos += 1;
            else erros += 1;
          } else {
            qStatus = 'aguardando_correcao';
            aguardandoCorrecaoCount += 1;
            pointsAwarded = null;
          }
        }
      } else {
        qStatus = 'nao_respondida';
        naoRespondidasCount += 1;
        pointsAwarded = null;
      }

      const meta = getQuestionStatusMeta(qStatus);
      const timeLimitSeconds =
        timing?.timeLimitSeconds !== undefined && timing?.timeLimitSeconds !== null
          ? Number(timing.timeLimitSeconds)
          : q.tempoSegundos;
      const timeSpentSec =
        hasTimingData && timing && (timing.startedAtMs != null || Number(timing.timeSpentSec || 0) > 0 || qStatus === 'tempo_esgotado')
          ? Math.max(0, Math.round(Number(timing.timeSpentSec || 0)))
          : null;

      return {
        questionIndex: q.index,
        questionNumber: q.numero,
        questionType: q.tipo,
        pergunta: q.pergunta,
        pontuacaoMax: q.pontuacaoMax,
        chosenAnswer,
        correctAnswer: q.respostaCorreta,
        status: qStatus,
        statusLabel: meta.label,
        shortSymbol: meta.shortSymbol,
        pointsAwarded,
        timeLimitSeconds,
        timeSpentSec,
        hasTimingData: Boolean(hasTimingData && timeSpentSec !== null),
      };
    });

    const attemptScoreRaw =
      latestAttempt.score !== undefined && latestAttempt.score !== null && Number.isFinite(Number(latestAttempt.score))
        ? Math.round(Number(latestAttempt.score) * 100) / 100
        : legacyNota;

    let situacao: ConsolidatedAttemptSituation;
    let notaObtida: number | null = attemptScoreRaw;

    if (attemptStatus === 'antifraude' || latestAttempt.antifraudeTriggered) {
      situacao = 'antifraude';
      notaObtida = notaObtida ?? 0;
    } else if (attemptStatus === 'expirada' || attemptDeadlinePassed) {
      situacao = 'expirada';
      // Keep persisted grade if it was closed with score, otherwise null if never finalized
      notaObtida = attemptStatus === 'expirada' ? notaObtida : null;
    } else if (attemptStatus === 'em_andamento') {
      situacao = 'em_andamento';
      notaObtida = null;
    } else if (aguardandoCorrecaoCount > 0 && notaObtida === null) {
      situacao = 'aguardando_correcao';
      notaObtida = null;
    } else if (
      questionResults.length > 0 &&
      questionResults.every((question) => question.chosenAnswer === null) &&
      questionResults.every((question) => question.status !== 'antifraude')
    ) {
      // A finalized attempt with no marked answers is not a completed assessment.
      // Keep it distinct from a student who never started the exam.
      situacao = 'sem_respostas';
      if (notaObtida === null && questoes.every((question) => question.tipo === 'objetiva')) {
        notaObtida = 0;
      }
    } else {
      situacao = 'concluida';
      if (notaObtida === null) {
        const objectiveOnly = questoes.every((q) => q.tipo === 'objetiva');
        if (objectiveOnly) {
          notaObtida = Math.round(
            questionResults.reduce((acc, q) => acc + Math.max(0, Number(q.pointsAwarded || 0)), 0) * 100
          ) / 100;
        }
      }
    }

    const attemptMaxScore =
      latestAttempt.maxScore && Number(latestAttempt.maxScore) > 0
        ? Math.round(Number(latestAttempt.maxScore) * 100) / 100
        : pontuacaoMaxima;

    // Prefer the authoritative attempt finish timestamp. Older rows can be missing the
    // top-level finishedAtISO while still preserving the exact finish time of each question.
    const parseAttemptTimestamp = (raw: unknown): number | null => {
      if (raw === null || raw === undefined || raw === '') return null;
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        return raw < 1e12 ? raw * 1000 : raw;
      }
      const text = String(raw).trim();
      if (/^\d{10,13}$/.test(text)) {
        const numeric = Number(text);
        return numeric < 1e12 ? numeric * 1000 : numeric;
      }
      return parseBrazilianOrIsoDateMs(text);
    };

    const explicitFinishedAtMs = [
      latestAttempt.finishedAtISO,
      latestAttempt.completedAtISO,
      latestAttempt.finalizedAtISO,
      latestAttempt.finishedAtMs,
      latestAttempt.finishedAt,
    ]
      .map(parseAttemptTimestamp)
      .find((value) => value !== null) ?? null;

    const questionFinishedAtMs = Object.values(latestAttempt.questionTimings || {})
      .map((timing: any) =>
        parseAttemptTimestamp(timing?.finishedAtMs ?? timing?.finishedAtISO ?? timing?.finishedAt)
      )
      .filter((value): value is number => value !== null)
      .reduce<number | null>((latest, value) => (latest === null || value > latest ? value : latest), null);

    const completionTimestampMs = explicitFinishedAtMs ?? questionFinishedAtMs;
    // This field represents the actual completion/interruption time, never the start time.
    // When no persisted finish timestamp exists (older attempts), say so instead of guessing.
    const dataRealizacaoISO = completionTimestampMs !== null
      ? new Date(completionTimestampMs).toISOString()
      : null;

    const userIdVal = student.userId ?? student.usuarioId ?? null;
    return {
      studentId: String(student.id),
      userId: userIdVal !== null && userIdVal !== undefined ? String(userIdVal) : null,
      nome: String(student.nome || `Aluno #${student.id}`),
      faixa: String(student.faixa || 'Branca'),
      grau: String(student.grau || '0º Grau'),
      turmaIds: turmaInfo.turmaIds,
      turmaNomes: turmaInfo.turmaNomes,
      turmaDisplay: turmaInfo.turmaDisplay,
      situacao,
      situacaoLabel: getSituationLabel(situacao),
      acertos,
      erros,
      tempoEsgotadoCount,
      naoRespondidasCount,
      antifraudeCount,
      aguardandoCorrecaoCount,
      totalQuestoes: questoes.length,
      notaObtida,
      pontuacaoMaxima: attemptMaxScore,
      percentualNota:
        notaObtida !== null && attemptMaxScore > 0
          ? Math.round((notaObtida / attemptMaxScore) * 1000) / 10
          : null,
      dataRealizacaoISO,
      dataRealizacaoFormatada: formatIsoToPtBrDateTimeWithSeconds(dataRealizacaoISO),
      fonteDados: 'tentativa_sequencial',
      formatoTentativa: isSequentialAttempt ? 'sequencial' : 'lista',
      attemptNumber: Number(latestAttempt.attemptNumber || 1),
      hasTimingData,
      totalTimeSpentSec: hasTimingData
        ? Math.max(0, Math.round(Number(latestAttempt.totalTimeSpentSec || 0)))
        : null,
      antifraudeTriggered: situacao === 'antifraude',
      antifraudeDetail: latestAttempt.antifraudeDetail ? String(latestAttempt.antifraudeDetail) : null,
      retakeWaitingStart: false,
      questoes: questionResults,
    };
  }

  // 2. Legacy / traditional exam path (answers/grades stored in provas_enviadas.rawProva)
  if (!hasAnyLegacySubmission) {
    return buildNotStartedResult(student, turmaInfo, questoes, pontuacaoMaxima, false);
  }

  const isLegacyAntifraude = Boolean(legacyAntifraude);
  let acertos = 0;
  let erros = 0;
  let naoRespondidasCount = 0;
  let antifraudeCount = 0;
  let aguardandoCorrecaoCount = 0;

  const questionResults: ConsolidatedQuestionResult[] = questoes.map((q) => {
    const rawAns = legacyRespostas?.[q.index] ?? legacyRespostas?.[String(q.index)] ?? null;
    const chosenAnswer =
      rawAns !== undefined && rawAns !== null && String(rawAns).trim() !== ''
        ? String(rawAns).trim()
        : null;

    let qStatus: ConsolidatedQuestionStatus;
    let pointsAwarded: number | null = null;

    if (chosenAnswer !== null) {
      if (q.tipo === 'objetiva') {
        const isRight = Boolean(
          q.respostaCorreta && chosenAnswer.toUpperCase() === q.respostaCorreta.trim().toUpperCase()
        );
        if (isRight) {
          qStatus = 'correta';
          acertos += 1;
          pointsAwarded = q.pontuacaoMax;
        } else {
          qStatus = 'incorreta';
          erros += 1;
          pointsAwarded = 0;
        }
      } else if (legacyNota !== null) {
        qStatus = legacyNota <= 0 ? 'incorreta' : 'correta';
        if (qStatus === 'correta') acertos += 1;
        else erros += 1;
      } else {
        qStatus = 'aguardando_correcao';
        aguardandoCorrecaoCount += 1;
      }
    } else if (isLegacyAntifraude) {
      qStatus = 'antifraude';
      antifraudeCount += 1;
      pointsAwarded = 0;
    } else {
      qStatus = 'nao_respondida';
      naoRespondidasCount += 1;
      pointsAwarded = 0;
    }

    const meta = getQuestionStatusMeta(qStatus);
    return {
      questionIndex: q.index,
      questionNumber: q.numero,
      questionType: q.tipo,
      pergunta: q.pergunta,
      pontuacaoMax: q.pontuacaoMax,
      chosenAnswer,
      correctAnswer: q.respostaCorreta,
      status: qStatus,
      statusLabel: meta.label,
      shortSymbol: meta.shortSymbol,
      pointsAwarded,
      timeLimitSeconds: null,
      timeSpentSec: null,
      hasTimingData: false,
    };
  });

  let situacao: ConsolidatedAttemptSituation;
  let notaObtida = legacyNota;
  if (isLegacyAntifraude) {
    situacao = 'antifraude';
    notaObtida = notaObtida ?? 0;
  } else if (aguardandoCorrecaoCount > 0 && notaObtida === null) {
    situacao = 'aguardando_correcao';
  } else if (questionResults.length > 0 && questionResults.every((question) => question.chosenAnswer === null)) {
    // Legacy submission exists, but the participant submitted no answers.
    situacao = 'sem_respostas';
    if (notaObtida === null && questoes.every((question) => question.tipo === 'objetiva')) {
      notaObtida = 0;
    }
  } else {
    situacao = 'concluida';
    if (notaObtida === null && questoes.every((q) => q.tipo === 'objetiva')) {
      notaObtida =
        Math.round(
          questionResults.reduce((acc, q) => acc + Math.max(0, Number(q.pointsAwarded || 0)), 0) * 100
        ) / 100;
    }
  }

  const legacyDateRaw =
    legacyRespostas?.dataRealizacaoISO ??
    legacyRespostas?.finishedAtISO ??
    legacyRespostas?.submittedAtISO ??
    legacyRespostas?.completedAtISO ??
    legacyRespostas?.dataHora ??
    legacyNotaRaw?.dataRealizacaoISO ??
    legacyNotaRaw?.finishedAtISO ??
    legacyNotaRaw?.submittedAtISO ??
    legacyAntifraude?.dataHora ??
    null;
  const legacyDateMs =
    typeof legacyDateRaw === 'number'
      ? (legacyDateRaw < 1e12 ? legacyDateRaw * 1000 : legacyDateRaw)
      : parseBrazilianOrIsoDateMs(legacyDateRaw);
  const legacyDateISO = legacyDateMs !== null ? new Date(legacyDateMs).toISOString() : null;

  const userIdVal = student.userId ?? student.usuarioId ?? null;
  return {
    studentId: String(student.id),
    userId: userIdVal !== null && userIdVal !== undefined ? String(userIdVal) : null,
    nome: String(student.nome || `Aluno #${student.id}`),
    faixa: String(student.faixa || 'Branca'),
    grau: String(student.grau || '0º Grau'),
    turmaIds: turmaInfo.turmaIds,
    turmaNomes: turmaInfo.turmaNomes,
    turmaDisplay: turmaInfo.turmaDisplay,
    situacao,
    situacaoLabel: getSituationLabel(situacao),
    acertos,
    erros,
    tempoEsgotadoCount: 0,
    naoRespondidasCount,
    antifraudeCount,
    aguardandoCorrecaoCount,
    totalQuestoes: questoes.length,
    notaObtida,
    pontuacaoMaxima,
    percentualNota:
      notaObtida !== null && pontuacaoMaxima > 0
        ? Math.round((notaObtida / pontuacaoMaxima) * 1000) / 10
        : null,
    dataRealizacaoISO: legacyDateISO,
    dataRealizacaoFormatada: legacyDateISO ? formatIsoToPtBrDateTimeWithSeconds(legacyDateISO) : 'Data não registrada',
    fonteDados: 'legado',
    formatoTentativa: 'lista',
    attemptNumber: 1,
    hasTimingData: false,
    totalTimeSpentSec: null,
    antifraudeTriggered: isLegacyAntifraude,
    antifraudeDetail:
      typeof legacyAntifraude === 'object' && legacyAntifraude?.motivo
        ? String(legacyAntifraude.motivo)
        : null,
    retakeWaitingStart: false,
    questoes: questionResults,
  };
}

export function computeExamSummaryStats(results: ConsolidatedStudentExamResult[]): ConsolidatedExamSummaryStats {
  const list = Array.isArray(results) ? results : [];
  const totalVinculados = list.length;
  const naoRealizadas = list.filter((r) => r.situacao === 'nao_realizou' || r.situacao === 'sem_respostas').length;
  const emAndamento = list.filter((r) => r.situacao === 'em_andamento').length;
  const expiradas = list.filter((r) => r.situacao === 'expirada').length;
  const antifraude = list.filter((r) => r.situacao === 'antifraude').length;
  const aguardandoCorrecao = list.filter((r) => r.situacao === 'aguardando_correcao').length;
  const iniciadas = list.filter((r) => r.situacao !== 'nao_realizou').length;
  // Concluídas includes answered/finalized submissions and those awaiting manual grading.
  // Empty submissions remain separate from both completed and never-started students.
  const concluidas = list.filter(
    (r) => r.situacao === 'concluida' || r.situacao === 'aguardando_correcao'
  ).length;

  // CRITICAL: Average MUST strictly include ONLY finalized & effectively graded assessments.
  // Never include nao_realizou, em_andamento, or ungraded discursive attempts as 0 in the average.
  const gradedFinalized = list.filter(
    (r) =>
      (r.situacao === 'concluida' || r.situacao === 'antifraude' || r.situacao === 'expirada') &&
      r.notaObtida !== null &&
      r.notaObtida !== undefined &&
      Number.isFinite(Number(r.notaObtida))
  );

  let mediaGeral: number | null = null;
  let maiorNota: number | null = null;
  let menorNota: number | null = null;
  let taxaAproveitamentoPct: number | null = null;

  if (gradedFinalized.length > 0) {
    const scores = gradedFinalized.map((r) => Number(r.notaObtida));
    const sum = scores.reduce((acc, s) => acc + s, 0);
    mediaGeral = Math.round((sum / scores.length) * 100) / 100;
    maiorNota = Math.round(Math.max(...scores) * 100) / 100;
    menorNota = Math.round(Math.min(...scores) * 100) / 100;

    const pcts = gradedFinalized
      .filter((r) => r.pontuacaoMaxima > 0)
      .map((r) => (Number(r.notaObtida) / r.pontuacaoMaxima) * 100);
    if (pcts.length > 0) {
      taxaAproveitamentoPct =
        Math.round((pcts.reduce((acc, p) => acc + p, 0) / pcts.length) * 10) / 10;
    }
  }

  const taxaConclusaoPct =
    totalVinculados > 0 ? Math.round((concluidas / totalVinculados) * 1000) / 10 : 0;

  return {
    totalVinculados,
    iniciadas,
    concluidas,
    corrigidas: gradedFinalized.length,
    naoRealizadas,
    emAndamento,
    expiradas,
    antifraude,
    aguardandoCorrecao,
    mediaGeral,
    maiorNota,
    menorNota,
    taxaConclusaoPct,
    taxaAproveitamentoPct,
  };
}

export function buildExamMetadataForReport(exam: any): ConsolidatedExamMetadata {
  const questoes = normalizeExamQuestionsForReport(exam);
  const pontuacaoTotal = resolveExamMaxScoreForReport(exam, questoes);
  const pType = String(exam?.publicoAlvoTipo || '').trim() ||
    (exam?.turmaId || String(exam?.alunoId || '').startsWith('turma:')
      ? 'turma'
      : String(exam?.alunoId || 'todos') === 'todos'
      ? 'todos_alunos'
      : 'aluno_especifico');

  let publicoAlvoLabel = 'Todos os Alunos';
  if (pType === 'turma') {
    publicoAlvoLabel = exam?.turmaNome ? `Turma: ${exam.turmaNome}` : 'Turma específica';
  } else if (pType === 'aluno_especifico') {
    publicoAlvoLabel = 'Aluno específico';
  }

  const tempoPadrao =
    exam?.tempoPadraoSegundos && Number(exam.tempoPadraoSegundos) > 0
      ? Math.round(Number(exam.tempoPadraoSegundos))
      : null;

  const hasUntimed = questoes.some((q) => q.tempoSegundos === null);
  const tempoTotalEstimadoSegundos =
    !hasUntimed && questoes.length > 0
      ? questoes.reduce((acc, q) => acc + Number(q.tempoSegundos || 0), 0)
      : exam?.tempoTotalEstimadoSegundos ?? null;

  const dataPubISO =
    exam?.dataLiberacaoEfetivaISO ||
    exam?.dataLiberacaoProgramadaISO ||
    exam?.dataEnvioISO ||
    exam?.dataCriacaoISO ||
    null;

  const statusRaw = String(exam?.statusLiberacao || 'LIBERADA').toUpperCase();
  const statusLiberacao: 'PROGRAMADA' | 'LIBERADA' | 'ENCERRADA' =
    statusRaw === 'PROGRAMADA' || statusRaw === 'ENCERRADA' ? statusRaw : 'LIBERADA';

  return {
    examId: String(exam?.id || ''),
    tituloProva: String(exam?.tituloProva || 'Prova Teórica'),
    tipo: exam?.tipo === 'discursiva' ? 'discursiva' : 'objetiva',
    formatoApresentacao: exam?.formatoApresentacao === 'sequencial' ? 'sequencial' : 'lista',
    professorResponsavel: String(exam?.enviadoPor || 'Professor Responsável'),
    professorId: exam?.professorId !== undefined && exam?.professorId !== null ? String(exam.professorId) : null,
    publicoAlvoTipo: pType,
    publicoAlvoLabel,
    turmaId: exam?.turmaId ? String(exam.turmaId) : null,
    turmaNome: exam?.turmaNome ? String(exam.turmaNome) : null,
    totalQuestoes: questoes.length,
    pontuacaoTotal,
    dataCriacaoISO: exam?.dataCriacaoISO ? String(exam.dataCriacaoISO) : null,
    dataPublicacaoEfetivaISO: dataPubISO ? String(dataPubISO) : null,
    dataPublicacaoLabel: dataPubISO
      ? formatIsoToPtBrDateTime(String(dataPubISO))
      : String(exam?.data || '—'),
    prazoDias: exam?.prazoDias ? Number(exam.prazoDias) : null,
    dataLimiteISO: exam?.dataLimiteISO ? String(exam.dataLimiteISO) : null,
    dataLimiteLabel: exam?.dataLimiteISO ? formatIsoToPtBrDateTime(String(exam.dataLimiteISO)) : 'Sem prazo limite',
    statusLiberacao,
    tempoPadraoSegundos: tempoPadrao,
    tempoTotalEstimadoSegundos,
    questoes,
  };
}

export function consolidateExamResults(params: {
  exam: any;
  students: any[];
  users?: any[];
  turmas?: any[];
  usuarioTurmasMap?: Map<string, string[]> | Record<string, string[]>;
  attempts?: any[];
  nowMs?: number;
}): ConsolidatedExamReport {
  const {
    exam,
    students = [],
    users = [],
    turmas = [],
    usuarioTurmasMap,
    attempts = [],
    nowMs = Date.now(),
  } = params;

  const metadata = buildExamMetadataForReport(exam);
  const usersByNumericId = new Map<string, any>();
  const usersByUid = new Map<string, any>();

  for (const u of users || []) {
    if (!u) continue;
    if (u.id !== undefined && u.id !== null) usersByNumericId.set(String(u.id).trim(), u);
    if (u.uid) usersByUid.set(String(u.uid).trim(), u);
  }

  const getUsuarioTurmaIds = (userKeyCandidates: Array<string | number | null | undefined>): string[] => {
    if (!usuarioTurmasMap) return [];
    const set = new Set<string>();
    for (const rawKey of userKeyCandidates) {
      if (rawKey === undefined || rawKey === null) continue;
      const k = String(rawKey).trim();
      if (!k) continue;
      const list =
        usuarioTurmasMap instanceof Map
          ? usuarioTurmasMap.get(k)
          : (usuarioTurmasMap as Record<string, string[]>)[k];
      if (Array.isArray(list)) {
        list.forEach((tid) => tid && set.add(String(tid).trim()));
      }
    }
    return Array.from(set);
  };

  // Deduplicate canonical students strictly by student.id
  const canonicalStudents = new Map<string, any>();
  for (const s of students || []) {
    if (!s || s.id === undefined || s.id === null) continue;
    const key = String(s.id).trim();
    if (!key) continue;
    if (!canonicalStudents.has(key)) {
      canonicalStudents.set(key, s);
    }
  }

  const studentAttemptsIndex = new Map<string, any[]>();
  const studentList = Array.from(canonicalStudents.values());

  // Index candidate attempts strictly for participantType === 'aluno'
  const examIdStr = String(exam?.id || '').trim();
  const validAttempts = (attempts || []).filter(
    (a) =>
      a &&
      String(a.examId || '').trim() === examIdStr &&
      String(a.participantType || '').toLowerCase() === 'aluno'
  );

  for (const s of studentList) {
    const sKey = String(s.id).trim();
    const userRef = s.userId ?? s.usuarioId ?? null;
    const linkedUser =
      (userRef !== null && userRef !== undefined
        ? usersByNumericId.get(String(userRef).trim()) || usersByUid.get(String(userRef).trim())
        : undefined) || null;

    const cIds = new Set<string>(
      [s.id, s.userId, s.usuarioId, linkedUser?.id, linkedUser?.uid]
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        .map((v) => String(v).trim())
    );

    const matching = validAttempts.filter(
      (a) =>
        cIds.has(String(a.participantId || '').trim()) ||
        (a.alunoId && cIds.has(String(a.alunoId).trim())) ||
        (a.userId && cIds.has(String(a.userId).trim())) ||
        (a.userUid && cIds.has(String(a.userUid).trim()))
    );
    studentAttemptsIndex.set(sKey, matching);
  }

  const consolidatedRows: ConsolidatedStudentExamResult[] = [];
  const availableTurmasMap = new Map<string, { id: string; nome: string }>();

  for (const s of studentList) {
    const userRef = s.userId ?? s.usuarioId ?? null;
    const linkedUser =
      (userRef !== null && userRef !== undefined
        ? usersByNumericId.get(String(userRef).trim()) || usersByUid.get(String(userRef).trim())
        : undefined) || null;

    if (!isStudentOperationalEligibleForExams(s, linkedUser)) {
      continue;
    }

    const usuarioTurmaIds = getUsuarioTurmaIds([userRef, linkedUser?.id, linkedUser?.uid]);
    if (!isStudentTargetedByExam(exam, s, turmas, usuarioTurmaIds)) {
      continue;
    }

    const row = consolidateSingleStudentResult({
      exam,
      questoes: metadata.questoes,
      pontuacaoMaxima: metadata.pontuacaoTotal,
      student: s,
      turmas,
      usuarioTurmaIds,
      attemptsForStudent: studentAttemptsIndex.get(String(s.id).trim()) || [],
      nowMs,
    });

    consolidatedRows.push(row);

    row.turmaIds.forEach((tid, idx) => {
      const tObj = (turmas || []).find((t) => String(t.id).trim() === tid);
      const tNome = tObj?.nome || row.turmaNomes[idx] || tid;
      if (tid && !availableTurmasMap.has(tid)) {
        availableTurmasMap.set(tid, { id: tid, nome: String(tNome) });
      }
    });
    if (row.turmaIds.length === 0) {
      row.turmaNomes.forEach((tNome) => {
        const key = `nome:${normalizeMatchText(tNome)}`;
        if (tNome && !availableTurmasMap.has(key)) {
          availableTurmasMap.set(key, { id: key, nome: tNome });
        }
      });
    }
  }

  consolidatedRows.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));

  const availableTurmas = Array.from(availableTurmasMap.values()).sort((a, b) =>
    a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
  );

  return {
    exam: metadata,
    summary: computeExamSummaryStats(consolidatedRows),
    results: consolidatedRows,
    availableTurmas,
    generatedAtISO: new Date(nowMs).toISOString(),
    serverTimeMs: nowMs,
  };
}

export function filterAndSortConsolidatedResults(
  results: ConsolidatedStudentExamResult[],
  filters: ExamResultsFilterState
): ConsolidatedStudentExamResult[] {
  const searchNorm = normalizeMatchText(filters.search);
  const turmaFilter = String(filters.turmaId || 'todas').trim();

  const filtered = (results || []).filter((item) => {
    if (searchNorm) {
      const matchName = normalizeMatchText(item.nome).includes(searchNorm);
      const matchTurma = normalizeMatchText(item.turmaDisplay).includes(searchNorm);
      const matchFaixa = normalizeMatchText(item.faixa).includes(searchNorm);
      if (!matchName && !matchTurma && !matchFaixa) return false;
    }

    if (turmaFilter && turmaFilter !== 'todas') {
      if (turmaFilter.startsWith('nome:')) {
        const targetNome = turmaFilter.slice(5);
        if (!item.turmaNomes.some((n) => normalizeMatchText(n) === targetNome)) {
          return false;
        }
      } else {
        const matchesId = item.turmaIds.some((id) => id.toLowerCase() === turmaFilter.toLowerCase());
        if (!matchesId) return false;
      }
    }

    if (filters.situacao && filters.situacao !== 'todos') {
      if (item.situacao !== filters.situacao) return false;
    }

    if (filters.desempenho && filters.desempenho !== 'todos') {
      if (item.notaObtida === null || item.pontuacaoMaxima <= 0) return false;
      const pct = (item.notaObtida / item.pontuacaoMaxima) * 100;
      if (filters.desempenho === 'aprovado_70' && pct < 70) return false;
      if (filters.desempenho === 'abaixo_70' && pct >= 70) return false;
      if (filters.desempenho === 'gabaritou' && Math.abs(item.notaObtida - item.pontuacaoMaxima) > 0.001) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sortBy) {
      case 'nome_desc':
        return b.nome.localeCompare(a.nome, 'pt-BR', { sensitivity: 'base' });
      case 'nota_desc': {
        const aScore = a.notaObtida !== null ? a.notaObtida : -Infinity;
        const bScore = b.notaObtida !== null ? b.notaObtida : -Infinity;
        if (bScore !== aScore) return bScore - aScore;
        return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
      }
      case 'nota_asc': {
        const aScore = a.notaObtida !== null ? a.notaObtida : Infinity;
        const bScore = b.notaObtida !== null ? b.notaObtida : Infinity;
        if (aScore !== bScore) return aScore - bScore;
        return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
      }
      case 'acertos_desc': {
        if (b.acertos !== a.acertos) return b.acertos - a.acertos;
        const aScore = a.notaObtida !== null ? a.notaObtida : -Infinity;
        const bScore = b.notaObtida !== null ? b.notaObtida : -Infinity;
        if (bScore !== aScore) return bScore - aScore;
        return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
      }
      case 'nome_asc':
      default:
        return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
    }
  });

  return sorted;
}

export function describeActiveResultsFilters(
  filters: ExamResultsFilterState,
  availableTurmas: Array<{ id: string; nome: string }>
): string[] {
  const parts: string[] = [];
  if (filters.search.trim()) {
    parts.push(`Busca: "${filters.search.trim()}"`);
  }
  if (filters.turmaId && filters.turmaId !== 'todas') {
    const found = availableTurmas.find((t) => t.id === filters.turmaId);
    parts.push(`Turma: ${found?.nome || filters.turmaId}`);
  }
  if (filters.situacao && filters.situacao !== 'todos') {
    parts.push(`Situação: ${getSituationLabel(filters.situacao)}`);
  }
  if (filters.desempenho && filters.desempenho !== 'todos') {
    const perfMap: Record<ExamResultsPerformanceFilter, string> = {
      todos: 'Todos',
      aprovado_70: 'Aproveitamento >= 70%',
      abaixo_70: 'Aproveitamento < 70%',
      gabaritou: 'Nota máxima (100%)',
    };
    parts.push(`Desempenho: ${perfMap[filters.desempenho]}`);
  }
  return parts;
}