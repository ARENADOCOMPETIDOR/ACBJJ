import {
  Student,
  CheckinRequest,
  ClassUnit,
  EvaluationCycle,
  EvaluationSettings,
  StudentEvaluationRecord,
  SentExam,
} from '../../types';
import { getSaoPauloDateInfo } from '../../utils/scheduleUtils';
import { getStudentEffectiveCutoffDate, SYSTEM_LAUNCH_DATE } from '../../utils/operationalEligibility';
import { getExamReleaseStatus, isExamAssignedToStudent, isStaffOnlyExam } from '../../utils/examUtils';
import {
  CRITERIOS_OFICIAIS,
  sanitizarEProtegerCriterios,
  isCriterioOficial,
  isCriterioExpurgado,
  criarCriterioManual,
  restaurarCriteriosOficiais,
} from './criteriosProtegidos';

export {
  CRITERIOS_OFICIAIS,
  sanitizarEProtegerCriterios,
  isCriterioOficial,
  isCriterioExpurgado,
  criarCriterioManual,
  restaurarCriteriosOficiais,
};

export const DEFAULT_EVALUATION_SETTINGS: EvaluationSettings = {
  notaMinima: 7.0,
  frequenciaMinima: 75,
  criterios: [...CRITERIOS_OFICIAIS],
};

export const DEFAULT_INITIAL_CYCLE: EvaluationCycle = {
  id: 'ciclo-2026-2',
  nome: '2º Semestre 2026',
  status: 'ativo',
  dataInicio: '2026-08-01',
};

export const safeStorageParse = <T>(key: string, fallback: T): T => {
  try {
    const item = localStorage.getItem(key);
    if (item) {
      return JSON.parse(item);
    }
  } catch (err) {
    console.warn(`Error reading ${key} from localStorage:`, err);
  }
  return fallback;
};

/**
 * State of theoretical exam for a student in the cycle:
 * - 'sem_prova': No theoretical exam published/assigned in this cycle
 * - 'disponivel_nao_feita': Exam published, but student hasn't submitted answers
 * - 'aguardando_correcao': Student submitted discursive exam, awaiting teacher's grading
 * - 'concluida': Exam submitted and graded (or auto-graded objective exam)
 */
export type ProvaTeoricaState = 
  | 'sem_prova' 
  | 'disponivel_nao_feita' 
  | 'aguardando_correcao' 
  | 'concluida';

export interface DetalheProvaTeorica {
  id: number;
  titulo: string;
  tipo: 'objetiva' | 'discursiva';
  nota: number | null;
  pontuacaoTotal: number;
  status: 'CONCLUÍDA' | 'AGUARDANDO_CORREÇÃO' | 'PENDENTE';
  statusTexto: string;
}

/**
 * Checks if an exam belongs to the given evaluation cycle.
 * Matches explicit cicloId or falls back to date range matching.
 */
export const isExamInCycle = (
  exam: SentExam,
  activeCycle?: EvaluationCycle | { id: string; dataInicio?: string; dataFim?: string; nome?: string }
): boolean => {
  if (!activeCycle) return true;

  // 1. Explicit cicloId match
  if (exam.cicloId) {
    return exam.cicloId === activeCycle.id;
  }

  // 2. Date fallback if exam doesn't have explicit cicloId
  if (!exam.data) return false;

  // Parse exam date (supports 'YYYY-MM-DD', 'DD/MM/YYYY', 'DD/MM/YYYY HH:mm:ss', etc.)
  let examDateIso = '';
  if (exam.data.includes('/')) {
    const parts = exam.data.split(' ')[0].split('/');
    if (parts.length === 3) {
      const day = parts[0].padStart(2, '0');
      const month = parts[1].padStart(2, '0');
      const year = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
      examDateIso = `${year}-${month}-${day}`;
    }
  } else {
    examDateIso = exam.data.slice(0, 10);
  }

  if (!examDateIso || examDateIso.length < 10) return false;

  const cycleStart = activeCycle.dataInicio || '2026-08-01';
  const cycleEnd = activeCycle.dataFim || '2026-12-31';

  return examDateIso >= cycleStart && examDateIso <= cycleEnd;
};

