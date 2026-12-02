import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Student,
  SentExam,
  ExamQuestion,
  ExamAttempt,
  User,
  ClassUnit,
  ExamPresentationFormat,
  ExamTargetAudienceType,
  ExamStaffTargetMeta,
} from '../types';
import { getAuthHeaders } from '../utils/authHeaders';
import { canAccessProvasTeoricas, isStrictAdmin } from '../utils/authorizationUtils';
import { formatProfessorDisplayName } from '../utils/professorUtils';
import {
  isExamExpired,
  getExamDateRange,
  applyExpiredExamZeroGrades,
  parseOfficialDateTimeToIso,
  formatOfficialDateTime,
  getExamReleaseStatus,
  getExamReleaseMs,
  isExamAssignedToStudent,
  isStaffOnlyExam,
  resolveExamPresentationFormat,
  getExamEstimatedDurationSummary,
  getExamTargetAudienceLabel,
  formatSecondsHumanPt,
  classifyStudentQuestionOutcome,
} from '../utils/examUtils';
import { useServerNow, getServerNow } from '../hooks/useServerClock';
import { ScheduledReleaseCountdown } from './avaliacoes/ExamCountdown';
import { ClipboardList, Plus, Trash2, CheckCircle, Send, HelpCircle, Users, ShieldAlert, RotateCcw, Lock, AlertCircle, Info, Clock, Calendar, CalendarClock, Edit3, X, Timer, Layers, Search, UserCheck, Loader2 } from 'lucide-react';

interface ProvasPaneProps {
  alunos: Student[];
  turmas?: ClassUnit[];
  usuarios?: User[];
  provasEnviadas: SentExam[];
  onEnviarProva: (novaProva: SentExam) => Promise<boolean> | boolean | void;
  onRemoverProva: (id: number) => void;
  onLancarNotaProva?: (provaId: number, alunoId: number, nota: number) => Promise<boolean> | boolean | void;
  onLiberarRefazerProva?: (provaId: number, alunoId: number) => void;
  activeCycle?: { id: string; nome: string };
  currentUser?: User;
}

