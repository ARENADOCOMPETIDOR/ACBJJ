import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Lock,
  Send,
  ShieldAlert,
  Timer,
  XCircle,
  Award,
} from 'lucide-react';
import { ExamAttempt, ExamQuestion, SentExam } from '../../types';
import { getAuthHeaders } from '../../utils/authHeaders';
import {
  formatSecondsHumanPt,
  formatSecondsToMMSS,
  getQuestionTimeLimitSeconds,
  resolveExamPresentationFormat,
} from '../../utils/examUtils';

interface SequentialExamRunnerProps {
  exam: SentExam;
  participantType: 'aluno' | 'professor' | 'instrutor';
  alunoId?: number | string;
  onCancel: () => void;
  onCompleted: (result: { attempt: ExamAttempt; exam?: SentExam }) => void;
  onAntifraudTriggered?: (details: {
    examTitle: string;
    examType: string;
    answeredCount: number;
    totalCount: number;
    timestamp: string;
    attempt?: ExamAttempt;
  }) => void;
}

interface QuestionFeedbackState {
  questionIndex: number;
  questionType: 'objetiva' | 'discursiva';
  isCorrect: boolean | null;
  correctAnswer: string | null;
  pointsAwarded: number | null;
  pontuacaoMax: number;
  expired: boolean;
  isLastQuestion: boolean;
}

