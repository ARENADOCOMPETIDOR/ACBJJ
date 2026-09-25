import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { User, ClassUnit, Student, CheckinRequest, JustificativaFalta, TrainingSchedule } from '../types';
import { isAlunoOperacional, isAlunoInTurma, normalizeText } from '../utils/operationalEligibility';
import { isTurmaOwnedByProfessor, isStudentAssignedToProfessor, isStrictAdmin } from '../utils/authorizationUtils';
import { DATA_CORTE_DADOS_REAIS } from '../utils/scheduleUtils';
import { getTotalTreinosAluno } from '../utils/attendanceUtils';
import {
  canDeleteJustification,
  canApproveJustification,
  canRejectJustification,
  isJustificationPending,
  getJustificationStatusDisplay,
} from '../utils/justificativasPermissions';
import {
  Users,
  UserCheck,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  Check,
  CheckCheck,
  Search,
  Filter,
  Award,
  GraduationCap,
  MessageSquare,
  Shield,
  Eye,
  TrendingUp,
  Sparkles,
  Layers,
  ChevronRight,
  Phone,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import { maskPhone } from '../utils/formatters';
import { FrequencyCalendar, MONTH_NAMES_PTBR } from './FrequencyCalendar';

interface ProfessorUriCruzPaneProps {
  currentUser: User;
  turmas: ClassUnit[];
  alunos: Student[];
  usuarios?: User[];
  checkinsPendentes: CheckinRequest[];
  checkinsConfirmados: CheckinRequest[];
  justificativasFaltas?: JustificativaFalta[];
  trainingSchedules?: TrainingSchedule[];
  onAprovarCheckin: (alunoId: number, dataStr?: string) => void;
  onAprovarTodosCheckins: () => void;
  onAprovarJustificativa?: (id: string, resposta?: string, analisadoPor?: string) => Promise<boolean> | boolean | void;
  onRejeitarJustificativa?: (id: string, resposta?: string, analisadoPor?: string) => Promise<boolean> | boolean | void;
  onExcluirJustificativa?: (id: string) => Promise<boolean> | boolean | void;
  onReverterFalta?: (id: string, motivoReversao?: string) => Promise<boolean> | boolean | void;
  themeKey?: string;
}

export default function ProfessorUriCruzPane({
  currentUser,
  turmas,
  alunos,
  usuarios = [],
  checkinsPendentes,
  checkinsConfirmados,
  justificativasFaltas = [],
  trainingSchedules = [],
  onAprovarCheckin,
  onAprovarTodosCheckins,
  onAprovarJustificativa,
  onRejeitarJustificativa,
  onExcluirJustificativa,
  onReverterFalta,
  themeKey = 'orange',
}: ProfessorUriCruzPaneProps) {
  const [activeTab, setActiveTab] = useState<'visao_geral' | 'turmas' | 'alunos' | 'checkins' | 'justificativas' | 'historico'>('visao_geral');

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTurmaFilter, setSelectedTurmaFilter] = useState('todas');
  const [justificativaStatusFilter, setJustificativaStatusFilter] = useState<'todas' | 'pendente' | 'aprovada' | 'rejeitada'>('todas');

  // Modal State for Justificativa Response
  const [selectedJustification, setSelectedJustification] = useState<JustificativaFalta | null>(null);
  const [justificationResponseText, setJustificationResponseText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [feedbackModal, setFeedbackModal] = useState<{ tipo: 'sucesso' | 'erro'; mensagem: string } | null>(null);

  // Reversão de Falta como Presença (Exclusivo Administrador)
  const isUserAdmin = Boolean(isStrictAdmin(currentUser) || currentUser?.tipo === 'admin');
  const [confirmRevertJustification, setConfirmRevertJustification] = useState<JustificativaFalta | null>(null);
  const [revertReason, setRevertReason] = useState<string>('');
  const [revertendoFalta, setRevertendoFalta] = useState<boolean>(false);
  const [analisandoJustificativa, setAnalisandoJustificativa] = useState(false);

  // Student Frequency Calendar Modal
  const [studentCalendarModal, setStudentCalendarModal] = useState<Student | null>(null);
  const [calendarSelectedMonth, setCalendarSelectedMonth] = useState<number>(new Date().getMonth());

  // ---------------------------------------------------------------------------
  // FILTERING DATA SCOPED EXCLUSIVELY TO PROFESSOR YURI CRUZ
  // ---------------------------------------------------------------------------

  // Helper to test if a turma belongs to Professor Yuri Cruz (strictly operational)
  const isUriCruzClass = (t: ClassUnit) => {
    if (!t) return false;
    return isTurmaOwnedByProfessor(t, currentUser);
  };

  const uriCruzTurmas = useMemo(() => turmas.filter(isUriCruzClass), [turmas, currentUser]);
  const uriCruzTurmaIds = useMemo(() => new Set(uriCruzTurmas.map((t) => String(t.id))), [uriCruzTurmas]);

  // Filter students linked directly or enrolled in Yuri Cruz's classes (strictly APPROVED and ACTIVE)
  const uriCruzAlunos = useMemo(() => {
    return alunos.filter((a) => {
      // 1. Regra Canônica: Apenas alunos operacionais (aprovados + ativos)
      if (!isAlunoOperacional(a, usuarios)) return false;

      // 2. Vínculo com turmas operacionais do professor Yuri Cruz
      const isEnrolledInTurma = uriCruzTurmas.some((t) => isAlunoInTurma(a, t));

      // 3. Vínculo direto com o professor responsável
      const profId = a.professorResponsavelId !== undefined && a.professorResponsavelId !== null ? Number(a.professorResponsavelId) : null;
      const curId = Number(currentUser.id);
      const isDirectId = profId !== null && profId === curId;

      const profName = normalizeText(a.professorResponsavelNome || (a as any).professor);
      const isDirectName = profName.includes('yuri cruz') || profName.includes('uri cruz');

      return isEnrolledInTurma || isDirectId || isDirectName;
    });
  }, [alunos, usuarios, uriCruzTurmas, currentUser]);

  const uriCruzAlunoIds = useMemo(() => new Set(uriCruzAlunos.map((a) => a.id)), [uriCruzAlunos]);

  // Filter check-ins and justifications linked to Uri Cruz's students or classes
  const uriCruzPendingCheckins = checkinsPendentes.filter((c) => {
    if (uriCruzAlunoIds.has(c.alunoId)) return true;
    if (c.turmaId && uriCruzTurmaIds.has(String(c.turmaId))) return true;
    if (c.turma && uriCruzTurmas.some((t) => normalizeText(t.nome) === normalizeText(c.turma))) return true;
    const foundStudent = alunos.find((a) => Number(a.id) === Number(c.alunoId));
    if (foundStudent) {
      const pName = normalizeText(foundStudent.professorResponsavelNome || (foundStudent as any).professor);
      if (
        (foundStudent.professorResponsavelId !== undefined && String(foundStudent.professorResponsavelId) === String(currentUser.id)) ||
        pName.includes('yuri') ||
        pName.includes('uri')
      ) {
        return true;
      }
    }
    return false;
  });

  const uriCruzConfirmedCheckins = checkinsConfirmados.filter((c) => {
    if (uriCruzAlunoIds.has(c.alunoId)) return true;
    if (c.turmaId && uriCruzTurmaIds.has(String(c.turmaId))) return true;
    if (c.turma && uriCruzTurmas.some((t) => normalizeText(t.nome) === normalizeText(c.turma))) return true;
    return false;
  });

  const uriCruzJustificativas = justificativasFaltas.filter((j) => {
    // 1. Corte de dados antigos/fantasmas anteriores a 31/08
    if (DATA_CORTE_DADOS_REAIS && j.data < DATA_CORTE_DADOS_REAIS) return false;

    // 2. Checagem por ID do aluno na lista de alunos do Yuri Cruz
    if (uriCruzAlunoIds.has(Number(j.alunoId)) || uriCruzAlunoIds.has(j.alunoId as any)) return true;

    // 3. Checagem por ID ou Nome da Turma
    if (j.turmaId && uriCruzTurmaIds.has(String(j.turmaId))) return true;
    if (j.turma && uriCruzTurmas.some((t) => normalizeText(t.nome) === normalizeText(j.turma))) return true;

    // 4. Checagem direta pelo cadastro do Aluno (vínculo com o professor)
    const foundStudent = alunos.find((a) => String(a.id) === String(j.alunoId) || Number(a.id) === Number(j.alunoId));
    if (foundStudent) {
      if (isStudentAssignedToProfessor(foundStudent, currentUser, turmas)) return true;
      const pName = normalizeText(foundStudent.professorResponsavelNome || (foundStudent as any).professor || '');
      if (
        (foundStudent.professorResponsavelId !== undefined && String(foundStudent.professorResponsavelId) === String(currentUser.id)) ||
        pName.includes('yuri') ||
        pName.includes('uri')
      ) {
        return true;
      }
    }

    // 5. Nome do professor na justificativa
    if (j.professorNome) {
      const profNorm = normalizeText(j.professorNome);
      if (profNorm.includes('yuri') || profNorm.includes('uri')) return true;
    }

    return false;
  });

  // Stats
  const totalTurmasCount = uriCruzTurmas.length;
  const totalAlunosCount = uriCruzAlunos.length;
  const pendingCheckinsCount = uriCruzPendingCheckins.length;
  const pendingJustificativasCount = uriCruzJustificativas.filter((j) => j.status === 'pendente').length;
  const totalConfirmedCheckinsCount = uriCruzConfirmedCheckins.length;

  const getStudentName = (alunoId: number, reqName?: string) => {
    if (reqName) return reqName;
    const found = alunos.find((a) => a.id === alunoId);
    return found ? found.nome : `Aluno #${alunoId}`;
  };

  const handleApproveJustificativaModal = async (status: 'aprovada' | 'rejeitada') => {
    if (!selectedJustification) return;
    setAnalisandoJustificativa(true);
    let ok: any = false;
    if (status === 'aprovada' && onAprovarJustificativa) {
      ok = await onAprovarJustificativa(selectedJustification.id, justificationResponseText, 'PROFESSOR YURI CRUZ');
    } else if (status === 'rejeitada' && onRejeitarJustificativa) {
      ok = await onRejeitarJustificativa(selectedJustification.id, justificationResponseText, 'PROFESSOR YURI CRUZ');
    }
    setAnalisandoJustificativa(false);
    if (ok) {
      const alunoNome = selectedJustification.alunoNome;
      setSelectedJustification(null);
      setJustificationResponseText('');
      setFeedbackModal({
        tipo: 'sucesso',
        mensagem: status === 'aprovada'
          ? `Justificativa de ${alunoNome} aprovada e presença abonada.`
          : `Justificativa de ${alunoNome} rejeitada e falta mantida.`
      });
    } else {
      setFeedbackModal({
        tipo: 'erro',
        mensagem: status === 'aprovada'
          ? 'Não foi possível aprovar esta justificativa. Veja detalhes abaixo e tente novamente.'
          : 'Não foi possível rejeitar esta justificativa. Veja detalhes abaixo e tente novamente.'
      });
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-left">
      {/* HEADER BANNER - PROFESSOR YURI CRUZ */}
      <div className="bg-gradient-to-r from-neutral-900 via-[#161412] to-neutral-900 p-6 rounded-3xl border border-orange-500/30 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-orange-500 to-red-600 p-0.5 shadow-lg shrink-0 flex items-center justify-center">
              {currentUser.fotoPerfil ? (
                <img
                  src={currentUser.fotoPerfil}
                  alt="PROFESSOR YURI CRUZ"
                  className="w-full h-full object-cover rounded-[14px]"
                />
              ) : (
                <GraduationCap className="w-9 h-9 text-white" />
              )}
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-orange-500/20 text-orange-400 border border-orange-500/30 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                  <Shield className="w-3 h-3" />
                  Perfil Híbrido: Administrador & Professor
                </span>
                <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider">
                  Sincronização em Tempo Real
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wider mt-1">
                Dashboard — PROFESSOR YURI CRUZ
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Gestão completa de turmas, alunos vinculados, presenças, check-ins e justificativas do PROFESSOR YURI CRUZ.
              </p>
            </div>
          </div>

          {/* QUICK STATS PILLS */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-neutral-900/80 border border-neutral-800 p-3 rounded-2xl text-center">
              <span className="text-[10px] text-neutral-400 font-bold uppercase block">Minhas Turmas</span>
              <strong className="text-lg font-black text-white">{totalTurmasCount}</strong>
            </div>

            <div className="bg-neutral-900/80 border border-neutral-800 p-3 rounded-2xl text-center">
              <span className="text-[10px] text-neutral-400 font-bold uppercase block">Alunos Vinculados</span>
              <strong className="text-lg font-black text-orange-400">{totalAlunosCount}</strong>
            </div>

            <div className="bg-neutral-900/80 border border-neutral-800 p-3 rounded-2xl text-center">
              <span className="text-[10px] text-neutral-400 font-bold uppercase block">Check-ins Pendentes</span>
              <strong className={`text-lg font-black ${pendingCheckinsCount > 0 ? 'text-amber-400 animate-pulse' : 'text-neutral-400'}`}>
                {pendingCheckinsCount}
              </strong>
            </div>

            <div className="bg-neutral-900/80 border border-neutral-800 p-3 rounded-2xl text-center">
              <span className="text-[10px] text-neutral-400 font-bold uppercase block">Justificativas</span>
              <strong className={`text-lg font-black ${pendingJustificativasCount > 0 ? 'text-red-400' : 'text-neutral-400'}`}>
                {pendingJustificativasCount}
              </strong>
            </div>
          </div>
        </div>

        {/* NAVIGATION SUB-TABS SWITCHER */}
        <div className="flex flex-wrap gap-2 mt-6 pt-4 border-t border-neutral-800/80">
          {[
            { id: 'visao_geral', label: 'Visão Geral', icon: Layers },
            { id: 'turmas', label: `Minhas Turmas (${totalTurmasCount})`, icon: Calendar },
            { id: 'alunos', label: `Alunos Vinculados (${totalAlunosCount})`, icon: Users },
            { id: 'checkins', label: `Check-ins (${pendingCheckinsCount})`, icon: Clock },
            { id: 'justificativas', label: `Justificativas (${pendingJustificativasCount})`, icon: FileText },
            { id: 'historico', label: 'Histórico & Faltas', icon: CheckCircle2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-lg shadow-orange-500/20'
                    : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* --------------------------------------------------------------------- */}
      {/* TAB 1: VISÃO GERAL */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'visao_geral' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* CARD 1: TURMAS DO PROFESSOR YURI CRUZ */}
            <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-5 space-y-4 shadow-md">
              <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-orange-500" />
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">Turmas Vinculadas</h3>
                </div>
                <span className="text-xs font-extrabold text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded-full border border-orange-500/20">
                  {uriCruzTurmas.length} turmas
                </span>
              </div>

              {uriCruzTurmas.length > 0 ? (
                <div className="space-y-2.5">
                  {uriCruzTurmas.map((turma) => {
                    const alunosDaTurma = uriCruzAlunos.filter((a) => isAlunoInTurma(a, turma));

                    return (
                      <div key={turma.id} className="bg-[#1a1a1a] p-3.5 rounded-2xl border border-neutral-850 flex items-center justify-between">
                        <div>
                          <strong className="text-white text-xs block font-extrabold">{turma.nome}</strong>
                          <span className="text-[10px] text-neutral-400 block mt-0.5 font-medium">
                            {turma.diaSemana || 'Dia a definir'} — {turma.horario || 'Horário Oficial'}
                          </span>
                        </div>
                        <span className="text-[11px] font-extrabold text-orange-400 bg-neutral-900 px-2.5 py-1 rounded-xl border border-neutral-800">
                          {alunosDaTurma.length} alunos
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-8 opacity-60">
                  <p className="text-xs text-neutral-400">Nenhuma turma cadastrada diretamente para o PROFESSOR YURI CRUZ.</p>
                  <p className="text-[10px] text-neutral-500 mt-1">
                    Ao criar ou editar uma turma selecionando &quot;PROFESSOR YURI CRUZ&quot; no cadastro de turmas, ela aparecerá automaticamente aqui.
                  </p>
                </div>
              )}
            </div>

            {/* CARD 2: PENDÊNCIAS DE CHECK-IN */}
            <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-5 space-y-4 shadow-md">
              <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-500" />
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">Check-ins Pendentes</h3>
                </div>
                {uriCruzPendingCheckins.length > 0 && (
                  <button
                    type="button"
                    onClick={onAprovarTodosCheckins}
                    className="text-[10px] font-black uppercase text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 rounded-full border border-emerald-500/30 transition cursor-pointer flex items-center gap-1"
                  >
                    <CheckCheck className="w-3 h-3" />
                    Aprovar Todos ({uriCruzPendingCheckins.length})
                  </button>
                )}
              </div>

              {uriCruzPendingCheckins.length > 0 ? (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {uriCruzPendingCheckins.map((req) => (
                    <div key={`${req.alunoId}-${req.data}`} className="bg-[#1a1a1a] p-3 rounded-2xl border border-neutral-850 flex items-center justify-between">
                      <div>
                        <strong className="text-white text-xs block">{getStudentName(req.alunoId, req.alunoNome)}</strong>
                        <span className="text-[10px] text-neutral-400 block mt-0.5">
                          Data: {req.data} • {req.turma || 'Turma Geral'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAprovarCheckin(req.alunoId, req.data)}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[10px] px-3 py-1.5 rounded-xl shadow transition cursor-pointer flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        Aprovar
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 opacity-60">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-50" />
                  <p className="text-xs text-neutral-400">Nenhum check-in pendente de aprovação no momento.</p>
                </div>
              )}
            </div>

            {/* CARD 3: JUSTIFICATIVAS DE FALTAS */}
            <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-5 space-y-4 shadow-md">
              <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-red-500" />
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">Justificativas</h3>
                </div>
                <span className="text-xs font-bold text-neutral-400">
                  {pendingJustificativasCount} pendentes
                </span>
              </div>

              {uriCruzJustificativas.filter((j) => j.status === 'pendente').length > 0 ? (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {uriCruzJustificativas
                    .filter((j) => j.status === 'pendente')
                    .map((j) => (
                      <div key={j.id} className="bg-[#1a1a1a] p-3 rounded-2xl border border-neutral-850 space-y-2">
                        <div className="flex justify-between items-start">
                          <div>
                            <strong className="text-white text-xs block">{j.alunoNome}</strong>
                            <span className="text-[10px] text-neutral-400">Falta no dia: {j.data}</span>
                          </div>
                          <span className="bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                            Pendente
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-300 bg-neutral-900 p-2 rounded-xl border border-neutral-850 line-clamp-2">
                          &quot;{j.motivo}&quot;
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedJustification(j);
                            setJustificationResponseText('');
                          }}
                          className="w-full bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 text-[10px] font-bold py-1.5 rounded-xl transition cursor-pointer flex items-center justify-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          Analisar Justificativa
                        </button>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="text-center py-8 opacity-60">
                  <p className="text-xs text-neutral-400">Nenhuma justificativa pendente para análise.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 2: MINHAS TURMAS */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'turmas' && (
        <div className="space-y-6">
          <div className="bg-[#141414] p-6 rounded-3xl border border-neutral-800 shadow-md">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 border-b border-neutral-850 pb-4">
              <div>
                <h3 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-orange-500" />
                  Turmas do PROFESSOR YURI CRUZ
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Lista detalhada de turmas vinculadas ao PROFESSOR YURI CRUZ e alunos matriculados em cada horário.
                </p>
              </div>
            </div>

            {uriCruzTurmas.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {uriCruzTurmas.map((turma) => {
                  const alunosDaTurma = uriCruzAlunos.filter((a) => isAlunoInTurma(a, turma));

                  return (
                    <div
                      key={turma.id}
                      className="bg-[#1a1a1a] p-5 rounded-2xl border border-neutral-850 space-y-4 text-left shadow-lg"
                    >
                      <div className="flex items-start justify-between border-b border-neutral-800 pb-3">
                        <div>
                          <strong className="text-base text-white font-extrabold uppercase tracking-wide block">
                            {turma.nome}
                          </strong>
                          <span className="text-xs text-orange-400 font-bold block mt-1 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            {turma.diaSemana || 'Dia a definir'} — {turma.horario || 'Horário Oficial'}
                          </span>
                        </div>
                        <span className="bg-orange-500/20 text-orange-400 border border-orange-500/30 font-black text-xs px-3 py-1 rounded-full">
                          {alunosDaTurma.length} Alunos
                        </span>
                      </div>

                      <div className="space-y-2">
                        <span className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-wider block">
                          Alunos Matriculados nesta Turma:
                        </span>
                        {alunosDaTurma.length > 0 ? (
                          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                            {alunosDaTurma.map((aluno) => (
                              <div
                                key={aluno.id}
                                className="bg-[#141414] p-2.5 rounded-xl border border-neutral-850 flex items-center justify-between text-xs"
                              >
                                <div className="flex items-center gap-2">
                                  <div className="w-6 h-6 rounded-full bg-neutral-800 flex items-center justify-center font-bold text-[10px] text-white">
                                    {aluno.nome.charAt(0)}
                                  </div>
                                  <span className="font-bold text-white">{aluno.nome}</span>
                                </div>
                                <span className="text-[10px] text-neutral-400 font-bold uppercase">{aluno.faixa}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-center py-4 bg-[#141414] rounded-xl text-neutral-500 text-xs">
                            Nenhum aluno matriculado nesta turma ainda.
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-12 bg-[#1a1a1a] rounded-3xl border border-neutral-850 space-y-3">
                <Calendar className="w-12 h-12 text-orange-500/40 mx-auto" />
                <h4 className="text-base font-bold text-white uppercase">Nenhuma Turma Vinculada Directamente</h4>
                <p className="text-xs text-neutral-400 max-w-md mx-auto leading-relaxed">
                  Para vincular uma turma ao PROFESSOR YURI CRUZ, acesse o menu <strong className="text-white">&quot;Mestres &amp; Instrutores&quot; &gt; &quot;Turmas &amp; Cadastrados&quot;</strong> e selecione <strong className="text-orange-400">&quot;PROFESSOR YURI CRUZ&quot;</strong> no campo de Professor Responsável.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 3: ALUNOS VINCULADOS */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'alunos' && (
        <div className="space-y-6">
          <div className="bg-[#141414] p-6 rounded-3xl border border-neutral-800 shadow-md space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-neutral-850 pb-4">
              <div>
                <h3 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Users className="w-5 h-5 text-orange-500" />
                  Alunos do PROFESSOR YURI CRUZ
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Lista sincronizada de alunos matriculados nas turmas sob responsabilidade do PROFESSOR YURI CRUZ.
                </p>
              </div>

              {/* SEARCH BAR */}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por nome ou CPF..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl pl-9 pr-4 py-2 text-xs focus:border-orange-500 outline-none"
                />
              </div>
            </div>

            {uriCruzAlunos.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {uriCruzAlunos
                  .filter((a) => {
                    if (!searchTerm.trim()) return true;
                    const q = searchTerm.toLowerCase();
                    return a.nome.toLowerCase().includes(q) || (a.cpf && a.cpf.includes(q));
                  })
                  .map((aluno) => {
                    const checkinsCount = getTotalTreinosAluno(aluno, justificativasFaltas, DATA_CORTE_DADOS_REAIS);
                    return (
                      <div
                        key={aluno.id}
                        className="bg-[#1a1a1a] p-4 rounded-2xl border border-neutral-850 flex items-center justify-between gap-3 text-left shadow-md hover:border-neutral-750 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-neutral-800 border border-neutral-700 overflow-hidden shrink-0 flex items-center justify-center font-bold text-white text-base">
                            {aluno.fotoPerfil ? (
                              <img src={aluno.fotoPerfil} alt={aluno.nome} className="w-full h-full object-cover" />
                            ) : (
                              aluno.nome.charAt(0)
                            )}
                          </div>
                          <div className="min-w-0">
                            <strong className="text-white text-xs sm:text-sm font-extrabold truncate block">
                              {aluno.nome}
                            </strong>
                            <span className="text-[10px] text-neutral-400 block mt-0.5">
                              Turma: <strong className="text-neutral-200">{aluno.turma || 'Turma Geral'}</strong>
                            </span>
                            <span className="text-[10px] text-orange-400 font-bold uppercase block mt-0.5">
                              Faixa: {aluno.faixa || 'Branca'}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <button
                            type="button"
                            onClick={() => setStudentCalendarModal(aluno)}
                            title="Ver Grade de Frequência do Aluno"
                            className="bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/20 text-[10px] font-black px-2.5 py-1 rounded-full block transition cursor-pointer active:scale-95"
                          >
                            {checkinsCount} treinos ↗
                          </button>
                          {aluno.whatsapp && (
                            <a
                              href={`https://wa.me/55${aluno.whatsapp.replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] text-emerald-400 hover:underline mt-2 font-bold"
                            >
                              <Phone className="w-3 h-3" />
                              WhatsApp
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="text-center py-12 bg-[#1a1a1a] rounded-3xl border border-neutral-850 text-neutral-400 text-xs">
                Nenhum aluno associado ao PROFESSOR YURI CRUZ no momento.
              </div>
            )}
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 4: CHECK-INS */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'checkins' && (
        <div className="space-y-6">
          <div className="bg-[#141414] p-6 rounded-3xl border border-neutral-800 shadow-md space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-neutral-850 pb-4">
              <div>
                <h3 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-500" />
                  Controle de Check-in das Turmas do PROFESSOR YURI CRUZ
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Aprovação de presença dos alunos das turmas sob responsabilidade do PROFESSOR YURI CRUZ.
                </p>
              </div>

              {uriCruzPendingCheckins.length > 0 && (
                <button
                  type="button"
                  onClick={onAprovarTodosCheckins}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs px-4 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-lg"
                >
                  <CheckCheck className="w-4 h-4" />
                  Aprovar Todos ({uriCruzPendingCheckins.length})
                </button>
              )}
            </div>

            {uriCruzPendingCheckins.length > 0 ? (
              <div className="space-y-3">
                {uriCruzPendingCheckins.map((req) => (
                  <div
                    key={`${req.alunoId}-${req.data}`}
                    className="bg-[#1a1a1a] p-4 rounded-2xl border border-neutral-850 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left shadow-md"
                  >
                    <div>
                      <strong className="text-white text-sm font-extrabold">{getStudentName(req.alunoId, req.alunoNome)}</strong>
                      <div className="flex items-center gap-3 text-xs text-neutral-400 mt-1">
                        <span>Data: <strong className="text-white">{req.data}</strong></span>
                        <span>Turma: <strong className="text-orange-400">{req.turma || 'Turma Geral'}</strong></span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onAprovarCheckin(req.alunoId, req.data)}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs px-5 py-2.5 rounded-xl shadow transition cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      Aprovar Presença
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 bg-[#1a1a1a] rounded-3xl border border-neutral-850 text-neutral-400 text-xs">
                <CheckCircle2 className="w-10 h-10 text-emerald-500/50 mx-auto mb-2" />
                Todos os check-ins das turmas do PROFESSOR YURI CRUZ estão em dia!
              </div>
            )}
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 5: JUSTIFICATIVAS */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'justificativas' && (
        <div className="space-y-6">
          <div className="bg-[#141414] p-6 rounded-3xl border border-neutral-800 shadow-md space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-neutral-850 pb-4">
              <div>
                <h3 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <FileText className="w-5 h-5 text-red-500" />
                  Justificativas de Faltas — PROFESSOR YURI CRUZ
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Análise, aprovação e rejeição de justificativas de falta enviadas pelos alunos.
                </p>
              </div>

              {/* STATUS FILTER */}
              <div className="flex items-center gap-2">
                {(['todas', 'pendente', 'aprovada', 'rejeitada'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setJustificativaStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase transition cursor-pointer ${
                      justificativaStatusFilter === st
                        ? 'bg-orange-500 text-white shadow'
                        : 'bg-[#1a1a1a] text-neutral-400 hover:text-white border border-neutral-800'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {uriCruzJustificativas.length > 0 ? (
              <div className="space-y-3">
                {uriCruzJustificativas
                  .filter((j) => justificativaStatusFilter === 'todas' || j.status === justificativaStatusFilter)
                  .map((j) => (
                    <div
                      key={j.id}
                      className="bg-[#1a1a1a] p-4 rounded-2xl border border-neutral-850 space-y-3 text-left shadow-md"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <strong className="text-white text-sm font-extrabold">{j.alunoNome}</strong>
                          <span className="text-xs text-neutral-400 block mt-0.5">
                            Falta na data: <strong className="text-white">{j.data}</strong> ({j.turma || 'Turma Geral'})
                          </span>
                        </div>

                        {(() => {
                          const statusInfo = getJustificationStatusDisplay(j.status);
                          return (
                            <span className={`text-[10px] font-black uppercase px-3 py-1 rounded-full border ${statusInfo.badgeClass} flex items-center gap-1`}>
                              {j.status === 'pendente' && <Clock className="w-3 h-3 animate-pulse" />}
                              {j.status === 'aprovada' && <CheckCircle2 className="w-3 h-3" />}
                              {j.status === 'rejeitada' && <XCircle className="w-3 h-3" />}
                              <span>{statusInfo.badgeLabel}</span>
                            </span>
                          );
                        })()}
                      </div>

                      <div className="bg-[#141414] p-3 rounded-xl border border-neutral-850 text-xs text-neutral-300">
                        <strong className="text-orange-400 font-bold block mb-1">Motivo / Justificativa:</strong>
                        &quot;{j.motivo}&quot;
                      </div>

                      {j.resposta && (
                        <div className="bg-neutral-900/80 p-3 rounded-xl border border-neutral-800 text-xs text-neutral-300">
                          <strong className="text-emerald-400 font-bold block mb-1">Parecer do Professor:</strong>
                          {j.resposta}
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedJustification(j);
                            setJustificationResponseText(j.resposta || '');
                          }}
                          className={`font-extrabold text-xs py-2 px-4 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow ${
                            j.status === 'pendente'
                              ? 'bg-orange-500 hover:bg-orange-600 text-white'
                              : 'bg-neutral-900 hover:bg-neutral-800 border border-neutral-750 text-neutral-200'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5 text-orange-400" />
                          <span>{j.status === 'pendente' ? 'Analisar e Responder' : 'Ver Detalhes'}</span>
                        </button>

                        {onExcluirJustificativa && canDeleteJustification(currentUser, j, { alunos, turmas, usuarios }) && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(j.id);
                              setConfirmPermanentDelete(false);
                            }}
                            className="bg-neutral-900 hover:bg-red-950/40 border border-neutral-800 hover:border-red-500/50 text-neutral-400 hover:text-red-400 font-bold text-xs py-2 px-3 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                            title="Excluir justificativa definitivamente"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Excluir</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="text-center py-12 bg-[#1a1a1a] rounded-3xl border border-neutral-850 text-neutral-400 text-xs">
                Nenhuma justificativa registrada.
              </div>
            )}
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 6: HISTÓRICO DE PRESENÇAS */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'historico' && (
        <div className="space-y-6">
          <div className="bg-[#141414] p-6 rounded-3xl border border-neutral-800 shadow-md space-y-6">
            <div className="border-b border-neutral-850 pb-4">
              <h3 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                Histórico Geral de Presenças — PROFESSOR YURI CRUZ
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Registro histórico de presenças confirmadas nas turmas sob responsabilidade do PROFESSOR YURI CRUZ.
              </p>
            </div>

            {uriCruzConfirmedCheckins.length > 0 ? (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {uriCruzConfirmedCheckins.map((req, idx) => (
                  <div
                    key={`${req.alunoId}-${req.data}-${idx}`}
                    className="bg-[#1a1a1a] p-3 rounded-xl border border-neutral-850 flex items-center justify-between text-xs"
                  >
                    <div>
                      <strong className="text-white font-bold">{getStudentName(req.alunoId, req.alunoNome)}</strong>
                      <span className="text-[10px] text-neutral-400 block mt-0.5">
                        Turma: {req.turma || 'Turma Geral'}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-emerald-400 font-extrabold block">{req.data}</span>
                      <span className="text-[9px] text-neutral-500 uppercase font-bold">Presença Confirmada</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 bg-[#1a1a1a] rounded-3xl border border-neutral-850 text-neutral-400 text-xs">
                Nenhum histórico de presença confirmado ainda.
              </div>
            )}
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL ANALISAR / DETALHES DE JUSTIFICATIVA */}
      {/* --------------------------------------------------------------------- */}
      {selectedJustification && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1300] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl space-y-4 text-left animate-scale-in">
            <div className="flex items-center gap-3 border-b border-neutral-850 pb-3">
              <div className={`p-3 rounded-2xl border ${
                selectedJustification.status === 'aprovada'
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : selectedJustification.status === 'rejeitada'
                  ? 'bg-red-500/10 border-red-500/20 text-red-400'
                  : 'bg-orange-500/10 border-orange-500/20 text-orange-500'
              }`}>
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-wider">
                  {selectedJustification.status === 'pendente' ? 'Análise de Justificativa' : 'Detalhes da Justificativa'}
                </h3>
                <p className="text-xs text-neutral-400">
                  {selectedJustification.status === 'pendente'
                    ? 'Parecer do PROFESSOR YURI CRUZ'
                    : selectedJustification.status === 'aprovada'
                    ? 'Registro finalizado e presença abonada'
                    : 'Registro finalizado e falta mantida'}
                </p>
              </div>
            </div>

            {/* RESOLVED STATUS BANNER */}
            {selectedJustification.status === 'aprovada' && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 space-y-1">
                <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs uppercase tracking-wider">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>✓ Justificativa já aprovada</span>
                </div>
                <div className="text-sm font-extrabold text-emerald-300">
                  Presença Justificada — Resolvida
                </div>
                <p className="text-[11px] text-emerald-400/80">
                  Este registro já foi analisado e não possui nenhuma ação pendente.
                </p>
              </div>
            )}

            {selectedJustification.status === 'rejeitada' && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 space-y-1">
                <div className="flex items-center gap-2 text-red-400 font-bold text-xs uppercase tracking-wider">
                  <XCircle className="w-4 h-4" />
                  <span>Falta Mantida — Resolvida</span>
                </div>
                <div className="text-sm font-extrabold text-red-300">
                  Ausência Não Abonada
                </div>
                <p className="text-[11px] text-red-300/80">
                  Justificativa analisada e não aprovada.
                </p>
              </div>
            )}

            <div className="space-y-3">
              <div className="bg-[#1a1a1a] p-3.5 rounded-2xl border border-neutral-850 text-xs space-y-1.5">
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Aluno:</span>
                  <strong className="text-white font-bold">{selectedJustification.alunoNome}</strong>
                </div>
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Data da Falta:</span>
                  <strong className="text-orange-400 font-bold">{selectedJustification.data}</strong>
                </div>
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Status atual:</span>
                  {(() => {
                    const statusInfo = getJustificationStatusDisplay(selectedJustification.status);
                    return (
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${statusInfo.badgeClass}`}>
                        {statusInfo.badgeLabel}
                      </span>
                    );
                  })()}
                </div>
                <p className="text-neutral-300 mt-2 font-mono bg-[#141414] p-2.5 rounded-xl border border-neutral-850">
                  &quot;{selectedJustification.motivo}&quot;
                </p>
              </div>

              {selectedJustification.status === 'pendente' ? (
                <div>
                  <label className="text-xs text-neutral-300 font-bold uppercase tracking-wider block mb-1">
                    Observação / Resposta do PROFESSOR YURI CRUZ
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Escreva um parecer ou instrução para o aluno..."
                    value={justificationResponseText}
                    onChange={(e) => setJustificationResponseText(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl p-3 text-xs focus:border-orange-500 outline-none"
                  />
                </div>
              ) : selectedJustification.resposta ? (
                <div>
                  <span className="text-xs text-neutral-400 font-bold uppercase tracking-wider block mb-1">
                    Parecer Registrado do Professor:
                  </span>
                  <div className="bg-[#1a1a1a] text-neutral-200 border border-neutral-850 rounded-xl p-3 text-xs">
                    &quot;{selectedJustification.resposta}&quot;
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={analisandoJustificativa}
                onClick={() => setSelectedJustification(null)}
                className="flex-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 font-bold py-2.5 rounded-xl text-xs uppercase transition cursor-pointer"
              >
                Fechar
              </button>

              {/* ACTION BUTTONS: EXCLUSIVELY AVAILABLE WHEN STATUS === 'pendente' */}
              {selectedJustification.status === 'pendente' && (
                <>
                  <button
                    type="button"
                    disabled={analisandoJustificativa || !canRejectJustification(currentUser, selectedJustification, { alunos, turmas, usuarios })}
                    onClick={() => handleApproveJustificativaModal('rejeitada')}
                    className={`flex-1 bg-red-600 hover:bg-red-500 text-white font-black py-2.5 rounded-xl text-xs uppercase transition shadow flex items-center justify-center gap-1.5 ${analisandoJustificativa ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer active:scale-95'}`}
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{analisandoJustificativa ? 'Rejeitando...' : 'Rejeitar (Falta)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={analisandoJustificativa || !canApproveJustification(currentUser, selectedJustification, { alunos, turmas, usuarios })}
                    onClick={() => handleApproveJustificativaModal('aprovada')}
                    className={`flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-black py-2.5 rounded-xl text-xs uppercase transition shadow flex items-center justify-center gap-1.5 ${analisandoJustificativa ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer active:scale-95'}`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{analisandoJustificativa ? 'Aprovando...' : 'Aprovar (Presença)'}</span>
                  </button>
                </>
              )}

              {/* REVERTER COMO PRESENÇA: EXCLUSIVAMENTE PARA A CONTA ADMINISTRADORA EM FALTAS JÁ FINALIZADAS */}
              {selectedJustification.status !== 'pendente' && isUserAdmin && onReverterFalta && (
                <button
                  type="button"
                  disabled={analisandoJustificativa || revertendoFalta}
                  onClick={() => {
                    setConfirmRevertJustification(selectedJustification);
                    setRevertReason('');
                  }}
                  className={`flex-1 bg-gradient-to-r from-emerald-600 to-teal-700 hover:brightness-110 text-white font-black py-2.5 rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition shadow-lg shadow-emerald-500/20 active:scale-95 cursor-pointer ${
                    revertendoFalta ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reverter como Presença</span>
                </button>
              )}
            </div>

            {/* DELETE BUTTON: SUBJECT TO STRICT PERMISSIONS */}
            {onExcluirJustificativa && canDeleteJustification(currentUser, selectedJustification, { alunos, turmas, usuarios }) && (
              <div className="pt-2 border-t border-neutral-850">
                <button
                  type="button"
                  disabled={analisandoJustificativa}
                  onClick={() => {
                    const idToDelete = selectedJustification.id;
                    setSelectedJustification(null);
                    setConfirmDeleteId(idToDelete);
                    setConfirmPermanentDelete(false);
                  }}
                  className="w-full py-2 px-3 bg-red-950/20 hover:bg-red-950/40 border border-red-900/30 text-red-400 rounded-xl text-xs font-bold uppercase transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Excluir Justificativa Definitivamente</span>
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* CONFIRM DELETE MODAL (REINFORCED WITH CHECKBOX) */}
      {confirmDeleteId && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in text-left">
          <div className="bg-[#141414] border border-red-500/40 rounded-3xl p-6 max-w-md w-full space-y-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-500 rounded-2xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-wider">
                  Excluir Registro Permanentemente
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  ATENÇÃO: Esta ação é permanente e removerá a justificativa do histórico.
                </p>
              </div>
            </div>

            {/* DETAILS OF RECORD TO DELETE */}
            {(() => {
              const targetJust = justificativasFaltas?.find((j) => String(j.id) === String(confirmDeleteId));
              const statusInfo = targetJust ? getJustificationStatusDisplay(targetJust.status) : null;
              return (
                <div className="space-y-3">
                  {targetJust && (
                    <div className="bg-[#0d0d0d] border border-neutral-850 rounded-2xl p-4 space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="text-neutral-400">Aluno:</span>
                        <strong className="text-white font-bold">{targetJust.alunoNome}</strong>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-neutral-400">Data da Aula:</span>
                        <strong className="text-orange-400 font-bold">{targetJust.data.split('-').reverse().join('/')}</strong>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-neutral-400">Status atual:</span>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${statusInfo?.badgeClass}`}>
                          {statusInfo?.badgeLabel}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="bg-red-950/20 border border-red-900/40 rounded-xl p-3.5 text-xs text-red-300 leading-relaxed">
                    A justificativa será excluída do banco de dados e a data da aula será neutralizada na frequência do aluno.
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-red-950/30 border border-red-900/50 cursor-pointer text-xs font-semibold text-red-200 hover:bg-red-950/50 transition select-none">
                    <input
                      type="checkbox"
                      checked={confirmPermanentDelete}
                      onChange={(e) => setConfirmPermanentDelete(e.target.checked)}
                      className="rounded border-red-800 text-red-600 focus:ring-red-500 w-4 h-4 cursor-pointer"
                    />
                    <span>Entendo que esta exclusão é permanente</span>
                  </label>
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteId(null);
                  setConfirmPermanentDelete(false);
                }}
                className="py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!confirmPermanentDelete || analisandoJustificativa}
                onClick={async () => {
                  if (onExcluirJustificativa && confirmDeleteId) {
                    setAnalisandoJustificativa(true);
                    const ok = await onExcluirJustificativa(confirmDeleteId);
                    setAnalisandoJustificativa(false);
                    if (ok !== false) {
                      setFeedbackModal({
                        tipo: 'sucesso',
                        mensagem: 'Justificativa de ausência excluída com sucesso e data neutralizada.'
                      });
                    } else {
                      setFeedbackModal({
                        tipo: 'erro',
                        mensagem: 'Não foi possível excluir a justificativa no servidor. Verifique permissões e tente novamente.'
                      });
                    }
                  }
                  setConfirmDeleteId(null);
                  setConfirmPermanentDelete(false);
                }}
                className={`py-2.5 px-4 bg-red-600 hover:bg-red-500 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition shadow-lg shadow-red-600/30 active:scale-95 ${
                  !confirmPermanentDelete || analisandoJustificativa ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                <span>{analisandoJustificativa ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* CONFIRM REVERT MODAL (ADMIN ONLY) */}
      {confirmRevertJustification && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in text-left">
          <div className="bg-[#141414] border border-emerald-500/40 rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-2xl">
                <RotateCcw className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-wider">
                  Reverter Falta como Presença
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Ação Exclusiva da Administração — Confirmação de Presença Oficial
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="bg-[#0d0d0d] border border-neutral-850 rounded-2xl p-4 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-neutral-400">Aluno:</span>
                  <strong className="text-white font-bold">{confirmRevertJustification.alunoNome}</strong>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-400">Data da Aula:</span>
                  <strong className="text-orange-400 font-bold">{confirmRevertJustification.data.split('-').reverse().join('/')}</strong>
                </div>
                {confirmRevertJustification.turma && (
                  <div className="flex justify-between items-center">
                    <span className="text-neutral-400">Turma:</span>
                    <strong className="text-neutral-200">{confirmRevertJustification.turma}</strong>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-neutral-400">Status atual:</span>
                  {(() => {
                    const statusInfo = getJustificationStatusDisplay(confirmRevertJustification.status, confirmRevertJustification);
                    return (
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${statusInfo?.badgeClass}`}>
                        {statusInfo?.badgeLabel}
                      </span>
                    );
                  })()}
                </div>
              </div>

              <div className="bg-emerald-950/20 border border-emerald-900/40 rounded-xl p-3.5 text-xs text-emerald-300 leading-relaxed">
                Esta ação irá <strong>confirmar e abonar oficialmente a presença</strong> do aluno nesta data. O status da falta será revertido para presença e o histórico da reversão administrativa será preservado.
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-neutral-400 uppercase text-[10px] tracking-wider block">
                  Motivo / Observação da Reversão (Opcional):
                </label>
                <textarea
                  value={revertReason}
                  onChange={(e) => setRevertReason(e.target.value)}
                  placeholder="Ex.: Aluno comprovou imprevisto médico / atestado aceito..."
                  rows={2}
                  className="w-full bg-[#0d0d0d] border border-neutral-800 focus:border-emerald-500 rounded-xl p-3 text-xs text-white placeholder-neutral-600 focus:outline-none transition resize-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={revertendoFalta}
                onClick={() => {
                  setConfirmRevertJustification(null);
                  setRevertReason('');
                }}
                className="py-3 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={revertendoFalta}
                onClick={async () => {
                  if (!onReverterFalta || !confirmRevertJustification) return;
                  setRevertendoFalta(true);
                  const targetJust = confirmRevertJustification;
                  const ok = await onReverterFalta(targetJust.id, revertReason.trim());
                  setRevertendoFalta(false);
                  if (ok !== false) {
                    setConfirmRevertJustification(null);
                    setSelectedJustification(null);
                    setRevertReason('');
                    setFeedbackModal({
                      tipo: 'sucesso',
                      mensagem: `Falta de ${targetJust.alunoNome} revertida com sucesso para Presença Confirmada!`,
                    });
                  } else {
                    setFeedbackModal({
                      tipo: 'erro',
                      mensagem: 'Não foi possível reverter esta falta. Verifique suas credenciais de administrador e tente novamente.',
                    });
                  }
                }}
                className={`py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-700 hover:brightness-110 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-500/20 active:scale-95 ${
                  revertendoFalta ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{revertendoFalta ? 'Revertendo...' : 'Confirmar Presença'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* FEEDBACK REAL MODAL (SUCESSO / ERRO) */}
      {feedbackModal && createPortal(
        <div className="fixed inset-0 z-[10001] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in text-left">
          <div className={`bg-[#141414] border rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-4 shadow-2xl ${feedbackModal.tipo === 'sucesso' ? 'border-emerald-500/40' : 'border-red-500/40'}`}>
            <div className="flex items-center gap-3">
              <div className={`p-3 rounded-2xl border ${feedbackModal.tipo === 'sucesso' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-red-500/10 border-red-500/30 text-red-400'}`}>
                {feedbackModal.tipo === 'sucesso' ? <CheckCircle2 className="w-6 h-6" /> : <XCircle className="w-6 h-6" />}
              </div>
              <h3 className="text-base font-black text-white uppercase tracking-wider">
                {feedbackModal.tipo === 'sucesso' ? 'Ação Concluída' : 'Não Foi Possível Concluir'}
              </h3>
            </div>
            <p className="text-xs text-neutral-300 leading-relaxed">{feedbackModal.mensagem}</p>
            <button
              type="button"
              onClick={() => setFeedbackModal(null)}
              className="w-full py-3 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>,
        document.body
      )}
      {/* MODAL: CALENDÁRIO / GRADE DE FREQUÊNCIA DO ALUNO */}
      {studentCalendarModal && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2.5 text-orange-500">
                <Calendar className="w-5 h-5" />
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Grade de Frequência
                  </h3>
                  <p className="text-xs text-neutral-400 font-medium">
                    {studentCalendarModal.nome} • {studentCalendarModal.turma || 'Turma Geral'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStudentCalendarModal(null)}
                className="w-8 h-8 rounded-full bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="flex justify-end">
              <select
                value={calendarSelectedMonth}
                onChange={(e) => setCalendarSelectedMonth(parseInt(e.target.value, 10))}
                className="bg-[#1a1a1a] text-xs text-white border border-neutral-800 rounded-lg py-1 px-2 focus:border-orange-500 outline-none cursor-pointer"
              >
                {MONTH_NAMES_PTBR.map((m, i) => (
                  <option key={i} value={i}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const confirmedDates = new Set<string>();
              if (Array.isArray(studentCalendarModal.checkins)) {
                studentCalendarModal.checkins.forEach((d) => {
                  if (d) confirmedDates.add(d);
                });
              }
              checkinsConfirmados.forEach((c) => {
                if (
                  (String(c.alunoId) === String(studentCalendarModal.id) || Number(c.alunoId) === Number(studentCalendarModal.id)) &&
                  (c.status === 'confirmado' || c.status === 'confirmada' || !c.status) &&
                  c.data
                ) {
                  confirmedDates.add(c.data);
                }
              });

              return (
                <FrequencyCalendar
                  student={studentCalendarModal}
                  confirmedDates={confirmedDates}
                  justificativasFaltas={justificativasFaltas}
                  selectedMonth={calendarSelectedMonth}
                />
              );
            })()}

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setStudentCalendarModal(null)}
                className="w-full py-2.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