/**
 * Calculates student theoretical exam average (Teoria & Conceitos)
 * STRICT BUSINESS RULE:
 * - NO EXAM / UNANSWERED / PENDING CORRECTION => notaMedia = null (NO FICTITIOUS 10 OR 0)
 * - GRADED EXAM => notaMedia = real calculated score
 * - MULTIPLE GRADED EXAMS => arithmetic average of real scores
 */
export const calculateTeoriaConceitosGrade = (
  studentId: number,
  provasEnviadas: SentExam[] = [],
  activeCycle?: EvaluationCycle | { id: string; dataInicio?: string; dataFim?: string; nome?: string },
  studentObj?: Partial<Student> | null,
  turmasList?: ClassUnit[]
): {
  notaMedia: number | null;
  totalProvasFeitas: number;
  totalProvasCiclo: number;
  estadoGeral: ProvaTeoricaState;
  mensagemEstado: string;
  detalheProvas: DetalheProvaTeorica[];
} => {
  // 1. Filter released student-only exams for this student AND within the active evaluation cycle
  const studentExams = (provasEnviadas || []).filter((p) => {
    if (!p || isStaffOnlyExam(p) || getExamReleaseStatus(p) === 'PROGRAMADA') return false;
    const isTargetStudent = studentObj
      ? isExamAssignedToStudent(p, studentObj, turmasList)
      : (p.alunoId === 'todos' || p.alunoId === studentId || String(p.alunoId) === String(studentId));
    if (!isTargetStudent) return false;
    return isExamInCycle(p, activeCycle);
  });

  const totalProvasCiclo = studentExams.length;

  if (totalProvasCiclo === 0) {
    return {
      notaMedia: null,
      totalProvasFeitas: 0,
      totalProvasCiclo: 0,
      estadoGeral: 'sem_prova',
      mensagemEstado: 'Sem prova teórica cadastrada no ciclo.',
      detalheProvas: [],
    };
  }

  let somaNotas10 = 0;
  let totalFeitas = 0;
  let temAguardandoCorrecao = false;
  let temNaoRespondida = false;

  const detalheProvas: DetalheProvaTeorica[] = [];

  studentExams.forEach((p) => {
    const notaRaw = p.notas ? p.notas[studentId] : undefined;
    const temResposta =
      p.respostas &&
      p.respostas[studentId] !== undefined &&
      Object.keys(p.respostas[studentId]).length > 0;

    // Has a valid graded score
    if (notaRaw !== undefined && notaRaw !== null && !isNaN(Number(notaRaw))) {
      const maxPts = p.pontuacaoTotal || 10;
      const converted0To10 = maxPts > 0 ? (Number(notaRaw) / maxPts) * 10 : Number(notaRaw);
      const finalScore = Math.min(10, Math.max(0, converted0To10));
      somaNotas10 += finalScore;
      totalFeitas += 1;

      const isExpiredWithoutAnswer = !temResposta && finalScore === 0;
      detalheProvas.push({
        id: p.id,
        titulo: p.tituloProva,
        tipo: p.tipo,
        nota: finalScore,
        pontuacaoTotal: 10,
        status: 'CONCLUÍDA',
        statusTexto: isExpiredWithoutAnswer
          ? 'Prazo Expirado (Sem resposta) — Nota: 0,0'
          : `Concluída — Nota: ${formatGrade(finalScore)}`,
      });
    } else if (temResposta) {
      // Submitted but awaiting teacher's grade (for discursive exams)
      temAguardandoCorrecao = true;
      detalheProvas.push({
        id: p.id,
        titulo: p.tituloProva,
        tipo: p.tipo,
        nota: null,
        pontuacaoTotal: 10,
        status: 'AGUARDANDO_CORREÇÃO',
        statusTexto: 'Prova enviada — aguardando correção',
      });
    } else {
      // Published but not yet answered by the student
      temNaoRespondida = true;
      detalheProvas.push({
        id: p.id,
        titulo: p.tituloProva,
        tipo: p.tipo,
        nota: null,
        pontuacaoTotal: 10,
        status: 'PENDENTE',
        statusTexto: 'Prova disponível — aguardando realização',
      });
    }
  });

  // Calculate real average ONLY if at least 1 exam was completed and graded
  const notaMedia =
    totalFeitas > 0 ? Math.round((somaNotas10 / totalFeitas) * 100) / 100 : null;

  let estadoGeral: ProvaTeoricaState = 'concluida';
  let mensagemEstado = '';

  if (totalFeitas > 0) {
    estadoGeral = 'concluida';
    mensagemEstado = `Prova concluída — Nota: ${formatGrade(notaMedia!)}`;
  } else if (temAguardandoCorrecao) {
    estadoGeral = 'aguardando_correcao';
    mensagemEstado = 'Prova enviada — aguardando correção.';
  } else if (temNaoRespondida) {
    estadoGeral = 'disponivel_nao_feita';
    mensagemEstado = 'Prova disponível — aguardando realização.';
  } else {
    estadoGeral = 'sem_prova';
    mensagemEstado = 'Sem prova teórica cadastrada no ciclo.';
  }

  return {
    notaMedia,
    totalProvasFeitas: totalFeitas,
    totalProvasCiclo,
    estadoGeral,
    mensagemEstado,
    detalheProvas,
  };
};