export default function ProvasPane({
  alunos,
  turmas = [],
  usuarios = [],
  provasEnviadas,
  onEnviarProva,
  onRemoverProva,
  onLancarNotaProva,
  onLiberarRefazerProva,
  activeCycle,
  currentUser,
}: ProvasPaneProps) {
  if (currentUser && !canAccessProvasTeoricas(currentUser)) {
    return (
      <div className="bg-[#141414] border border-red-500/30 rounded-3xl p-8 text-center space-y-4 max-w-2xl mx-auto my-8 animate-fade-in">
        <div className="w-16 h-16 rounded-3xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-black text-white uppercase tracking-wider">
          Acesso Restrito ao Módulo de Provas Teóricas
        </h3>
        <p className="text-xs text-neutral-400 max-w-md mx-auto">
          O gerenciamento, envio e correção de provas teóricas é exclusivo para Professores e Administradores. Instrutores atuam na avaliação prática de tatame.
        </p>
      </div>
    );
  }

  const canTargetStaff = isStrictAdmin(currentUser);
  const serverNow = useServerNow();
  const [targetAlunoId, setTargetAlunoId] = useState<number | 'todos' | string>('todos');
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  const [staffSearchTerm, setStaffSearchTerm] = useState<string>('');
  const [tipo, setTipo] = useState<'objetiva' | 'discursiva'>('objetiva');
  const [formatoApresentacao, setFormatoApresentacao] = useState<ExamPresentationFormat>('sequencial');
  const [defaultMinutesInput, setDefaultMinutesInput] = useState<string>('');
  const [defaultSecondsInput, setDefaultSecondsInput] = useState<string>('');
  const [tituloProvaInput, setTituloProvaInput] = useState<string>('');
  const [prazoDias, setPrazoDias] = useState<number>(7);
  const [releaseDateInput, setReleaseDateInput] = useState<string>('');
  const [releaseTimeInput, setReleaseTimeInput] = useState<string>('');
  const [editingScheduledExam, setEditingScheduledExam] = useState<SentExam | null>(null);
  const [isSavingExam, setIsSavingExam] = useState<boolean>(false);
  const [questoes, setQuestoes] = useState<Omit<ExamQuestion, 'numero'>[]>([]);
  const [expandedProvaId, setExpandedProvaId] = useState<number | null>(null);

  const staffUsersList = useMemo(() => {
    return (usuarios || [])
      .filter((u) => {
        const t = String(u.tipo || '').toLowerCase();
        if (t !== 'professor' && t !== 'instrutor') return false;
        if (u.aprovado === false) return false;
        return true;
      })
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  }, [usuarios]);

  const filteredStaffUsers = useMemo(() => {
    const q = staffSearchTerm.trim().toLowerCase();
    if (!q) return staffUsersList;
    return staffUsersList.filter(
      (u) =>
        (u.nome || '').toLowerCase().includes(q) ||
        (u.tipo || '').toLowerCase().includes(q) ||
        (u.faixa || '').toLowerCase().includes(q)
    );
  }, [staffUsersList, staffSearchTerm]);

  const tempoPadraoSegundos = useMemo(() => {
    const mins = Math.max(0, parseInt(defaultMinutesInput || '0', 10) || 0);
    const secs = Math.max(0, parseInt(defaultSecondsInput || '0', 10) || 0);
    const total = mins * 60 + secs;
    return total > 0 ? total : null;
  }, [defaultMinutesInput, defaultSecondsInput]);

  const estimatedDuration = useMemo(
    () => getExamEstimatedDurationSummary(questoes, tempoPadraoSegundos),
    [questoes, tempoPadraoSegundos]
  );

  // Visible exams in "Desafios Enviados": non-admin professors only see student exams
  const visibleSentExams = useMemo(() => {
    const list = provasEnviadas || [];
    if (canTargetStaff) return list;
    return list.filter((p) => !isStaffOnlyExam(p));
  }, [provasEnviadas, canTargetStaff]);

  // Auto-apply 0 to unanswered expired student exams (staff & scheduled exams skipped inside helper)
  useEffect(() => {
    if (provasEnviadas && provasEnviadas.length > 0 && alunos && alunos.length > 0) {
      applyExpiredExamZeroGrades(provasEnviadas, alunos, onLancarNotaProva, turmas, getServerNow());
    }
  }, [provasEnviadas, alunos, turmas, onLancarNotaProva]);

  // Checklist of answered exams states
  const [selectedStudentIdForChecklist, setSelectedStudentIdForChecklist] = useState<number | null>(null);
  const [selectedExamIdForChecklist, setSelectedExamIdForChecklist] = useState<number | null>(null);
  const [discursiveGradeInput, setDiscursiveGradeInput] = useState<string>('');
  const [isSubmittingGrade, setIsSubmittingGrade] = useState<boolean>(false);
  const [checklistAttemptData, setChecklistAttemptData] = useState<{
    key: string;
    attempt: ExamAttempt | null;
    loading: boolean;
    error: string | null;
  }>({
    key: '',
    attempt: null,
    loading: false,
    error: null,
  });

  const selectedChecklistExam = useMemo(
    () => (provasEnviadas || []).find((e) => e.id === selectedExamIdForChecklist) || null,
    [provasEnviadas, selectedExamIdForChecklist]
  );

  const selectedChecklistSubmissionSignature = useMemo(() => {
    if (!selectedChecklistExam || !selectedStudentIdForChecklist) return '';
    const hasResp = Boolean(selectedChecklistExam.respostas?.[selectedStudentIdForChecklist]);
    const nota = selectedChecklistExam.notas?.[selectedStudentIdForChecklist] ?? '';
    const retakeCount =
      selectedChecklistExam.refazerLiberadoFlags?.[selectedStudentIdForChecklist]?.vezesLiberadas || 0;
    const anti = selectedChecklistExam.antifraudeFlags?.[selectedStudentIdForChecklist] ? 1 : 0;
    return `${selectedChecklistExam.id}:${selectedStudentIdForChecklist}:${hasResp ? 1 : 0}:${nota}:${retakeCount}:${anti}`;
  }, [selectedChecklistExam, selectedStudentIdForChecklist]);

  useEffect(() => {
    if (!selectedExamIdForChecklist || !selectedStudentIdForChecklist || !selectedChecklistExam) {
      setChecklistAttemptData({ key: '', attempt: null, loading: false, error: null });
      return;
    }
    const hasAnswered = Boolean(selectedChecklistExam.respostas?.[selectedStudentIdForChecklist]);
    if (!hasAnswered) {
      setChecklistAttemptData({ key: '', attempt: null, loading: false, error: null });
      return;
    }

    const requestKey = `${selectedExamIdForChecklist}:${selectedStudentIdForChecklist}`;
    const controller = new AbortController();
    let cancelled = false;

    setChecklistAttemptData({
      key: requestKey,
      attempt: null,
      loading: true,
      error: null,
    });

    (async () => {
      try {
        const res = await fetch(
          `/api/cloudsql/exams/${encodeURIComponent(String(selectedExamIdForChecklist))}/student-attempt/${encodeURIComponent(String(selectedStudentIdForChecklist))}`,
          {
            method: 'GET',
            headers: getAuthHeaders(),
            signal: controller.signal,
          }
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || data?.success === false) {
          setChecklistAttemptData({
            key: requestKey,
            attempt: null,
            loading: false,
            error: data?.error || 'Não foi possível carregar os tempos individuais desta tentativa.',
          });
          return;
        }
        setChecklistAttemptData({
          key: requestKey,
          attempt: (data?.attempt as ExamAttempt | null) || null,
          loading: false,
          error: null,
        });
      } catch (err: any) {
        if (cancelled || err?.name === 'AbortError') return;
        setChecklistAttemptData({
          key: requestKey,
          attempt: null,
          loading: false,
          error: 'Erro de conexão ao consultar os tempos individuais da tentativa.',
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedExamIdForChecklist, selectedStudentIdForChecklist, selectedChecklistSubmissionSignature, selectedChecklistExam]);

  // Deleting exam confirmation modal state
  const [examToDelete, setExamToDelete] = useState<SentExam | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState<string>('');

  // Retake exam confirmation modal state
  const [examToRetakeModal, setExamToRetakeModal] = useState<{
    exam: SentExam;
    student: Student;
  } | null>(null);

  const [retakeSuccessData, setRetakeSuccessData] = useState<{
    studentName: string;
    examTitle: string;
    timeLeft: number;
  } | null>(null);

  React.useEffect(() => {
    if (!retakeSuccessData) return;

    const interval = setInterval(() => {
      setRetakeSuccessData((prev) => {
        if (!prev) return null;
        if (prev.timeLeft <= 1) {
          return null;
        }
        return { ...prev, timeLeft: prev.timeLeft - 1 };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [retakeSuccessData]);

  const handleConfirmDeleteExam = () => {
    if (!examToDelete) return;
    if (deleteConfirmText.trim() !== 'EXCLUIR') return;
    onRemoverProva(examToDelete.id);
    setExamToDelete(null);
    setDeleteConfirmText('');
  };

  const handleAddQuestao = () => {
    if (tipo === 'objetiva') {
      setQuestoes([
        ...questoes,
        {
          tipo: 'objetiva',
          pergunta: '',
          pontuacao: 1,
          opcaoA: '',
          opcaoB: '',
          opcaoC: '',
          opcaoD: '',
          opcaoE: '',
          respostaCorreta: '',
          tempoSegundos: null,
        },
      ]);
    } else {
      setQuestoes([
        ...questoes,
        {
          tipo: 'discursiva',
          pergunta: '',
          pontuacao: 1,
          respostaCorreta: '',
          tempoSegundos: null,
        },
      ]);
    }
  };

  const handleQuestaoChange = (index: number, key: keyof Omit<ExamQuestion, 'numero'>, value: any) => {
    const updated = [...questoes];
    const finalValue = key === 'pergunta' && typeof value === 'string' ? value.toUpperCase() : value;
    updated[index] = { ...updated[index], [key]: finalValue };
    setQuestoes(updated);
  };

  const handleQuestaoTimerPartsChange = (index: number, minsRaw: string, secsRaw: string) => {
    const mins = Math.max(0, parseInt(minsRaw || '0', 10) || 0);
    const secs = Math.max(0, Math.min(59, parseInt(secsRaw || '0', 10) || 0));
    const total = mins * 60 + secs;
    handleQuestaoChange(index, 'tempoSegundos', total > 0 ? total : null);
  };

  const handleRemoveQuestao = (index: number) => {
    const updated = [...questoes];
    updated.splice(index, 1);
    setQuestoes(updated);
  };

  const toggleStaffRecipient = (idStr: string) => {
    setSelectedStaffIds((prev) =>
      prev.includes(idStr) ? prev.filter((item) => item !== idStr) : [...prev, idStr]
    );
  };

  const resetElaborationForm = () => {
    setQuestoes([]);
    setTargetAlunoId('todos');
    setSelectedStaffIds([]);
    setStaffSearchTerm('');
    setFormatoApresentacao('sequencial');
    setDefaultMinutesInput('');
    setDefaultSecondsInput('');
    setTituloProvaInput('');
    setReleaseDateInput('');
    setReleaseTimeInput('');
    setEditingScheduledExam(null);
  };

  const handleStartEditScheduledExam = (exam: SentExam) => {
    setEditingScheduledExam(exam);
    if (exam.publicoAlvoTipo === 'todos_professores' || exam.alunoId === 'professores_todos') {
      setTargetAlunoId('professores_todos');
      setSelectedStaffIds([]);
    } else if (exam.publicoAlvoTipo === 'todos_instrutores' || exam.alunoId === 'instrutores_todos') {
      setTargetAlunoId('instrutores_todos');
      setSelectedStaffIds([]);
    } else if (exam.publicoAlvoTipo === 'todos_professores_instrutores' || exam.alunoId === 'equipe_todos') {
      setTargetAlunoId('equipe_todos');
      setSelectedStaffIds([]);
    } else if (
      exam.publicoAlvoTipo === 'profissionais_selecionados' ||
      exam.alunoId === 'profissionais_selecionados'
    ) {
      setTargetAlunoId('profissionais_selecionados');
      setSelectedStaffIds(Array.isArray(exam.destinatariosIds) ? exam.destinatariosIds.map(String) : []);
    } else if (exam.turmaId) {
      setTargetAlunoId(`turma:${exam.turmaId}`);
      setSelectedStaffIds([]);
    } else {
      setTargetAlunoId(exam.alunoId);
      setSelectedStaffIds([]);
    }

    setTipo(exam.tipo);
    setFormatoApresentacao(resolveExamPresentationFormat(exam));
    const defSec = Number(exam.tempoPadraoSegundos || 0);
    if (defSec > 0) {
      setDefaultMinutesInput(String(Math.floor(defSec / 60)));
      setDefaultSecondsInput(String(defSec % 60));
    } else {
      setDefaultMinutesInput('');
      setDefaultSecondsInput('');
    }
    setTituloProvaInput(exam.tituloProva || '');
    setPrazoDias(exam.prazoDias || 7);
    const fmt = formatOfficialDateTime(exam.dataLiberacaoProgramadaISO);
    setReleaseDateInput(fmt?.dateInput || '');
    setReleaseTimeInput(fmt?.timeInput || '');
    setQuestoes(
      (exam.questoes || []).map((q) => ({
        tipo: q.tipo,
        pergunta: q.pergunta,
        pontuacao: q.pontuacao,
        opcaoA: q.opcaoA,
        opcaoB: q.opcaoB,
        opcaoC: q.opcaoC,
        opcaoD: q.opcaoD,
        opcaoE: q.opcaoE,
        respostaCorreta: q.respostaCorreta,
        tempoSegundos: q.tempoSegundos ?? null,
      }))
    );
  };

  const hasPartialSchedule =
    (Boolean(releaseDateInput.trim()) && !releaseTimeInput.trim()) ||
    (!releaseDateInput.trim() && Boolean(releaseTimeInput.trim()));
  const hasFullSchedule = Boolean(releaseDateInput.trim() && releaseTimeInput.trim());
  const parsedScheduledIso = hasFullSchedule
    ? parseOfficialDateTimeToIso(releaseDateInput, releaseTimeInput)
    : null;
  const scheduledMs = parsedScheduledIso ? Date.parse(parsedScheduledIso) : null;
  const isScheduleInPast = scheduledMs !== null && scheduledMs <= serverNow;
  const projectedScheduledDeadlineFmt =
    scheduledMs !== null ? formatOfficialDateTime(scheduledMs + prazoDias * 24 * 60 * 60 * 1000) : null;
  const scheduledReleaseFmt = parsedScheduledIso ? formatOfficialDateTime(parsedScheduledIso) : null;

  const handleEnviarProva = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingExam) return;

    if (targetAlunoId === 'profissionais_selecionados' && selectedStaffIds.length === 0) {
      alert('Selecione ao menos um professor ou instrutor destinatário para enviar a prova.');
      return;
    }

    if (questoes.length === 0) {
      alert('Adicione ao menos uma questão para enviar a prova!');
      return;
    }

    if (hasPartialSchedule) {
      alert('Para agendar a liberação da prova, preencha tanto a data quanto o horário.');
      return;
    }

    if (hasFullSchedule && (!parsedScheduledIso || scheduledMs === null)) {
      alert('Data ou horário de liberação inválido. Verifique os valores informados.');
      return;
    }

    const currentServerNow = getServerNow();
    if (scheduledMs !== null && scheduledMs <= currentServerNow) {
      alert('A data e o horário de liberação devem estar no futuro (horário oficial UTC-3).');
      return;
    }

    // Validation
    for (let i = 0; i < questoes.length; i++) {
      const q = questoes[i];
      if (!q.pergunta.trim()) {
        alert(`Por favor, preencha a pergunta da questão nº ${i + 1}`);
        return;
      }
      if (q.tipo === 'objetiva') {
        if (!q.opcaoA?.trim() || !q.opcaoB?.trim() || !q.opcaoC?.trim() || !q.opcaoD?.trim() || !q.opcaoE?.trim()) {
          alert(`Por favor, preencha todas as opções (A a E) da questão nº ${i + 1}`);
          return;
        }
        if (!q.respostaCorreta) {
          alert(`Por favor, selecione o gabarito (Alternativa Correta) da questão nº ${i + 1}`);
          return;
        }
      } else {
        if (!q.respostaCorreta.trim()) {
          alert(`Por favor, preencha a resposta esperada da questão nº ${i + 1}`);
          return;
        }
      }
    }

    const compiledQuestoes: ExamQuestion[] = questoes.map((q, idx) => ({
      numero: idx + 1,
      tipo: q.tipo as 'objetiva' | 'discursiva',
      pergunta: (q.pergunta || '').toUpperCase().trim(),
      pontuacao: q.pontuacao,
      opcaoA: q.opcaoA,
      opcaoB: q.opcaoB,
      opcaoC: q.opcaoC,
      opcaoD: q.opcaoD,
      opcaoE: q.opcaoE,
      respostaCorreta: q.respostaCorreta,
      tempoSegundos: tempoPadraoSegundos !== null ? tempoPadraoSegundos : (q.tempoSegundos ?? null),
    }));

    const pontuacaoTotal = compiledQuestoes.reduce((s, q) => s + q.pontuacao, 0);

    const now = new Date(currentServerNow);
    const dataEnvioISO = editingScheduledExam?.dataEnvioISO || now.toISOString();
    const isScheduled = Boolean(parsedScheduledIso && scheduledMs !== null);
    const deadlineBaseMs = isScheduled && scheduledMs !== null ? scheduledMs : now.getTime();
    const dataLimiteISO = new Date(deadlineBaseMs + prazoDias * 24 * 60 * 60 * 1000).toISOString();
    const profNome = currentUser ? formatProfessorDisplayName(currentUser) : 'PROFESSOR YURI CRUZ';

    const selectedTurmaId =
      typeof targetAlunoId === 'string' && targetAlunoId.startsWith('turma:')
        ? targetAlunoId.slice(6)
        : undefined;
    const selectedTurmaObj = selectedTurmaId
      ? turmas.find((t) => String(t.id) === String(selectedTurmaId))
      : undefined;

    let publicoAlvoTipo: ExamTargetAudienceType = 'todos_alunos';
    let destinatariosIds: string[] | undefined = undefined;
    let destinatariosMeta: ExamStaffTargetMeta[] | undefined = undefined;

    if (targetAlunoId === 'professores_todos') {
      publicoAlvoTipo = 'todos_professores';
    } else if (targetAlunoId === 'instrutores_todos') {
      publicoAlvoTipo = 'todos_instrutores';
    } else if (targetAlunoId === 'equipe_todos') {
      publicoAlvoTipo = 'todos_professores_instrutores';
    } else if (targetAlunoId === 'profissionais_selecionados') {
      publicoAlvoTipo = 'profissionais_selecionados';
      const chosenMeta: ExamStaffTargetMeta[] = [];
      const canonicalIds: string[] = [];
      selectedStaffIds.forEach((selId) => {
        const matched = staffUsersList.find(
          (u) => String(u.uid || u.id) === selId || String(u.id) === selId
        );
        if (matched) {
          canonicalIds.push(String(matched.id));
          if (matched.uid) canonicalIds.push(String(matched.uid));
          chosenMeta.push({
            id: matched.id,
            uid: matched.uid,
            nome: matched.nome,
            tipo: matched.tipo === 'instrutor' ? 'instrutor' : 'professor',
          });
        } else {
          canonicalIds.push(selId);
        }
      });
      destinatariosIds = Array.from(new Set(canonicalIds));
      destinatariosMeta = chosenMeta;
    } else if (selectedTurmaId) {
      publicoAlvoTipo = 'turma';
    } else if (targetAlunoId !== 'todos') {
      publicoAlvoTipo = 'aluno';
    }

    const finalTitle =
      tituloProvaInput.trim() ||
      `Desafio Teórico - ${tipo === 'objetiva' ? 'Objetivo' : 'Discursivo'}`;

    const durationStats = getExamEstimatedDurationSummary(compiledQuestoes, tempoPadraoSegundos);

    const novaProva: SentExam = {
      id: editingScheduledExam ? editingScheduledExam.id : Date.now(),
      cicloId: editingScheduledExam?.cicloId || activeCycle?.id || 'ciclo-2026-2',
      alunoId: targetAlunoId,
      publicoAlvoTipo,
      ...(destinatariosIds ? { destinatariosIds } : {}),
      ...(destinatariosMeta ? { destinatariosMeta } : {}),
      ...(selectedTurmaId ? { turmaId: selectedTurmaId, turmaNome: selectedTurmaObj?.nome || selectedTurmaId } : {}),
      tipo,
      tituloProva: finalTitle,
      formatoApresentacao,
      tempoPadraoSegundos,
      tempoTotalEstimadoSegundos: durationStats.totalSeconds,
      possuiQuestoesSemTempo: durationStats.hasUntimedQuestions,
      questoes: compiledQuestoes,
      questoesCount: compiledQuestoes.length,
      pontuacaoTotal,
      data: editingScheduledExam?.data || now.toLocaleString('pt-BR'),
      dataEnvioISO,
      dataCriacaoISO: editingScheduledExam?.dataCriacaoISO || now.toISOString(),
      prazoDias,
      dataLimiteISO,
      agendamentoAtivo: isScheduled,
      statusLiberacao: isScheduled ? 'PROGRAMADA' : 'LIBERADA',
      dataLiberacaoProgramadaISO: isScheduled ? parsedScheduledIso : null,
      dataLiberacaoEfetivaISO: isScheduled ? null : now.toISOString(),
      enviadoPor: editingScheduledExam?.enviadoPor || profNome,
      respostas: editingScheduledExam?.respostas || {},
      notas: editingScheduledExam?.notas || {},
    };

    setIsSavingExam(true);
    try {
      const savedOk = await onEnviarProva(novaProva);
      if (savedOk === false) {
        return;
      }

      if (editingScheduledExam) {
        alert(
          isScheduled && scheduledReleaseFmt
            ? `Agendamento atualizado com sucesso! Liberação prevista: ${scheduledReleaseFmt.formatted}.`
            : `Prova atualizada e liberada imediatamente! Prazo: ${prazoDias} dia(s).`
        );
      } else {
        alert(
          isScheduled && scheduledReleaseFmt
            ? `Prova programada com sucesso! Será liberada automaticamente em ${scheduledReleaseFmt.formatted}. Prazo após liberação: ${prazoDias} dia(s).`
            : `Prova enviada com sucesso! Pontuação total: ${pontuacaoTotal} pts. Prazo: ${prazoDias} dia(s).`
        );
      }

      resetElaborationForm();
    } finally {
      setIsSavingExam(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* ELABORAR PROVA CARD */}
        <div className="xl:col-span-2 bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
          <div className="flex items-center justify-between gap-2 mb-6 pb-3 border-b border-neutral-900 text-left flex-wrap">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-5.5 h-5.5 text-orange-500" />
              <div>
                <h3 className="text-base font-bold text-white uppercase tracking-wider">
                  {editingScheduledExam ? 'Editar Prova Programada' : 'Elaborar Prova / Desafio'}
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">Crie testes teóricos de regras, filosofia do jiu-jitsu e golpes</p>
              </div>
            </div>
            {editingScheduledExam && (
              <button
                type="button"
                onClick={resetElaborationForm}
                className="flex items-center gap-1 text-xs font-bold text-neutral-300 hover:text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 px-3 py-1.5 rounded-xl cursor-pointer transition"
              >
                <X className="w-3.5 h-3.5" />
                Cancelar Edição
              </button>
            )}
          </div>

          <form onSubmit={handleEnviarProva} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div className="space-y-1 text-left">
                <label className="text-xs font-semibold text-neutral-400 uppercase block">Público-Alvo / Destinatário *</label>
                <select
                  value={targetAlunoId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (
                      val === 'todos' ||
                      val.startsWith('turma:') ||
                      val === 'professores_todos' ||
                      val === 'instrutores_todos' ||
                      val === 'equipe_todos' ||
                      val === 'profissionais_selecionados'
                    ) {
                      setTargetAlunoId(val);
                    } else {
                      setTargetAlunoId(parseInt(val, 10));
                    }
                  }}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-3 px-4 text-sm focus:border-orange-500 outline-none cursor-pointer"
                >
                  <optgroup label="Alunos e Turmas">
                    <option value="todos">Todos os Alunos</option>
                    {turmas.length > 0 &&
                      turmas.map((t) => (
                        <option key={`turma-${t.id}`} value={`turma:${t.id}`}>
                          🥋 Turma: {t.nome}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Atletas Individuais">
                    {alunos.map((a) => (
                      <option key={a.id} value={a.id}>
                        🥋 {a.nome} ({a.faixa})
                      </option>
                    ))}
                  </optgroup>
                  {canTargetStaff && (
                    <optgroup label="Professores e Instrutores (Equipe Docente)">
                      <option value="professores_todos">🎓 Todos os Professores</option>
                      <option value="instrutores_todos">🥋 Todos os Instrutores</option>
                      <option value="equipe_todos">👥 Todos os Professores e Instrutores</option>
                      <option value="profissionais_selecionados">✅ Profissionais Selecionados...</option>
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="space-y-1 text-left">
                <label className="text-xs font-semibold text-neutral-400 uppercase block">Tipo de Prova *</label>
                <select
                  value={tipo}
                  onChange={(e) => {
                    setTipo(e.target.value as 'objetiva' | 'discursiva');
                    setQuestoes([]); // Reset questions when changing type
                  }}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-3 px-4 text-sm focus:border-orange-500 outline-none cursor-pointer"
                >
                  <option value="objetiva">Múltipla Escolha (Objetiva)</option>
                  <option value="discursiva">Resposta Escrita (Discursiva)</option>
                </select>
              </div>

              <div className="space-y-1 text-left">
                <label className="text-xs font-semibold text-neutral-400 uppercase block">Prazo de Resposta *</label>
                <select
                  value={prazoDias}
                  onChange={(e) => setPrazoDias(parseInt(e.target.value, 10) || 7)}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-3 px-4 text-sm focus:border-orange-500 outline-none cursor-pointer"
                >
                  <option value={1}>1 Dia (24 horas)</option>
                  <option value={2}>2 Dias (48 horas)</option>
                  <option value={3}>3 Dias</option>
                  <option value={5}>5 Dias</option>
                  <option value={7}>7 Dias (1 Semana)</option>
                  <option value={10}>10 Dias</option>
                  <option value={15}>15 Dias</option>
                  <option value={30}>30 Dias (1 Mês)</option>
                </select>
              </div>
            </div>

            {/* MULTI-SELECT DE PROFISSIONAIS (QUANDO SELECIONADO) */}
            {canTargetStaff && targetAlunoId === 'profissionais_selecionados' && (
              <div className="bg-[#1a1a1a] border border-orange-500/30 rounded-2xl p-4 space-y-3 text-left animate-fade-in">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-orange-400" />
                    <span className="text-xs font-black text-white uppercase tracking-wider">
                      Selecionar Professores e Instrutores ({selectedStaffIds.length} selecionado(s))
                    </span>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={staffSearchTerm}
                      onChange={(e) => setStaffSearchTerm(e.target.value)}
                      placeholder="Buscar por nome ou cargo..."
                      className="w-full bg-[#141414] border border-neutral-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:border-orange-500 outline-none"
                    />
                  </div>
                </div>

                {filteredStaffUsers.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {filteredStaffUsers.map((staff) => {
                      const canonicalKey = String(staff.id);
                      const isChecked =
                        selectedStaffIds.includes(canonicalKey) ||
                        (staff.uid ? selectedStaffIds.includes(String(staff.uid)) : false);
                      return (
                        <label
                          key={canonicalKey}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                            isChecked
                              ? 'bg-orange-500/10 border-orange-500/50 text-white'
                              : 'bg-[#141414] border-neutral-800 text-neutral-300 hover:border-neutral-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleStaffRecipient(canonicalKey)}
                            className="accent-orange-500 w-4 h-4 rounded cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold truncate">{staff.nome}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span
                                className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                                  staff.tipo === 'professor'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-sky-500/15 text-sky-300'
                                }`}
                              >
                                {staff.tipo === 'professor' ? 'Professor' : 'Instrutor'}
                              </span>
                              {staff.faixa && (
                                <span className="text-[10px] text-neutral-400 truncate">{staff.faixa}</span>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-neutral-500 py-2">
                    Nenhum professor ou instrutor ativo encontrado para seleção.
                  </p>
                )}
              </div>
            )}

            {/* FORMATO DE APRESENTAÇÃO + TEMPO PADRÃO POR QUESTÃO */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#181818] border border-neutral-800/90 rounded-2xl p-4 text-left">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-neutral-400 uppercase flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-orange-400" />
                  <span>Formato de Apresentação *</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormatoApresentacao('sequencial')}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      formatoApresentacao === 'sequencial'
                        ? 'bg-orange-500/15 border-orange-500 text-white'
                        : 'bg-[#141414] border-neutral-800 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <p className="text-xs font-black uppercase tracking-wide">1 Questão por Vez</p>
                    <p className="text-[10px] text-neutral-400 mt-0.5">Sequencial (Padrão)</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormatoApresentacao('lista')}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      formatoApresentacao === 'lista'
                        ? 'bg-orange-500/15 border-orange-500 text-white'
                        : 'bg-[#141414] border-neutral-800 text-neutral-400 hover:border-neutral-700'
                    }`}
                  >
                    <p className="text-xs font-black uppercase tracking-wide">Lista Completa</p>
                    <p className="text-[10px] text-neutral-400 mt-0.5">Todas juntas (Tradicional)</p>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-neutral-400 uppercase flex items-center gap-1.5">
                    <Timer className="w-3.5 h-3.5 text-orange-400" />
                    <span>Tempo Padrão por Questão (Opcional)</span>
                  </label>
                  {tempoPadraoSegundos !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setDefaultMinutesInput('');
                        setDefaultSecondsInput('');
                      }}
                      className="text-[10px] font-bold text-orange-400 hover:text-orange-300 cursor-pointer"
                    >
                      Usar tempo individual
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={180}
                      placeholder="0"
                      aria-label="Minutos do tempo padrão por questão"
                      value={defaultMinutesInput}
                      onChange={(e) => setDefaultMinutesInput(e.target.value)}
                      className="w-full bg-[#141414] text-white border border-neutral-800 rounded-xl py-2.5 pl-3 pr-12 text-sm focus:border-orange-500 outline-none"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-neutral-500 uppercase">
                      min
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={59}
                      placeholder="0"
                      aria-label="Segundos do tempo padrão por questão"
                      value={defaultSecondsInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setDefaultSecondsInput('');
                        } else {
                          const clamped = Math.max(0, Math.min(59, parseInt(raw, 10) || 0));
                          setDefaultSecondsInput(String(clamped));
                        }
                      }}
                      className="w-full bg-[#141414] text-white border border-neutral-800 rounded-xl py-2.5 pl-3 pr-12 text-sm focus:border-orange-500 outline-none"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-neutral-500 uppercase">
                      seg
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-neutral-400 leading-snug">
                  {tempoPadraoSegundos !== null
                    ? `Padrão ativo: ${formatSecondsHumanPt(tempoPadraoSegundos)} por questão (desabilita o tempo individual das questões).`
                    : 'Quando preenchido, será aplicado igualmente a todas as questões desta prova. Vazio = usa o tempo individual de cada questão.'}
                </p>
              </div>
            </div>

            {/* TÍTULO OPCIONAL + AGENDAMENTO DE LIBERAÇÃO (OPCIONAL) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1 text-left">
                <label className="text-xs font-semibold text-neutral-400 uppercase block">
                  Título da Prova / Desafio (Opcional)
                </label>
                <input
                  type="text"
                  value={tituloProvaInput}
                  onChange={(e) => setTituloProvaInput(e.target.value)}
                  placeholder={`Ex: Desafio Teórico - ${tipo === 'objetiva' ? 'Objetivo' : 'Discursivo'}`}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-4 text-sm focus:border-orange-500 outline-none transition"
                />
              </div>

              <div className="space-y-1.5 text-left">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-neutral-400 uppercase flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-orange-400" />
                    <span>Data e Horário de Liberação (Opcional)</span>
                  </label>
                  {(releaseDateInput || releaseTimeInput) && (
                    <button
                      type="button"
                      onClick={() => {
                        setReleaseDateInput('');
                        setReleaseTimeInput('');
                      }}
                      className="text-[10px] font-bold text-orange-400 hover:text-orange-300 cursor-pointer"
                    >
                      Limpar (envio imediato)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    aria-label="Data de publicação da prova"
                    value={releaseDateInput}
                    onChange={(e) => setReleaseDateInput(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none transition"
                  />
                  <input
                    type="time"
                    aria-label="Horário de publicação da prova"
                    value={releaseTimeInput}
                    onChange={(e) => setReleaseTimeInput(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 px-3 text-sm focus:border-orange-500 outline-none transition"
                  />
                </div>

                {hasPartialSchedule ? (
                  <p className="text-[11px] text-amber-400 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Preencha tanto a data quanto o horário para agendar a liberação.</span>
                  </p>
                ) : hasFullSchedule && isScheduleInPast ? (
                  <p className="text-[11px] text-red-400 flex items-center gap-1 font-medium">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>A data e o horário de liberação não podem estar no passado (horário oficial UTC-3).</span>
                  </p>
                ) : hasFullSchedule && scheduledReleaseFmt && projectedScheduledDeadlineFmt ? (
                  <p className="text-[11px] text-emerald-400 flex items-start gap-1.5 font-medium">
                    <CalendarClock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      Liberação programada para <strong>{scheduledReleaseFmt.formatted}</strong> (UTC-3). O prazo de{' '}
                      <strong>{prazoDias} dia(s)</strong> iniciará na liberação (encerra em{' '}
                      <strong>{projectedScheduledDeadlineFmt.formatted}</strong>).
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-neutral-500 flex items-center gap-1">
                    <Info className="w-3 h-3 shrink-0" />
                    <span>Deixe em branco para liberar imediatamente ao enviar.</span>
                  </p>
                )}
              </div>
            </div>

            {/* RESUMO AUTOMÁTICO DE DURAÇÃO TOTAL ESTIMADA */}
            {questoes.length > 0 && (
              <div className="bg-[#181818] border border-neutral-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-orange-400 shrink-0" />
                  <span className="text-xs font-bold text-neutral-200">
                    Duração Total Estimada:{' '}
                    <span className="text-orange-400">{estimatedDuration.formattedTotal}</span>
                  </span>
                </div>
                <span className="text-[11px] text-neutral-400">
                  {estimatedDuration.allTimed
                    ? `${estimatedDuration.timedCount}/${estimatedDuration.totalQuestions} questões cronometradas`
                    : estimatedDuration.timedCount > 0
                    ? `Parcial: ${estimatedDuration.timedCount} cronometrada(s) • Aviso: ${estimatedDuration.untimedCount} questão(ões) sem tempo limite`
                    : 'Todas as questões estão sem limite individual de tempo'}
                </span>
              </div>
            )}

            {/* QUESTÕES CONTAINER */}
            <div className="space-y-4 pt-3">
              {questoes.map((q, idx) => {
                const effectiveQSec =
                  tempoPadraoSegundos !== null ? tempoPadraoSegundos : Number(q.tempoSegundos || 0);
                const qMinsStr = effectiveQSec > 0 ? String(Math.floor(effectiveQSec / 60)) : '';
                const qSecsStr = effectiveQSec > 0 ? String(effectiveQSec % 60) : '';

                return (
                <div
                  key={idx}
                  className="bg-[#1a1a1a] p-5 rounded-xl border border-neutral-800 text-left relative animate-scale-in"
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveQuestao(idx)}
                    className="absolute top-4 right-4 text-neutral-500 hover:text-red-500 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-2 mb-3 flex-wrap">
                    <span className="bg-orange-500/10 text-orange-400 text-xs font-bold px-2.5 py-1 rounded-md">
                      Questão {idx + 1}
                    </span>
                    <span className="text-neutral-500 text-xs uppercase font-semibold">
                      - {q.tipo === 'objetiva' ? 'Múltipla Escolha' : 'Discursiva'}
                    </span>
                    {effectiveQSec > 0 ? (
                      <span className="text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <Timer className="w-3 h-3" />
                        {formatSecondsHumanPt(effectiveQSec)}
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium text-neutral-500 bg-neutral-900 px-2 py-0.5 rounded-md">
                        Sem limite de tempo
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 mb-4">
                    <div className="md:col-span-6 space-y-1">
                      <label className="text-[10px] text-neutral-400 uppercase font-bold block">Pergunta / Enunciado</label>
                      <input
                        type="text"
                        required
                        placeholder="EX: QUAL É A PONTUAÇÃO CORRETA PARA UMA PASSAGEM DE GUARDA?"
                        value={q.pergunta}
                        onChange={(e) => handleQuestaoChange(idx, 'pergunta', e.target.value.toUpperCase())}
                        className="w-full bg-[#141414] text-white border border-neutral-800 rounded-lg py-2 px-3 text-xs focus:border-orange-500 outline-none transition uppercase"
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <label className="text-[10px] text-neutral-400 uppercase font-bold block">Pontuação (Peso)</label>
                      <select
                        value={q.pontuacao}
                        onChange={(e) => handleQuestaoChange(idx, 'pontuacao', parseFloat(e.target.value))}
                        className="w-full bg-[#141414] text-white border border-neutral-800 rounded-lg py-2 px-3 text-xs focus:border-orange-500 outline-none cursor-pointer"
                      >
                        <option value="1">1.0 Ponto</option>
                        <option value="1.5">1.5 Pontos</option>
                        <option value="2">2.0 Pontos</option>
                        <option value="2.5">2.5 Pontos</option>
                        <option value="3">3.0 Pontos</option>
                      </select>
                    </div>
                    <div className="md:col-span-3 space-y-1">
                      <label className="text-[10px] text-neutral-400 uppercase font-bold block">
                        Tempo para Responder
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="relative">
                          <input
                            type="number"
                            min={0}
                            max={180}
                            disabled={tempoPadraoSegundos !== null}
                            placeholder="0"
                            aria-label={`Minutos da questão ${idx + 1}`}
                            value={qMinsStr}
                            onChange={(e) => handleQuestaoTimerPartsChange(idx, e.target.value, qSecsStr)}
                            className="w-full bg-[#141414] disabled:opacity-50 text-white border border-neutral-800 rounded-lg py-2 pl-2 pr-7 text-xs focus:border-orange-500 outline-none"
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-bold text-neutral-500">m</span>
                        </div>
                        <div className="relative">
                          <input
                            type="number"
                            min={0}
                            max={59}
                            disabled={tempoPadraoSegundos !== null}
                            placeholder="0"
                            aria-label={`Segundos da questão ${idx + 1}`}
                            value={qSecsStr}
                            onChange={(e) => handleQuestaoTimerPartsChange(idx, qMinsStr, e.target.value)}
                            className="w-full bg-[#141414] disabled:opacity-50 text-white border border-neutral-800 rounded-lg py-2 pl-2 pr-7 text-xs focus:border-orange-500 outline-none"
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-bold text-neutral-500">s</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {q.tipo === 'objetiva' ? (
                    <div className="space-y-2 pt-2 border-t border-neutral-900">
                      <label className="text-[10px] text-neutral-400 uppercase font-bold block mb-1">Alternativas</label>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {['A', 'B', 'C', 'D', 'E'].map((letter) => (
                          <div key={letter} className="relative flex items-center">
                            <span className="absolute left-3 text-xs font-bold text-neutral-500">{letter})</span>
                            <input
                              type="text"
                              required
                              placeholder={`Texto da opção ${letter}`}
                              value={(q as any)[`opcao${letter}`] || ''}
                              onChange={(e) => handleQuestaoChange(idx, `opcao${letter}` as any, e.target.value)}
                              className="w-full bg-[#141414] text-white border border-neutral-800 rounded-lg py-1.5 pl-8 pr-3 text-xs focus:border-orange-500 outline-none transition"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="space-y-1 pt-3 max-w-[150px]">
                        <label className="text-[10px] text-orange-400 uppercase font-bold block">Gabarito Correto</label>
                        <select
                          value={q.respostaCorreta}
                          onChange={(e) => handleQuestaoChange(idx, 'respostaCorreta', e.target.value)}
                          className="w-full bg-[#141414] text-white border border-neutral-800 rounded-lg py-1.5 px-3 text-xs focus:border-orange-500 outline-none cursor-pointer"
                        >
                          <option value="">Selecione</option>
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                          <option value="E">E</option>
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1 pt-2 border-t border-neutral-900">
                      <label className="text-[10px] text-orange-400 uppercase font-bold block">Critério de Resposta Esperada (Gabarito)</label>
                      <textarea
                        required
                        placeholder="Ex: Espera-se que o aluno cite que a montada pelas costas concede 4 pontos de acordo com a IBJJF."
                        value={q.respostaCorreta}
                        onChange={(e) => handleQuestaoChange(idx, 'respostaCorreta', e.target.value)}
                        className="w-full bg-[#141414] text-white border border-neutral-800 rounded-lg py-2 px-3 text-xs focus:border-orange-500 outline-none transition min-h-[60px]"
                      />
                    </div>
                  )}
                </div>
                );
              })}
            </div>

            <div className="flex gap-3 pt-3 border-t border-neutral-900/50">
              <button
                type="button"
                onClick={handleAddQuestao}
                className="flex items-center justify-center gap-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-neutral-300 font-bold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer"
              >
                <Plus className="w-4 h-4 text-orange-500" />
                Adicionar Questão
              </button>
              <button
                type="submit"
                disabled={isSavingExam}
                className="flex items-center justify-center gap-1.5 bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 disabled:opacity-60 text-white font-extrabold text-xs py-2.5 px-5 rounded-xl shadow-md cursor-pointer transition ml-auto"
              >
                {hasFullSchedule ? <CalendarClock className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                <span>
                  {isSavingExam
                    ? 'Salvando...'
                    : editingScheduledExam
                    ? 'Salvar Alterações da Prova'
                    : hasFullSchedule
                    ? 'Programar Liberação da Prova'
                    : 'Enviar Prova Elaborada'}
                </span>
              </button>
            </div>
          </form>
        </div>

        {/* PROVAS ENVIADAS LIST */}
        <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md h-fit">
          <div className="flex items-center gap-2 mb-4 text-orange-500 border-b border-neutral-900 pb-3 text-left">
            <ClipboardList className="w-5 h-5" />
            <h3 className="text-base font-bold text-white">Desafios Enviados</h3>
          </div>

          <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
            {visibleSentExams.length > 0 ? (
              visibleSentExams.slice().reverse().map((p) => {
                const isStaff = isStaffOnlyExam(p);
                const targetLabel = getExamTargetAudienceLabel(p, alunos, turmas, usuarios);
                const respondidosCount = p.respostas ? Object.keys(p.respostas).length : 0;
                const releaseStatus = getExamReleaseStatus(p, serverNow);
                const releaseMs = getExamReleaseMs(p);
                const dateRange = getExamDateRange(p);
                const qLen = p.questoes?.length ?? p.questoesCount ?? 0;
                const pFormat = resolveExamPresentationFormat(p);
                const pDuration = getExamEstimatedDurationSummary(p.questoes || [], p.tempoPadraoSegundos);

                return (
                  <div
                    key={p.id}
                    className={`bg-[#1a1a1a] p-4 rounded-xl border text-left hover:border-neutral-700 transition space-y-2 relative ${
                      releaseStatus === 'PROGRAMADA'
                        ? 'border-amber-500/35'
                        : isStaff
                        ? 'border-sky-500/30'
                        : 'border-neutral-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[9px] font-extrabold text-orange-500 uppercase tracking-widest bg-orange-500/10 py-0.5 px-2 rounded-md">
                          {p.tipo === 'objetiva' ? 'Objetiva' : 'Discursiva'}
                        </span>
                        <span className="text-[9px] font-bold text-neutral-300 uppercase tracking-wider bg-neutral-800 py-0.5 px-2 rounded-md">
                          {pFormat === 'sequencial' ? '1 por vez' : 'Lista'}
                        </span>
                        {isStaff && (
                          <span className="text-[9px] font-black text-sky-300 uppercase tracking-wider bg-sky-500/15 border border-sky-500/30 py-0.5 px-2 rounded-md">
                            Equipe Docente
                          </span>
                        )}
                        {releaseStatus === 'PROGRAMADA' ? (
                          <span className="text-[9px] font-black text-amber-300 uppercase tracking-wider bg-amber-500/15 border border-amber-500/30 py-0.5 px-2 rounded-md flex items-center gap-1">
                            <CalendarClock className="w-3 h-3" />
                            Programada
                          </span>
                        ) : releaseStatus === 'ENCERRADA' || isExamExpired(p, serverNow) ? (
                          <span className="text-[9px] font-black text-red-400 uppercase tracking-wider bg-red-500/10 border border-red-500/20 py-0.5 px-2 rounded-md">
                            Encerrada
                          </span>
                        ) : (
                          <span className="text-[9px] font-semibold text-emerald-400 uppercase tracking-wider bg-emerald-500/10 border border-emerald-500/20 py-0.5 px-2 rounded-md">
                            Liberada ({dateRange.limitFormatted})
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {releaseStatus === 'PROGRAMADA' && (
                          <button
                            type="button"
                            onClick={() => handleStartEditScheduledExam(p)}
                            className="p-1 text-neutral-400 hover:text-amber-300 hover:bg-amber-500/10 rounded-md transition cursor-pointer"
                            title="Editar Agendamento"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setExamToDelete(p);
                            setDeleteConfirmText('');
                          }}
                          className="p-1 text-neutral-500 hover:text-red-500 hover:bg-red-500/10 rounded-md transition cursor-pointer"
                          title={releaseStatus === 'PROGRAMADA' ? 'Cancelar / Remover Prova Programada' : 'Remover Prova'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <h4 className="font-bold text-white text-sm pt-0.5">{p.tituloProva}</h4>

                    <div className="text-xs text-neutral-400 space-y-0.5">
                      <p>Público-alvo: <strong className="text-neutral-300">{targetLabel}</strong></p>
                      <p>Responsável: <strong className="text-neutral-300">{p.enviadoPor || 'Professor'}</strong></p>
                      <p>
                        Questões: <strong className="text-neutral-300">{qLen}</strong> | Pontos:{' '}
                        <strong className="text-neutral-300">{p.pontuacaoTotal} pts</strong>
                        {pDuration.totalSeconds > 0 && (
                          <>
                            {' '}| Tempo est.: <strong className="text-amber-300">{pDuration.formattedTotal}</strong>
                          </>
                        )}
                      </p>
                      {releaseStatus !== 'PROGRAMADA' && !isStaff && (
                        <p>Respondidas: <strong className="text-neutral-300">{respondidosCount} atleta(s)</strong></p>
                      )}
                      {isStaff && (
                        <p className="text-sky-300/90 text-[11px] font-medium">
                          Resultados disponíveis na aba "Avaliações de Professores e Instrutores".
                        </p>
                      )}
                      {releaseStatus === 'PROGRAMADA' && dateRange.releaseFormatted && (
                        <div className="pt-1 space-y-1.5">
                          <p className="text-amber-300 text-[11px] flex items-center gap-1 font-semibold">
                            <Calendar className="w-3.5 h-3.5 shrink-0" />
                            <span>Liberação prevista: {dateRange.releaseFormatted}</span>
                          </p>
                          <ScheduledReleaseCountdown releaseMs={releaseMs} variant="compact" />
                        </div>
                      )}
                      {p.prazoDias && (
                        <p className="text-orange-400/90 text-[11px] flex items-center gap-1 font-medium">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {releaseStatus === 'PROGRAMADA'
                              ? `Prazo: ${p.prazoDias} dia(s) após liberação (até ${dateRange.limitDateTimeFormatted})`
                              : `Prazo: ${p.prazoDias} dia(s) (até ${dateRange.limitFormatted})`}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <p className="text-[10px] text-neutral-500 font-mono">📅 {p.data}</p>
                      <button
                        type="button"
                        onClick={() => setExpandedProvaId(expandedProvaId === p.id ? null : p.id)}
                        className="text-[10px] text-orange-400 hover:text-orange-300 font-bold flex items-center gap-1 cursor-pointer bg-orange-500/5 hover:bg-orange-500/10 py-1 px-2.5 rounded-lg border border-orange-500/15 transition-all"
                      >
                        {expandedProvaId === p.id ? 'Ocultar Questões 🔼' : 'Ver Questões e Gabarito 🔽'}
                      </button>
                    </div>

                    {expandedProvaId === p.id && (
                      <div className="mt-3 pt-3 border-t border-neutral-800 space-y-2.5 animate-fade-in">
                        <p className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block">Questões & Gabarito:</p>
                        <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                          {p.questoes.map((q, qidx) => (
                            <div key={qidx} className="bg-neutral-900/40 p-3 rounded-lg border border-neutral-850 space-y-2 text-xs">
                              <div className="flex items-start gap-2">
                                <span className="bg-orange-500/15 text-orange-400 font-bold text-[10px] py-0.5 px-1.5 rounded h-fit block">
                                  Q{qidx + 1}
                                </span>
                                <p className="font-semibold text-neutral-200 leading-relaxed text-left flex-1">{q.pergunta}</p>
                              </div>
                              {q.tipo === 'objetiva' ? (
                                <div className="space-y-1 pl-7 text-[11px] text-neutral-400">
                                  <p className={q.respostaCorreta === 'A' ? 'text-emerald-400 font-bold' : ''}>A) {q.opcaoA}</p>
                                  <p className={q.respostaCorreta === 'B' ? 'text-emerald-400 font-bold' : ''}>B) {q.opcaoB}</p>
                                  <p className={q.respostaCorreta === 'C' ? 'text-emerald-400 font-bold' : ''}>C) {q.opcaoC}</p>
                                  <p className={q.respostaCorreta === 'D' ? 'text-emerald-400 font-bold' : ''}>D) {q.opcaoD}</p>
                                  <p className={q.respostaCorreta === 'E' ? 'text-emerald-400 font-bold' : ''}>E) {q.opcaoE}</p>
                                </div>
                              ) : null}
                              <div className="pl-7">
                                <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/10 text-emerald-400 px-2.5 py-1 rounded border border-emerald-500/15 font-bold">
                                  🎯 Gabarito Esperado: {q.respostaCorreta}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="text-center py-10 opacity-50 text-sm">Nenhum desafio teórico enviado ainda</div>
            )}
          </div>
        </div>
      </div>

      {/* SEÇÃO COMPLEMENTAR: CHECKLIST DE RESPOSTAS POR ATLETA */}
      <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
        <div className="flex items-center gap-2 mb-4 text-orange-500 border-b border-neutral-900 pb-3 text-left">
          <CheckCircle className="w-5 h-5 text-orange-500 animate-pulse" />
          <div>
            <h3 className="text-base font-bold text-white uppercase tracking-wider">Acompanhamento e Checklist de Respostas</h3>
            <p className="text-xs text-neutral-400 mt-0.5">Veja quais atletas já responderam aos desafios teóricos e suas respectivas notas e respostas</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* LIST OF STUDENTS */}
          <div className="lg:col-span-1 border-r border-neutral-800 pr-0 lg:pr-6 space-y-3">
            <h4 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">Selecione um Atleta</h4>
            <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
              {alunos.map((a) => {
                // Find exams assigned to this student
                const assignedExams = provasEnviadas.filter((p) => isExamAssignedToStudent(p, a, turmas));
                const answeredCount = assignedExams.filter((p) => p.respostas && p.respostas[a.id]).length;
                const hasFraudExam = assignedExams.some((p) => p.antifraudeFlags && p.antifraudeFlags[a.id]);
                
                return (
                  <button
                    key={a.id}
                    onClick={() => {
                      setSelectedStudentIdForChecklist(a.id);
                      setSelectedExamIdForChecklist(null);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition flex items-center gap-3 ${
                      selectedStudentIdForChecklist === a.id
                        ? 'bg-orange-500/10 border-orange-500 text-white'
                        : 'bg-neutral-900/60 border-neutral-850 hover:border-neutral-700 text-neutral-300'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-full bg-neutral-800 border border-neutral-700 overflow-hidden flex items-center justify-center text-xs font-bold text-white shrink-0">
                      {a.fotoPerfil ? (
                        <img src={a.fotoPerfil} alt={a.nome} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        a.nome.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-xs font-extrabold truncate text-white">{a.nome}</p>
                        {hasFraudExam && (
                          <span className="text-[8px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 px-1.5 py-0.5 rounded border border-red-500/30 shrink-0 flex items-center gap-0.5">
                            <ShieldAlert className="w-2.5 h-2.5 text-red-400" />
                            Antifraude
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-neutral-400 mt-0.5 flex items-center gap-1">
                        <span className="bg-neutral-850 px-1.5 py-0.5 rounded text-[9px] uppercase font-black tracking-wider text-orange-400">{a.faixa}</span>
                        <span>•</span>
                        <span>{answeredCount}/{assignedExams.length} Provas</span>
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* LIST OF ASSIGNED EXAMS AND SUBMISSIONS FOR SELECTED STUDENT */}
          <div className="lg:col-span-2 space-y-4">
            {selectedStudentIdForChecklist ? (
              (() => {
                const student = alunos.find((a) => a.id === selectedStudentIdForChecklist);
                if (!student) return null;

                const assignedExams = provasEnviadas.filter((p) => isExamAssignedToStudent(p, student, turmas));

                return (
                  <div className="space-y-4 text-left">
                    <div className="flex items-center justify-between border-b border-neutral-900 pb-2">
                      <h4 className="text-sm font-extrabold text-white">
                        Desafios de <span className="text-orange-500">{student.nome}</span>
                      </h4>
                      <span className="text-[10px] text-neutral-400 uppercase font-mono">
                        {assignedExams.length} provas vinculadas
                      </span>
                    </div>

                    {assignedExams.length > 0 ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {assignedExams.map((p) => {
                          const hasAnswered = p.respostas && p.respostas[student.id];
                          const score = p.notas && p.notas[student.id] !== undefined ? p.notas[student.id] : null;
                          const isAntifraude = !!(p.antifraudeFlags && p.antifraudeFlags[student.id]);
                          const releaseStatus = getExamReleaseStatus(p, serverNow);

                          return (
                            <div
                              key={p.id}
                              className={`p-4 rounded-xl border text-left space-y-3 transition ${
                                selectedExamIdForChecklist === p.id
                                  ? 'bg-orange-500/5 border-orange-500/30'
                                  : 'bg-[#1a1a1a] border-neutral-800'
                              }`}
                            >
                              <div className="flex justify-between items-start gap-1 flex-wrap">
                                <span className="text-[9px] font-black uppercase tracking-wider bg-neutral-900 px-2 py-0.5 rounded text-neutral-400 border border-neutral-800">
                                  {p.tipo === 'objetiva' ? 'Objetiva' : 'Discursiva'}
                                </span>
                                {releaseStatus === 'PROGRAMADA' ? (
                                  <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-300 px-2.5 py-0.5 rounded border border-amber-500/30">
                                    Programada
                                  </span>
                                ) : hasAnswered ? (
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {isAntifraude && (
                                      <span className="text-[9px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 px-2 py-0.5 rounded border border-red-500/30 flex items-center gap-1">
                                        <ShieldAlert className="w-3 h-3 text-red-400" />
                                        Antifraude Acionado
                                      </span>
                                    )}
                                    <span className="text-[9px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-400 px-2.5 py-0.5 rounded border border-emerald-500/20">
                                      ✓ Respondida
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-500 px-2.5 py-0.5 rounded border border-amber-500/20">
                                    Pendente
                                  </span>
                                )}
                              </div>

                              <div>
                                <h5 className="text-xs font-bold text-white truncate">{p.tituloProva}</h5>
                                <p className="text-[10px] text-neutral-400 mt-1">
                                  Questões: <strong>{p.questoes?.length ?? p.questoesCount ?? 0}</strong> | Máximo: <strong>{p.pontuacaoTotal} pts</strong>
                                </p>
                              </div>

                              {hasAnswered && (
                                <div className="bg-neutral-900/60 p-2.5 rounded-lg border border-neutral-850 flex items-center justify-between">
                                  <span className="text-[11px] text-neutral-400">Nota obtida:</span>
                                  <span className="text-xs font-black text-emerald-400">
                                    {score !== null ? `${score} / ${p.pontuacaoTotal} pts` : 'Aguardando nota'}
                                  </span>
                                </div>
                              )}

                              {hasAnswered ? (
                                <div className="space-y-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedExamIdForChecklist(p.id)}
                                    className="w-full text-center bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 text-neutral-300 font-bold text-[10px] py-1.5 rounded-lg transition cursor-pointer"
                                  >
                                    {selectedExamIdForChecklist === p.id ? 'Visualizando Respostas 👁️' : 'Ver Respostas do Atleta 🔍'}
                                  </button>

                                  {(() => {
                                    const retakeInfo = p.refazerLiberadoFlags && p.refazerLiberadoFlags[student.id];
                                    const isRetakeUsed = Boolean(retakeInfo && retakeInfo.vezesLiberadas >= 1);

                                    if (!isRetakeUsed) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => setExamToRetakeModal({ exam: p, student })}
                                          className="w-full text-center bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/30 hover:border-orange-500/50 text-orange-400 font-bold text-[10px] py-1.5 px-2 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                                          title="Permitir que o aluno refaça esta prova do zero (uso único)."
                                        >
                                          <RotateCcw className="w-3 h-3 text-orange-400" />
                                          <span>Liberar Refazer Prova (Tentativa Única)</span>
                                        </button>
                                      );
                                    }

                                    return (
                                      <div
                                        className="w-full text-center bg-neutral-900/90 border border-neutral-800 text-neutral-400 font-bold text-[9.5px] py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 select-none"
                                        title={`Liberado em ${retakeInfo.liberadoEm || ''} por ${retakeInfo.liberadoPor || 'Professor'}. Limite de 1 liberação atingido.`}
                                      >
                                        <Lock className="w-3 h-3 text-neutral-500 shrink-0" />
                                        <span>Tentativa Extra Já Utilizada (1/1)</span>
                                      </div>
                                    );
                                  })()}
                                </div>
                              ) : (
                                (() => {
                                  const retakeInfo = p.refazerLiberadoFlags && p.refazerLiberadoFlags[student.id];
                                  const isRetakeUsed = Boolean(retakeInfo && retakeInfo.vezesLiberadas >= 1);

                                  if (isRetakeUsed) {
                                    return (
                                      <div className="bg-orange-500/10 border border-orange-500/30 rounded-xl p-2.5 text-center space-y-1">
                                        <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-orange-400 bg-orange-500/20 px-2 py-0.5 rounded border border-orange-500/30">
                                          <RotateCcw className="w-2.5 h-2.5" /> 2ª Tentativa Liberada
                                        </span>
                                        <p className="text-[10px] text-neutral-300">
                                          Prova zerada e liberada para o atleta refazer na Área do Aluno.
                                        </p>
                                      </div>
                                    );
                                  }

                                  return (
                                    <div className="text-center py-2 text-[10px] text-neutral-500 italic">
                                      Atleta ainda não iniciou este desafio.
                                    </div>
                                  );
                                })()
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-center py-8 opacity-50 text-xs text-neutral-400">
                        Nenhum desafio teórico atribuído a este atleta.
                      </div>
                    )}

                    {/* DETAILED RESPONSES VIEW */}
                    {selectedExamIdForChecklist && (() => {
                      const exam = assignedExams.find((e) => e.id === selectedExamIdForChecklist);
                      if (!exam) return null;

                      const studentAnswersForExam = exam.respostas && exam.respostas[student.id] ? exam.respostas[student.id] : {};
                      const isAntifraude = !!(exam.antifraudeFlags && exam.antifraudeFlags[student.id]);
                      const expectedAttemptKey = `${exam.id}:${student.id}`;
                      const isAttemptCurrent = checklistAttemptData.key === expectedAttemptKey;
                      const activeChecklistAttempt = isAttemptCurrent ? checklistAttemptData.attempt : null;
                      const isLoadingAttempt = isAttemptCurrent && checklistAttemptData.loading;
                      const attemptLoadError = isAttemptCurrent ? checklistAttemptData.error : null;
                      const isSequentialFormat = resolveExamPresentationFormat(exam) === 'sequencial';

                      return (
                        <div className="mt-4 p-4 bg-neutral-950/40 rounded-xl border border-neutral-800 space-y-4 animate-fade-in">
                          <div className="flex items-start justify-between gap-2 border-b border-neutral-900 pb-2.5 flex-wrap">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h5 className="text-xs font-black text-orange-400 uppercase tracking-wider">Gabarito & Respostas do Aluno</h5>
                                {activeChecklistAttempt && (
                                  <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-neutral-900 text-emerald-300 border border-emerald-500/30 font-mono">
                                    Tentativa #{activeChecklistAttempt.attemptNumber}
                                  </span>
                                )}
                                {isSequentialFormat && (
                                  <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-neutral-900 text-neutral-300 border border-neutral-800">
                                    Sequencial
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-neutral-400 mt-0.5">{exam.tituloProva}</p>
                            </div>
                            <button
                              onClick={() => setSelectedExamIdForChecklist(null)}
                              className="text-[9px] text-neutral-400 hover:text-white bg-neutral-900 border border-neutral-800 py-1 px-2 rounded cursor-pointer"
                            >
                              Fechar Detalhes
                            </button>
                          </div>

                          {/* Attempt timing metadata banner */}
                          {isLoadingAttempt ? (
                            <div className="px-3 py-2 rounded-lg bg-neutral-900/70 border border-neutral-800 flex items-center gap-2 text-[11px] text-neutral-300">
                              <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin shrink-0" />
                              <span>Carregando tempos individuais registrados por questão...</span>
                            </div>
                          ) : attemptLoadError ? (
                            <div className="px-3 py-2 rounded-lg bg-red-950/30 border border-red-500/30 flex items-center gap-2 text-[11px] text-red-300">
                              <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                              <span>{attemptLoadError}</span>
                            </div>
                          ) : !activeChecklistAttempt ? (
                            <div className="px-3 py-2 rounded-lg bg-neutral-900/60 border border-neutral-800/80 flex items-center gap-2 text-[10.5px] text-neutral-400">
                              <Info className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                              <span>Tempos individuais não disponíveis para este registro (prova antiga ou formato tradicional).</span>
                            </div>
                          ) : null}

                          {/* Banner explicativo de Antifraude */}
                          {isAntifraude && (
                            <div className="p-4 bg-gradient-to-r from-red-950/70 via-red-900/40 to-neutral-950 border-2 border-red-500/50 rounded-2xl flex items-start gap-3.5 text-xs text-red-200 shadow-lg shadow-red-950/50">
                              <div className="p-2 rounded-xl bg-red-600/20 border border-red-500/40 shrink-0 mt-0.5">
                                <ShieldAlert className="w-5 h-5 text-red-400 animate-bounce" />
                              </div>
                              <div className="space-y-1 text-left flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-black text-white uppercase text-xs tracking-wider bg-red-600 px-2 py-0.5 rounded">
                                    VIOLAÇÃO DE SEGURANÇA DETECTADA
                                  </span>
                                  <span className="text-[10px] text-red-300 font-mono font-bold">
                                    • Prova Interrompida Compulsoriamente
                                  </span>
                                </div>
                                <p className="text-[11.5px] text-neutral-200 leading-relaxed pt-0.5">
                                  O aluno saiu da tela da avaliação, alternou de aba ou minimizou a janela. <strong className="text-white">Veja a distinção abaixo:</strong> as questões respondidas antes do incidente foram salvas normalmente; as questões posteriores estão sinalizadas como <span className="text-red-400 font-bold">"Bloqueada por Antifraude"</span> (diferente de questões que o aluno apenas optou por não assinalar ou cujo tempo se esgotou).
                                </p>
                              </div>
                            </div>
                          )}

                          {/* Bloco de Gestão de Tentativas / Refazer Prova */}
                          {(() => {
                            const retakeInfo = exam.refazerLiberadoFlags && exam.refazerLiberadoFlags[student.id];
                            const isRetakeUsed = Boolean(retakeInfo && retakeInfo.vezesLiberadas >= 1);

                            return (
                              <div className="p-3.5 bg-neutral-900/80 rounded-xl border border-neutral-800 flex items-center justify-between flex-wrap gap-3">
                                <div className="text-left space-y-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-black text-white uppercase tracking-wider">
                                      Concessão de Nova Tentativa:
                                    </span>
                                    {isRetakeUsed ? (
                                      <span className="text-[9px] font-black uppercase tracking-wider bg-neutral-800 text-neutral-400 px-2 py-0.5 rounded border border-neutral-700">
                                        Tentativa Extra Concedida (1/1)
                                      </span>
                                    ) : (
                                      <span className="text-[9px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded border border-emerald-500/30">
                                        1 Concessão Disponível
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10.5px] text-neutral-400 leading-snug">
                                    {isRetakeUsed
                                      ? `Liberado em ${retakeInfo.liberadoEm || ''} por ${retakeInfo.liberadoPor || 'Professor'}. O limite de 1 liberação por aluno já foi atingido.`
                                      : 'Permite zerar as respostas e notas anteriores deste aluno para que ele refaça o teste do zero na Área do Aluno (Uso Único).'}
                                  </p>
                                </div>

                                {!isRetakeUsed ? (
                                  <button
                                    type="button"
                                    onClick={() => setExamToRetakeModal({ exam, student })}
                                    className="bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-black text-[10.5px] uppercase tracking-wider py-2 px-3.5 rounded-lg shadow-md shadow-orange-500/20 transition flex items-center gap-2 cursor-pointer shrink-0"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Liberar Refazer Prova (1/1)</span>
                                  </button>
                                ) : (
                                  <div className="bg-neutral-950 border border-neutral-800 text-neutral-500 font-bold text-[10px] py-1.5 px-3 rounded-lg flex items-center gap-1.5 select-none shrink-0">
                                    <Lock className="w-3.5 h-3.5 text-neutral-600" />
                                    <span>Tentativa Já Utilizada</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                            {exam.questoes.map((q, qidx) => {
                              const answer = studentAnswersForExam[qidx];
                              const outcome = classifyStudentQuestionOutcome({
                                exam,
                                question: q,
                                questionIndex: qidx,
                                answer,
                                isExamAntifraude: isAntifraude,
                                attempt: activeChecklistAttempt,
                              });
                              const { hasAnswer, isCorrect, unansweredReason } = outcome;
                              const isUnansweredByFraud = unansweredReason === 'antifraude';
                              const isUnansweredByTimeout = unansweredReason === 'tempo_esgotado';

                              return (
                                <div
                                  key={qidx}
                                  className={`p-3.5 rounded-xl border text-xs space-y-2.5 transition ${
                                    isUnansweredByFraud
                                      ? 'bg-red-950/20 border-red-500/30'
                                      : isUnansweredByTimeout
                                      ? 'bg-amber-950/15 border-amber-500/35'
                                      : 'bg-neutral-900/60 border-neutral-850'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2 flex-wrap">
                                    <div className="flex items-start gap-2 flex-1">
                                      <span
                                        className={`font-bold text-[9px] py-0.5 px-2 rounded h-fit block shrink-0 ${
                                          isUnansweredByFraud
                                            ? 'bg-red-900/60 text-red-200 border border-red-700/50'
                                            : isUnansweredByTimeout
                                            ? 'bg-amber-900/50 text-amber-200 border border-amber-600/40'
                                            : 'bg-neutral-800 text-neutral-300'
                                        }`}
                                      >
                                        Questão {qidx + 1}
                                      </span>
                                      <p className="font-semibold text-neutral-200 flex-1 leading-relaxed">{q.pergunta}</p>
                                    </div>
                                    {isUnansweredByFraud && (
                                      <span className="text-[9px] font-black uppercase tracking-wider bg-red-600/30 text-red-300 px-2 py-0.5 rounded border border-red-500/50 shrink-0 flex items-center gap-1">
                                        <ShieldAlert className="w-3 h-3 text-red-400" />
                                        Interrompida por Antifraude
                                      </span>
                                    )}
                                    {isUnansweredByTimeout && (
                                      <span className="text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded border border-amber-500/40 shrink-0 flex items-center gap-1">
                                        <Timer className="w-3 h-3 text-amber-400" />
                                        Tempo Esgotado
                                      </span>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pl-2 pt-1">
                                    <div
                                      className={`p-2.5 rounded-xl border ${
                                        isUnansweredByFraud
                                          ? 'bg-red-950/40 border-red-900/60'
                                          : isUnansweredByTimeout
                                          ? 'bg-amber-950/30 border-amber-700/40'
                                          : 'bg-neutral-950/50 border-neutral-900'
                                      }`}
                                    >
                                      <span className="text-[9px] font-black text-neutral-400 uppercase tracking-widest block mb-1">
                                        Resposta do Atleta:
                                      </span>
                                      {exam.tipo === 'objetiva' ? (
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          {hasAnswer ? (
                                            <>
                                              <span className={`font-black uppercase text-xs px-2 py-0.5 rounded ${
                                                isCorrect ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/15 text-red-400 border border-red-500/30'
                                              }`}>
                                                Opção {answer}
                                              </span>
                                              <span className="text-[11px] text-neutral-300 font-medium">{(q as any)[`opcao${answer}`]}</span>
                                            </>
                                          ) : isUnansweredByFraud ? (
                                            <div className="space-y-1.5 py-0.5">
                                              <div className="flex items-center gap-1.5 text-red-400 font-black text-[10px] uppercase bg-red-500/20 px-2.5 py-1 rounded-lg border border-red-500/40 w-fit">
                                                <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                                                SEM RESPOSTA — BLOQUEIO POR ANTIFRAUDE
                                              </div>
                                              <p className="text-[10px] text-red-300/80 leading-snug">
                                                ⚠️ O atleta não chegou a responder esta questão porque a prova foi travada imediatamente após ele sair da tela.
                                              </p>
                                            </div>
                                          ) : isUnansweredByTimeout ? (
                                            <div className="space-y-1.5 py-0.5">
                                              <div className="flex items-center gap-1.5 text-amber-300 font-black text-[10px] uppercase bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/40 w-fit">
                                                <Timer className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                                SEM RESPOSTA — TEMPO ESGOTADO
                                              </div>
                                              <p className="text-[10px] text-amber-200/85 leading-snug">
                                                O atleta não realizou a marcação da alternativa dentro do tempo disponibilizado para esta questão. O cronômetro atingiu o limite estabelecido e a questão foi automaticamente anulada, com pontuação zero.
                                              </p>
                                              {outcome.hasAttemptTiming && (
                                                <div className="pt-1 border-t border-amber-500/20 space-y-0.5 text-[10px] font-mono text-amber-200">
                                                  <div>
                                                    <span className="text-amber-400/90 font-bold">TEMPO CONSUMIDO:</span>{' '}
                                                    <span className="font-black text-white">{outcome.timeSpentFormatted}</span>
                                                  </div>
                                                  <div>
                                                    <span className="text-amber-400/90 font-bold">LIMITE DA QUESTÃO:</span>{' '}
                                                    <span className="font-black text-white">
                                                      {outcome.timeLimitFormatted ?? 'Sem limite de tempo configurado'}
                                                    </span>
                                                  </div>
                                                </div>
                                              )}
                                            </div>
                                          ) : (
                                            <div className="space-y-1">
                                              <span className="font-black uppercase text-[10px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700 block w-fit">
                                                SEM RESPOSTA (Deixada em Branco)
                                              </span>
                                              <p className="text-[10px] text-neutral-500">
                                                O aluno realizou a prova normalmente mas optou por não assinalar esta questão.
                                              </p>
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        hasAnswer ? (
                                          <p className="text-[11px] text-neutral-200 italic whitespace-pre-wrap">
                                            {answer}
                                          </p>
                                        ) : isUnansweredByFraud ? (
                                          <div className="space-y-1.5 py-0.5">
                                            <div className="flex items-center gap-1.5 text-red-400 font-black text-[10px] uppercase bg-red-500/20 px-2.5 py-1 rounded-lg border border-red-500/40 w-fit">
                                              <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                                              SEM RESPOSTA — BLOQUEIO POR ANTIFRAUDE
                                            </div>
                                            <p className="text-[10px] text-red-300/80 leading-snug">
                                              ⚠️ Prova interrompida e congelada pelo sistema antes de o atleta preencher o texto desta questão.
                                            </p>
                                          </div>
                                        ) : isUnansweredByTimeout ? (
                                          <div className="space-y-1.5 py-0.5">
                                            <div className="flex items-center gap-1.5 text-amber-300 font-black text-[10px] uppercase bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/40 w-fit">
                                              <Timer className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                              SEM RESPOSTA — TEMPO ESGOTADO
                                            </div>
                                            <p className="text-[10px] text-amber-200/85 leading-snug">
                                              O atleta não realizou o preenchimento dentro do tempo disponibilizado para esta questão. O cronômetro atingiu o limite estabelecido e a questão foi automaticamente anulada, com pontuação zero.
                                            </p>
                                            {outcome.hasAttemptTiming && (
                                              <div className="pt-1 border-t border-amber-500/20 space-y-0.5 text-[10px] font-mono text-amber-200">
                                                <div>
                                                  <span className="text-amber-400/90 font-bold">TEMPO CONSUMIDO:</span>{' '}
                                                  <span className="font-black text-white">{outcome.timeSpentFormatted}</span>
                                                </div>
                                                <div>
                                                  <span className="text-amber-400/90 font-bold">LIMITE DA QUESTÃO:</span>{' '}
                                                  <span className="font-black text-white">
                                                    {outcome.timeLimitFormatted ?? 'Sem limite de tempo configurado'}
                                                  </span>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        ) : (
                                          <div className="space-y-1">
                                            <span className="font-black uppercase text-[10px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700 block w-fit">
                                              SEM RESPOSTA (Não Redigida)
                                            </span>
                                            <p className="text-[10px] text-neutral-500">
                                              O aluno enviou a prova sem redigir texto para esta questão.
                                            </p>
                                          </div>
                                        )
                                      )}
                                    </div>

                                    <div className="p-2.5 bg-neutral-950/50 rounded-xl border border-neutral-900 flex flex-col justify-between gap-2">
                                      <div>
                                        <span className="text-[9px] font-black text-neutral-400 uppercase tracking-widest block mb-1">Gabarito Oficial / Critério:</span>
                                        {exam.tipo === 'objetiva' ? (
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="bg-emerald-500/15 text-emerald-400 font-black uppercase text-xs px-2 py-0.5 rounded border border-emerald-500/30">
                                              Opção {q.respostaCorreta}
                                            </span>
                                            <span className="text-[11px] text-neutral-300 font-medium">{(q as any)[`opcao${q.respostaCorreta}`]}</span>
                                          </div>
                                        ) : (
                                          <p className="text-[11px] text-emerald-400 font-semibold whitespace-pre-wrap">
                                            {q.respostaCorreta}
                                          </p>
                                        )}
                                      </div>

                                      {/* Real Per-Question Timing Recorded in Server Attempt */}
                                      {outcome.hasAttemptTiming && (
                                        <div className="pt-2 border-t border-neutral-800/80 space-y-1 text-[10px]">
                                          <div className="flex items-center justify-between gap-2 font-mono">
                                            <span className="text-neutral-400 font-bold uppercase tracking-wider flex items-center gap-1">
                                              <Clock className="w-3 h-3 text-orange-400 shrink-0" />
                                              TEMPO PARA RESPONDER:
                                            </span>
                                            <span className="font-black text-white">
                                              {outcome.hasStartedQuestionTiming
                                                ? outcome.timeSpentFormatted
                                                : 'Não iniciada'}
                                            </span>
                                          </div>
                                          <div className="flex items-center justify-between gap-2 font-mono">
                                            <span className="text-neutral-500 font-bold uppercase tracking-wider">
                                              LIMITE DA QUESTÃO:
                                            </span>
                                            <span className={outcome.timeLimitFormatted ? 'text-neutral-300 font-bold' : 'text-neutral-500 italic font-sans'}>
                                              {outcome.timeLimitFormatted ?? 'Sem limite de tempo configurado'}
                                            </span>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {exam.tipo === 'objetiva' ? (
                                    <div className="pl-2 pt-1 flex items-center gap-1.5 flex-wrap">
                                      {isCorrect ? (
                                        <span className="inline-flex items-center gap-1 text-[9px] text-emerald-400 font-black bg-emerald-500/10 py-1 px-2.5 rounded-lg border border-emerald-500/20">
                                          ✓ Resposta Correta (+{q.pontuacao} pts)
                                        </span>
                                      ) : isUnansweredByFraud ? (
                                        <span className="inline-flex items-center gap-1 text-[9px] text-red-400 font-black bg-red-500/20 py-1 px-2.5 rounded-lg border border-red-500/40">
                                          🛑 0 pts — Bloqueado por Violação Antifraude (Interrompido)
                                        </span>
                                      ) : isUnansweredByTimeout ? (
                                        <span className="inline-flex items-center gap-1 text-[9px] text-amber-300 font-black bg-amber-500/20 py-1 px-2.5 rounded-lg border border-amber-500/40">
                                          ⏱ 0 pts — Tempo Esgotado
                                        </span>
                                      ) : hasAnswer ? (
                                        <span className="inline-flex items-center gap-1 text-[9px] text-red-400 font-black bg-red-500/10 py-1 px-2.5 rounded-lg border border-red-500/20">
                                          ✗ Resposta Incorreta (0 pts)
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[9px] text-neutral-400 font-bold bg-neutral-800 py-1 px-2.5 rounded-lg border border-neutral-700">
                                          ⚪ 0 pts — Questão Não Marcada / Em Branco
                                        </span>
                                      )}
                                    </div>
                                  ) : isUnansweredByTimeout ? (
                                    <div className="pl-2 pt-1 flex items-center gap-1.5 flex-wrap">
                                      <span className="inline-flex items-center gap-1 text-[9px] text-amber-300 font-black bg-amber-500/20 py-1 px-2.5 rounded-lg border border-amber-500/40">
                                        ⏱ 0 pts — Tempo Esgotado
                                      </span>
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>

                          {/* Subjective/Discursiva Grading Tool */}
                          {exam.tipo === 'discursiva' && (
                            <div className="bg-neutral-900/80 p-3.5 rounded-lg border border-neutral-800 space-y-3">
                              <span className="text-[10px] font-black text-orange-400 uppercase tracking-widest block">Lançar / Corrigir Nota da Prova Discursiva</span>
                              <div className="flex items-center gap-3">
                                <div className="flex-1">
                                  <label className="text-[9px] text-neutral-400 uppercase font-semibold block mb-1">Nota do Atleta (Máx: {exam.pontuacaoTotal} pts)</label>
                                  <input
                                    type="number"
                                    min="0"
                                    max={exam.pontuacaoTotal}
                                    step="0.5"
                                    placeholder="Ex: 8.5"
                                    value={discursiveGradeInput}
                                    onChange={(e) => setDiscursiveGradeInput(e.target.value)}
                                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-lg py-1.5 px-3 text-xs outline-none focus:border-orange-500 transition"
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={isSubmittingGrade}
                                  onClick={async () => {
                                    if (discursiveGradeInput === '') {
                                      alert('Preencha um valor de nota!');
                                      return;
                                    }
                                    const parsedNota = parseFloat(discursiveGradeInput);
                                    if (isNaN(parsedNota) || parsedNota < 0 || parsedNota > exam.pontuacaoTotal) {
                                      alert(`A nota deve ser um número entre 0 e ${exam.pontuacaoTotal}`);
                                      return;
                                    }
                                    if (onLancarNotaProva) {
                                      setIsSubmittingGrade(true);
                                      try {
                                        const success = await onLancarNotaProva(exam.id, student.id, parsedNota);
                                        if (success !== false) {
                                          alert('Nota registrada com sucesso!');
                                          setDiscursiveGradeInput('');
                                        }
                                      } catch (err) {
                                        console.error('Erro ao lançar nota:', err);
                                      } finally {
                                        setIsSubmittingGrade(false);
                                      }
                                    }
                                  }}
                                  className="self-end bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-black font-extrabold text-[10px] py-2 px-4 rounded-lg transition cursor-pointer"
                                >
                                  {isSubmittingGrade ? 'Salvando...' : 'Lançar Nota'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })()
            ) : (
              <div className="h-full flex flex-col items-center justify-center py-20 text-center opacity-50 space-y-2">
                <Users className="w-10 h-10 text-neutral-600" />
                <p className="text-sm text-neutral-400">Selecione um atleta na lista ao lado para ver o status dos desafios e corrigir respostas.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO DE PROVA TEÓRICA */}
      {examToDelete && (
        <div className="fixed inset-0 z-[999999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in select-none">
          <div className="bg-[#141414] border border-red-500/40 rounded-3xl w-full max-w-md p-6 space-y-5 shadow-2xl text-left">
            <div className="flex items-center gap-3 border-b border-neutral-800 pb-4">
              <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 rounded-2xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white uppercase tracking-wider">
                  Excluir Desafio Teórico?
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Confirmar exclusão permanente da prova teórica.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-neutral-300 leading-relaxed bg-[#181818] p-3.5 rounded-2xl border border-neutral-850">
                Tem certeza de que deseja excluir a prova <strong className="text-white font-bold">"{examToDelete.tituloProva}"</strong>? Esta ação apagará permanentemente todas as respostas dos alunos e notas associadas.
              </p>

              <div className="space-y-1.5 pt-1">
                <label className="text-[11px] font-bold text-neutral-300 block">
                  Para confirmar, digite <span className="text-red-400 font-extrabold">EXCLUIR</span> no campo abaixo:
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="Digite EXCLUIR para confirmar..."
                  className="w-full bg-black border border-neutral-800 focus:border-red-500 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono font-bold outline-none transition"
                  autoFocus
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => {
                  setExamToDelete(null);
                  setDeleteConfirmText('');
                }}
                className="px-4 py-2.5 rounded-xl border border-neutral-700 text-neutral-300 text-xs font-bold hover:bg-neutral-800 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleteConfirmText.trim() !== 'EXCLUIR'}
                onClick={handleConfirmDeleteExam}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-extrabold shadow-lg transition cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Sim, Excluir Prova</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO PARA LIBERAR REFAZER PROVA (TENTATIVA ÚNICA) */}
      {examToRetakeModal &&
        createPortal(
          <div className="fixed inset-0 z-[999999] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in select-none">
            <div className="bg-[#141414] border border-orange-500/40 rounded-3xl w-full max-w-lg p-6 space-y-5 shadow-2xl text-left animate-scale-up">
              <div className="flex items-center gap-3.5 border-b border-neutral-800 pb-4">
                <div className="p-3 bg-orange-500/10 border border-orange-500/30 text-orange-400 rounded-2xl shrink-0">
                  <RotateCcw className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-orange-500 block">
                    Concessão Excepcional de Desafio
                  </span>
                  <h3 className="text-base font-extrabold text-white uppercase tracking-wider">
                    Liberar Refazer Prova (Tentativa Única)
                  </h3>
                </div>
              </div>

              <div className="p-4 bg-neutral-900/80 rounded-2xl border border-neutral-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs border-b border-neutral-800/80 pb-2">
                  <span className="text-neutral-400 font-medium">Atleta Selecionado:</span>
                  <span className="text-white font-bold">{examToRetakeModal.student.nome}</span>
                </div>
                <div className="flex items-center justify-between text-xs border-b border-neutral-800/80 pb-2">
                  <span className="text-neutral-400 font-medium">Prova / Desafio Teórico:</span>
                  <span className="text-orange-400 font-bold">{examToRetakeModal.exam.tituloProva}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-neutral-400 font-medium">Formato / Questões:</span>
                  <span className="text-neutral-300 font-semibold">
                    {examToRetakeModal.exam.tipo === 'objetiva' ? 'Objetiva' : 'Discursiva'} • {examToRetakeModal.exam.questoes.length} questões ({examToRetakeModal.exam.pontuacaoTotal} pts)
                  </span>
                </div>
              </div>

              <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-2.5 text-xs text-amber-200">
                <div className="flex items-center gap-2 font-black text-amber-400 uppercase tracking-wider text-[11px]">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  Regras e Consequências Desta Liberação:
                </div>
                <ul className="space-y-2 text-[11.5px] text-neutral-300 list-disc pl-4 leading-relaxed">
                  <li>
                    <strong className="text-white">Uso Estritamente Único:</strong> Esta funcionalidade só pode ser ativada <span className="text-amber-400 font-bold">1 única vez por aluno</span> nesta prova específica.
                  </li>
                  <li>
                    <strong className="text-white">Reinício Total:</strong> Todas as respostas gravadas anteriormente, notas e eventuais interrupções antifraude serão limpos. A prova voltará ao início (status pendente) para o atleta realizar do zero.
                  </li>
                  <li>
                    <strong className="text-white">Bloqueio Permanente:</strong> Após a confirmação, o botão de refazer será travado para este aluno com aviso de tentativa já utilizada.
                  </li>
                </ul>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-850">
                <button
                  type="button"
                  onClick={() => setExamToRetakeModal(null)}
                  className="flex-1 py-3 px-4 rounded-xl border border-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-800 text-xs font-extrabold uppercase tracking-wider transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLiberarRefazerProva?.(examToRetakeModal.exam.id, examToRetakeModal.student.id);
                    if (selectedExamIdForChecklist === examToRetakeModal.exam.id) {
                      setSelectedExamIdForChecklist(null);
                    }
                    const stuName = examToRetakeModal.student.nome;
                    const exTitle = examToRetakeModal.exam.tituloProva;
                    setExamToRetakeModal(null);
                    setRetakeSuccessData({
                      studentName: stuName,
                      examTitle: exTitle,
                      timeLeft: 4,
                    });
                  }}
                  className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider transition shadow-lg shadow-orange-500/20 cursor-pointer flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Confirmar e Liberar (1/1)</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL DE SUCESSO PERSONALIZADO COM AUTO-FECHAMENTO EM 4 SEGUNDOS */}
      {retakeSuccessData &&
        createPortal(
          <div
            className="fixed inset-0 z-[999999] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in select-none"
            onClick={() => setRetakeSuccessData(null)}
          >
            <div
              className="bg-gradient-to-b from-[#1c1410] via-[#141414] to-[#0f0f0f] border-2 border-emerald-500/50 rounded-3xl w-full max-w-md p-6 sm:p-7 space-y-5 shadow-2xl text-left animate-scale-up relative overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-neutral-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-400 transition-all duration-1000 ease-linear"
                  style={{ width: `${(retakeSuccessData.timeLeft / 4) * 100}%` }}
                />
              </div>

              <div className="flex items-start gap-3.5 pt-1">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-950/50">
                  <CheckCircle className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded">
                      LIBERAÇÃO CONFIRMADA
                    </span>
                    <span className="text-[10px] text-neutral-400 font-mono bg-neutral-900 px-2 py-0.5 rounded border border-neutral-800">
                      Fecha em {retakeSuccessData.timeLeft}s
                    </span>
                  </div>
                  <h3 className="text-base font-black text-white uppercase tracking-tight">
                    Prova Liberada com Sucesso!
                  </h3>
                </div>
              </div>

              <div className="p-4 bg-black/60 border border-neutral-800/90 rounded-2xl space-y-2 text-xs">
                <p className="text-neutral-200 leading-relaxed font-medium">
                  O atleta <strong className="text-emerald-400 font-bold">{retakeSuccessData.studentName}</strong> já pode refazer o desafio <strong className="text-white">"{retakeSuccessData.examTitle}"</strong> do zero na Área do Aluno.
                </p>
                <p className="text-[11px] text-neutral-400">
                  ✓ Respostas, notas e bloqueios anteriores foram reiniciados com sucesso.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setRetakeSuccessData(null)}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black uppercase tracking-wider transition shadow-lg shadow-emerald-950/60 cursor-pointer flex items-center justify-center gap-2"
              >
                <CheckCircle className="w-4 h-4" />
                <span>OK, ENTENDI ({retakeSuccessData.timeLeft}s)</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
