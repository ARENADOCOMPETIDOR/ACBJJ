import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { ExamAttempt, SentExam, User } from '../../types';
import { getAuthHeaders } from '../../utils/authHeaders';
import { isStrictAdmin } from '../../utils/authorizationUtils';
import {
  formatOfficialDateTime,
  formatSecondsHumanPt,
  isStaffOnlyExam,
} from '../../utils/examUtils';

interface AvaliacoesProfessoresAdminPaneProps {
  currentUser: User;
  provasEnviadas: SentExam[];
  usuarios: User[];
}

interface StaffResultItem extends ExamAttempt {
  expiredCount?: number;
  answeredCount?: number;
  correctCount?: number;
  wrongCount?: number;
  aproveitamentoPercent?: number | null;
  pendingGrading?: boolean;
}

interface StaffResultsKpis {
  totalRealizadas: number;
  mediaGeral: number | null;
  taxaAproveitamento: number | null;
  tempoMedioSegundos: number;
  pendentesCorrecao: number;
}

export const AvaliacoesProfessoresAdminPane: React.FC<AvaliacoesProfessoresAdminPaneProps> = ({
  currentUser,
  provasEnviadas,
  usuarios,
}) => {
  const allowed = isStrictAdmin(currentUser);

  const [roleFilter, setRoleFilter] = useState<'todos' | 'professor' | 'instrutor'>('todos');
  const [examFilter, setExamFilter] = useState<string>('todos');
  const [participantFilter, setParticipantFilter] = useState<string>('todos');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [kpis, setKpis] = useState<StaffResultsKpis>({
    totalRealizadas: 0,
    mediaGeral: null,
    taxaAproveitamento: null,
    tempoMedioSegundos: 0,
    pendentesCorrecao: 0,
  });
  const [results, setResults] = useState<StaffResultItem[]>([]);

  // Detail & Grading Modal
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<{
    attempt: StaffResultItem;
    exam: SentExam | null;
  } | null>(null);
  const [gradingScoreInput, setGradingScoreInput] = useState<string>('');
  const [gradingQuestionScores, setGradingQuestionScores] = useState<{ [qIdx: number]: string }>({});
  const [gradingFeedbackInput, setGradingFeedbackInput] = useState<string>('');
  const [savingGrade, setSavingGrade] = useState(false);

  const staffExams = useMemo(
    () => (provasEnviadas || []).filter((p) => isStaffOnlyExam(p)),
    [provasEnviadas]
  );

  const staffUsers = useMemo(
    () =>
      (usuarios || []).filter(
        (u) => (u.tipo === 'professor' || u.tipo === 'instrutor') && !isStrictAdmin(u)
      ),
    [usuarios]
  );

  const fetchResults = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (roleFilter !== 'todos') params.set('role', roleFilter);
      if (examFilter !== 'todos') params.set('examId', examFilter);
      if (participantFilter !== 'todos') params.set('participantId', participantFilter);
      if (statusFilter !== 'todos') params.set('status', statusFilter);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      params.set('_t', String(Date.now()));

      const res = await fetch(`/api/cloudsql/exams/staff-results?${params.toString()}`, {
        headers: getAuthHeaders({ 'Cache-Control': 'no-cache' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        setErrorMsg(data?.error || `Erro ao carregar resultados da equipe (HTTP ${res.status}).`);
        setLoading(false);
        return;
      }
      setKpis(
        data.kpis || {
          totalRealizadas: 0,
          mediaGeral: null,
          taxaAproveitamento: null,
          tempoMedioSegundos: 0,
          pendentesCorrecao: 0,
        }
      );
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch {
      setErrorMsg('Erro de conexão ao consultar avaliações de professores e instrutores.');
    } finally {
      setLoading(false);
    }
  }, [allowed, roleFilter, examFilter, participantFilter, statusFilter, startDate, endDate]);

  useEffect(() => {
    fetchResults();
  }, [fetchResults]);

  const handleOpenDetail = async (attemptId: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/cloudsql/exams/staff-results/${encodeURIComponent(attemptId)}?_t=${Date.now()}`, {
        headers: getAuthHeaders({ 'Cache-Control': 'no-cache' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false || !data?.attempt) {
        alert(data?.error || 'Não foi possível carregar os detalhes desta avaliação.');
        setDetailLoading(false);
        return;
      }
      const att: StaffResultItem = data.attempt;
      setSelectedDetail({ attempt: att, exam: data.exam || null });
      setGradingScoreInput(
        att.score !== null && att.score !== undefined ? String(att.score) : ''
      );
      setGradingFeedbackInput(att.feedbackProfessor || '');
      const initialQScores: { [qIdx: number]: string } = {};
      Object.values(att.questionTimings || {}).forEach((qt) => {
        if (qt.pointsAwarded !== null && qt.pointsAwarded !== undefined) {
          initialQScores[qt.questionIndex] = String(qt.pointsAwarded);
        }
      });
      setGradingQuestionScores(initialQScores);
    } catch {
      alert('Falha de conexão ao abrir detalhes.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleQuestionScoreChange = (qIdx: number, val: string) => {
    const next = { ...gradingQuestionScores, [qIdx]: val };
    setGradingQuestionScores(next);
    const numericSum = Object.values(next).reduce((acc, s) => {
      const n = Number(s);
      return Number.isFinite(n) && n >= 0 ? acc + n : acc;
    }, 0);
    setGradingScoreInput(String(Math.round(numericSum * 100) / 100));
  };

  const handleSaveGrade = async () => {
    if (!selectedDetail) return;
    const scoreNum = Number(gradingScoreInput);
    if (!Number.isFinite(scoreNum) || scoreNum < 0) {
      alert('Informe uma nota numérica válida.');
      return;
    }

    const qScoresPayload: Record<number, number> = {};
    Object.entries(gradingQuestionScores).forEach(([k, v]) => {
      const n = Number(v);
      if (v !== '' && Number.isFinite(n) && n >= 0) {
        qScoresPayload[Number(k)] = n;
      }
    });

    setSavingGrade(true);
    try {
      const res = await fetch(
        `/api/cloudsql/exams/staff-results/${encodeURIComponent(selectedDetail.attempt.id)}/grade`,
        {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            score: scoreNum,
            feedbackProfessor: gradingFeedbackInput.trim() || null,
            questionScores: Object.keys(qScoresPayload).length > 0 ? qScoresPayload : undefined,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        alert(data?.error || 'Erro ao salvar correção.');
        setSavingGrade(false);
        return;
      }
      setSelectedDetail((prev) =>
        prev ? { ...prev, attempt: data.attempt || prev.attempt } : null
      );
      setSavingGrade(false);
      await fetchResults();
      alert('✅ Nota e feedback salvos com sucesso!');
    } catch {
      setSavingGrade(false);
      alert('Erro de rede ao salvar correção.');
    }
  };

  if (!allowed) {
    return (
      <div className="bg-[#141414] border border-red-500/30 p-8 rounded-2xl text-center space-y-3 max-w-lg mx-auto">
        <ShieldAlert className="w-8 h-8 text-red-400 mx-auto" />
        <h3 className="text-base font-black text-white uppercase">Acesso Exclusivo do Administrador Geral</h3>
        <p className="text-xs text-neutral-400">
          Os resultados e métricas das avaliações de professores e instrutores são restritos ao Mestre Yuri Cruz / Administrador Geral.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Header */}
      <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-orange-500/15 border border-orange-500/30 text-orange-400">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-white uppercase tracking-wider">
              Avaliações de Professores e Instrutores
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Painel administrativo isolado com desempenho, tempo por questão e correção da equipe docente
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={fetchResults}
          className="px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-white cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Atualizar Dados</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800">
          <span className="text-[10px] font-bold uppercase text-neutral-400 block">Provas Realizadas</span>
          <strong className="text-2xl font-black text-white mt-1 block">{kpis.totalRealizadas}</strong>
        </div>
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800">
          <span className="text-[10px] font-bold uppercase text-neutral-400 block">Média Geral</span>
          <strong className="text-2xl font-black text-orange-400 mt-1 block">
            {kpis.mediaGeral !== null ? kpis.mediaGeral.toFixed(1) : '--'}
          </strong>
        </div>
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800">
          <span className="text-[10px] font-bold uppercase text-neutral-400 block">Aproveitamento</span>
          <strong className="text-2xl font-black text-emerald-400 mt-1 block">
            {kpis.taxaAproveitamento !== null ? `${kpis.taxaAproveitamento}%` : '--'}
          </strong>
        </div>
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800">
          <span className="text-[10px] font-bold uppercase text-neutral-400 block">Tempo Médio</span>
          <strong className="text-2xl font-black text-cyan-400 mt-1 block">
            {formatSecondsHumanPt(kpis.tempoMedioSegundos)}
          </strong>
        </div>
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 col-span-2 lg:col-span-1">
          <span className="text-[10px] font-bold uppercase text-neutral-400 block">Pendentes Correção</span>
          <strong className="text-2xl font-black text-amber-400 mt-1 block">{kpis.pendentesCorrecao}</strong>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-300">
          <Filter className="w-3.5 h-3.5 text-orange-400" />
          <span>Filtros da Equipe</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as any)}
            className="bg-[#1a1a1a] border border-neutral-800 rounded-xl px-3 py-2 text-white outline-none focus:border-orange-500"
          >
            <option value="todos">Todos os Cargos</option>
            <option value="professor">Professores</option>
            <option value="instrutor">Instrutores</option>
          </select>

          <select
            value={participantFilter}
            onChange={(e) => setParticipantFilter(e.target.value)}
            className="bg-[#1a1a1a] border border-neutral-800 rounded-xl px-3 py-2 text-white outline-none focus:border-orange-500"
          >
            <option value="todos">Todos os Profissionais</option>
            {staffUsers.map((u) => (
              <option key={u.id} value={String(u.id)}>
                {u.nome} ({u.tipo === 'instrutor' ? 'Instrutor' : 'Professor'})
              </option>
            ))}
          </select>

          <select
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value)}
            className="bg-[#1a1a1a] border border-neutral-800 rounded-xl px-3 py-2 text-white outline-none focus:border-orange-500"
          >
            <option value="todos">Todas as Provas da Equipe</option>
            {staffExams.map((ex) => (
              <option key={ex.id} value={String(ex.id)}>
                {ex.tituloProva}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#1a1a1a] border border-neutral-800 rounded-xl px-3 py-2 text-white outline-none focus:border-orange-500"
          >
            <option value="todos">Todas as Situações</option>
            <option value="concluida">Concluída</option>
            <option value="pendente_correcao">Aguardando Correção</option>
            <option value="em_andamento">Em Andamento</option>
            <option value="expirada">Expirada</option>
            <option value="antifraude">Antifraude</option>
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="bg-[#1a1a1a] border border-neutral-800 rounded-xl px-3 py-2 text-white outline-none focus:border-orange-500"
            title="Data Inicial"
          />

          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="bg-[#1a1a1a] border border-neutral-800 rounded-xl px-3 py-2 text-white outline-none focus:border-orange-500"
            title="Data Final"
          />
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-[#141414] rounded-2xl border border-neutral-800 overflow-hidden shadow-lg">
        {errorMsg ? (
          <div className="p-6 text-center text-xs text-red-400 font-semibold">{errorMsg}</div>
        ) : loading ? (
          <div className="p-10 text-center space-y-2">
            <Loader2 className="w-7 h-7 text-orange-500 animate-spin mx-auto" />
            <p className="text-xs text-neutral-400">Carregando resultados da equipe...</p>
          </div>
        ) : results.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <BarChart3 className="w-9 h-9 text-neutral-600 mx-auto" />
            <p className="text-sm font-bold text-neutral-300">Nenhum resultado encontrado para os filtros selecionados.</p>
            <p className="text-xs text-neutral-500">
              Envie uma prova para professores ou instrutores na aba "Provas Teóricas" para acompanhar os resultados aqui.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-950/80 border-b border-neutral-800 text-[10px] uppercase tracking-wider text-neutral-400">
                <tr>
                  <th className="py-3 px-4">Profissional</th>
                  <th className="py-3 px-4">Prova</th>
                  <th className="py-3 px-4">Situação</th>
                  <th className="py-3 px-4">Nota</th>
                  <th className="py-3 px-4">Desempenho</th>
                  <th className="py-3 px-4">Tempo</th>
                  <th className="py-3 px-4">Data</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/70">
                {results.map((item) => {
                  const dateFmt = formatOfficialDateTime(item.finishedAtISO || item.startedAtISO);
                  return (
                    <tr key={item.id} className="hover:bg-white/[0.02] transition">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-white">{item.participantName || 'Profissional'}</div>
                        <span
                          className={`inline-block mt-0.5 text-[9px] font-black uppercase px-2 py-0.5 rounded ${
                            item.participantType === 'instrutor'
                              ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                              : 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                          }`}
                        >
                          {item.participantType === 'instrutor' ? 'Instrutor' : 'Professor'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-neutral-200">{item.examTitle || 'Prova Teórica'}</div>
                        <span className="text-[10px] text-neutral-500">
                          {item.examType === 'discursiva' ? 'Discursiva' : 'Objetiva'} • Tentativa #{item.attemptNumber}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {item.antifraudeTriggered || item.status === 'antifraude' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-red-500/15 text-red-300 border border-red-500/30">
                            Antifraude
                          </span>
                        ) : item.status === 'em_andamento' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            Em Andamento
                          </span>
                        ) : item.pendingGrading ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-blue-500/15 text-blue-300 border border-blue-500/30">
                            Aguardando Correção
                          </span>
                        ) : item.status === 'expirada' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            Expirada
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Concluída
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        {item.score !== null && item.score !== undefined ? (
                          <div>
                            <strong className="text-orange-400 text-sm">{item.score}</strong>
                            <span className="text-neutral-500"> / {item.maxScore}</span>
                            {item.aproveitamentoPercent !== null && item.aproveitamentoPercent !== undefined && (
                              <span className="block text-[10px] text-neutral-400">{item.aproveitamentoPercent}%</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-neutral-400">Pendente</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[11px] text-neutral-300">
                        <div>
                          Resp: <strong>{item.answeredCount ?? 0}</strong>/{item.totalQuestions}
                          {(item.expiredCount ?? 0) > 0 && (
                            <span className="text-amber-400 ml-1.5">• Exp: {item.expiredCount}</span>
                          )}
                        </div>
                        {item.examType === 'objetiva' && (
                          <div className="text-[10px] text-neutral-400">
                            Acertos: <strong className="text-emerald-400">{item.correctCount ?? 0}</strong> • Erros:{' '}
                            <strong className="text-red-400">{item.wrongCount ?? 0}</strong>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-neutral-300">
                        {formatSecondsHumanPt(item.totalTimeSpentSec)}
                      </td>
                      <td className="py-3.5 px-4 text-[11px] text-neutral-400">
                        {dateFmt?.formatted || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={detailLoading}
                          onClick={() => handleOpenDetail(item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 text-orange-300 font-bold text-[11px] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Detalhes</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail & Grading Modal */}
      {selectedDetail &&
        createPortal(
          <div
            className="fixed inset-0 bg-black/85 backdrop-blur-lg z-[99999] flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setSelectedDetail(null)}
          >
            <div
              className="bg-[#141414] border border-neutral-800 rounded-2xl max-w-3xl w-full p-6 space-y-5 shadow-2xl text-left max-h-[90vh] overflow-y-auto custom-scrollbar"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-neutral-800 pb-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-orange-400">
                    Auditoria Individual da Equipe
                  </span>
                  <h4 className="text-lg font-black text-white mt-0.5">
                    {selectedDetail.attempt.participantName} — {selectedDetail.attempt.examTitle}
                  </h4>
                  <p className="text-xs text-neutral-400 mt-1">
                    Cargo:{' '}
                    <strong className="text-neutral-200 uppercase">
                      {selectedDetail.attempt.participantType}
                    </strong>{' '}
                    • Tempo total:{' '}
                    <strong className="text-cyan-300">
                      {formatSecondsHumanPt(selectedDetail.attempt.totalTimeSpentSec)}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetail(null)}
                  className="p-1.5 rounded-lg bg-neutral-900 text-neutral-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {selectedDetail.attempt.antifraudeTriggered && (
                <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    Tentativa encerrada pelo antifraude: {selectedDetail.attempt.antifraudeDetail || 'Saída da tela'}
                  </span>
                </div>
              )}

              {/* Question-by-question breakdown */}
              <div className="space-y-3">
                {Object.values(selectedDetail.attempt.questionTimings || {})
                  .sort((a, b) => a.questionIndex - b.questionIndex)
                  .map((qt) => {
                    const qObj = selectedDetail.exam?.questoes?.[qt.questionIndex];
                    return (
                      <div
                        key={qt.questionIndex}
                        className="p-4 rounded-xl bg-neutral-950/70 border border-neutral-800 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-black text-orange-400">
                            Questão {qt.questionNumber} ({qt.pontuacaoMax} pts)
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-mono text-neutral-400 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatSecondsHumanPt(qt.timeSpentSec)}
                              {qt.timeLimitSeconds ? ` / ${formatSecondsHumanPt(qt.timeLimitSeconds)}` : ''}
                            </span>
                            {qt.status === 'respondida' ? (
                              qt.questionType === 'discursiva' ? (
                                <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[10px] font-bold uppercase">
                                  Respondida
                                </span>
                              ) : qt.isCorrect ? (
                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold uppercase flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" /> Correta ({qt.pointsAwarded} pts)
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 text-[10px] font-bold uppercase flex items-center gap-1">
                                  <XCircle className="w-3 h-3" /> Incorreta (0 pts)
                                </span>
                              )
                            ) : qt.status === 'expirada' ? (
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold uppercase">
                                Expirada (0 pts)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 text-[10px] font-bold uppercase">
                                {qt.status === 'antifraude' ? 'Antifraude' : 'Não iniciada'}
                              </span>
                            )}
                          </div>
                        </div>

                        {qObj?.pergunta && (
                          <p className="text-neutral-200 font-semibold whitespace-pre-wrap">{qObj.pergunta}</p>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                          <div className="p-2.5 rounded-lg bg-neutral-900 border border-neutral-800">
                            <span className="text-neutral-500 block">Resposta registrada:</span>
                            <strong className="text-white break-words">
                              {qt.chosenAnswer || 'Sem resposta'}
                            </strong>
                          </div>
                          {qt.correctAnswer && (
                            <div className="p-2.5 rounded-lg bg-neutral-900 border border-neutral-800">
                              <span className="text-neutral-500 block">Gabarito / Referência:</span>
                              <strong className="text-emerald-400 break-words">{qt.correctAnswer}</strong>
                            </div>
                          )}
                        </div>

                        {/* Per-question score input for discursive grading */}
                        {qt.questionType === 'discursiva' && selectedDetail.attempt.status !== 'em_andamento' && (
                          <div className="pt-1 flex items-center gap-2">
                            <label className="text-[11px] text-neutral-400">Nota nesta questão (máx {qt.pontuacaoMax}):</label>
                            <input
                              type="number"
                              min={0}
                              max={qt.pontuacaoMax}
                              step="0.5"
                              value={gradingQuestionScores[qt.questionIndex] ?? ''}
                              onChange={(e) => handleQuestionScoreChange(qt.questionIndex, e.target.value)}
                              className="w-24 bg-[#1a1a1a] border border-neutral-700 rounded-lg px-2.5 py-1 text-white text-xs"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>

              {/* Admin Discursive / Final Grading Box */}
              {selectedDetail.attempt.status !== 'em_andamento' && (
                <div className="p-4 rounded-xl bg-neutral-950 border border-orange-500/30 space-y-3 text-xs">
                  <div className="flex items-center gap-2 font-black text-orange-400 uppercase tracking-wider">
                    <Award className="w-4 h-4" />
                    <span>Correção / Homologação de Nota pelo Administrador</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-neutral-400 mb-1">
                        Nota Total (máx {selectedDetail.attempt.maxScore})
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={selectedDetail.attempt.maxScore}
                        step="0.5"
                        value={gradingScoreInput}
                        onChange={(e) => setGradingScoreInput(e.target.value)}
                        className="w-full bg-[#1a1a1a] border border-neutral-700 rounded-xl px-3 py-2 text-white font-bold"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-neutral-400 mb-1">Feedback para o profissional</label>
                      <input
                        type="text"
                        placeholder="Comentário opcional sobre o desempenho..."
                        value={gradingFeedbackInput}
                        onChange={(e) => setGradingFeedbackInput(e.target.value)}
                        className="w-full bg-[#1a1a1a] border border-neutral-700 rounded-xl px-3 py-2 text-white"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingGrade}
                      onClick={handleSaveGrade}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white font-black text-xs uppercase cursor-pointer flex items-center gap-2 disabled:opacity-50"
                    >
                      {savingGrade && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Salvar Nota Oficial</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default AvaliacoesProfessoresAdminPane;
