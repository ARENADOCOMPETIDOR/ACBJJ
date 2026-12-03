import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Filter,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { SentExam, User } from '../../types';
import { getAuthHeaders } from '../../utils/authHeaders';
import {
  computeExamSummaryStats,
  ConsolidatedAttemptSituation,
  ConsolidatedExamReport,
  ConsolidatedQuestionResult,
  ConsolidatedQuestionStatus,
  ConsolidatedStudentExamResult,
  DEFAULT_EXAM_RESULTS_FILTER,
  describeActiveResultsFilters,
  ExamResultsFilterState,
  ExamResultsPerformanceFilter,
  ExamResultsSortField,
  filterAndSortConsolidatedResults,
  isStaffOnlyExamClientOrServer,
} from '../../utils/examResultsConsolidation';
import {
  downloadExamResultsPdf,
  formatNotaDisplay,
  formatSecondsShort,
  printExamResultsReport,
} from '../../utils/examResultsReportPdf';

interface AbaResultadosProvasProps {
  currentUser: User;
  provasEnviadas: SentExam[];
}

function getSituationClasses(situacao: ConsolidatedAttemptSituation): {
  container: string;
  dot: string;
} {
  switch (situacao) {
    case 'concluida':
      return {
        container: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
        dot: 'bg-emerald-400',
      };
    case 'em_andamento':
      return {
        container: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
        dot: 'bg-sky-400',
      };
    case 'sem_respostas':
      return {
        container: 'bg-amber-500/10 text-amber-200 border-amber-500/30',
        dot: 'bg-amber-400',
      };
    case 'expirada':
      return {
        container: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
        dot: 'bg-orange-400',
      };
    case 'antifraude':
      return {
        container: 'bg-red-900/30 text-red-300 border-red-500/45',
        dot: 'bg-red-400',
      };
    case 'aguardando_correcao':
      return {
        container: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
        dot: 'bg-indigo-400',
      };
    case 'nao_realizou':
    default:
      return {
        container: 'bg-neutral-800/80 text-neutral-300 border-neutral-700',
        dot: 'bg-neutral-400',
      };
  }
}

function getQuestionChipStyle(status: ConsolidatedQuestionStatus): string {
  switch (status) {
    case 'correta':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    case 'incorreta':
      return 'bg-red-500/15 text-red-300 border-red-500/40';
    case 'tempo_esgotado':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'antifraude':
      return 'bg-red-950/80 text-red-200 border-red-700/70';
    case 'aguardando_correcao':
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40';
    case 'nao_respondida':
    default:
      return 'bg-neutral-800/90 text-neutral-400 border-neutral-700';
  }
}

function getQuestionStatusCounts(questions: ConsolidatedQuestionResult[]) {
  return questions.reduce(
    (counts, question) => {
      counts[question.status] += 1;
      return counts;
    },
    {
      correta: 0,
      incorreta: 0,
      tempo_esgotado: 0,
      nao_respondida: 0,
      antifraude: 0,
      aguardando_correcao: 0,
    }
  );
}

function QuestionDistributionBar({
  counts,
  total,
}: {
  counts: ReturnType<typeof getQuestionStatusCounts>;
  total: number;
}) {
  if (total <= 0) return null;

  const segments: Array<{ key: keyof typeof counts; color: string }> = [
    { key: 'correta', color: 'bg-emerald-400' },
    { key: 'incorreta', color: 'bg-red-400' },
    { key: 'tempo_esgotado', color: 'bg-amber-400' },
    { key: 'antifraude', color: 'bg-rose-700' },
    { key: 'aguardando_correcao', color: 'bg-indigo-400' },
    { key: 'nao_respondida', color: 'bg-neutral-600' },
  ];

  return (
    <div
      className="flex h-1.5 w-full overflow-hidden rounded-full bg-neutral-800"
      role="img"
      aria-label={`Distribuição de ${total} questões: ${counts.corretas} corretas, ${counts.incorreta} incorretas e demais situações.`}
    >
      {segments.map(({ key, color }) =>
        counts[key] > 0 ? (
          <span
            key={key}
            className={`${color} h-full`}
            style={{ width: `${(counts[key] / total) * 100}%` }}
          />
        ) : null
      )}
    </div>
  );
}


function renderQuestionStatusIcon(status: ConsolidatedQuestionStatus) {
  switch (status) {
    case 'correta':
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
    case 'incorreta':
      return <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />;
    case 'tempo_esgotado':
      return <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    case 'antifraude':
      return <ShieldAlert className="w-3.5 h-3.5 text-red-300 shrink-0" />;
    case 'aguardando_correcao':
      return <Clock className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
    case 'nao_respondida':
    default:
      return <span className="text-neutral-500 font-bold leading-none">—</span>;
  }
}

