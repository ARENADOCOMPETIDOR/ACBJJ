import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ExamAttempt, SentExam, User } from '../../types';
import { getAuthHeaders } from '../../utils/authHeaders';
import { useServerNow, getServerNow } from '../../hooks/useServerClock';
import {
  formatOfficialDateTime,
  formatSecondsHumanPt,
  getExamDateRange,
  getExamDeadlineMs,
  getExamEstimatedDurationSummary,
  getExamReleaseMs,
  getExamReleaseStatus,
  isExamAssignedToStaffUser,
  isExamExpired,
  isExamScheduled,
  resolveExamPresentationFormat,
} from '../../utils/examUtils';
import { ExamCountdown, ScheduledReleaseCountdown } from './ExamCountdown';
import SequentialExamRunner from './SequentialExamRunner';

interface StaffExamsSectionProps {
  currentUser: User;
  provasEnviadas: SentExam[];
  onRefreshExamOnRelease?: (examId: number) => Promise<SentExam | null | void> | void;
}

export const StaffExamsSection: React.FC<StaffExamsSectionProps> = ({
  currentUser,
  provasEnviadas,
  onRefreshExamOnRelease,
}) => {
  const serverNow = useServerNow();
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [loadingAttempts, setLoadingAttempts] = useState(true);

  const [answeringExam, setAnsweringExam] = useState<SentExam | null>(null);
  const [pendingWarningExam, setPendingWarningExam] = useState<SentExam | null>(null);
  const [antifraudeChecked, setAntifraudeChecked] = useState(false);
  const [fraudModalInfo, setFraudModalInfo] = useState<{
    examTitle: string;
    timestamp: string;
    answeredCount: number;
    totalCount: number;
  } | null>(null);

  const fetchMyAttempts = useCallback(async () => {
    setLoadingAttempts(true);
    try {
      const res = await fetch(`/api/cloudsql/exams/attempts/my?_t=${Date.now()}`, {
        headers: getAuthHeaders({ 'Cache-Control': 'no-cache' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && Array.isArray(data.attempts)) {
        setAttempts(data.attempts);
      }
    } catch {
      // keep existing state
    } finally {
      setLoadingAttempts(false);
    }
  }, []);

  useEffect(() => {
    fetchMyAttempts();
  }, [fetchMyAttempts]);

  const myStaffExams = useMemo(() => {
    const seen = new Set<string>();
    return (provasEnviadas || []).filter((p) => {
      if (!p || p.id === undefined || p.id === null) return false;
      const key = String(p.id);
      if (seen.has(key)) return false;
      if (!isExamAssignedToStaffUser(p, currentUser)) return false;
      seen.add(key);
      return true;
    });
  }, [provasEnviadas, currentUser]);

  // Auto-sync scheduled exams as soon as release time is reached
  useEffect(() => {
    if (!onRefreshExamOnRelease || myStaffExams.length === 0) return;
    myStaffExams.forEach((p) => {
      if (
        getExamReleaseStatus(p, serverNow) !== 'PROGRAMADA' &&
        (!p.questoes || p.questoes.length === 0) &&
        (p.questoesCount ?? 0) > 0
      ) {
        onRefreshExamOnRelease(p.id);
      }
    });
  }, [myStaffExams, serverNow, onRefreshExamOnRelease]);

  const latestAttemptByExamId = useMemo(() => {
    const map = new Map<string, ExamAttempt>();
    for (const att of attempts) {
      const k = String(att.examId);
      const prev = map.get(k);
      if (!prev || Number(att.attemptNumber || 0) >= Number(prev.attemptNumber || 0)) {
        map.set(k, att);
      }
    }
    return map;
  }, [attempts]);

  const handleRequestStart = (exam: SentExam) => {
    const nowMs = getServerNow();
    if (isExamScheduled(exam, nowMs)) {
      const { releaseFormatted } = getExamDateRange(exam);
      alert(`⏳ Esta prova está programada para liberação em ${releaseFormatted || 'breve'}.`);
      return;
    }
    if (!exam.questoes || exam.questoes.length === 0) {
      if ((exam.questoesCount ?? 0) > 0) {
        onRefreshExamOnRelease?.(exam.id);
        alert('🔄 A prova acabou de ser liberada e as questões estão sendo sincronizadas. Tente novamente em instantes.');
        return;
      }
      alert('⚠️ Esta avaliação não possui questões cadastradas no momento.');
      return;
    }
    if (isExamExpired(exam, nowMs)) {
      alert('⚠️ O prazo de validade desta avaliação já expirou.');
      return;
    }
    setPendingWarningExam(exam);
    setAntifraudeChecked(false);
  };

  const handleConfirmStart = () => {
    if (!pendingWarningExam || !antifraudeChecked) return;
    const target = pendingWarningExam;
    setPendingWarningExam(null);
    setAntifraudeChecked(false);
    setAnsweringExam(target);
  };

  const participantType: 'professor' | 'instrutor' =
    currentUser?.tipo === 'instrutor' ? 'instrutor' : 'professor';

  if (answeringExam) {
    return (
      <div className="space-y-4 text-left animate-fade-in">
        <SequentialExamRunner
          exam={answeringExam}
          participantType={participantType}
          onCancel={() => {
            setAnsweringExam(null);
            fetchMyAttempts();
          }}
          onCompleted={({ attempt }) => {
            setAttempts((prev) => {
              const filtered = prev.filter((a) => a.id !== attempt.id);
              return [attempt, ...filtered];
            });
          }}
          onAntifraudTriggered={(details) => {
            setAnsweringExam(null);
            fetchMyAttempts();
            setFraudModalInfo({
              examTitle: details.examTitle,
              timestamp: details.timestamp,
              answeredCount: details.answeredCount,
              totalCount: details.totalCount,
            });
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left animate-fade-in">
      <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
        <div className="flex items-center justify-between gap-3 mb-6 pb-3 border-b border-neutral-900 flex-wrap">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-5.5 h-5.5 text-orange-500" />
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-wider">
                Minhas Provas Teóricas ({currentUser.tipo === 'instrutor' ? 'Instrutor' : 'Professor'})
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Avaliações teóricas enviadas pelo Administrador Geral especificamente para a equipe técnica
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchMyAttempts}
            className="text-xs font-bold bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 px-3 py-1.5 rounded-xl cursor-pointer flex items-center gap-1.5"
          >
            {loadingAttempts ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
            <span>Atualizar</span>
          </button>
        </div>

        {myStaffExams.length === 0 ? (
          <div className="text-center py-12 bg-neutral-950/40 rounded-2xl border border-neutral-800/80 space-y-2">
            <BookOpen className="w-10 h-10 text-neutral-600 mx-auto" />
            <p className="text-sm font-bold text-neutral-300">Nenhuma prova teórica atribuída ao seu perfil no momento.</p>
            <p className="text-xs text-neutral-500">
              Quando o Administrador Geral enviar avaliações para professores ou instrutores, elas aparecerão aqui.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myStaffExams.map((p) => {
              const releaseStatus = getExamReleaseStatus(p, serverNow);
              const isProgramada = releaseStatus === 'PROGRAMADA';
              const releaseMs = getExamReleaseMs(p);
              const myAttempt = latestAttemptByExamId.get(String(p.id));

              const retakeTimes = Number(
                p.refazerLiberadoFlags?.[String(currentUser.id)]?.vezesLiberadas ??
                  p.refazerLiberadoFlags?.[String(currentUser.uid || '')]?.vezesLiberadas ??
                  0
              );
              const maxAllowedAttempts = 1 + Math.max(0, retakeTimes);
              const hasFinishedAttempt =
                Boolean(myAttempt && myAttempt.status !== 'em_andamento') &&
                Number(myAttempt?.attemptNumber || 1) >= maxAllowedAttempts;
              const isInProgress = Boolean(myAttempt && myAttempt.status === 'em_andamento');
              const isRetakeReady =
                Boolean(myAttempt && myAttempt.status !== 'em_andamento') &&
                Number(myAttempt?.attemptNumber || 1) < maxAllowedAttempts;

              const expired = isExamExpired(p, serverNow);
              const { limitFormatted, releaseFormatted, limitDateTimeFormatted } = getExamDateRange(p);
              const qTotal = p.questoes?.length || p.questoesCount || 0;
              const durationSummary = getExamEstimatedDurationSummary(p.questoes || [], p.tempoPadraoSegundos);
              const examFormat = resolveExamPresentationFormat(p);
              const isSyncingQuestions =
                !isProgramada && (!p.questoes || p.questoes.length === 0) && (p.questoesCount ?? 0) > 0;

              return (
                <div
                  key={p.id}
                  className={`p-5 rounded-2xl border bg-neutral-950/40 text-left space-y-3 ${
                    isProgramada
                      ? 'border-amber-500/35 bg-amber-500/5'
                      : hasFinishedAttempt
                      ? 'border-neutral-800'
                      : expired
                      ? 'border-red-500/30 bg-red-500/5'
                      : 'border-orange-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[9px] font-extrabold uppercase tracking-widest bg-neutral-900 text-neutral-300 py-1 px-2.5 rounded-md">
                        {p.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'}
                      </span>
                      {examFormat === 'sequencial' && (
                        <span className="text-[9px] font-extrabold uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 py-0.5 px-2 rounded-md">
                          1 questão por vez
                        </span>
                      )}
                    </div>

                    {isProgramada ? (
                      <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 py-0.5 px-2 rounded-md border border-amber-500/40 flex items-center gap-1">
                        <CalendarClock className="w-3 h-3" /> PROGRAMADA
                      </span>
                    ) : hasFinishedAttempt ? (
                      <span
                        className={`text-[9px] font-black uppercase tracking-wider py-0.5 px-2 rounded-md border flex items-center gap-1 ${
                          myAttempt?.antifraudeTriggered
                            ? 'bg-red-500/15 text-red-300 border-red-500/35'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        }`}
                      >
                        {myAttempt?.antifraudeTriggered ? (
                          <>
                            <ShieldAlert className="w-3 h-3" /> Antifraude
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3" /> Concluída
                          </>
                        )}
                      </span>
                    ) : isInProgress ? (
                      <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 py-0.5 px-2 rounded-md border border-amber-500/40">
                        Em Andamento (Q{(myAttempt?.currentQuestionIndex || 0) + 1}/{qTotal})
                      </span>
                    ) : expired ? (
                      <span className="text-[9px] font-black uppercase tracking-wider bg-red-500/20 text-red-300 py-0.5 px-2 rounded-md border border-red-500/40 flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Prazo Encerrado
                      </span>
                    ) : null}
                  </div>

                  <h4 className="font-bold text-white text-sm">{p.tituloProva}</h4>

                  <div className="text-xs text-neutral-400 space-y-1">
                    <p>
                      Questões: <strong className="text-neutral-200">{qTotal}</strong> | Pontuação máxima:{' '}
                      <strong className="text-neutral-200">{p.pontuacaoTotal} pts</strong>
                    </p>
                    {durationSummary.timedCount > 0 && (
                      <p className="text-[11px] text-cyan-300 flex items-center gap-1">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>
                          Duração estimada: <strong>{durationSummary.formattedTotal}</strong>
                          {durationSummary.hasUntimedQuestions ? ' (+ questões sem limite)' : ''}
                        </span>
                      </p>
                    )}

                    {isProgramada ? (
                      <div className="space-y-2 pt-1">
                        <p className="text-[11px] text-amber-300 font-semibold">
                          Liberação prevista: <strong>{releaseFormatted || 'Em breve'}</strong>
                        </p>
                        {p.prazoDias && (
                          <p className="text-[11px] text-neutral-400">
                            Prazo: {p.prazoDias} dia(s) após liberação {limitDateTimeFormatted ? `(até ${limitDateTimeFormatted})` : ''}
                          </p>
                        )}
                        <ScheduledReleaseCountdown
                          releaseMs={releaseMs}
                          variant="dashboard"
                          onReleaseReached={() => onRefreshExamOnRelease?.(p.id)}
                        />
                      </div>
                    ) : (
                      <>
                        {p.prazoDias && (
                          <p className="text-[11px] text-neutral-400 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-orange-400" />
                            <span>Disponível até: <strong className="text-neutral-300">{limitFormatted}</strong></span>
                          </p>
                        )}
                        {!hasFinishedAttempt && (
                          <div className="pt-1">
                            <ExamCountdown deadlineMs={getExamDeadlineMs(p)} variant="card" />
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Personal Result Card */}
                  {hasFinishedAttempt && myAttempt && (
                    <div className="p-3.5 rounded-xl bg-neutral-900/80 border border-neutral-800 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-neutral-400 font-semibold">Sua Nota:</span>
                        <strong className="text-orange-400 text-sm font-black flex items-center gap-1">
                          <Award className="w-4 h-4" />
                          {myAttempt.score !== null && myAttempt.score !== undefined
                            ? `${myAttempt.score} / ${myAttempt.maxScore} pts`
                            : 'Aguardando correção do Administrador'}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-neutral-400">
                        <span>Tempo gasto: <strong className="text-neutral-200">{formatSecondsHumanPt(myAttempt.totalTimeSpentSec)}</strong></span>
                        <span>
                          Concluída em:{' '}
                          <strong className="text-neutral-200">
                            {formatOfficialDateTime(myAttempt.finishedAtISO || myAttempt.startedAtISO)?.formatted || '-'}
                          </strong>
                        </span>
                      </div>
                      {myAttempt.feedbackProfessor && (
                        <div className="pt-1.5 border-t border-neutral-800 text-[11px] text-emerald-300">
                          <strong>Observação do Mestre:</strong> {myAttempt.feedbackProfessor}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Action button */}
                  {!isProgramada && !hasFinishedAttempt && (
                    expired && !isInProgress ? (
                      <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-center text-xs text-red-300 font-bold">
                        Prazo encerrado em {limitFormatted}.
                      </div>
                    ) : isSyncingQuestions ? (
                      <button
                        type="button"
                        onClick={() => onRefreshExamOnRelease?.(p.id)}
                        className="w-full py-2.5 px-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Sincronizar Questões</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRequestStart(p)}
                        className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-black text-xs uppercase tracking-wider shadow-md cursor-pointer flex items-center justify-center gap-2 transition"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>
                          {isInProgress
                            ? 'Retomar Avaliação em Andamento'
                            : isRetakeReady
                            ? 'Refazer Avaliação'
                            : 'Iniciar Avaliação'}
                        </span>
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pre-exam antifraud notice modal */}
      {pendingWarningExam &&
        createPortal(
          <div
            className="fixed inset-0 bg-black/90 backdrop-blur-xl z-[99999] flex items-center justify-center p-4"
            onClick={() => setPendingWarningExam(null)}
          >
            <div
              className="bg-[#141414] border-2 border-amber-500/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl text-left animate-scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                <div className="flex items-center gap-2 text-amber-400">
                  <ShieldAlert className="w-5 h-5" />
                  <h4 className="text-sm sm:text-base font-black text-white uppercase">
                    Avaliação Teórica Oficial • Antifraude Ativo
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingWarningExam(null)}
                  className="text-neutral-400 hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-neutral-950/70 border border-neutral-800 rounded-xl p-4 space-y-2.5 text-xs text-neutral-300 leading-relaxed">
                <p className="font-bold text-white">{pendingWarningExam.tituloProva}</p>
                <p>• Não troque de aba, não minimize a janela e não saia da tela durante a prova.</p>
                <p>• Em caso de saída, o sistema antifraude encerrará a tentativa imediatamente.</p>
                {resolveExamPresentationFormat(pendingWarningExam) === 'sequencial' && (
                  <p className="text-cyan-300 font-semibold">
                    • Formato sequencial: 1 questão por vez, sem retorno, com cronômetro controlado no servidor.
                  </p>
                )}
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-neutral-800 bg-[#1a1a1a] cursor-pointer">
                <input
                  type="checkbox"
                  checked={antifraudeChecked}
                  onChange={(e) => setAntifraudeChecked(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-orange-500 cursor-pointer"
                />
                <span className="text-xs text-neutral-200 font-semibold">
                  Li e concordo com as regras antifraude e cronometragem oficial da avaliação.
                </span>
              </label>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={!antifraudeChecked}
                  onClick={handleConfirmStart}
                  className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 disabled:opacity-40 text-white font-black text-xs uppercase tracking-wider cursor-pointer"
                >
                  Iniciar Avaliação Agora
                </button>
                <button
                  type="button"
                  onClick={() => setPendingWarningExam(null)}
                  className="px-4 py-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-bold text-neutral-300 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Antifraud Alert Modal */}
      {fraudModalInfo &&
        createPortal(
          <div className="fixed inset-0 bg-black/95 backdrop-blur-xl z-[999999] flex items-center justify-center p-4">
            <div className="bg-[#1b0505] border-2 border-red-500 rounded-2xl max-w-md w-full p-6 space-y-4 text-left shadow-2xl">
              <div className="flex items-center gap-2 text-red-400">
                <AlertTriangle className="w-6 h-6" />
                <h4 className="text-base font-black text-white uppercase">Prova Encerrada pelo Antifraude</h4>
              </div>
              <p className="text-xs text-neutral-200 leading-relaxed">
                Foi detectada troca de aba ou saída da tela durante <strong>{fraudModalInfo.examTitle}</strong> às{' '}
                <strong>{fraudModalInfo.timestamp}</strong>.
              </p>
              <p className="text-xs text-red-300 font-semibold">
                Questões confirmadas antes do bloqueio: {fraudModalInfo.answeredCount} de {fraudModalInfo.totalCount}.
              </p>
              <button
                type="button"
                onClick={() => setFraudModalInfo(null)}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs uppercase cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default StaffExamsSection;
