import {
  Student,
  User,
  CheckinRequest,
  ClassUnit,
  TrainingSchedule,
  StudentDocumentItem,
  OperationalTask,
  CalendarEventItem,
  AchievementItem,
  StudentGoalItem,
  RenewalRecord,
  RetentionRiskStudent,
  RetentionRecord,
  SentExam,
} from '../types';
import { calculateGamificationProfile } from '../utils/gamificationEngine';
import { calculateRetentionRisks } from '../utils/retentionUtils';
import { isAlunoOperacional } from '../utils/operationalEligibility';
import { isStrictAdmin } from '../utils/authorizationUtils';
import { getSaoPauloDateInfo } from './scheduleUtils';

export type DashboardPeriod = 'hoje' | 'semana' | 'mes' | 'trimestre' | 'semestre' | 'ano' | 'custom';

export interface DashboardFilterState {
  periodo: DashboardPeriod;
  dataInicio?: string; // YYYY-MM-DD
  dataFim?: string;    // YYYY-MM-DD
  turmaId?: string;
  professorId?: string | number;
  faixa?: string;
  statusAluno?: 'todos' | 'ativos' | 'inativos';
}

export interface KPIExplanation {
  significado: string;
  calculo: string;
  periodo: string;
}

export interface ExecutiveAlert {
  id: string;
  nivel: 'urgente' | 'alto' | 'medio' | 'baixo' | 'info';
  icone: 'alert' | 'user-x' | 'file-alert' | 'calendar' | 'zap' | 'check';
  titulo: string;
  descricao: string;
  acaoTexto: string;
  targetTab: string;
  targetSubTab?: string;
  count: number;
}

export interface StudentGrowthPoint {
  label: string;
  data: string;
  baseInicial: number;
  novos: number;
  saidas: number;
  baseFinal: number;
}

export interface AttendanceEvolutionPoint {
  label: string;
  data: string;
  presencasAtual: number;
  presencasAnterior: number;
}

export interface ClassOccupationStat {
  turmaId: string;
  nomeTurma: string;
  horario: string;
  diasSemana: string;
  professorNome: string;
  capacidade: number | null;
  alunosMatriculados: number;
  ocupacaoPercent: number | null;
  frequenciaMediaPercent: number;
  alunosEmRisco: number;
}

export interface TeacherOperationalStat {
  professorId: number | string;
  professorNome: string;
  faixa?: string;
  turmasCount: number;
  alunosVinculados: number;
  presencaMediaPercent: number;
  aulasSemana: number;
  alunosEmRisco: number;
  renovacoesProximas: number;
  documentosPendentes: number;
}

export interface ExecutiveDashboardData {
  // 1. Alunos & Crescimento
  totalCadastrados: number;
  alunosAtivos: number;
  alunosInativos: number;
  novosNoPeriodo: number;
  desligadosNoPeriodo: number;
  crescimentoLiquido: number;
  crescimentoPercentual: number;
  comparativoPeriodoAnteriorNovos: number;
  evolucaoCrescimento: StudentGrowthPoint[];

  // 2. Frequência
  presencasPeriodoAtual: number;
  presencasPeriodoAnterior: number;
  variacaoPresencaPercent: number;
  presencasHoje: number;
  checkinsPendentesHoje: number;
  frequenciaMediaPercent: number;
  alunosAltaFrequencia: number;
  alunosBaixaFrequencia: number;
  evolucaoFrequencia: AttendanceEvolutionPoint[];

  // 3. Retenção & Risco (Bloco 1 Engine)
  alunosRiscoAlto: number;
  alunosRiscoMedio: number;
  alunosRiscoBaixo: number;
  alunosRecuperados: number;
  taxaRecuperacaoPercent: number;
  detalhesAlunosRisco: RetentionRiskStudent[];

  // 4. Renovações (Bloco 1)
  renovacoesVencendo7Dias: number;
  renovacoesVencendo15Dias: number;
  renovacoesVencendo30Dias: number;
  renovacoesVencendo60Dias: number;
  contratosVencidos: number;
  contratosRenovados: number;

  // 5. Documentos (Bloco 2)
  documentosPendentes: number;
  documentosEmAnalise: number;
  documentosAprovados: number;
  documentosRejeitados: number;
  documentosExpirandoOuVencidos: number;

  // 6. Fila de Tarefas (Bloco 2)
  tarefasPendentesTotal: number;
  tarefasUrgentes: number;
  tarefasAtrasadas: number;
  tarefasParaHoje: number;
  tarefasEmAndamento: number;

  // 7. Gamificação & Engajamento (Bloco 3)
  alunosAtivosGamificacao: number;
  xpTotalDistribuido: number;
  metasConcluidas: number;
  metasAtivas: number;
  conquistasDesbloqueadasTotal: number;
  maiorStreakAtual: number;

  // 8. Competições, Avaliações & Graduações
  competidoresAtivos: number;
  totalMedalhas: number;
  avaliacoesRealizadas: number;
  avaliacoesPendentes: number;
  graduacoesRecentes: number;

  // 9. Ocupação & Turmas
  totalTurmas: number;
  turmasOcupacao: ClassOccupationStat[];
  professoresDesempenho: TeacherOperationalStat[];

  // 10. Alertas Executivos & Insights de Gestão Reais
  alertasExecutivos: ExecutiveAlert[];
  insightsGestao: string[];
}

/**
 * Helper to get date boundaries for a selected period in America/Sao_Paulo
 */