export default function AbaResultadosProvas({
  currentUser,
  provasEnviadas,
}: AbaResultadosProvasProps) {
  // Only student theoretical exams belong in this module (never staff-only exams)
  const studentExams = useMemo(() => {
    return (provasEnviadas || [])
      .filter((exam) => !isStaffOnlyExamClientOrServer(exam))
      .sort((a, b) => {
        const aTs = Date.parse(a.dataEnvioISO || a.dataCriacaoISO || '') || Number(a.id || 0);
        const bTs = Date.parse(b.dataEnvioISO || b.dataCriacaoISO || '') || Number(b.id || 0);
        return bTs - aTs;
      });
  }, [provasEnviadas]);

  const [selectedExamId, setSelectedExamId] = useState<string>(() =>
    studentExams.length > 0 ? String(studentExams[0].id) : ''
  );

  useEffect(() => {
    if (studentExams.length === 0) {
      setSelectedExamId('');
      return;
    }
    const stillExists = studentExams.some((e) => String(e.id) === selectedExamId);
    if (!selectedExamId || !stillExists) {
      setSelectedExamId(String(studentExams[0].id));
    }
  }, [studentExams, selectedExamId]);

  const [report, setReport] = useState<ConsolidatedExamReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filters, setFilters] = useState<ExamResultsFilterState>(DEFAULT_EXAM_RESULTS_FILTER);
  const [detailStudent, setDetailStudent] = useState<ConsolidatedStudentExamResult | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printingDoc, setPrintingDoc] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadConsolidatedReport = useCallback(async (examId: string) => {
    if (!examId) {
      setReport(null);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const resp = await fetch(`/api/cloudsql/exams/${encodeURIComponent(examId)}/results-report`, {
        method: 'GET',
        headers: getAuthHeaders(),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || data?.success === false || !data?.report) {
        throw new Error(data?.error || `Falha ao carregar resultados consolidados (HTTP ${resp.status}).`);
      }
      setReport(data.report as ConsolidatedExamReport);
    } catch (err: any) {
      setReport(null);
      setErrorMsg(err?.message || 'Não foi possível carregar os resultados consolidados desta prova.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedExamId) {
      setFilters(DEFAULT_EXAM_RESULTS_FILTER);
      setDetailStudent(null);
      loadConsolidatedReport(selectedExamId);
    }
  }, [selectedExamId, loadConsolidatedReport]);

  useEffect(() => {
    if (!detailStudent) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDetailStudent(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [detailStudent]);

  const filteredResults = useMemo(() => {
    if (!report) return [];
    return filterAndSortConsolidatedResults(report.results, filters);
  }, [report, filters]);

  const activeSummary = useMemo(() => {
    return computeExamSummaryStats(filteredResults);
  }, [filteredResults]);

  const activeFilterDescriptions = useMemo(() => {
    if (!report) return [];
    return describeActiveResultsFilters(filters, report.availableTurmas);
  }, [filters, report]);

  const hasActiveFilters =
    activeFilterDescriptions.length > 0 || filters.sortBy !== DEFAULT_EXAM_RESULTS_FILTER.sortBy;

  const handleResetFilters = () => {
    setFilters(DEFAULT_EXAM_RESULTS_FILTER);
  };

  const handleDownloadPdf = async () => {
    if (!report) return;
    setExportingPdf(true);
    setFeedbackMsg(null);
    try {
      const { filename, pageCount } = await downloadExamResultsPdf({
        report,
        filteredResults,
        filters,
      });
      setFeedbackMsg({
        type: 'ok',
        text: `PDF oficial gerado (${pageCount} ${pageCount === 1 ? 'página' : 'páginas'}): ${filename}`,
      });
    } catch (err: any) {
      setFeedbackMsg({
        type: 'err',
        text: err?.message || 'Erro ao gerar arquivo PDF do relatório.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintReport = async () => {
    if (!report) return;
    setPrintingDoc(true);
    setFeedbackMsg(null);
    try {
      await printExamResultsReport({
        report,
        filteredResults,
        filters,
      });
    } catch (err: any) {
      setFeedbackMsg({
        type: 'err',
        text: err?.message || 'Não foi possível preparar o relatório para impressão.',
      });
    } finally {
      setPrintingDoc(false);
    }
  };

  if (studentExams.length === 0) {
    return (
      <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-neutral-900 border border-neutral-800 mx-auto flex items-center justify-center">
          <FileText className="w-6 h-6 text-neutral-500" />
        </div>
        <h3 className="text-base font-black text-white">Nenhuma Prova Teórica Encontrada</h3>
        <p className="text-xs text-neutral-400 max-w-md mx-auto">
          Assim que provas teóricas forem enviadas aos alunos na aba Provas Teóricas, a central consolidada de
          resultados e exportação em PDF ficará disponível aqui.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left">
      {/* HEADER & EXAM SELECTOR */}
      <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-orange-400">
              Central Consolidada de Desempenho Teórico
            </p>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight mt-0.5">
              Resultados das Provas
            </h2>
            <p className="text-xs text-neutral-400 mt-1">
              Consolidado completo por prova teórica com notas, acertos, erros, expiração de tempo, pendentes e
              relatório oficial em PDF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => selectedExamId && loadConsolidatedReport(selectedExamId)}
              disabled={loading || !selectedExamId}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-neutral-200 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>

            <button
              type="button"
              onClick={handlePrintReport}
              disabled={loading || !report || printingDoc}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-black text-white transition cursor-pointer disabled:opacity-45"
            >
              {printingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
              IMPRIMIR RELATÓRIO
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={loading || !report || exportingPdf}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-400 hover:to-red-500 text-xs font-black text-white shadow-lg transition cursor-pointer disabled:opacity-45"
            >
              {exportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              BAIXAR PDF
            </button>
          </div>
        </div>

        {/* EXAM SELECTOR */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-7">
            <label
              htmlFor="resultados-prova-select"
              className="block text-[11px] font-black uppercase tracking-wider text-neutral-400 mb-1.5"
            >
              Selecionar Prova Teórica
            </label>
            <select
              id="resultados-prova-select"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="w-full bg-[#0d0d0f] border border-neutral-700 focus:border-orange-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white outline-none transition"
            >
              {studentExams.map((ex) => {
                const qLen = Array.isArray(ex.questoes) ? ex.questoes.length : Number(ex.questoesCount || 0);
                const fmtLabel = ex.formatoApresentacao === 'sequencial' ? 'Sequencial' : 'Tradicional';
                return (
                  <option key={ex.id} value={String(ex.id)}>
                    {ex.tituloProva} — {ex.data || 'Sem data'} ({fmtLabel} · {qLen} questões)
                  </option>
                );
              })}
            </select>
          </div>

          {report && (
            <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="bg-[#0d0d0f] border border-neutral-800 rounded-xl px-3 py-2">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Formato</div>
                <div className="font-bold text-neutral-200 mt-0.5 truncate">
                  {report.exam.formatoApresentacao === 'sequencial' ? 'Sequencial' : 'Lista'}
                </div>
              </div>
              <div className="bg-[#0d0d0f] border border-neutral-800 rounded-xl px-3 py-2">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Pontuação Máx.</div>
                <div className="font-bold text-orange-400 tabular-nums mt-0.5">
                  {report.exam.pontuacaoTotal.toFixed(1)} pts ({report.exam.totalQuestoes} Q)
                </div>
              </div>
              <div className="bg-[#0d0d0f] border border-neutral-800 rounded-xl px-3 py-2 col-span-2 sm:col-span-1">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Público-Alvo</div>
                <div className="font-bold text-neutral-200 mt-0.5 truncate" title={report.exam.publicoAlvoLabel}>
                  {report.exam.publicoAlvoLabel}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* EXAM METADATA FOOTER STRIP */}
        {report && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-3 border-t border-neutral-800/90 text-xs text-neutral-400">
            <span>
              <strong className="text-neutral-200">Professor:</strong> {report.exam.professorResponsavel}
            </span>
            <span>
              <strong className="text-neutral-200">Publicação:</strong> {report.exam.dataPublicacaoLabel}
            </span>
            <span>
              <strong className="text-neutral-200">Prazo Limite:</strong> {report.exam.dataLimiteLabel}
            </span>
            <span>
              <strong className="text-neutral-200">Status:</strong>{' '}
              <span
                className={
                  report.exam.statusLiberacao === 'ENCERRADA'
                    ? 'text-neutral-300 font-bold'
                    : report.exam.statusLiberacao === 'PROGRAMADA'
                    ? 'text-amber-400 font-bold'
                    : 'text-emerald-400 font-bold'
                }
              >
                {report.exam.statusLiberacao}
              </span>
            </span>
          </div>
        )}

        {feedbackMsg && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
              feedbackMsg.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            <span>{feedbackMsg.text}</span>
            <button
              type="button"
              onClick={() => setFeedbackMsg(null)}
              className="text-neutral-400 hover:text-white cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* LOADING / ERROR STATES */}
      {loading && (
        <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-10 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-7 h-7 text-orange-500 animate-spin" />
          <p className="text-xs font-bold text-neutral-300">
            Consolidando resultados da prova no banco de dados oficial...
          </p>
        </div>
      )}

      {!loading && errorMsg && (
        <div className="bg-red-950/25 border border-red-500/35 rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-black text-red-200">Erro ao carregar resultados consolidados</h3>
              <p className="text-xs text-red-300/90 mt-1">{errorMsg}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => selectedExamId && loadConsolidatedReport(selectedExamId)}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white cursor-pointer shrink-0"
          >
            Tentar Novamente
          </button>
        </div>
      )}

      {/* MAIN CONSOLIDATED DASHBOARD + TABLE */}
      {!loading && !errorMsg && report && (
        <>
          {/* KPI SUMMARY CARDS */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
            <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-2 min-h-[2.6em]">
                <span className="text-[11px] leading-tight font-bold uppercase text-neutral-400 flex-1 min-h-[2.6em]">Vinculados</span>
                <Users className="w-4 h-4 text-neutral-500 shrink-0 mt-0.5" />
              </div>
              <div className="text-2xl font-black text-white tabular-nums mt-1.5">
                {activeSummary.totalVinculados}
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">
                {activeFilterDescriptions.length > 0
                  ? `De ${report.results.length} elegíveis`
                  : 'Alunos elegíveis'}
              </div>
            </div>

            <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-2 min-h-[2.6em]">
                <span className="text-[11px] leading-tight font-bold uppercase text-neutral-400 flex-1 min-h-[2.6em]">Concluídas</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              </div>
              <div className="text-2xl font-black text-emerald-400 tabular-nums mt-1.5">
                {activeSummary.concluidas}
              </div>
              <div className="text-[11px] text-neutral-500 tabular-nums mt-1">
                {activeSummary.taxaConclusaoPct.toFixed(1)}% de conclusão
              </div>
            </div>

            <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-2 min-h-[2.6em]">
                <span className="text-[11px] leading-tight font-bold uppercase text-neutral-400 flex-1 min-h-[2.6em]">Não realizaram</span>
                <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              </div>
              <div className="text-2xl font-black text-amber-300 tabular-nums mt-1.5">
                {activeSummary.naoRealizadas}
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">Sem tentativa ou sem respostas</div>
            </div>

            <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-2 min-h-[2.6em]">
                <span className="text-[11px] leading-tight font-bold uppercase text-neutral-400 flex-1 min-h-[2.6em]">Interrompidas por antifraude</span>
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              </div>
              <div className="text-2xl font-black text-red-400 tabular-nums mt-1.5">
                {activeSummary.antifraude}
              </div>
              <div className="text-[11px] text-neutral-500 mt-1">Bloqueios registrados</div>
            </div>

            <div className="bg-[#141414] border border-orange-500/35 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-2 min-h-[2.6em]">
                <span className="text-[11px] leading-tight font-bold uppercase text-orange-300 flex-1 min-h-[2.6em]">Média geral corrigida</span>
                <Award className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
              </div>
              <div className="text-2xl font-black text-orange-400 tabular-nums mt-1.5">
                {activeSummary.mediaGeral !== null
                  ? `${activeSummary.mediaGeral.toFixed(1)}`
                  : '—'}
                {activeSummary.mediaGeral !== null && (
                  <span className="text-xs font-bold text-neutral-400 ml-1">
                    / {report.exam.pontuacaoTotal.toFixed(1)}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-neutral-400 tabular-nums mt-1">
                {activeSummary.corrigidas > 0
                  ? `${activeSummary.corrigidas} corrigida(s) · ${activeSummary.taxaAproveitamentoPct ?? 0}%`
                  : 'Aguardando avaliações corrigidas'}
              </div>
            </div>
          </div>

          {/* FILTERS BAR */}
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-neutral-300">
                <Filter className="w-3.5 h-3.5 text-orange-400" />
                Filtros e Ordenação (refletem na tela, PDF e impressão)
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-400 hover:text-orange-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpar filtros
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={filters.search}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                  placeholder="Buscar por aluno, turma ou faixa..."
                  aria-label="Buscar aluno"
                  className="w-full bg-[#0d0d0f] border border-neutral-700 focus:border-orange-500 rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-white placeholder:text-neutral-500 outline-none"
                />
              </div>

              <select
                value={filters.turmaId}
                onChange={(e) => setFilters((f) => ({ ...f, turmaId: e.target.value }))}
                aria-label="Filtrar por turma"
                className="w-full bg-[#0d0d0f] border border-neutral-700 focus:border-orange-500 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
              >
                <option value="todas">Todas as turmas</option>
                {report.availableTurmas.map((t) => (
                  <option key={t.id} value={t.id}>
                    Turma: {t.nome}
                  </option>
                ))}
              </select>

              <select
                value={filters.situacao}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    situacao: e.target.value as 'todos' | ConsolidatedAttemptSituation,
                  }))
                }
                aria-label="Filtrar por situação"
                className="w-full bg-[#0d0d0f] border border-neutral-700 focus:border-orange-500 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
              >
                <option value="todos">Todas as situações</option>
                <option value="concluida">Concluída</option>
                <option value="em_andamento">Em andamento</option>
                <option value="nao_realizou">Não realizou</option>
                <option value="sem_respostas">Sem respostas</option>
                <option value="expirada">Expirada sem conclusão</option>
                <option value="antifraude">Interrompida por antifraude</option>
                <option value="aguardando_correcao">Aguardando correção</option>
              </select>

              <select
                value={filters.desempenho}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    desempenho: e.target.value as ExamResultsPerformanceFilter,
                  }))
                }
                aria-label="Filtrar por desempenho"
                className="w-full bg-[#0d0d0f] border border-neutral-700 focus:border-orange-500 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
              >
                <option value="todos">Todo desempenho</option>
                <option value="aprovado_70">Nota &gt;= 70%</option>
                <option value="abaixo_70">Nota &lt; 70%</option>
                <option value="gabaritou">Nota máxima (100%)</option>
              </select>

              <select
                value={filters.sortBy}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, sortBy: e.target.value as ExamResultsSortField }))
                }
                aria-label="Ordenar resultados"
                className="w-full bg-[#0d0d0f] border border-neutral-700 focus:border-orange-500 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
              >
                <option value="nome_asc">Ordenar: Nome (A–Z)</option>
                <option value="nome_desc">Ordenar: Nome (Z–A)</option>
                <option value="nota_desc">Ordenar: Maior Nota</option>
                <option value="nota_asc">Ordenar: Menor Nota</option>
                <option value="acertos_desc">Ordenar: Mais Acertos</option>
              </select>
            </div>

            {activeFilterDescriptions.length > 0 && (
              <div className="text-[11px] font-bold text-orange-300 bg-orange-500/10 border border-orange-500/25 rounded-xl px-3 py-2">
                Filtros ativos: {activeFilterDescriptions.join(' · ')} ({filteredResults.length} de{' '}
                {report.results.length} alunos exibidos)
              </div>
            )}
          </div>

          {/* PER-QUESTION LEGEND */}
          <div className="bg-[#141414] border border-neutral-800 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-neutral-300">
            <span className="font-black uppercase tracking-wider text-neutral-400">
              Legenda por Questão:
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
              ✓ Correta
            </span>
            <span className="inline-flex items-center gap-1 text-red-300 font-bold">
              ✕ Incorreta
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
              ⏱ Tempo esgotado
            </span>
            <span className="inline-flex items-center gap-1 text-neutral-400 font-bold">
              — Não respondida
            </span>
            <span className="inline-flex items-center gap-1 text-red-200 font-bold">
              🛡 Bloqueio por antifraude
            </span>
            <span className="inline-flex items-center gap-1 text-indigo-300 font-bold">
              ⏳ Aguardando correção
            </span>
          </div>

          {/* CONSOLIDATED TABLE */}
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-white">
                  Resultados Individuais
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Um registro canônico por aluno, exibindo situação, acertos, erros, nota da prova e resumo por
                  questão.
                </p>
              </div>
              <span className="text-xs font-bold text-neutral-400 tabular-nums">
                {filteredResults.length} {filteredResults.length === 1 ? 'participante' : 'participantes'}
              </span>
            </div>

            {filteredResults.length === 0 ? (
              <div className="p-8 sm:p-10 text-center space-y-2">
                <p className="text-sm font-bold text-neutral-300">
                  Nenhum aluno corresponde aos critérios atuais.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="text-xs font-black text-orange-400 hover:text-orange-300 cursor-pointer"
                  >
                    Limpar filtros e exibir todos
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* WIDE DESKTOP: compact table, without one chip per question */}
                <div className="hidden xl:block overflow-x-auto">
                  <table className="w-full text-center border-collapse min-w-[1080px]">
                    <thead>
                      <tr className="bg-[#0d0d0f] border-b border-neutral-800 text-[10px] font-black uppercase tracking-wider text-neutral-400">
                        <th className="py-3 px-4 text-center">Aluno</th>
                        <th className="py-3 px-3 text-center">Turma / Faixa</th>
                        <th className="py-3 px-3 text-center">Situação</th>
                        <th className="py-3 px-2.5 text-center">Acertos</th>
                        <th className="py-3 px-2.5 text-center">Erros</th>
                        <th className="py-3 px-2.5 text-center">Sem Resp. / Exp.</th>
                        <th className="py-3 px-3 text-center">Nota da Prova</th>
                        <th className="py-3 px-3 text-center">Realização</th>
                        <th className="py-3 px-3 text-center">Resumo</th>
                        <th className="py-3 px-4 text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-800/80 text-xs">
                      {filteredResults.map((row) => {
                        const sitStyle = getSituationClasses(row.situacao);
                        const missingTotal =
                          row.tempoEsgotadoCount + row.naoRespondidasCount + row.antifraudeCount;
                        const questionCounts = getQuestionStatusCounts(row.questoes);
                        const questionTotal = Math.max(row.totalQuestoes, row.questoes.length);

                        return (
                          <tr key={row.studentId} className="hover:bg-white/[0.025] transition-colors">
                            <td className="py-3 px-4 align-middle text-center">
                              <div className="font-bold text-white max-w-[190px] mx-auto text-center break-words">{row.nome}</div>
                              <div className="text-[10px] text-neutral-500 mt-1 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
                                {row.retakeWaitingStart && (
                                  <span className="text-amber-300 font-bold">Nova tentativa liberada</span>
                                )}
                                {!row.retakeWaitingStart && row.attemptNumber && row.attemptNumber > 1 && (
                                  <span className="text-sky-300 font-bold">{row.attemptNumber}ª tentativa</span>
                                )}
                                {row.hasTimingData && row.totalTimeSpentSec !== null && (
                                  <span className="tabular-nums">Tempo: {formatSecondsShort(row.totalTimeSpentSec)}</span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3 align-middle text-center">
                              <div className="font-medium text-neutral-200 max-w-[170px] mx-auto text-center break-words">{row.turmaDisplay}</div>
                              <div className="text-[10px] text-neutral-500 mt-0.5 text-center">{row.faixa}</div>
                            </td>

                            <td className="py-3 px-3 align-middle text-center">
                              <span className={`inline-flex items-center justify-center mx-auto gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-bold whitespace-nowrap ${sitStyle.container}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${sitStyle.dot}`} />
                                {row.situacaoLabel}
                              </span>
                            </td>

                            <td className="py-3 px-2.5 text-center align-middle tabular-nums font-black text-emerald-400">
                              {row.situacao === 'nao_realizou' ? '—' : row.acertos}
                            </td>

                            <td className="py-3 px-2.5 text-center align-middle tabular-nums font-black text-red-400">
                              {row.situacao === 'nao_realizou' ? '—' : row.erros}
                            </td>

                            <td className="py-3 px-2.5 text-center align-middle tabular-nums font-bold text-neutral-400">
                              {row.situacao === 'nao_realizou' ? row.totalQuestoes : missingTotal}
                            </td>

                            <td className="py-3 px-3 text-center align-middle tabular-nums whitespace-nowrap">
                              <span className={row.notaObtida !== null ? 'font-black text-white' : 'font-bold text-neutral-400 text-[11px]'}>
                                {formatNotaDisplay(row)}
                              </span>
                              {row.percentualNota !== null && (
                                <div className="text-[10px] text-neutral-500">{row.percentualNota.toFixed(1)}%</div>
                              )}
                            </td>

                            <td className="py-3 px-3 align-middle text-center text-[10px] text-neutral-400 whitespace-nowrap">
                              {row.dataRealizacaoFormatada}
                            </td>

                            <td className="py-3 px-3 align-middle min-w-[150px] text-center">
                              {row.situacao === 'nao_realizou' ? (
                                <span className="text-[10px] text-neutral-500">Sem tentativa iniciada</span>
                              ) : (
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-center gap-x-2 text-[10px] font-bold tabular-nums">
                                    <span className="text-emerald-300">{row.acertos} certas</span>
                                    <span className="text-red-300">{row.erros} erradas</span>
                                    {missingTotal > 0 && <span className="text-amber-300">{missingTotal} pendentes</span>}
                                  </div>
                                  <QuestionDistributionBar counts={questionCounts} total={questionTotal} />
                                  <span className="block text-center text-[10px] text-neutral-500">{questionTotal} questões · detalhes ao lado</span>
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4 text-center align-middle">
                              <button
                                type="button"
                                onClick={() => setDetailStudent(row)}
                                className="inline-flex items-center justify-center mx-auto gap-1.5 px-3 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[10px] font-bold text-white transition cursor-pointer whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5 text-orange-400" />
                                Detalhes
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* MOBILE + TABLET: compact participant cards */}
                <div className="xl:hidden p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                  {filteredResults.map((row) => {
                    const sitStyle = getSituationClasses(row.situacao);
                    const missingTotal =
                      row.tempoEsgotadoCount + row.naoRespondidasCount + row.antifraudeCount;
                    const questionCounts = getQuestionStatusCounts(row.questoes);
                    const questionTotal = Math.max(row.totalQuestoes, row.questoes.length);

                    return (
                      <article
                        key={row.studentId}
                        className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5 sm:p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <h4 className="text-[13px] sm:text-sm font-black leading-snug text-white break-words">
                              {row.nome}
                            </h4>
                            <p className="text-[10px] sm:text-[11px] text-neutral-400 mt-1 break-words">
                              {row.turmaDisplay} · {row.faixa}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-base sm:text-lg font-black text-white tabular-nums leading-tight">
                              {formatNotaDisplay(row)}
                            </div>
                            {row.percentualNota !== null && (
                              <div className="text-[10px] text-neutral-500">{row.percentualNota.toFixed(1)}%</div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-bold ${sitStyle.container}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${sitStyle.dot}`} />
                            {row.situacaoLabel}
                          </span>
                          {row.retakeWaitingStart && (
                            <span className="text-[10px] font-bold text-amber-300">Nova tentativa liberada</span>
                          )}
                          {!row.retakeWaitingStart && row.attemptNumber && row.attemptNumber > 1 && (
                            <span className="text-[10px] font-bold text-sky-300">{row.attemptNumber}ª tentativa</span>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div className="rounded-xl bg-neutral-900/80 border border-neutral-800 px-2 py-2 text-center">
                            <div className="text-base font-black text-emerald-400 tabular-nums">
                              {row.situacao === 'nao_realizou' ? '—' : row.acertos}
                            </div>
                            <div className="text-[9px] sm:text-[10px] uppercase font-bold text-neutral-500">Acertos</div>
                          </div>
                          <div className="rounded-xl bg-neutral-900/80 border border-neutral-800 px-2 py-2 text-center">
                            <div className="text-base font-black text-red-400 tabular-nums">
                              {row.situacao === 'nao_realizou' ? '—' : row.erros}
                            </div>
                            <div className="text-[9px] sm:text-[10px] uppercase font-bold text-neutral-500">Erros</div>
                          </div>
                          <div className="rounded-xl bg-neutral-900/80 border border-neutral-800 px-2 py-2 text-center">
                            <div className="text-base font-black text-amber-300 tabular-nums">
                              {row.situacao === 'nao_realizou' ? '—' : missingTotal}
                            </div>
                            <div className="text-[9px] sm:text-[10px] uppercase font-bold text-neutral-500">Sem resp. / exp.</div>
                          </div>
                        </div>

                        {row.situacao === 'nao_realizou' ? (
                          <div className="text-[10px] text-neutral-500">Nenhuma tentativa iniciada.</div>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="font-bold text-neutral-300">Desempenho geral</span>
                              <span className="text-neutral-500 tabular-nums">{questionTotal} questões</span>
                            </div>
                            <QuestionDistributionBar counts={questionCounts} total={questionTotal} />
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[9px] sm:text-[10px] font-bold">
                              <span className="text-emerald-300">{row.acertos} corretas</span>
                              <span className="text-red-300">{row.erros} incorretas</span>
                              {row.tempoEsgotadoCount > 0 && <span className="text-amber-300">{row.tempoEsgotadoCount} expiradas</span>}
                              {row.naoRespondidasCount > 0 && <span className="text-neutral-400">{row.naoRespondidasCount} em branco</span>}
                              {row.antifraudeCount > 0 && <span className="text-rose-300">{row.antifraudeCount} antifraude</span>}
                              {row.aguardandoCorrecaoCount > 0 && <span className="text-indigo-300">{row.aguardandoCorrecaoCount} aguardando correção</span>}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-800/80">
                          <div className="min-w-0 text-[10px] text-neutral-500">
                            <div>{row.dataRealizacaoFormatada}</div>
                            {row.hasTimingData && row.totalTimeSpentSec !== null && (
                              <div className="text-sky-300 mt-0.5">Tempo total: {formatSecondsShort(row.totalTimeSpentSec)}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setDetailStudent(row)}
                            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[10px] sm:text-xs font-bold text-white transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-orange-400" />
                            Ver {questionTotal} questões
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* STUDENT QUESTION DETAIL MODAL */}
      {detailStudent && report && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-detalhes-aluno-title"
          onClick={() => setDetailStudent(null)}
        >
          <div
            className="bg-[#141414] border border-neutral-800 rounded-2xl sm:rounded-3xl w-full max-w-4xl max-h-[96dvh] sm:max-h-[90vh] min-h-0 flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-neutral-800 flex items-start justify-between gap-3 bg-[#101012]">
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-orange-400">
                  Auditoria Detalhada por Questão
                </p>
                <h3 id="modal-detalhes-aluno-title" className="text-base sm:text-lg font-black text-white mt-0.5 break-words">
                  {detailStudent.nome}
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {detailStudent.turmaDisplay} · Faixa {detailStudent.faixa} · Prova: {report.exam.tituloProva}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailStudent(null)}
                aria-label="Fechar detalhes"
                className="p-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Summary Strip */}
            <div className="px-4 sm:px-6 py-3 border-b border-neutral-800 bg-[#0d0d0f] flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-[11px] sm:text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-bold ${
                    getSituationClasses(detailStudent.situacao).container
                  }`}
                >
                  {detailStudent.situacaoLabel}
                </span>
                <span className="text-neutral-300">
                  <strong className="text-white">Nota da Prova:</strong> {formatNotaDisplay(detailStudent)}
                </span>
                <span className="text-emerald-400 font-bold tabular-nums">
                  Acertos: {detailStudent.acertos}
                </span>
                <span className="text-red-400 font-bold tabular-nums">
                  Erros: {detailStudent.erros}
                </span>
                <span className="text-amber-300 font-bold tabular-nums">
                  Expiradas: {detailStudent.tempoEsgotadoCount}
                </span>
                <span className="text-neutral-400 font-bold tabular-nums">
                  Não respondidas: {detailStudent.naoRespondidasCount}
                </span>
              </div>

              <div className="text-neutral-400 tabular-nums">
                {detailStudent.hasTimingData && detailStudent.totalTimeSpentSec !== null && (
                  <span className="mr-3 text-sky-300 font-bold">
                    Tempo total: {formatSecondsShort(detailStudent.totalTimeSpentSec)}
                  </span>
                )}
                <span>Data: {detailStudent.dataRealizacaoFormatada}</span>
              </div>
            </div>

            {detailStudent.antifraudeTriggered && detailStudent.antifraudeDetail && (
              <div className="mx-6 mt-4 px-4 py-2.5 rounded-xl bg-red-950/35 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                <span>
                  <strong>Ocorrência Antifraude:</strong> {detailStudent.antifraudeDetail}
                </span>
              </div>
            )}

            {/* Questions List */}
            <div className="min-h-0 flex-1 p-3 sm:p-6 overflow-y-auto overscroll-contain space-y-2.5 sm:space-y-3">
              {detailStudent.questoes.map((q: ConsolidatedQuestionResult) => (
                <div
                  key={q.questionIndex}
                  className="bg-[#0d0d0f] border border-neutral-800 rounded-2xl p-3 sm:p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-neutral-900 border border-neutral-700 text-xs font-black text-white tabular-nums">
                        Questão {q.questionNumber}
                      </span>
                      <span className="text-[11px] uppercase font-bold text-neutral-500">
                        {q.questionType === 'discursiva' ? 'Discursiva' : 'Objetiva'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {q.hasTimingData && (
                        <span className="px-2 py-0.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-[11px] font-bold text-sky-300 tabular-nums">
                          Tempo: {formatSecondsShort(q.timeSpentSec)}
                          {q.timeLimitSeconds ? ` / Limite: ${formatSecondsShort(q.timeLimitSeconds)}` : ''}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-lg bg-neutral-900 border border-neutral-700 text-[11px] font-bold text-neutral-200 tabular-nums">
                        {q.pointsAwarded !== null
                          ? `${q.pointsAwarded.toFixed(1)} / ${q.pontuacaoMax.toFixed(1)} pts`
                          : `— / ${q.pontuacaoMax.toFixed(1)} pts`}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${getQuestionChipStyle(
                          q.status
                        )}`}
                      >
                        {renderQuestionStatusIcon(q.status)}
                        {q.statusLabel}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm font-medium text-neutral-100 leading-relaxed">
                    {q.pergunta}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                    <div className="bg-[#141414] border border-neutral-800 rounded-xl px-3 py-2">
                      <div className="text-[10px] font-black uppercase text-neutral-500">
                        Resposta do Aluno
                      </div>
                      <div className="font-bold text-neutral-200 mt-0.5 break-words">
                        {q.chosenAnswer || (
                          <span className="text-neutral-500 italic">Sem resposta registrada</span>
                        )}
                      </div>
                    </div>

                    <div className="bg-[#141414] border border-neutral-800 rounded-xl px-3 py-2">
                      <div className="text-[10px] font-black uppercase text-neutral-500">
                        Gabarito / Critério Oficial
                      </div>
                      <div className="font-bold text-emerald-300 mt-0.5 break-words">
                        {q.correctAnswer || 'Critério docente'}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 sm:px-6 py-3 border-t border-neutral-800 bg-[#101012] flex justify-end">
              <button
                type="button"
                onClick={() => setDetailStudent(null)}
                className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-black text-white cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      ,
        document.body
      )}
    </div>
  );
}