/**
 * Calculates real student attendance and class count without any hardcoded 12 classes logic.
 */
export const calculateStudentAttendance = (
  student: Student,
  checkinsConfirmados: CheckinRequest[] = []
): {
  presencasConfirmadas: number;
  totalAulasRealizadas: number;
  frequenciaPercent: number;
} => {
  if (!student) {
    return { presencasConfirmadas: 0, totalAulasRealizadas: 1, frequenciaPercent: 0 };
  }

  // 1. Unique confirmed check-in dates for this student
  const studentDates = new Set<string>();

  if (Array.isArray(student.checkins)) {
    student.checkins.forEach((d) => {
      if (d && typeof d === 'string') studentDates.add(d);
    });
  }

  checkinsConfirmados.forEach((c) => {
    if (
      c.alunoId === student.id &&
      (c.status === 'confirmado' || !c.status) &&
      c.data
    ) {
      studentDates.add(c.data);
    }
  });

  const presencasConfirmadas = studentDates.size;

  // 2. Calculate unique class dates held for student's turma ON or AFTER entry date
  const studentTurmaClean = ((student as any).turma || student.professorResponsavelNome || '')
    .toLowerCase()
    .trim();

  const cleanEntryDate = getStudentEffectiveCutoffDate(student);

  const sameTurmaDates = new Set<string>();

  checkinsConfirmados.forEach((c) => {
    if (c.data) {
      // Ignora aulas anteriores à data de entrada do aluno na turma/sistema
      if (c.data < cleanEntryDate) return;

      const isMatch =
        !studentTurmaClean ||
        !c.turma ||
        c.turma.toLowerCase().trim() === studentTurmaClean;

      if (isMatch) {
        sameTurmaDates.add(c.data);
      }
    }
  });

  // Ensure student's own attendance dates are included in total classes
  studentDates.forEach((d) => sameTurmaDates.add(d));

  const totalAulasRealizadas = Math.max(presencasConfirmadas, sameTurmaDates.size);

  let frequenciaPercent = 100;
  if (totalAulasRealizadas > 0) {
    frequenciaPercent = Math.min(
      100,
      Math.round((presencasConfirmadas / totalAulasRealizadas) * 100)
    );
  } else if (presencasConfirmadas === 0) {
    frequenciaPercent = 0;
  }

  return {
    presencasConfirmadas,
    totalAulasRealizadas: Math.max(1, totalAulasRealizadas),
    frequenciaPercent,
  };
};

/**
 * Computes average grade based on active criteria and weights, including automatic Teoria & Conceitos.
 */