export function getPeriodDateRange(period: DashboardPeriod, customStart?: string, customEnd?: string): { startStr: string; endStr: string; prevStartStr: string; prevEndStr: string; label: string } {
  const sp = getSaoPauloDateInfo();
  const format = (d: Date) => getSaoPauloDateInfo(d).dateStr;

  const today = new Date(sp.year, sp.month - 1, sp.day, 12, 0, 0);
  const todayStr = sp.dateStr;

  if (period === 'hoje') {
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    return {
      startStr: todayStr,
      endStr: todayStr,
      prevStartStr: format(yesterday),
      prevEndStr: format(yesterday),
      label: 'Hoje',
    };
  }

  if (period === 'semana') {
    const d = new Date(today);
    const day = d.getDay(); // 0 is Sun, 1 is Mon
    const diff = d.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
    const monday = new Date(d.setDate(diff));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const prevMonday = new Date(monday);
    prevMonday.setDate(monday.getDate() - 7);
    const prevSunday = new Date(sunday);
    prevSunday.setDate(sunday.getDate() - 7);

    return {
      startStr: format(monday),
      endStr: format(sunday),
      prevStartStr: format(prevMonday),
      prevEndStr: format(prevSunday),
      label: 'Esta Semana',
    };
  }

  if (period === 'mes') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1, 12, 0, 0);
    const end = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12, 0, 0);

    const prevStart = new Date(today.getFullYear(), today.getMonth() - 1, 1, 12, 0, 0);
    const prevEnd = new Date(today.getFullYear(), today.getMonth(), 0, 12, 0, 0);

    return {
      startStr: format(start),
      endStr: format(end),
      prevStartStr: format(prevStart),
      prevEndStr: format(prevEnd),
      label: 'Este Mês',
    };
  }

  if (period === 'trimestre') {
    const currentQ = Math.floor(today.getMonth() / 3);
    const start = new Date(today.getFullYear(), currentQ * 3, 1, 12, 0, 0);
    const end = new Date(today.getFullYear(), (currentQ + 1) * 3, 0, 12, 0, 0);

    const prevStart = new Date(today.getFullYear(), (currentQ - 1) * 3, 1, 12, 0, 0);
    const prevEnd = new Date(today.getFullYear(), currentQ * 3, 0, 12, 0, 0);

    return {
      startStr: format(start),
      endStr: format(end),
      prevStartStr: format(prevStart),
      prevEndStr: format(prevEnd),
      label: 'Este Trimestre',
    };
  }

  if (period === 'semestre') {
    const isFirstHalf = today.getMonth() < 6;
    const start = new Date(today.getFullYear(), isFirstHalf ? 0 : 6, 1, 12, 0, 0);
    const end = new Date(today.getFullYear(), isFirstHalf ? 6 : 12, 0, 12, 0, 0);

    const prevStart = new Date(today.getFullYear() - (isFirstHalf ? 1 : 0), isFirstHalf ? 6 : 0, 1, 12, 0, 0);
    const prevEnd = new Date(today.getFullYear() - (isFirstHalf ? 1 : 0), isFirstHalf ? 12 : 6, 0, 12, 0, 0);

    return {
      startStr: format(start),
      endStr: format(end),
      prevStartStr: format(prevStart),
      prevEndStr: format(prevEnd),
      label: 'Este Semestre',
    };
  }

  if (period === 'ano') {
    const start = new Date(today.getFullYear(), 0, 1, 12, 0, 0);
    const end = new Date(today.getFullYear(), 11, 31, 12, 0, 0);

    const prevStart = new Date(today.getFullYear() - 1, 0, 1, 12, 0, 0);
    const prevEnd = new Date(today.getFullYear() - 1, 11, 31, 12, 0, 0);

    return {
      startStr: format(start),
      endStr: format(end),
      prevStartStr: format(prevStart),
      prevEndStr: format(prevEnd),
      label: 'Este Ano',
    };
  }

  // Custom range fallback
  const cStart = customStart || todayStr;
  const cEnd = customEnd || todayStr;
  return {
    startStr: cStart,
    endStr: cEnd,
    prevStartStr: cStart,
    prevEndStr: cEnd,
    label: `${cStart} até ${cEnd}`,
  };
}

/**
 * Calculates complete management intelligence and executive analytics using ONLY existing real data
 */