export const SequentialExamRunner: React.FC<SequentialExamRunnerProps> = ({
  exam,
  participantType,
  alunoId,
  onCancel,
  onCompleted,
  onAntifraudTriggered,
}) => {
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [activeExam, setActiveExam] = useState<SentExam>(exam);
  const [attempt, setAttempt] = useState<ExamAttempt | null>(null);

  // Sequential mode states
  const [displayIndex, setDisplayIndex] = useState<number>(0);
  const [draftAnswer, setDraftAnswer] = useState<string>('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<QuestionFeedbackState | null>(null);
  const [awaitingLastFinalSubmit, setAwaitingLastFinalSubmit] = useState(false);

  // List-format legacy states
  const [listAnswers, setListAnswers] = useState<{ [qIdx: number]: string }>({});
  const [listLocked, setListLocked] = useState<{ [qIdx: number]: boolean }>({});

  // High-precision server-calibrated clock skew (serverTimeMs - Date.now())
  const clockSkewRef = useRef<number>(0);
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const expiringQuestionRef = useRef<number | null>(null);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef<boolean>(true);
  const antifraudTriggeredRef = useRef<boolean>(false);

  const attemptRef = useRef<ExamAttempt | null>(attempt);
  attemptRef.current = attempt;
  const activeExamRef = useRef<SentExam>(activeExam);
  activeExamRef.current = activeExam;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  const updateClockSkew = (serverTimeMs?: number) => {
    if (typeof serverTimeMs === 'number' && Number.isFinite(serverTimeMs) && serverTimeMs > 0) {
      clockSkewRef.current = serverTimeMs - Date.now();
      setNowMs(Date.now() + clockSkewRef.current);
    }
  };

  // Start or resume attempt on mount
  useEffect(() => {
    let cancelled = false;

    async function bootstrapAttempt() {
      setLoading(true);
      setInitError(null);
      try {
        const res = await fetch('/api/cloudsql/exams/attempts/start', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            examId: exam.id,
            ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (!res.ok || data?.success === false || !data?.attempt) {
          setInitError(data?.error || `Não foi possível iniciar a prova (HTTP ${res.status}).`);
          setLoading(false);
          return;
        }

        updateClockSkew(data.serverTimeMs);
        const startedAttempt: ExamAttempt = data.attempt;
        const resolvedExam: SentExam = data.exam || exam;

        setActiveExam(resolvedExam);
        setAttempt(startedAttempt);
        setDisplayIndex(startedAttempt.currentQuestionIndex || 0);
        setDraftAnswer('');
        setFeedback(null);
        setAwaitingLastFinalSubmit(false);
        setLoading(false);

        if (startedAttempt.status !== 'em_andamento') {
          onCompleted({ attempt: startedAttempt, exam: resolvedExam });
          return;
        }

        // Initialize current question timer if still null (e.g. resumed right after transition pause)
        const fmt = startedAttempt.formatoApresentacao || resolveExamPresentationFormat(resolvedExam);
        const curIdx = startedAttempt.currentQuestionIndex || 0;
        const curTiming = startedAttempt.questionTimings?.[curIdx];
        if (fmt === 'sequencial' && (!curTiming || curTiming.startedAtMs === null)) {
          const enterRes = await fetch('/api/cloudsql/exams/attempts/enter-question', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
              attemptId: startedAttempt.id,
              questionIndex: curIdx,
              ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
            }),
          });
          const enterData = await enterRes.json().catch(() => ({}));
          if (!cancelled && enterRes.ok && enterData?.attempt) {
            updateClockSkew(enterData.serverTimeMs);
            setAttempt(enterData.attempt);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setInitError('Erro de conexão ao iniciar a prova no servidor.');
          setLoading(false);
        }
      }
    }

    bootstrapAttempt();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam.id, alunoId]);

  // Antifraud visibilitychange listener while attempt is active
  useEffect(() => {
    if (!attempt || attempt.status !== 'em_andamento') return;

    const handleVisibilityChange = async () => {
      if (!document.hidden || antifraudTriggeredRef.current) return;
      const curAttempt = attemptRef.current;
      const curExam = activeExamRef.current;
      if (!curAttempt || curAttempt.status !== 'em_andamento') return;

      antifraudTriggeredRef.current = true;
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
      }

      const answeredCount = Object.keys(curAttempt.confirmedQuestions || {}).filter(
        (k) => curAttempt.confirmedQuestions[Number(k)]
      ).length;

      try {
        const res = await fetch('/api/cloudsql/exams/attempts/finish', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            attemptId: curAttempt.id,
            isAntifraude: true,
            antifraudeDetail: 'Troca de aba ou perda de foco durante a prova',
            ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
          }),
          // Keep the server-side antifraud closure request alive when the browser
          // moves the page into the background, so the finish timestamp is persisted.
          keepalive: true,
        });
        const data = await res.json().catch(() => ({}));
        const finishedAttempt: ExamAttempt = data?.attempt || {
          ...curAttempt,
          status: 'antifraude',
          antifraudeTriggered: true,
          score: 0,
        };
        if (mountedRef.current) {
          setAttempt(finishedAttempt);
          onCompleted({ attempt: finishedAttempt, exam: data?.exam || curExam });
        }
        onAntifraudTriggered?.({
          examTitle: curExam.tituloProva,
          examType: curExam.tipo === 'objetiva' ? 'Objetiva (Múltipla Escolha)' : 'Discursiva (Texto)',
          answeredCount,
          totalCount: curExam.questoes?.length || curAttempt.totalQuestions || 0,
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          attempt: finishedAttempt,
        });
      } catch {
        onAntifraudTriggered?.({
          examTitle: curExam.tituloProva,
          examType: curExam.tipo === 'objetiva' ? 'Objetiva (Múltipla Escolha)' : 'Discursiva (Texto)',
          answeredCount,
          totalCount: curExam.questoes?.length || curAttempt.totalQuestions || 0,
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        });
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt?.id, attempt?.status, alunoId]);

  const formato = attempt?.formatoApresentacao || resolveExamPresentationFormat(activeExam);
  const questoes: ExamQuestion[] = Array.isArray(activeExam?.questoes) ? activeExam.questoes : [];
  const currentQuestion: ExamQuestion | undefined = questoes[displayIndex];
  const currentTiming = attempt?.questionTimings?.[displayIndex];
  const currentLimitSec = getQuestionTimeLimitSeconds(activeExam, currentQuestion);
  const deadlineAtMs = currentTiming?.deadlineAtMs ?? null;

  // High-frequency 100ms ticker for smooth burning fuse animation while timed question is open
  useEffect(() => {
    if (
      !attempt ||
      attempt.status !== 'em_andamento' ||
      formato !== 'sequencial' ||
      feedback !== null ||
      awaitingLastFinalSubmit ||
      deadlineAtMs === null
    ) {
      return;
    }

    setNowMs(Date.now() + clockSkewRef.current);
    const id = setInterval(() => {
      setNowMs(Date.now() + clockSkewRef.current);
    }, 100);
    return () => clearInterval(id);
  }, [attempt?.status, formato, feedback, awaitingLastFinalSubmit, deadlineAtMs]);

  const remainingMs = deadlineAtMs !== null ? Math.max(0, deadlineAtMs - nowMs) : null;
  const remainingSecDisplay = remainingMs !== null ? Math.ceil(remainingMs / 1000) : null;
  const percentRemaining = useMemo(() => {
    if (remainingMs === null || !currentLimitSec || currentLimitSec <= 0) return 100;
    return Math.max(0, Math.min(100, (remainingMs / (currentLimitSec * 1000)) * 100));
  }, [remainingMs, currentLimitSec]);

  // Auto-expire when burning fuse hits 0s
  useEffect(() => {
    if (
      !attempt ||
      attempt.status !== 'em_andamento' ||
      formato !== 'sequencial' ||
      feedback !== null ||
      awaitingLastFinalSubmit ||
      deadlineAtMs === null ||
      remainingMs === null ||
      remainingMs > 0
    ) {
      return;
    }

    if (expiringQuestionRef.current === displayIndex) return;
    expiringQuestionRef.current = displayIndex;

    let cancelled = false;

    async function handleExpireTimeout(attemptRetryCount = 0) {
      if (!attempt || cancelled) return;
      setSubmittingAction(true);
      setActionError(null);

      try {
        const res = await fetch('/api/cloudsql/exams/attempts/expire-question', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({
            attemptId: attempt.id,
            questionIndex: displayIndex,
            ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        // If client hit 0ms slightly before server clock skew, wait 500ms and retry once
        if (res.status === 400 && data?.code === 'QUESTION_TIMER_NOT_EXPIRED' && attemptRetryCount < 3) {
          setTimeout(() => {
            if (!cancelled) handleExpireTimeout(attemptRetryCount + 1);
          }, 600);
          return;
        }

        if (!res.ok || data?.success === false || !data?.attempt) {
          setActionError(data?.error || 'Erro ao registrar expiração da questão.');
          setSubmittingAction(false);
          expiringQuestionRef.current = null;
          return;
        }

        updateClockSkew(data.serverTimeMs);
        const nextAttempt: ExamAttempt = data.attempt;
        const autoFinalized = Boolean(data.autoFinalized) || nextAttempt.status !== 'em_andamento';

        setAttempt(nextAttempt);
        setFeedback({
          questionIndex: displayIndex,
          questionType: (currentQuestion?.tipo || activeExam.tipo || 'objetiva') as 'objetiva' | 'discursiva',
          isCorrect: false,
          correctAnswer: null,
          pointsAwarded: 0,
          pontuacaoMax: Number(currentQuestion?.pontuacao || 0),
          expired: true,
          isLastQuestion: autoFinalized,
        });
        setSubmittingAction(false);

        transitionTimerRef.current = setTimeout(async () => {
          if (!mountedRef.current) return;
          if (autoFinalized) {
            setFeedback(null);
            onCompleted({ attempt: nextAttempt, exam: data.exam || activeExam });
            return;
          }
          const nextIdx = nextAttempt.currentQuestionIndex;
          setFeedback(null);
          setDraftAnswer('');
          setDisplayIndex(nextIdx);
          expiringQuestionRef.current = null;

          // Strictly start next question clock AFTER the 2s feedback pause
          try {
            const enterRes = await fetch('/api/cloudsql/exams/attempts/enter-question', {
              method: 'POST',
              headers: getAuthHeaders(),
              body: JSON.stringify({
                attemptId: nextAttempt.id,
                questionIndex: nextIdx,
                ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
              }),
            });
            const enterData = await enterRes.json().catch(() => ({}));
            if (mountedRef.current && enterRes.ok && enterData?.attempt) {
              updateClockSkew(enterData.serverTimeMs);
              setAttempt(enterData.attempt);
            }
          } catch {
            // Will retry or reconcile if needed
          }
        }, 2000);
      } catch {
        if (!cancelled) {
          setActionError('Falha de rede ao expirar questão.');
          setSubmittingAction(false);
          expiringQuestionRef.current = null;
        }
      }
    }

    handleExpireTimeout(0);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingMs, displayIndex, attempt?.id, attempt?.status, formato, feedback, awaitingLastFinalSubmit, deadlineAtMs]);

  const handleConfirmQuestion = async () => {
    if (!attempt || submittingAction || feedback || awaitingLastFinalSubmit) return;
    const cleanVal = draftAnswer.trim();
    if (!cleanVal) {
      setActionError('Selecione ou escreva uma resposta antes de confirmar.');
      return;
    }

    setSubmittingAction(true);
    setActionError(null);

    try {
      const res = await fetch('/api/cloudsql/exams/attempts/answer', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          attemptId: attempt.id,
          questionIndex: displayIndex,
          answer: cleanVal,
          ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data?.success === false || !data?.attempt) {
        setActionError(data?.error || 'Não foi possível confirmar sua resposta.');
        setSubmittingAction(false);
        return;
      }

      updateClockSkew(data.serverTimeMs);
      const nextAttempt: ExamAttempt = data.attempt;
      const isLast = Boolean(data.isLastQuestion) || displayIndex >= questoes.length - 1;
      const fb = data.feedback || {};

      setAttempt(nextAttempt);
      setFeedback({
        questionIndex: displayIndex,
        questionType: fb.questionType || (currentQuestion?.tipo || activeExam.tipo || 'objetiva'),
        isCorrect: fb.isCorrect ?? null,
        correctAnswer: fb.correctAnswer ?? null,
        pointsAwarded: fb.pointsAwarded ?? null,
        pontuacaoMax: Number(fb.pontuacaoMax ?? currentQuestion?.pontuacao ?? 0),
        expired: Boolean(fb.expired || data.expiredOnServer),
        isLastQuestion: isLast,
      });
      setSubmittingAction(false);

      if (isLast) {
        if (nextAttempt.status !== 'em_andamento') {
          // Expired on last question -> auto-finalized on server
          transitionTimerRef.current = setTimeout(() => {
            if (!mountedRef.current) return;
            setFeedback(null);
            onCompleted({ attempt: nextAttempt, exam: data.exam || activeExam });
          }, 1800);
        } else {
          // Confirmed last question -> show "Enviar Minhas Respostas" button
          setAwaitingLastFinalSubmit(true);
        }
        return;
      }

      // Intermediate question: show feedback for ~2000ms BEFORE starting next question timer
      transitionTimerRef.current = setTimeout(async () => {
        if (!mountedRef.current) return;
        const nextIdx = nextAttempt.currentQuestionIndex;
        setFeedback(null);
        setDraftAnswer('');
        setDisplayIndex(nextIdx);
        expiringQuestionRef.current = null;

        try {
          const enterRes = await fetch('/api/cloudsql/exams/attempts/enter-question', {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
              attemptId: nextAttempt.id,
              questionIndex: nextIdx,
              ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
            }),
          });
          const enterData = await enterRes.json().catch(() => ({}));
          if (mountedRef.current && enterRes.ok && enterData?.attempt) {
            updateClockSkew(enterData.serverTimeMs);
            setAttempt(enterData.attempt);
          }
        } catch {
          // ignored
        }
      }, 2000);
    } catch {
      setActionError('Erro de conexão ao enviar resposta.');
      setSubmittingAction(false);
    }
  };

  const handleFinishSequentialExam = async () => {
    if (!attempt || submittingAction) return;
    setSubmittingAction(true);
    setActionError(null);

    try {
      const res = await fetch('/api/cloudsql/exams/attempts/finish', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          attemptId: attempt.id,
          isAntifraude: false,
          ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false || !data?.attempt) {
        setActionError(data?.error || 'Não foi possível finalizar a prova.');
        setSubmittingAction(false);
        return;
      }
      updateClockSkew(data.serverTimeMs);
      const finished: ExamAttempt = data.attempt;
      setAttempt(finished);
      setFeedback(null);
      setAwaitingLastFinalSubmit(false);
      setSubmittingAction(false);
      onCompleted({ attempt: finished, exam: data.exam || activeExam });
    } catch {
      setActionError('Erro de conexão ao finalizar a prova.');
      setSubmittingAction(false);
    }
  };

  const handleFinishLegacyListExam = async () => {
    if (!attempt || submittingAction) return;
    const allLocked = questoes.every((_, idx) => listLocked[idx]);
    if (!allLocked) {
      setActionError(`Você precisa responder e confirmar todas as ${questoes.length} questões antes de enviar.`);
      return;
    }

    setSubmittingAction(true);
    setActionError(null);

    try {
      const res = await fetch('/api/cloudsql/exams/attempts/finish', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          attemptId: attempt.id,
          isAntifraude: false,
          answersMap: listAnswers,
          ...(alunoId !== undefined && alunoId !== null ? { alunoId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false || !data?.attempt) {
        setActionError(data?.error || 'Não foi possível finalizar a prova.');
        setSubmittingAction(false);
        return;
      }
      updateClockSkew(data.serverTimeMs);
      const finished: ExamAttempt = data.attempt;
      setAttempt(finished);
      setSubmittingAction(false);
      onCompleted({ attempt: finished, exam: data.exam || activeExam });
    } catch {
      setActionError('Erro de conexão ao enviar respostas.');
      setSubmittingAction(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="bg-[#141414] p-8 rounded-2xl border border-neutral-800 max-w-2xl mx-auto text-center space-y-3">
        <Loader2 className="w-8 h-8 text-orange-500 animate-spin mx-auto" />
        <p className="text-sm font-bold text-white">Sincronizando prova com o servidor oficial...</p>
        <p className="text-xs text-neutral-400">Validando cronômetro e progresso salvo.</p>
      </div>
    );
  }

  // Error state
  if (initError || !attempt) {
    return (
      <div className="bg-[#141414] p-6 rounded-2xl border border-red-500/30 max-w-xl mx-auto space-y-4 text-center">
        <AlertTriangle className="w-8 h-8 text-red-400 mx-auto" />
        <h3 className="text-base font-bold text-white">Não foi possível abrir a prova</h3>
        <p className="text-xs text-neutral-300">{initError || 'Tentativa indisponível.'}</p>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-bold text-white cursor-pointer"
        >
          Voltar
        </button>
      </div>
    );
  }

  // Completion Summary View (finished: concluida / expirada / antifraude)
  if (attempt.status !== 'em_andamento') {
    const timingsList = Object.values(attempt.questionTimings || {}).sort(
      (a, b) => a.questionIndex - b.questionIndex
    );
    const answeredCount = timingsList.filter((t) => t.status === 'respondida').length;
    const expiredCount = timingsList.filter((t) => t.status === 'expirada').length;
    const correctCount = timingsList.filter((t) => t.isCorrect === true).length;
    const isAntifraud = attempt.status === 'antifraude' || attempt.antifraudeTriggered;

    return (
      <div className="bg-[#141414] p-6 rounded-2xl border-2 border-neutral-800 shadow-2xl max-w-2xl mx-auto space-y-5 animate-scale-in text-left">
        <div className="flex items-start justify-between gap-3 border-b border-neutral-800 pb-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div
              className={`p-3 rounded-2xl border ${
                isAntifraud
                  ? 'bg-red-500/15 border-red-500/40 text-red-400'
                  : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
              }`}
            >
              {isAntifraud ? <ShieldAlert className="w-6 h-6" /> : <Award className="w-6 h-6" />}
            </div>
            <div>
              <span
                className={`text-[10px] font-black uppercase tracking-widest block ${
                  isAntifraud ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {isAntifraud
                  ? 'Prova Encerrada pelo Antifraude'
                  : attempt.status === 'expirada'
                  ? 'Tempo Esgotado — Prova Finalizada'
                  : 'Avaliação Concluída'}
              </span>
              <h3 className="text-lg font-black text-white mt-0.5">{activeExam.tituloProva}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-xs font-bold bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-white py-2 px-4 rounded-xl cursor-pointer"
          >
            Fechar Resumo
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-neutral-950 p-3.5 rounded-xl border border-neutral-800">
            <span className="text-[10px] text-neutral-400 uppercase font-bold block">Nota Final</span>
            <strong className="text-lg font-black text-orange-400">
              {attempt.score !== null && attempt.score !== undefined
                ? `${attempt.score} / ${attempt.maxScore}`
                : 'Aguardando Correção'}
            </strong>
          </div>
          <div className="bg-neutral-950 p-3.5 rounded-xl border border-neutral-800">
            <span className="text-[10px] text-neutral-400 uppercase font-bold block">Respondidas</span>
            <strong className="text-lg font-black text-white">
              {answeredCount} / {attempt.totalQuestions}
            </strong>
          </div>
          <div className="bg-neutral-950 p-3.5 rounded-xl border border-neutral-800">
            <span className="text-[10px] text-neutral-400 uppercase font-bold block">Expiradas</span>
            <strong className="text-lg font-black text-amber-400">{expiredCount}</strong>
          </div>
          <div className="bg-neutral-950 p-3.5 rounded-xl border border-neutral-800">
            <span className="text-[10px] text-neutral-400 uppercase font-bold block">Tempo Total</span>
            <strong className="text-lg font-black text-cyan-400">
              {formatSecondsHumanPt(attempt.totalTimeSpentSec)}
            </strong>
          </div>
        </div>

        {activeExam.tipo === 'objetiva' && (
          <div className="bg-neutral-950/70 p-3 rounded-xl border border-neutral-800 text-xs text-neutral-300 flex items-center justify-between">
            <span>Acertos nas questões objetivas:</span>
            <strong className="text-emerald-400 font-black">
              {correctCount} de {attempt.totalQuestions}
            </strong>
          </div>
        )}

        {timingsList.length > 0 && (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
            {timingsList.map((t) => (
              <div
                key={t.questionIndex}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-neutral-950/80 border border-neutral-800/80 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-black text-orange-400 shrink-0">Q{String(t.questionNumber).padStart(2, '0')}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      t.status === 'respondida'
                        ? t.questionType === 'discursiva'
                          ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                          : t.isCorrect
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-red-500/15 text-red-300 border border-red-500/30'
                        : t.status === 'expirada'
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'bg-red-500/15 text-red-300 border border-red-500/30'
                    }`}
                  >
                    {t.status === 'respondida'
                      ? t.questionType === 'discursiva'
                        ? 'Registrada'
                        : t.isCorrect
                        ? 'Correta'
                        : 'Incorreta'
                      : t.status === 'expirada'
                      ? 'Expirada (0 pts)'
                      : 'Antifraude'}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-[11px] text-neutral-400 font-mono">
                  <span>{formatSecondsHumanPt(t.timeSpentSec)}</span>
                  <strong className="text-white">
                    {t.pointsAwarded !== null && t.pointsAwarded !== undefined
                      ? `${t.pointsAwarded} pts`
                      : 'Pendente'}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Legacy Lista Mode (for legacy exams or exams configured as 'lista')
  if (formato === 'lista') {
    return (
      <div className="bg-[#141414] p-6 rounded-2xl border-2 border-orange-500/40 shadow-xl max-w-2xl mx-auto space-y-6 text-left">
        <div className="flex justify-between items-start border-b border-neutral-900 pb-4 flex-wrap gap-2">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-orange-500 block">
              {participantType === 'aluno' ? 'Desafio em Lançamento' : 'Avaliação Teórica da Equipe'}
            </span>
            <h3 className="text-lg font-bold text-white mt-1">{activeExam.tituloProva}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-xs text-neutral-400 hover:text-white bg-neutral-900 border border-neutral-800 py-1.5 px-3 rounded-lg cursor-pointer"
          >
            Sair
          </button>
        </div>

        <div className="space-y-5">
          {questoes.map((q, idx) => {
            const isLocked = listLocked[idx];
            const chosenAnswer = listAnswers[idx];

            return (
              <div key={idx} className="bg-neutral-950/40 p-4 rounded-xl border border-neutral-900 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-orange-400 font-extrabold uppercase">
                    Questão {q.numero} ({q.pontuacao} pts)
                  </span>
                  {isLocked ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-red-400 bg-red-500/10 py-0.5 px-2.5 rounded border border-red-500/25 font-bold uppercase">
                      <Lock className="w-3 h-3" /> Travada
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 bg-amber-500/10 py-0.5 px-2.5 rounded border border-amber-500/25 font-bold uppercase animate-pulse">
                      Aberta
                    </span>
                  )}
                </div>
                <p className="text-white text-sm font-semibold">{q.pergunta}</p>

                {q.tipo === 'objetiva' ? (
                  <div className="space-y-2 pt-2">
                    {['A', 'B', 'C', 'D', 'E'].map((letter) => {
                      const optionText = (q as any)[`opcao${letter}`];
                      if (!optionText) return null;
                      const isSelected = chosenAnswer === letter;
                      const isCorrectOption = q.respostaCorreta ? letter === q.respostaCorreta : false;

                      let buttonClass = '';
                      if (isLocked && q.respostaCorreta) {
                        if (isSelected) {
                          buttonClass = isCorrectOption
                            ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400'
                            : 'bg-red-500/10 border-red-500 text-red-400';
                        } else if (isCorrectOption) {
                          buttonClass = 'bg-emerald-500/5 border-dashed border-emerald-500/40 text-emerald-400 opacity-80';
                        } else {
                          buttonClass = 'bg-[#1a1a1a]/40 border-neutral-900 text-neutral-500 opacity-50 cursor-not-allowed';
                        }
                      } else if (isLocked) {
                        buttonClass = isSelected
                          ? 'bg-orange-500/15 border-orange-500 text-orange-300'
                          : 'bg-[#1a1a1a]/40 border-neutral-900 text-neutral-500 opacity-50 cursor-not-allowed';
                      } else {
                        buttonClass = isSelected
                          ? 'bg-orange-500/10 border-orange-500 text-orange-400 cursor-pointer'
                          : 'bg-[#1a1a1a] border-neutral-850 text-neutral-300 hover:border-neutral-700 cursor-pointer';
                      }

                      return (
                        <button
                          key={letter}
                          type="button"
                          disabled={isLocked}
                          onClick={() => {
                            if (isLocked) return;
                            setListAnswers((prev) => ({ ...prev, [idx]: letter }));
                            setListLocked((prev) => ({ ...prev, [idx]: true }));
                          }}
                          className={`w-full flex items-center gap-3 p-3 rounded-xl text-left border text-xs font-medium transition ${buttonClass}`}
                        >
                          <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold bg-neutral-800 text-neutral-300 shrink-0">
                            {letter}
                          </span>
                          <span>{optionText}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2 pt-2">
                    <textarea
                      rows={3}
                      disabled={isLocked}
                      placeholder="Escreva detalhadamente sua resposta discursiva..."
                      value={chosenAnswer || ''}
                      onChange={(e) => {
                        if (isLocked) return;
                        setListAnswers((prev) => ({ ...prev, [idx]: e.target.value }));
                      }}
                      className="w-full text-white border rounded-xl py-2.5 px-3.5 text-xs outline-none transition min-h-[80px] bg-[#1a1a1a] border-neutral-800 focus:border-orange-500"
                    />
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!listAnswers[idx]?.trim()) {
                            setActionError('Digite sua resposta antes de confirmar.');
                            return;
                          }
                          setActionError(null);
                          setListLocked((prev) => ({ ...prev, [idx]: true }));
                        }}
                        className="text-xs font-bold bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 py-1.5 px-3.5 rounded-xl transition cursor-pointer ml-auto block"
                      >
                        Confirmar e Travar Resposta
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {actionError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 font-semibold">
            {actionError}
          </div>
        )}

        <button
          type="button"
          disabled={submittingAction}
          onClick={handleFinishLegacyListExam}
          className="w-full bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 disabled:opacity-60 text-white font-extrabold text-sm py-3 px-4 rounded-xl shadow-lg shadow-orange-500/10 cursor-pointer flex items-center justify-center gap-2"
        >
          {submittingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>Enviar Minhas Respostas</span>
        </button>
      </div>
    );
  }

  // SEQUENTIAL MODE (1 question at a time + burning fuse)
  const totalQ = questoes.length;
  const isLastQ = displayIndex >= totalQ - 1;
  const qNumberPad = String(displayIndex + 1).padStart(2, '0');
  const qTotalPad = String(totalQ).padStart(2, '0');
  const isLockedOrShowingFeedback = feedback !== null || awaitingLastFinalSubmit || submittingAction;

  // Dynamic Fuse Color & Urgency
  const isCriticalTime = currentLimitSec !== null && (percentRemaining <= 25 || (remainingSecDisplay !== null && remainingSecDisplay <= 10));
  const isWarningTime = currentLimitSec !== null && !isCriticalTime && percentRemaining <= 50;

  const timerPillClass = isCriticalTime
    ? 'bg-red-500/15 border-red-500/50 text-red-300 animate-pulse'
    : isWarningTime
    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
    : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300';

  return (
    <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border-2 border-orange-500/40 shadow-2xl max-w-2xl mx-auto space-y-5 text-left">
      {/* Top Header */}
      <div className="flex items-start justify-between gap-3 border-b border-neutral-800/90 pb-4 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-black uppercase tracking-widest text-orange-400">
              {participantType === 'aluno' ? 'Modo Sequencial Oficial' : 'Avaliação Teórica Docente'}
            </span>
            <span className="text-[10px] font-bold text-neutral-500">
              • Sem retorno entre questões
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-black text-white mt-1 truncate">
            {activeExam.tituloProva}
          </h3>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2.5 py-1 rounded-lg bg-neutral-900 border border-neutral-800 text-[11px] font-mono font-black text-white">
            QUESTÃO {qNumberPad} / {qTotalPad}
          </span>
        </div>
      </div>

      {/* Discrete Timer & Burning Fuse Bar */}
      <div className="space-y-2.5 bg-neutral-950/70 p-3.5 rounded-xl border border-neutral-800/90">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs text-neutral-300 font-bold">
            <Timer className={`w-4 h-4 ${isCriticalTime ? 'text-red-400' : 'text-orange-400'}`} />
            <span>Progresso: Questão {displayIndex + 1} de {totalQ}</span>
          </div>

          {currentLimitSec !== null ? (
            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border font-mono text-xs font-black ${timerPillClass}`}>
              {isCriticalTime ? <Flame className="w-3.5 h-3.5 text-red-400 animate-bounce" /> : <Clock className="w-3.5 h-3.5" />}
              <span>Tempo restante: {formatSecondsToMMSS(remainingSecDisplay)}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-neutral-800 bg-neutral-900 text-neutral-300 text-[11px] font-bold">
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              <span>Sem limite de tempo nesta questão</span>
            </div>
          )}
        </div>

        {/* Burning Fuse Track (Pavio Realmente Queimando) */}
        {currentLimitSec !== null && (() => {
          const clampedPercent = Math.max(0, Math.min(100, percentRemaining));
          const isFlameLit = clampedPercent > 0 && remainingMs !== null && remainingMs > 0 && feedback === null;
          const cordBaseColor = isCriticalTime
            ? '#dc2626'
            : isWarningTime
            ? '#d97706'
            : '#10b981';
          const cordHighlightColor = isCriticalTime
            ? '#fb923c'
            : isWarningTime
            ? '#fbbf24'
            : '#34d399';
          const cordShadowColor = isCriticalTime
            ? '#7f1d1d'
            : isWarningTime
            ? '#78350f'
            : '#064e3b';

          return (
            <div className="relative pt-5">
              {/* Physical Fuse Track Wrapper */}
              <div
                className="relative h-2.5 w-full flex items-center select-none"
                role="progressbar"
                aria-label="Tempo restante do pavio"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(clampedPercent)}
              >
                {/* Consumed / Carbonized Burned Cord Trail (right side behind burn front) */}
                <div
                  className="absolute inset-x-0 h-[7px] rounded-r-[3px] rounded-l-[2px] border border-neutral-800/80 overflow-hidden"
                  style={{
                    backgroundImage: `
                      linear-gradient(180deg, rgba(255,255,255,0.04) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0.75) 100%),
                      repeating-linear-gradient(125deg, #1b1715 0px, #1b1715 3px, #0b0908 3px, #0b0908 6px)
                    `,
                  }}
                >
                  {/* Residual ash / fading ember glow right behind the advancing burn point */}
                  {clampedPercent > 0 && clampedPercent < 99.5 && (
                    <div
                      className="absolute inset-y-0 w-10 pointer-events-none transition-[left] duration-100 ease-linear"
                      style={{
                        left: `${clampedPercent}%`,
                        background:
                          'linear-gradient(90deg, rgba(234,88,12,0.5) 0%, rgba(120,53,15,0.28) 38%, rgba(28,25,23,0) 100%)',
                      }}
                    />
                  )}
                </div>

                {/* Unburned Braided Fuse Cord (left side, shrinks leftwards as time burns) */}
                <div
                  className="relative h-[8px] rounded-l-[3px] transition-[width] duration-100 ease-linear overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.65)]"
                  style={{
                    width: `${clampedPercent}%`,
                    backgroundImage: `
                      linear-gradient(180deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.04) 45%, rgba(0,0,0,0.42) 100%),
                      repeating-linear-gradient(120deg, ${cordHighlightColor} 0px, ${cordBaseColor} 3px, ${cordShadowColor} 3px, ${cordShadowColor} 5.5px)
                    `,
                  }}
                >
                  {/* Heat-scorched tip right at the burning seam */}
                  {isFlameLit && (
                    <span
                      className="absolute right-0 inset-y-0 w-2.5 pointer-events-none"
                      style={{
                        background:
                          'linear-gradient(90deg, transparent 0%, rgba(234,88,12,0.75) 55%, #1c1917 100%)',
                      }}
                      aria-hidden="true"
                    />
                  )}
                </div>

                {/* Organic Animated SVG Flame + Rising Sparks + Subtle Smoke at Exact Burn Front */}
                {isFlameLit && (
                  <div
                    className="absolute top-1/2 -translate-y-[74%] -translate-x-1/2 pointer-events-none transition-[left] duration-100 ease-linear z-10"
                    style={{ left: `${clampedPercent}%` }}
                    aria-hidden="true"
                  >
                    {/* Subtle warm illumination halo around the burn point (organic soft light, not a sphere border) */}
                    <div
                      className="absolute left-1/2 top-[70%] -translate-x-1/2 -translate-y-1/2 w-9 h-7 blur-md animate-fuse-glow"
                      style={{
                        background: isCriticalTime
                          ? 'radial-gradient(ellipse at center, rgba(251,146,60,0.65) 0%, rgba(220,38,38,0.28) 55%, transparent 75%)'
                          : 'radial-gradient(ellipse at center, rgba(253,224,71,0.55) 0%, rgba(249,115,22,0.28) 55%, transparent 75%)',
                      }}
                    />

                    <svg
                      width="34"
                      height="38"
                      viewBox="0 0 34 38"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      className="relative block overflow-visible drop-shadow-[0_0_6px_rgba(249,115,22,0.75)]"
                    >
                      <defs>
                        <linearGradient id="fuseFlameOuter" x1="17" y1="30" x2="17" y2="5" gradientUnits="userSpaceOnUse">
                          <stop offset="0%" stopColor="#b91c1c" />
                          <stop offset="45%" stopColor="#ea580c" />
                          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.88" />
                        </linearGradient>
                        <linearGradient id="fuseFlameMid" x1="17" y1="30" x2="17" y2="11" gradientUnits="userSpaceOnUse">
                          <stop offset="0%" stopColor="#ea580c" />
                          <stop offset="55%" stopColor="#f97316" />
                          <stop offset="100%" stopColor="#fde047" />
                        </linearGradient>
                        <linearGradient id="fuseFlameCore" x1="17" y1="29" x2="17" y2="18" gradientUnits="userSpaceOnUse">
                          <stop offset="0%" stopColor="#fef08a" />
                          <stop offset="100%" stopColor="#ffffff" />
                        </linearGradient>
                      </defs>

                      {/* Delicate rising smoke curl */}
                      <path
                        className="animate-fuse-smoke"
                        d="M17 11 C15.2 8.2 19.8 6.4 17.8 3.2 C16.6 1.5 18.6 0.4 19.6 0"
                        stroke="#a8a29e"
                        strokeOpacity="0.38"
                        strokeWidth="1.25"
                        strokeLinecap="round"
                      />

                      {/* Incandescent rising sparks (tiny sharp flecks, never a ball) */}
                      <path
                        className="animate-fuse-ember-1"
                        d="M14 19 L12.8 16.5 L14.5 17.2 Z"
                        fill="#fde047"
                      />
                      <path
                        className="animate-fuse-ember-2"
                        d="M20.2 18.5 L21.7 15.8 L19.8 16.6 Z"
                        fill="#fb923c"
                      />

                      {/* Outer asymmetric red-orange flame tongue */}
                      <path
                        className="animate-flame-outer"
                        d="M17 30.2 C12.4 29.9 10.6 26.2 11.7 22.1 C12.6 18.7 14.9 16.4 15.8 11.9 C16.2 9.9 16.4 8.2 16.7 6.8 C18.1 9.6 19.7 11.8 19.4 14.9 C20.8 13.7 21.8 12.1 21.6 10.7 C23.2 13.4 23.6 17.1 22.4 20.6 C21.8 22.4 22.8 24.4 21.8 26.8 C20.9 28.9 19.1 30.3 17 30.2 Z"
                        fill="url(#fuseFlameOuter)"
                      />

                      {/* Mid orange-amber flickering flame */}
                      <path
                        className="animate-flame-inner"
                        d="M17 29.8 C14 29.5 12.9 26.8 13.7 23.8 C14.3 21.3 16 18.9 16.9 14.9 C17.7 17.2 18.7 18.4 18.5 20.5 C19.5 19.7 20.1 18.4 20.3 17.4 C21.1 20 20.9 23.3 19.9 25.9 C19.2 27.9 18.4 29.9 17 29.8 Z"
                        fill="url(#fuseFlameMid)"
                      />

                      {/* White-yellow incandescent core anchored on charred cord tip */}
                      <path
                        className="animate-flame-inner"
                        d="M17 29.4 C15.4 29.2 14.9 27.5 15.4 25.5 C15.9 23.7 16.7 22.1 17.1 20.1 C17.8 22.2 18.7 24.1 18.6 26.3 C18.5 28 18 29.5 17 29.4 Z"
                        fill="url(#fuseFlameCore)"
                      />

                      {/* Irregular charred ember notch right at the cord burn seam */}
                      <path
                        d="M14.8 28.8 L16.2 27.9 L17.3 28.4 L18.9 27.8 L19.4 29.3 L17.1 30.3 L15.1 29.7 Z"
                        fill="#f97316"
                        fillOpacity="0.9"
                      />
                    </svg>
                  </div>
                )}
              </div>

              <div className="flex justify-between text-[10px] text-neutral-500 font-mono mt-1.5">
                <span>{Math.round(clampedPercent)}% do pavio restante</span>
                <span>Limite: {formatSecondsToMMSS(currentLimitSec)}</span>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Active Question Card */}
      {currentQuestion && (
        <div
          key={`seq-q-${displayIndex}`}
          className="bg-neutral-950/50 p-5 rounded-2xl border border-neutral-800/90 space-y-4 animate-question-enter"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-black uppercase tracking-wider text-orange-400">
              Questão {currentQuestion.numero || displayIndex + 1} ({currentQuestion.pontuacao} pts)
            </span>
            <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-400">
              {currentQuestion.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'}
            </span>
          </div>

          <p className="text-sm sm:text-base font-semibold text-white leading-relaxed whitespace-pre-wrap">
            {currentQuestion.pergunta}
          </p>

          {currentQuestion.tipo === 'objetiva' ? (
            <div className="space-y-2.5 pt-1">
              {['A', 'B', 'C', 'D', 'E'].map((letter) => {
                const optionText = (currentQuestion as any)[`opcao${letter}`];
                if (!optionText) return null;
                const isSelected = draftAnswer === letter;
                const isCorrectOpt = feedback?.correctAnswer === letter;

                let btnStyle =
                  'bg-[#1a1a1a] border-neutral-800 text-neutral-200 hover:border-orange-500/50 cursor-pointer';
                let badgeStyle = 'bg-neutral-800 text-neutral-400';

                if (feedback) {
                  if (feedback.expired) {
                    btnStyle = 'bg-neutral-900/40 border-neutral-850 text-neutral-500 opacity-60 cursor-not-allowed';
                  } else if (isSelected) {
                    btnStyle = feedback.isCorrect
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                      : 'bg-red-500/15 border-red-500 text-red-300';
                    badgeStyle = feedback.isCorrect ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white';
                  } else if (isCorrectOpt) {
                    btnStyle = 'bg-emerald-500/10 border-emerald-500/50 text-emerald-300';
                    badgeStyle = 'bg-emerald-500 text-white';
                  } else {
                    btnStyle = 'bg-neutral-900/40 border-neutral-900 text-neutral-500 opacity-50 cursor-not-allowed';
                  }
                } else if (isSelected) {
                  btnStyle = 'bg-orange-500/15 border-orange-500 text-orange-200 shadow-md shadow-orange-500/10';
                  badgeStyle = 'bg-orange-500 text-white';
                }

                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={isLockedOrShowingFeedback}
                    onClick={() => {
                      if (isLockedOrShowingFeedback) return;
                      setActionError(null);
                      setDraftAnswer(letter);
                    }}
                    className={`w-full flex items-center gap-3 p-3.5 rounded-xl text-left border text-xs sm:text-sm font-medium transition ${btnStyle}`}
                  >
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${badgeStyle}`}>
                      {letter}
                    </span>
                    <span className="flex-1">{optionText}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              <textarea
                rows={4}
                disabled={isLockedOrShowingFeedback}
                placeholder="Digite sua resposta discursiva detalhada..."
                value={draftAnswer}
                onChange={(e) => {
                  if (isLockedOrShowingFeedback) return;
                  setActionError(null);
                  setDraftAnswer(e.target.value);
                }}
                className="w-full text-white border rounded-xl py-3 px-4 text-xs sm:text-sm outline-none transition min-h-[110px] bg-[#1a1a1a] border-neutral-800 focus:border-orange-500 disabled:opacity-60"
              />
            </div>
          )}

          {/* Feedback Banner */}
          {feedback && (
            <div className="pt-2 animate-scale-in">
              {feedback.expired ? (
                <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Tempo esgotado! Esta questão foi anulada.</span>
                </div>
              ) : feedback.questionType === 'discursiva' ? (
                <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-blue-500/15 border border-blue-500/40 text-blue-200 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Resposta registrada! {!isLastQ ? 'Avançando para a próxima questão...' : 'Pronto para envio final.'}</span>
                </div>
              ) : feedback.isCorrect ? (
                <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Resposta Correta! +{feedback.pointsAwarded ?? feedback.pontuacaoMax} pts.
                    {!isLastQ ? ' Avançando em instantes...' : ''}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs font-bold">
                  <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    Resposta Incorreta!
                    {feedback.correctAnswer ? ` Gabarito: Alternativa ${feedback.correctAnswer}.` : ''}
                    {!isLastQ ? ' Avançando em instantes...' : ''}
                  </span>
                </div>
              )}
            </div>
          )}

          {actionError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 font-semibold">
              {actionError}
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            {!feedback && !awaitingLastFinalSubmit && (
              <button
                type="button"
                disabled={submittingAction || !draftAnswer.trim()}
                onClick={handleConfirmQuestion}
                className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-orange-500/15 cursor-pointer flex items-center justify-center gap-2 transition"
              >
                {submittingAction ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
                <span>Confirmar Resposta</span>
              </button>
            )}

            {/* Final Submit Button ONLY on the last question after confirmation */}
            {isLastQ && awaitingLastFinalSubmit && (
              <button
                type="button"
                disabled={submittingAction}
                onClick={handleFinishSequentialExam}
                className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 disabled:opacity-50 text-white font-black text-sm uppercase tracking-wider shadow-lg shadow-emerald-500/20 cursor-pointer flex items-center justify-center gap-2 transition animate-scale-in"
              >
                {submittingAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Enviar Minhas Respostas</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SequentialExamRunner;