export const calculateMediaFinal = (
  notas: Record<string, any>,
  settings: EvaluationSettings,
  teoriaConceitosNota?: any
): number => {
  const criterios = sanitizarEProtegerCriterios(settings?.criterios);

  let soma = 0;
  let totalPeso = 0;

  criterios.forEach((crit) => {
    const rawVal = notas ? notas[crit.id] : undefined;
    const cleanVal = typeof rawVal === 'string' ? rawVal.trim().replace(',', '.') : rawVal;
    const val = Number(cleanVal ?? 8);
    const safeVal = !Number.isFinite(val) || isNaN(val) ? 8 : Math.max(0, Math.min(10, val));
    const rawPeso = Number(crit.peso || 1);
    const safePeso = !Number.isFinite(rawPeso) || isNaN(rawPeso) || rawPeso <= 0 ? 1 : rawPeso;
    soma += safeVal * safePeso;
    totalPeso += safePeso;
  });

  if (teoriaConceitosNota !== undefined && teoriaConceitosNota !== null && String(teoriaConceitosNota).trim() !== '') {
    const cleanTeoria = typeof teoriaConceitosNota === 'string' ? teoriaConceitosNota.trim().replace(',', '.') : teoriaConceitosNota;
    const numTeoria = Number(cleanTeoria);
    if (Number.isFinite(numTeoria) && !isNaN(numTeoria)) {
      soma += Math.max(0, Math.min(10, numTeoria)) * 1;
      totalPeso += 1;
    }
  }

  if (totalPeso <= 0) return 0;
  const media = soma / totalPeso;
  return Math.round(media * 100) / 100;
};

/**
 * Checks dual criteria approval: Media >= notaMinima AND Frequencia >= frequenciaMinima
 */
export const evaluateApproval = (
  mediaFinal: number,
  frequenciaPercent: number,
  settings: EvaluationSettings
): {
  aprovado: boolean;
  motivoReprovacao: string;
} => {
  const rawNotaMin = Number(typeof settings?.notaMinima === 'string' ? String(settings.notaMinima).trim().replace(',', '.') : (settings?.notaMinima ?? 7.0));
  const rawFreqMin = Number(typeof settings?.frequenciaMinima === 'string' ? String(settings.frequenciaMinima).trim().replace(',', '.') : (settings?.frequenciaMinima ?? 75));
  const rawMedia = Number(typeof mediaFinal === 'string' ? String(mediaFinal).trim().replace(',', '.') : (mediaFinal ?? 0));
  const rawFreq = Number(typeof frequenciaPercent === 'string' ? String(frequenciaPercent).trim().replace(',', '.') : (frequenciaPercent ?? 0));

  const notaMin = !Number.isFinite(rawNotaMin) || isNaN(rawNotaMin) ? 7.0 : rawNotaMin;
  const freqMin = !Number.isFinite(rawFreqMin) || isNaN(rawFreqMin) ? 75 : rawFreqMin;
  const safeMedia = !Number.isFinite(rawMedia) || isNaN(rawMedia) ? 0 : rawMedia;
  const safeFreq = !Number.isFinite(rawFreq) || isNaN(rawFreq) ? 0 : rawFreq;

  const passedNota = safeMedia >= notaMin;
  const passedFreq = safeFreq >= freqMin;

  const aprovado = passedNota && passedFreq;

  let motivoReprovacao = '';
  if (!aprovado) {
    const formattedMedia = safeMedia.toFixed(1).replace('.', ',');
    const formattedNotaMin = notaMin.toFixed(1).replace('.', ',');
    const formattedFreq = safeFreq.toFixed(0);
    const formattedFreqMin = freqMin.toFixed(0);

    if (!passedNota && !passedFreq) {
      motivoReprovacao = `Média e Frequência insuficientes (Nota: ${formattedMedia} < ${formattedNotaMin}; Frequência: ${formattedFreq}% < ${formattedFreqMin}%)`;
    } else if (!passedNota) {
      motivoReprovacao = `Nota insuficiente (Média: ${formattedMedia} < ${formattedNotaMin})`;
    } else {
      motivoReprovacao = `Frequência insuficiente (Frequência: ${formattedFreq}% < ${formattedFreqMin}%)`;
    }
  }

  return { aprovado, motivoReprovacao };
};

export const formatGrade = (num?: unknown): string => {
  if (num === null || num === undefined) return '—';
  if (typeof num === 'string' && num.trim() === '') return '—';
  const clean = typeof num === 'string' ? num.trim().replace(',', '.') : num;
  const val = Number(clean);
  if (!Number.isFinite(val) || isNaN(val)) return '—';
  if (val === 10) return '10,00';
  return val.toFixed(2).replace('.', ',');
};