export function calculateManagementIntelligence(params: {
  currentUser: User;
  students: Student[];
  users: User[];
  confirmedCheckins: CheckinRequest[];
  pendingCheckins: CheckinRequest[];
  classes: ClassUnit[];
  trainingSchedules: TrainingSchedule[];
  studentDocuments: StudentDocumentItem[];
  operationalTasks: OperationalTask[];
  calendarEvents: CalendarEventItem[];
  studentAchievements: AchievementItem[];
  studentGoals: StudentGoalItem[];
  renewalRecords: RenewalRecord[];
  retentionRecords: RetentionRecord[];
  sentExams: SentExam[];
  filters: DashboardFilterState;
}): ExecutiveDashboardData {
  const {
    currentUser,
    students,
    users,
    confirmedCheckins,
    pendingCheckins,
    classes,
    trainingSchedules,
    studentDocuments,
    operationalTasks,
    calendarEvents,
    studentAchievements,
    studentGoals,
    renewalRecords,
    retentionRecords,
    sentExams,
    filters,
  } = params;

  const isMasterAdmin = currentUser.tipo === 'admin' || isStrictAdmin(currentUser);
  const isTeacher = currentUser.tipo === 'professor' || currentUser.tipo === 'instrutor';

  // 1. Filter students according to scope and filters
  let scopedStudents = students.filter((s) => isAlunoOperacional(s, users));

  // Teacher scope restriction
  if (isTeacher) {
    scopedStudents = scopedStudents.filter((s) => {
      const isResp =
        s.professorResponsavelId === currentUser.id ||
        (s as any).professorId === currentUser.id ||
        (Boolean(s.professorResponsavelNome) &&
          Boolean(currentUser.nome) &&
          s.professorResponsavelNome!.trim().toLowerCase() === currentUser.nome.trim().toLowerCase());
      return isResp;
    });
  }

  // Apply UI Filters
  if (filters.turmaId && filters.turmaId !== 'todas') {
    const fTurmaLower = filters.turmaId.toLowerCase();
    scopedStudents = scopedStudents.filter(
      (s) =>
        (Array.isArray(s.turmaIds) && s.turmaIds.includes(filters.turmaId!)) ||
        (Array.isArray(s.turmas) && s.turmas.some((t) => t.toLowerCase().includes(fTurmaLower))) ||
        s.turmaId === filters.turmaId ||
        s.turma?.toLowerCase().includes(fTurmaLower)
    );
  }

  if (filters.professorId && filters.professorId !== 'todos') {
    scopedStudents = scopedStudents.filter(
      (s) => String(s.professorResponsavelId) === String(filters.professorId) ||
             (s.professorResponsavelNome && String(s.professorResponsavelNome).toLowerCase().includes(String(filters.professorId).toLowerCase()))
    );
  }

  if (filters.faixa && filters.faixa !== 'todas') {
    scopedStudents = scopedStudents.filter(
      (s) => (s.faixa || s.graduacao || '').toLowerCase().includes(filters.faixa.toLowerCase())
    );
  }

  if (filters.statusAluno === 'ativos') {
    scopedStudents = scopedStudents.filter((s) => s.ativo !== false);
  } else if (filters.statusAluno === 'inativos') {
    scopedStudents = scopedStudents.filter((s) => s.ativo === false);
  }

  const scopedStudentIds = new Set(scopedStudents.map((s) => s.id));

  // Period Date Range
  const { startStr, endStr, prevStartStr, prevEndStr } = getPeriodDateRange(
    filters.periodo,
    filters.dataInicio,
    filters.dataFim
  );

  const todayStr = getSaoPauloDateInfo().dateStr;

  // 1. Alunos Base Indicators
  const totalCadastrados = scopedStudents.length;
  const alunosAtivos = scopedStudents.filter((s) => s.ativo !== false).length;
  const alunosInativos = scopedStudents.filter((s) => s.ativo === false).length;

  // New students in current period vs previous period
  const getStudentCreationDate = (s: Student): string => {
    const isInvalidOrOldMock = (d?: string) => !d || d.startsWith('2025-01-01') || d.startsWith('2020-') || d.length < 8;

    // 1. Check direct student properties - prioritize dataCadastro / createdAt over training start date
    if (s.dataCadastro && !isInvalidOrOldMock(s.dataCadastro)) {
      return s.dataCadastro.slice(0, 10);
    }
    if (s.createdAt && !isInvalidOrOldMock(s.createdAt)) {
      return s.createdAt.slice(0, 10);
    }
    if (s.dataAprovacao && !isInvalidOrOldMock(s.dataAprovacao)) {
      return s.dataAprovacao.slice(0, 10);
    }

    // 2. Cross-reference with User if available
    if (users && users.length > 0) {
      const u = users.find((user) =>
        (s.usuarioId && Number(user.id) === Number(s.usuarioId)) ||
        (s.id && Number(user.id) === Number(s.id)) ||
        (s.cpf && user.cpf && s.cpf.replace(/\D/g, '') === user.cpf.replace(/\D/g, '')) ||
        (s.email && user.email && s.email.toLowerCase().trim() === user.email.toLowerCase().trim())
      );
      if (u) {
        if (u.dataCadastro && !isInvalidOrOldMock(u.dataCadastro)) return u.dataCadastro.slice(0, 10);
        if (u.createdAt && !isInvalidOrOldMock(u.createdAt)) return u.createdAt.slice(0, 10);
        if (u.dataAprovacao && !isInvalidOrOldMock(u.dataAprovacao)) return u.dataAprovacao.slice(0, 10);
        if (u.dataInscricao && !isInvalidOrOldMock(u.dataInscricao)) return u.dataInscricao.slice(0, 10);
        if ((u as any).dataInicioTreino && !isInvalidOrOldMock((u as any).dataInicioTreino)) return (u as any).dataInicioTreino.slice(0, 10);
      }
    }

    // 3. Fallback to dataInicioTreino if registration date was not registered
    if (s.dataInicioTreino && !isInvalidOrOldMock(s.dataInicioTreino)) {
      return s.dataInicioTreino.slice(0, 10);
    }

    // 4. If student has checkins recorded, use the date of the earliest check-in
    if (Array.isArray(s.checkins) && s.checkins.length > 0) {
      const sorted = [...s.checkins].filter((d) => Boolean(d) && !isInvalidOrOldMock(d)).sort();
      if (sorted[0]) return sorted[0].slice(0, 10);
    }
    const studentCheckins = confirmedCheckins.filter(
      (c) => (c.alunoId === s.id || Number(c.alunoId) === s.id || (s.usuarioId && (c as any).usuarioId === s.usuarioId)) && c.data
    );
    if (studentCheckins.length > 0) {
      const sorted = studentCheckins.map((c) => c.data!.slice(0, 10)).sort();
      if (sorted[0]) return sorted[0];
    }

    // 5. Default to todayStr so recent registrations without historical dates count in the current cycle
    return todayStr;
  };

  const novosNoPeriodo = scopedStudents.filter((s) => {
    const d = getStudentCreationDate(s);
    return d >= startStr && d <= endStr;
  }).length;

  const comparativoPeriodoAnteriorNovos = scopedStudents.filter((s) => {
    const d = getStudentCreationDate(s);
    return d >= prevStartStr && d <= prevEndStr;
  }).length;

  // Cancelled/desligados (inactive students)
  const desligadosNoPeriodo = scopedStudents.filter((s) => {
    if (s.ativo !== false) return false;
    const d = getStudentCreationDate(s);
    return d <= endStr;
  }).length;

  const crescimentoLiquido = novosNoPeriodo - desligadosNoPeriodo;
  const baseInicialCalc = Math.max(0, totalCadastrados - novosNoPeriodo + desligadosNoPeriodo);
  let crescimentoPercentual = baseInicialCalc > 0
    ? Math.round((crescimentoLiquido / baseInicialCalc) * 1000) / 10
    : novosNoPeriodo > 0 ? 100 : 0;
  if (Math.abs(crescimentoPercentual) === 0) crescimentoPercentual = 0;

  // Monthly Growth Chart Data (Last 6 months)
  const evolucaoCrescimento: StudentGrowthPoint[] = [];
  const nowMonth = new Date().getMonth();
  const nowYear = new Date().getFullYear();
  const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  for (let i = 5; i >= 0; i--) {
    const targetDate = new Date(nowYear, nowMonth - i, 1, 12, 0, 0);
    const mYear = targetDate.getFullYear();
    const mNum = targetDate.getMonth();
    const mLabel = `${monthNames[mNum]}/${String(mYear).slice(2)}`;
    const mStartStr = `${mYear}-${String(mNum + 1).padStart(2, '0')}-01`;
    const mEnd = new Date(mYear, mNum + 1, 0, 12, 0, 0);
    const mEndStr = `${mYear}-${String(mNum + 1).padStart(2, '0')}-${String(mEnd.getDate()).padStart(2, '0')}`;

    const novosM = scopedStudents.filter((s) => {
      const d = getStudentCreationDate(s);
      return d >= mStartStr && d <= mEndStr;
    }).length;

    const saidasM = scopedStudents.filter((s) => {
      return s.ativo === false && getStudentCreationDate(s) <= mEndStr;
    }).length;

    // Cumulative active at month end
    const baseFinalM = scopedStudents.filter((s) => {
      const d = getStudentCreationDate(s);
      return d <= mEndStr && s.ativo !== false;
    }).length;

    const baseInicialM = Math.max(0, baseFinalM - novosM + saidasM);

    evolucaoCrescimento.push({
      label: mLabel,
      data: mStartStr,
      baseInicial: baseInicialM,
      novos: novosM,
      saidas: saidasM,
      baseFinal: baseFinalM,
    });
  }

  // 2. Frequência Indicators (Unified from confirmedCheckins + individual student.checkins)
  const validCheckinMap = new Map<string, { alunoId: number; data: string; hora?: string }>();

  confirmedCheckins.forEach((c) => {
    if (!c.data) return;
    const aId = Number(c.alunoId);
    const cleanDate = c.data.slice(0, 10);
    const hora = (c as any).horario || (c as any).dataHora || c.data;
    const uId = (c as any).usuarioId || (c as any).userId;
    if (scopedStudentIds.has(aId)) {
      const key = `${aId}_${cleanDate}_${hora}`;
      validCheckinMap.set(key, { alunoId: aId, data: cleanDate, hora });
    } else if (uId) {
      const matchS = scopedStudents.find((s) => s.usuarioId === uId || s.usuarioId === Number(uId));
      if (matchS) {
        const key = `${matchS.id}_${cleanDate}_${hora}`;
        validCheckinMap.set(key, { alunoId: matchS.id, data: cleanDate, hora });
      }
    }
  });

  // Also include student.checkins array
  scopedStudents.forEach((s) => {
    if (Array.isArray(s.checkins)) {
      s.checkins.forEach((d) => {
        if (!d || typeof d !== 'string') return;
        const cleanDate = d.slice(0, 10);
        const key = `${s.id}_${cleanDate}`;
        if (!validCheckinMap.has(key)) {
          validCheckinMap.set(key, { alunoId: s.id, data: cleanDate });
        }
      });
    }
  });

  const validCheckinList = Array.from(validCheckinMap.values());
  const validCheckins = validCheckinList;

  const presencasPeriodoAtual = validCheckinList.filter((c) => c.data >= startStr && c.data <= endStr).length;
  const presencasPeriodoAnterior = validCheckinList.filter((c) => c.data >= prevStartStr && c.data <= prevEndStr).length;

  const variacaoPresencaPercent = presencasPeriodoAnterior > 0
    ? Math.round(((presencasPeriodoAtual - presencasPeriodoAnterior) / presencasPeriodoAnterior) * 1000) / 10
    : presencasPeriodoAtual > 0 ? 100 : 0;

  const presencasHoje = validCheckinList.filter((c) => c.data === todayStr).length;
  const checkinsPendentesHoje = pendingCheckins.filter((c) => scopedStudentIds.has(Number(c.alunoId))).length;

  // Calculate high vs low frequency students
  let alunosAltaFrequencia = 0;
  let alunosBaixaFrequencia = 0;

  scopedStudents.forEach((s) => {
    const sCheckinsCount = validCheckinList.filter((c) => c.alunoId === s.id).length;
    if (sCheckinsCount >= 10) alunosAltaFrequencia++;
    else if (sCheckinsCount <= 2 && s.ativo !== false) alunosBaixaFrequencia++;
  });

  const frequenciaMediaPercent = totalCadastrados > 0
    ? Math.min(100, Math.round((presencasPeriodoAtual / Math.max(1, totalCadastrados * 4)) * 100))
    : 0;

  // Attendance Evolution (Monthly breakdown)
  const evolucaoFrequencia: AttendanceEvolutionPoint[] = [];
  for (let i = 5; i >= 0; i--) {
    const targetDate = new Date(nowYear, nowMonth - i, 1, 12, 0, 0);
    const mYear = targetDate.getFullYear();
    const mNum = targetDate.getMonth();
    const mLabel = `${monthNames[mNum]}/${String(mYear).slice(2)}`;
    const mStartStr = `${mYear}-${String(mNum + 1).padStart(2, '0')}-01`;
    const mEnd = new Date(mYear, mNum + 1, 0, 12, 0, 0);
    const mEndStr = `${mYear}-${String(mNum + 1).padStart(2, '0')}-${String(mEnd.getDate()).padStart(2, '0')}`;

    // Prev year same month comparison
    const pmStartStr = `${mYear - 1}-${String(mNum + 1).padStart(2, '0')}-01`;
    const pmEnd = new Date(mYear - 1, mNum + 1, 0, 12, 0, 0);
    const pmEndStr = `${mYear - 1}-${String(mNum + 1).padStart(2, '0')}-${String(pmEnd.getDate()).padStart(2, '0')}`;

    const presCurr = validCheckinList.filter((c) => c.data >= mStartStr && c.data <= mEndStr).length;
    const presPrev = validCheckinList.filter((c) => c.data >= pmStartStr && c.data <= pmEndStr).length;

    evolucaoFrequencia.push({
      label: mLabel,
      data: mStartStr,
      presencasAtual: presCurr,
      presencasAnterior: presPrev,
    });
  }

  // 3. Retenção & Risco (Using existing Block 1 Retention Engine)
  const retentionEvaluated = calculateRetentionRisks(
    scopedStudents,
    users,
    classes,
    retentionRecords as any
  );

  const alunosRiscoAlto = retentionEvaluated.filter((r) => r.nivelRisco === 'alto').length;
  const alunosRiscoMedio = retentionEvaluated.filter((r) => r.nivelRisco === 'medio').length;
  const alunosRiscoBaixo = retentionEvaluated.filter((r) => r.nivelRisco === 'baixo').length;

  const alunosRecuperados = retentionRecords.filter((r) => (r as any).statusFinal === 'recuperado' || (r as any).status === 'recuperado').length;
  const totalRiscoIdentificado = retentionRecords.length || (alunosRiscoAlto + alunosRiscoMedio + alunosRecuperados);
  const taxaRecuperacaoPercent = totalRiscoIdentificado > 0
    ? Math.round((alunosRecuperados / totalRiscoIdentificado) * 100)
    : 0;

  // 4. Renovações (Block 1)
  let renovacoesVencendo7Dias = 0;
  let renovacoesVencendo15Dias = 0;
  let renovacoesVencendo30Dias = 0;
  let renovacoesVencendo60Dias = 0;
  let contratosVencidos = 0;
  let contratosRenovados = 0;

  renewalRecords.forEach((r) => {
    if (!scopedStudentIds.has(r.alunoId) && scopedStudents.length > 0) return;
    if (r.status === 'vencido') contratosVencidos++;
    else if (r.status === 'renovado') contratosRenovados++;
    else if (r.diasRestantes <= 7 && r.diasRestantes >= 0) renovacoesVencendo7Dias++;
    else if (r.diasRestantes <= 15 && r.diasRestantes > 7) renovacoesVencendo15Dias++;
    else if (r.diasRestantes <= 30 && r.diasRestantes > 15) renovacoesVencendo30Dias++;
    else if (r.diasRestantes <= 60 && r.diasRestantes > 30) renovacoesVencendo60Dias++;
  });

  // 5. Documentos (Block 2)
  const scopedDocs = studentDocuments.filter((d) => scopedStudentIds.has(d.alunoId));
  const documentosPendentes = scopedDocs.filter((d) => d.status === 'pendente').length;
  const documentosEmAnalise = scopedDocs.filter((d) => d.status === 'em_analise').length;
  const documentosAprovados = scopedDocs.filter((d) => d.status === 'aprovado').length;
  const documentosRejeitados = scopedDocs.filter((d) => d.status === 'rejeitado').length;
  const documentosExpirandoOuVencidos = scopedDocs.filter((d) => d.validadeStatus === 'vencido' || d.validadeStatus === 'a_vencer').length;

  // 6. Fila de Tarefas (Block 2)
  const scopedTasks = operationalTasks.filter((t) => {
    if (isTeacher && t.responsavelId && String(t.responsavelId) !== String(currentUser.id)) {
      return false;
    }
    if (t.alunoId && !scopedStudentIds.has(t.alunoId)) {
      return false;
    }
    return true;
  });

  const tarefasPendentesTotal = scopedTasks.filter((t) => t.status === 'pendente' || t.status === 'em_andamento').length;
  const tarefasUrgentes = scopedTasks.filter((t) => (t.prioridade === 'urgente' || t.prioridade === 'alta') && t.status !== 'concluida').length;
  const tarefasAtrasadas = scopedTasks.filter((t) => {
    if (t.status === 'concluida' || !t.dataVencimento) return false;
    return t.dataVencimento < todayStr;
  }).length;
  const tarefasParaHoje = scopedTasks.filter((t) => {
    if (t.status === 'concluida' || !t.dataVencimento) return false;
    return t.dataVencimento === todayStr;
  }).length;
  const tarefasEmAndamento = scopedTasks.filter((t) => t.status === 'em_andamento').length;

  // 7. Gamificação & Engajamento (Block 3 - Gamification Engine)
  let xpTotalDistribuido = 0;
  let maiorStreakAtual = 0;
  let alunosAtivosGamificacao = 0;

  scopedStudents.forEach((s) => {
    const studentDates = validCheckins
      .filter((c) => Number(c.alunoId) === s.id && c.data)
      .map((c) => c.data!);

    const studentGoalsList = studentGoals.filter((g) => g.alunoId === s.id);
    const studentAchievementsList = studentAchievements.filter((a) => a.alunoId === s.id);

    const prof = calculateGamificationProfile(
      s,
      studentDates,
      [],
      studentGoalsList,
      studentAchievementsList
    );

    xpTotalDistribuido += prof.xpTotal;
    if (prof.streakSemanas > maiorStreakAtual) {
      maiorStreakAtual = prof.streakSemanas;
    }
    if (prof.xpTotal > 0 || prof.totalTreinos > 0) {
      alunosAtivosGamificacao++;
    }
  });

  const metasConcluidas = studentGoals.filter((g) => g.status === 'concluida' && scopedStudentIds.has(g.alunoId)).length;
  const metasAtivas = studentGoals.filter((g) => g.status === 'em_andamento' && scopedStudentIds.has(g.alunoId)).length;
  const conquistasDesbloqueadasTotal = studentAchievements.filter((a) => a.desbloqueado && (!a.alunoId || scopedStudentIds.has(a.alunoId))).length;

  // 8. Competições, Avaliações & Graduações
  let competidoresAtivos = 0;
  let totalMedalhas = 0;

  scopedStudents.forEach((s) => {
    const medals = (s.medalhasOuro || 0) + (s.medalhasPrata || 0) + (s.medalhasBronze || 0);
    totalMedalhas += medals;
    if ((s.pontosCompeticao && s.pontosCompeticao > 0) || medals > 0) {
      competidoresAtivos++;
    }
  });

  const isStaffTarget = (e: SentExam) => {
    const pt = String(e.publicoAlvoTipo || '');
    const aid = String(e.alunoId || '');
    return (
      pt === 'todos_professores' ||
      pt === 'todos_instrutores' ||
      pt === 'todos_professores_instrutores' ||
      pt === 'profissionais_selecionados' ||
      aid === 'professores_todos' ||
      aid === 'instrutores_todos' ||
      aid === 'equipe_todos' ||
      aid === 'profissionais_selecionados' ||
      aid.startsWith('staff:')
    );
  };
  const avaliacoesRealizadas = sentExams.filter((e) => !isStaffTarget(e) && (typeof e.alunoId === 'number' ? scopedStudentIds.has(e.alunoId) : false) && (e as any).status !== 'pendente').length;
  const avaliacoesPendentes = sentExams.filter((e) => !isStaffTarget(e) && (typeof e.alunoId === 'number' ? scopedStudentIds.has(e.alunoId) : false) && (e as any).status === 'pendente').length;
  const graduacoesRecentes = scopedStudents.filter((s) => {
    if (Array.isArray(s.historicoGraduacoes) && s.historicoGraduacoes.length > 0) {
      const lastGrad = s.historicoGraduacoes[s.historicoGraduacoes.length - 1];
      const gradDate = lastGrad?.data || (lastGrad as any)?.dataGraduacao || '';
      return gradDate >= startStr && gradDate <= endStr;
    }
    return false;
  }).length;

  // 9. Ocupação de Turmas
  const turmasOcupacao: ClassOccupationStat[] = classes.map((c) => {
    const classAlunos = scopedStudents.filter((s) => {
      if (Array.isArray(s.turmaIds) && s.turmaIds.includes(c.id)) return true;
      if (Array.isArray(s.turmas) && s.turmas.some((t) => t.toLowerCase() === c.nome.toLowerCase())) return true;
      const sTurma = (s.turma || s.turmaId || '').toLowerCase();
      return sTurma.includes(c.nome.toLowerCase()) || s.turmaId === c.id;
    });

    const enrolled = classAlunos.length;
    const rawCap = (c as any).capacidade ?? (c as any).lotacaoMaxima ?? (c as any).limiteAlunos ?? null;
    const cap = typeof rawCap === 'number' && rawCap > 0 ? rawCap : null;
    const ocupacaoPercent = cap !== null && cap > 0 ? Math.min(100, Math.round((enrolled / cap) * 100)) : null;

    // Presenças da turma
    const turmaCheckins = validCheckins.filter((chk) => classAlunos.some((ca) => ca.id === Number(chk.alunoId)));
    const freqMedia = enrolled > 0
      ? Math.min(100, Math.round((turmaCheckins.length / Math.max(1, enrolled * 4)) * 100))
      : 0;

    const riscoTurma = retentionEvaluated.filter((r) => classAlunos.some((ca) => ca.id === r.alunoId) && r.nivelRisco === 'alto').length;

    return {
      turmaId: c.id,
      nomeTurma: c.nome,
      horario: c.horario || '19:00',
      diasSemana: c.diaSemana || 'Segunda a Sexta',
      professorNome: c.professorResponsavelNome || c.professorNome || 'Professor Responsável',
      capacidade: cap,
      alunosMatriculados: enrolled,
      ocupacaoPercent,
      frequenciaMediaPercent: freqMedia,
      alunosEmRisco: riscoTurma,
    };
  });

  // 10. Desempenho Operacional dos Professores
  const uniqueTeachers = users.filter((u) => u.tipo === 'professor' || u.tipo === 'instrutor');
  const professoresDesempenho: TeacherOperationalStat[] = uniqueTeachers.map((prof) => {
    const profStudents = scopedStudents.filter(
      (s) =>
        s.professorResponsavelId === prof.id ||
        (s.professorResponsavelNome && s.professorResponsavelNome.toLowerCase().includes(prof.nome.toLowerCase()))
    );

    const profTurmas = classes.filter(
      (c) =>
        c.professorResponsavelId === prof.id ||
        (c.professorResponsavelNome && c.professorResponsavelNome.toLowerCase().includes(prof.nome.toLowerCase()))
    );

    const profSchedules = trainingSchedules.filter(
      (sch) =>
        (sch as any).professorId === prof.id ||
        (sch.professorNome && sch.professorNome.toLowerCase().includes(prof.nome.toLowerCase()))
    );

    const profCheckins = validCheckins.filter((chk) => profStudents.some((ps) => ps.id === Number(chk.alunoId)));
    const presencaMedia = profStudents.length > 0
      ? Math.min(100, Math.round((profCheckins.length / Math.max(1, profStudents.length * 4)) * 100))
      : 0;

    const riscoCount = retentionEvaluated.filter((r) => profStudents.some((ps) => ps.id === r.alunoId) && r.nivelRisco === 'alto').length;
    const renovacoesCount = renewalRecords.filter((rn) => profStudents.some((ps) => ps.id === rn.alunoId) && rn.diasRestantes <= 30).length;
    const docsCount = studentDocuments.filter((d) => profStudents.some((ps) => ps.id === d.alunoId) && d.status === 'pendente').length;

    return {
      professorId: prof.id,
      professorNome: prof.nome,
      faixa: prof.faixa || prof.graduacao || 'Faixa Preta',
      turmasCount: profTurmas.length,
      alunosVinculados: profStudents.length,
      presencaMediaPercent: presencaMedia,
      aulasSemana: profSchedules.length,
      alunosEmRisco: riscoCount,
      renovacoesProximas: renovacoesCount,
      documentosPendentes: docsCount,
    };
  });

  // 11. Alertas Executivos Reais
  const alertasExecutivos: ExecutiveAlert[] = [];

  if (alunosRiscoAlto > 0) {
    alertasExecutivos.push({
      id: 'alert-retention-high',
      nivel: 'urgente',
      icone: 'user-x',
      titulo: `${alunosRiscoAlto} ${alunosRiscoAlto === 1 ? 'aluno em risco alto' : 'alunos em risco alto de evasão'}`,
      descricao: 'Alunos sem treinar há mais de 14 dias ou com queda drástica de presença identificados pelo motor preditivo.',
      acaoTexto: 'Ver Alunos em Risco',
      targetTab: 'gestaoInteligencia',
      targetSubTab: 'retencao',
      count: alunosRiscoAlto,
    });
  }

  if (renovacoesVencendo7Dias > 0) {
    alertasExecutivos.push({
      id: 'alert-renewal-7',
      nivel: 'alto',
      icone: 'alert',
      titulo: `${renovacoesVencendo7Dias} ${renovacoesVencendo7Dias === 1 ? 'contrato vencendo em 7 dias' : 'contratos vencendo em até 7 dias'}`,
      descricao: 'Alunos que necessitam de contato imediato para renovação de matrícula antes do vencimento.',
      acaoTexto: 'Acessar Renovações',
      targetTab: 'gestaoInteligencia',
      targetSubTab: 'retencao',
      count: renovacoesVencendo7Dias,
    });
  }

  if (tarefasAtrasadas > 0) {
    alertasExecutivos.push({
      id: 'alert-tasks-late',
      nivel: 'urgente',
      icone: 'calendar',
      titulo: `${tarefasAtrasadas} ${tarefasAtrasadas === 1 ? 'tarefa operacional atrasada' : 'tarefas operacionais atrasadas'}`,
      descricao: 'Pendências com prazo expirado na Fila de Tarefas que demandam resolução administrativa imediata.',
      acaoTexto: 'Abrir Fila de Tarefas',
      targetTab: 'filaTarefas',
      count: tarefasAtrasadas,
    });
  }

  if (documentosPendentes > 0) {
    alertasExecutivos.push({
      id: 'alert-docs-pending',
      nivel: 'medio',
      icone: 'file-alert',
      titulo: `${documentosPendentes} ${documentosPendentes === 1 ? 'documento aguardando envio' : 'documentos aguardando envio do aluno'}`,
      descricao: 'Solicitações de atestado médico, RG ou contratos aguardando upload pelos atletas.',
      acaoTexto: 'Central de Documentos',
      targetTab: 'centralDocumentos',
      count: documentosPendentes,
    });
  }

  if (documentosEmAnalise > 0) {
    alertasExecutivos.push({
      id: 'alert-docs-analysis',
      nivel: 'medio',
      icone: 'file-alert',
      titulo: `${documentosEmAnalise} ${documentosEmAnalise === 1 ? 'documento em análise' : 'documentos aguardando aprovação'}`,
      descricao: 'Arquivos enviados pelos alunos que aguardam validação e aprovação do administrador.',
      acaoTexto: 'Revisar Documentos',
      targetTab: 'centralDocumentos',
      count: documentosEmAnalise,
    });
  }

  if (alunosRecuperados > 0) {
    alertasExecutivos.push({
      id: 'alert-recovered',
      nivel: 'info',
      icone: 'check',
      titulo: `${alunosRecuperados} ${alunosRecuperados === 1 ? 'aluno recuperado com sucesso' : 'alunos recuperados com sucesso'}`,
      descricao: 'Alunos que estavam em risco e retornaram aos tatames após as ações de retenção do Bloco 1.',
      acaoTexto: 'Ver Histórico',
      targetTab: 'gestaoInteligencia',
      targetSubTab: 'retencao',
      count: alunosRecuperados,
    });
  }

  // 12. Insights de Gestão Objetivos (Derivados puramente de dados reais)
  const insightsGestao: string[] = [];

  // Insight 1: Crescimento
  if (crescimentoLiquido > 0) {
    insightsGestao.push(`Sua base registrou saldo positivo de +${crescimentoLiquido} ${crescimentoLiquido === 1 ? 'aluno' : 'alunos'} no período selecionado (${crescimentoPercentual >= 0 ? '+' : ''}${crescimentoPercentual}%).`);
  } else if (crescimentoLiquido < 0) {
    insightsGestao.push(`Atenção: A base teve decréscimo líquido de ${crescimentoLiquido} ${Math.abs(crescimentoLiquido) === 1 ? 'aluno' : 'alunos'} no período.`);
  } else if (totalCadastrados > 0) {
    insightsGestao.push(`Base estável: O número de novos ingressantes igualou as saídas no período analisado.`);
  }

  // Insight 2: Frequência
  if (presencasPeriodoAtual > presencasPeriodoAnterior && presencasPeriodoAnterior > 0) {
    insightsGestao.push(`O volume total de presenças aumentou +${variacaoPresencaPercent}% em relação ao período anterior.`);
  } else if (presencasPeriodoAtual < presencasPeriodoAnterior && presencasPeriodoAnterior > 0) {
    insightsGestao.push(`Alerta de Frequência: As presenças diminuíram ${Math.abs(variacaoPresencaPercent)}% em comparação ao período anterior.`);
  }

  // Insight 3: Risco de Evasão
  if (alunosRiscoAlto > 0 && renovacoesVencendo15Dias > 0) {
    insightsGestao.push(`${alunosRiscoAlto} ${alunosRiscoAlto === 1 ? 'aluno está' : 'alunos estão'} em risco alto e ${renovacoesVencendo15Dias} possuem contrato vencendo em até 15 dias.`);
  } else if (alunosRiscoAlto > 0) {
    insightsGestao.push(`${alunosRiscoAlto} ${alunosRiscoAlto === 1 ? 'aluno requer' : 'alunos requerem'} contato preventivo de retenção antes do abandono do tatame.`);
  }

  // Insight 4: Ocupação de Turmas
  const validOccTurmas = turmasOcupacao.filter((t) => t.capacidade !== null && t.ocupacaoPercent !== null);
  const highestOccTurma = [...validOccTurmas].sort((a, b) => (b.ocupacaoPercent ?? 0) - (a.ocupacaoPercent ?? 0))[0];
  if (highestOccTurma && highestOccTurma.ocupacaoPercent !== null && highestOccTurma.ocupacaoPercent >= 80) {
    insightsGestao.push(`A turma "${highestOccTurma.nomeTurma}" atingiu ${highestOccTurma.ocupacaoPercent}% de ocupação (${highestOccTurma.alunosMatriculados}/${highestOccTurma.capacidade} vagas).`);
  }

  const lowestOccTurma = [...validOccTurmas].sort((a, b) => (a.ocupacaoPercent ?? 0) - (b.ocupacaoPercent ?? 0))[0];
  if (lowestOccTurma && lowestOccTurma.ocupacaoPercent !== null && lowestOccTurma.ocupacaoPercent < 40 && validOccTurmas.length > 1) {
    insightsGestao.push(`A turma "${lowestOccTurma.nomeTurma}" possui baixa ocupação atual (${lowestOccTurma.ocupacaoPercent}%), ideal para direcionamento de novas matrículas.`);
  }

  // Insight 5: Engajamento & Gamificação
  if (alunosAtivosGamificacao > 0 && totalCadastrados > 0) {
    const engajamentoPercent = Math.round((alunosAtivosGamificacao / totalCadastrados) * 100);
    insightsGestao.push(`${engajamentoPercent}% dos alunos cadastrados estão ativamente engajados na gamificação com XP acumulado ou metas em progresso.`);
  }

  return {
    totalCadastrados,
    alunosAtivos,
    alunosInativos,
    novosNoPeriodo,
    desligadosNoPeriodo,
    crescimentoLiquido,
    crescimentoPercentual,
    comparativoPeriodoAnteriorNovos,
    evolucaoCrescimento,

    presencasPeriodoAtual,
    presencasPeriodoAnterior,
    variacaoPresencaPercent,
    presencasHoje,
    checkinsPendentesHoje,
    frequenciaMediaPercent,
    alunosAltaFrequencia,
    alunosBaixaFrequencia,
    evolucaoFrequencia,

    alunosRiscoAlto,
    alunosRiscoMedio,
    alunosRiscoBaixo,
    alunosRecuperados,
    taxaRecuperacaoPercent,
    detalhesAlunosRisco: retentionEvaluated,

    renovacoesVencendo7Dias,
    renovacoesVencendo15Dias,
    renovacoesVencendo30Dias,
    renovacoesVencendo60Dias,
    contratosVencidos,
    contratosRenovados,

    documentosPendentes,
    documentosEmAnalise,
    documentosAprovados,
    documentosRejeitados,
    documentosExpirandoOuVencidos,

    tarefasPendentesTotal,
    tarefasUrgentes,
    tarefasAtrasadas,
    tarefasParaHoje,
    tarefasEmAndamento,

    alunosAtivosGamificacao,
    xpTotalDistribuido,
    metasConcluidas,
    metasAtivas,
    conquistasDesbloqueadasTotal,
    maiorStreakAtual,

    competidoresAtivos,
    totalMedalhas,
    avaliacoesRealizadas,
    avaliacoesPendentes,
    graduacoesRecentes,

    totalTurmas: classes.length,
    turmasOcupacao,
    professoresDesempenho,

    alertasExecutivos,
    insightsGestao,
  };
}
