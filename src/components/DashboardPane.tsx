import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Student,
  CheckinRequest,
  Notification,
  User,
  TrainingSchedule,
  PublicidadeItem,
  JustificativaFalta,
  ClassUnit,
  StudentDocumentItem,
  OperationalTask,
  CalendarEventItem,
  AchievementItem,
  StudentAchievement,
  StudentGoalItem,
  StudentGoal,
  RenewalRecord,
  RetentionRecord,
  SentExam,
  AulaCancelada,
} from '../types';
import { Users, UserCheck, Clock, CheckCircle2, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Calendar, Bell, Gift, Image, Trash2, Plus, Phone, Palette, Settings, AlertTriangle, Check, Link2, Upload, Timer, Trophy, Info, Sparkles, BarChart2, X } from 'lucide-react';
import { getSaoPauloDateInfo, DATA_CORTE_DADOS_REAIS } from '../utils/scheduleUtils';
import { checkWeeklyClassCancellation } from '../utils/aulasCanceladasUtils';
import { isAlunoOperacional } from '../utils/operationalEligibility';
import { canUserViewTurma, isStrictAdmin, isStudentAssignedToProfessor } from '../utils/authorizationUtils';
import { getTurmaOperationalResponsible, cleanProfessorBaseName } from '../utils/professorUtils';
import { FrequencyCalendar, MONTH_NAMES_PTBR } from './FrequencyCalendar';
import PublicidadeCarousel from './PublicidadeCarousel';
import ManagementIntelligenceView from './ManagementIntelligenceView';
import {
  calculateManagementIntelligence,
  DashboardFilterState,
} from '../utils/managementAnalytics';
import { isColorVeryLight } from '../utils/themeColorUtils';
import { ModalEditarCoresPaint } from './ModalEditarCoresPaint';
import { getAuthHeaders } from '../utils/authHeaders';
import { getExamReleaseStatus, isExamAssignedToStaffUser } from '../utils/examUtils';

export function formatDiasSemana(diasStr: string): string {
  if (!diasStr) return '';
  const dias = diasStr.split(', ');
  const formattedDays = dias.map(d => d.replace('-feira', ''));
  if (formattedDays.length === 1) return diasStr; // Keep full name if only 1 day, e.g. "Segunda-feira"
  const lastDay = formattedDays[formattedDays.length - 1];
  const otherDays = formattedDays.slice(0, -1);
  return `${otherDays.join(', ')} e ${lastDay}`;
}

export const THEME_COLORS = [
  { key: 'orange', name: 'Laranja Elétrico', hex: '#f97316', text: 'text-orange-500', bg: 'bg-orange-500', fromColor: '#f97316', toColor: '#ea580c' },
  { key: 'red', name: 'Vermelho Combate', hex: '#ef4444', text: 'text-red-500', bg: 'bg-red-500', fromColor: '#ef4444', toColor: '#dc2626' },
  { key: 'blue', name: 'Azul Tatame', hex: '#3b82f6', text: 'text-blue-500', bg: 'bg-blue-500', fromColor: '#3b82f6', toColor: '#2563eb' },
  { key: 'emerald', name: 'Verde Saúde', hex: '#10b981', text: 'text-emerald-500', bg: 'bg-emerald-500', fromColor: '#10b981', toColor: '#059669' },
  { key: 'purple', name: 'Roxo Graduação', hex: '#a855f7', text: 'text-purple-500', bg: 'bg-purple-500', fromColor: '#a855f7', toColor: '#9333ea' },
  { key: 'yellow', name: 'Amarelo Ouro', hex: '#eab308', text: 'text-yellow-500', bg: 'bg-yellow-500', fromColor: '#eab308', toColor: '#ca8a04' },
  { key: 'cyan', name: 'Azul Glacial', hex: '#06b6d4', text: 'text-cyan-500', bg: 'bg-cyan-500', fromColor: '#06b6d4', toColor: '#0891b2' },
  { key: 'rose', name: 'Rosa Combate', hex: '#f43f5e', text: 'text-rose-500', bg: 'bg-rose-500', fromColor: '#f43f5e', toColor: '#e11d48' },
  { key: 'lime', name: 'Verde Limão', hex: '#84cc16', text: 'text-lime-500', bg: 'bg-lime-500', fromColor: '#84cc16', toColor: '#65a30d' },
  { key: 'fuchsia', name: 'Fúcsia Dinâmico', hex: '#d946ef', text: 'text-fuchsia-500', bg: 'bg-fuchsia-500', fromColor: '#d946ef', toColor: '#c026d3' },
  { key: 'white', name: 'Branco Clássico', hex: '#ffffff', text: 'text-white', bg: 'bg-white', fromColor: '#ffffff', toColor: '#e5e5e5' },
];

interface DashboardPaneProps {
  user: User;
  alunos: Student[];
  checkinsPendentes: CheckinRequest[];
  checkinsConfirmados: CheckinRequest[];
  notificacoes: Notification[];
  carouselFotos: string[];
  logoApp: string;
  onAprovarCheckin: (alunoId: number, dataStr?: string) => void;
  onAprovarTodosCheckins: () => void;
  onAdicionarFotoCarrossel: (fotoBase64: string) => void;
  onRemoverUltimaFoto: () => void;
  onOpenParabensModal: (alunoId: number) => void;
  onLogoChange: (logoBase64: string) => void;
  onRemoverNotificacao: (id: string) => void;
  // New props
  usuarios: User[];
  onAprovarUsuario: (id: number) => void;
  onDeletarUsuario: (id: number) => void;
  trainingSchedules: TrainingSchedule[];
  onAddTrainingSchedule: (diaSemana: string, horario: string, status: 'aguardando' | 'confirmado' | 'cancelado', professorId?: number, professorNome?: string) => void;
  onUpdateTrainingStatus: (id: string, status: 'aguardando' | 'confirmado' | 'cancelado') => void;
  onDeleteTrainingSchedule: (id: string) => void;
  themeKey: string;
  onThemeChange: (key: string) => void;
  onSaveAdminProfile: (updatedUser: User) => void;
  publicidades: PublicidadeItem[];
  exibirPublicidadeAdmin?: boolean;
  onToggleExibirPublicidadeAdmin?: (val: boolean) => void;
  onAddPublicidade: (imagemUrl: string, paginas: string[], slideNumero: number) => void;
  onRemovePublicidade: (id: string) => void;
  onUpdatePublicidadePages?: (id: string, paginas: string[]) => void;
  justificativasFaltas?: JustificativaFalta[];
  onAprovarJustificativa?: (id: string, resposta?: string) => void;
  onRejeitarJustificativa?: (id: string, resposta?: string) => void;
  carouselPaginas?: string[];
  onUpdateCarouselPaginas?: (paginas: string[]) => void;
  publicidadePosicao?: 'topo' | 'meio' | 'fim';
  onUpdatePublicidadePosicao?: (posicao: 'topo' | 'meio' | 'fim') => void;
  onRegistrarCliquePublicidade?: (id: string, pagina: string) => void;
  onRegistrarVisualizacaoPublicidade?: (id: string) => void;
  recuperacoesSenha?: any[];
  onResetarSenhaRecuperacao?: (recId: string, userId: number, userNome: string) => void;
  onRemoverSolicitacaoRecuperacao?: (recId: string) => void;
  onOpenPlacar?: () => void;
  turmas?: ClassUnit[];
  aulasCanceladas?: AulaCancelada[];
  studentDocuments?: StudentDocumentItem[];
  operationalTasks?: OperationalTask[];
  calendarEvents?: CalendarEventItem[];
  studentAchievements?: (AchievementItem | StudentAchievement)[];
  studentGoals?: (StudentGoalItem | StudentGoal)[];
  renewalRecords?: RenewalRecord[];
  retentionRecords?: RetentionRecord[];
  sentExams?: SentExam[];
  onNavigateToTab?: (tabId: string, subTabId?: string) => void;
}

export default function DashboardPane({
  user,
  alunos,
  checkinsPendentes,
  checkinsConfirmados,
  notificacoes,
  carouselFotos,
  logoApp,
  onAprovarCheckin,
  onAprovarTodosCheckins,
  onAdicionarFotoCarrossel,
  onRemoverUltimaFoto,
  onOpenParabensModal,
  onLogoChange,
  onRemoverNotificacao,
  usuarios,
  onAprovarUsuario,
  onDeletarUsuario,
  trainingSchedules,
  onAddTrainingSchedule,
  onUpdateTrainingStatus,
  onDeleteTrainingSchedule,
  themeKey,
  onThemeChange,
  onSaveAdminProfile,
  publicidades = [],
  exibirPublicidadeAdmin = false,
  onToggleExibirPublicidadeAdmin,
  onAddPublicidade,
  onRemovePublicidade,
  onUpdatePublicidadePages,
  justificativasFaltas = [],
  onAprovarJustificativa,
  onRejeitarJustificativa,
  carouselPaginas = ['inicio'],
  onUpdateCarouselPaginas,
  publicidadePosicao = 'topo',
  onUpdatePublicidadePosicao,
  onRegistrarCliquePublicidade,
  onRegistrarVisualizacaoPublicidade,
  recuperacoesSenha = [],
  onResetarSenhaRecuperacao,
  onRemoverSolicitacaoRecuperacao,
  onOpenPlacar,
  turmas = [],
  aulasCanceladas = [],
  studentDocuments = [],
  operationalTasks = [],
  calendarEvents = [],
  studentAchievements = [],
  studentGoals = [],
  renewalRecords = [],
  retentionRecords = [],
  sentExams = [],
  onNavigateToTab,
}: DashboardPaneProps) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const isAdmin = user?.tipo === 'admin';
  const [isPaletteExpanded, setIsPaletteExpanded] = useState(false);
  const [showPaintColorModal, setShowPaintColorModal] = useState(false);
  const [dashboardMode, setDashboardMode] = useState<'inteligencia' | 'operacional'>(() => {
    return user?.tipo === 'admin' ? 'inteligencia' : 'operacional';
  });

  useEffect(() => {
    if (!isAdmin && dashboardMode !== 'operacional') {
      setDashboardMode('operacional');
    }
  }, [isAdmin, dashboardMode]);

  // Pending theoretical exams for non-admin Professors / Instructors
  const [myStaffAttempts, setMyStaffAttempts] = useState<any[]>([]);
  const isNonAdminStaff = !isStrictAdmin(user) && (user?.tipo === 'professor' || user?.tipo === 'instrutor');

  useEffect(() => {
    if (!isNonAdminStaff) return;
    let active = true;
    fetch(`/api/cloudsql/exams/attempts/my?_t=${Date.now()}`, {
      headers: getAuthHeaders({ 'Cache-Control': 'no-cache' }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.success && Array.isArray(d.attempts)) {
          setMyStaffAttempts(d.attempts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isNonAdminStaff, sentExams.length]);

  const pendingStaffExams = useMemo(() => {
    if (!isNonAdminStaff) return [];
    const nowMs = Date.now();
    return (sentExams || []).filter((ex) => {
      if (!isExamAssignedToStaffUser(ex, user)) return false;
      if (getExamReleaseStatus(ex, nowMs) !== 'LIBERADA') return false;
      const latestAtt = myStaffAttempts
        .filter((a) => String(a.examId) === String(ex.id))
        .sort((a, b) => Number(b.attemptNumber || 0) - Number(a.attemptNumber || 0))[0];
      const retakeCount = Number(
        ex.refazerLiberadoFlags?.[String(user.id)]?.vezesLiberadas ??
          ex.refazerLiberadoFlags?.[String(user.uid || '')]?.vezesLiberadas ??
          0
      );
      if (latestAtt && latestAtt.status !== 'em_andamento' && Number(latestAtt.attemptNumber || 1) >= 1 + retakeCount) {
        return false;
      }
      return true;
    });
  }, [isNonAdminStaff, sentExams, user, myStaffAttempts]);

  // Management Intelligence Filter State
  const [analyticsFilters, setAnalyticsFilters] = useState<DashboardFilterState>({
    periodo: 'mes',
    turmaId: 'todas',
    professorId: 'todos',
    faixa: 'todas',
    statusAluno: 'todos',
  });

  // Calculate executive intelligence based purely on real persisted records
  const executiveAnalytics = useMemo(() => {
    return calculateManagementIntelligence({
      currentUser: user,
      students: alunos,
      users: usuarios,
      confirmedCheckins: checkinsConfirmados,
      pendingCheckins: checkinsPendentes,
      classes: turmas,
      trainingSchedules,
      studentDocuments,
      operationalTasks,
      calendarEvents,
      studentAchievements: studentAchievements.map((a): AchievementItem => ({
        id: a.id,
        alunoId: a.alunoId,
        titulo: a.titulo,
        descricao: a.descricao,
        icone: a.icone || 'trophy',
        categoria: (a as any).categoria === 'frequencia' || (a as any).categoria === 'competicao' || (a as any).categoria === 'graduacao' || (a as any).categoria === 'avaliacao' || (a as any).categoria === 'metas' || (a as any).categoria === 'especial' ? (a as any).categoria : 'especial',
        pontosXP: (a as any).pontosXP || 50,
        desbloqueado: (a as any).desbloqueado !== undefined ? (a as any).desbloqueado : true,
        dataDesbloqueio: (a as any).dataDesbloqueio || (a as any).dataConquista,
        progressoAtual: (a as any).progressoAtual || 1,
        progressoTotal: (a as any).progressoTotal || 1,
        raridade: (a as any).raridade || 'comum',
      })),
      studentGoals: studentGoals.map((g): StudentGoalItem => ({
        id: g.id,
        alunoId: g.alunoId,
        titulo: g.titulo,
        descricao: g.descricao,
        tipo: (g as any).tipo || 'personalizada',
        metaAlvo: (g as any).metaAlvo || 100,
        progressoAtual: (g as any).progressoAtual || (g as any).progressoPercent || 0,
        unidade: (g as any).unidade || 'treinos',
        dataInicio: (g as any).dataInicio || (g as any).dataCriacao || '',
        dataLimite: (g as any).dataLimite || (g as any).dataAlvo || '',
        status: (g as any).status || ((g as any).concluido ? 'concluida' : 'em_andamento'),
        recompensaXP: (g as any).recompensaXP || 50,
        automatica: false,
        criadoPor: 'sistema',
      })),
      renewalRecords,
      retentionRecords,
      sentExams,
      filters: analyticsFilters,
    });
  }, [
    user,
    alunos,
    usuarios,
    checkinsConfirmados,
    checkinsPendentes,
    turmas,
    trainingSchedules,
    studentDocuments,
    operationalTasks,
    calendarEvents,
    studentAchievements,
    studentGoals,
    renewalRecords,
    retentionRecords,
    sentExams,
    analyticsFilters,
  ]);

  // Regra Canônica: Filtrar apenas Alunos Operacionais (Aprovados + Ativos)
  const operationalAlunos = useMemo(() => {
    return alunos.filter((aluno) => isAlunoOperacional(aluno, usuarios));
  }, [alunos, usuarios]);

  const [selectedStudentId, setSelectedStudentId] = useState<number | string>(operationalAlunos[0]?.id || alunos[0]?.id || 0);

  // Sync selectedStudentId when operationalAlunos or alunos list changes (preserving current selection if still valid)
  useEffect(() => {
    const list = operationalAlunos.length > 0 ? operationalAlunos : alunos;
    if (list.length > 0) {
      const stillExists = list.some(
        (a) => String(a.id) === String(selectedStudentId) || Number(a.id) === Number(selectedStudentId)
      );
      if (!stillExists) {
        setSelectedStudentId(list[0].id);
      }
    } else {
      setSelectedStudentId(0);
    }
  }, [operationalAlunos, alunos]);

  const selectedStudent = useMemo(() => {
    const list = operationalAlunos.length > 0 ? operationalAlunos : alunos;
    return (
      list.find((a) => String(a.id) === String(selectedStudentId) || Number(a.id) === Number(selectedStudentId)) ||
      alunos.find((a) => String(a.id) === String(selectedStudentId) || Number(a.id) === Number(selectedStudentId)) ||
      list[0] ||
      null
    );
  }, [operationalAlunos, alunos, selectedStudentId]);

  const selectedStudentConfirmedDates = useMemo(() => {
    const dates = new Set<string>();
    if (!selectedStudent) return dates;

    // 1. Check-ins salvos diretamente no registro do aluno
    if (Array.isArray(selectedStudent.checkins)) {
      selectedStudent.checkins.forEach((d) => {
        if (d) dates.add(d);
      });
    }

    // 2. Check-ins confirmados globais cruzando id, usuarioId e userId
    const sIdStr = String(selectedStudent.id);
    const sIdNum = Number(selectedStudent.id);
    const sUsuarioIdStr = selectedStudent.usuarioId ? String(selectedStudent.usuarioId) : null;
    const sUsuarioIdNum = selectedStudent.usuarioId ? Number(selectedStudent.usuarioId) : null;
    const sUserIdStr = selectedStudent.userId ? String(selectedStudent.userId) : null;

    checkinsConfirmados.forEach((c) => {
      const cAlunoIdMatch = c.alunoId !== undefined && (String(c.alunoId) === sIdStr || Number(c.alunoId) === sIdNum);
      const cUserIdMatch =
        (sUserIdStr && (String(c.userId) === sUserIdStr || String((c as any).usuarioId) === sUserIdStr)) ||
        (sUsuarioIdStr && (String(c.userId) === sUsuarioIdStr || String((c as any).usuarioId) === sUsuarioIdStr || Number((c as any).usuarioId) === sUsuarioIdNum));

      const isMatch = cAlunoIdMatch || cUserIdMatch;

      if (
        isMatch &&
        (c.status === 'confirmado' || c.status === 'confirmada' || !c.status) &&
        c.data
      ) {
        dates.add(c.data);
      }
    });

    return dates;
  }, [selectedStudent, checkinsConfirmados]);

  // Training Schedule States
  const [newDiaSemana, setNewDiaSemana] = useState('Segunda-feira');
  const [newHorario, setNewHorario] = useState('19:00');
  const [newStatus, setNewStatus] = useState<'aguardando' | 'confirmado' | 'cancelado'>('confirmado');
  const [newProfId, setNewProfId] = useState<string>('');

  // Admin Profile States
  const [adminNome, setAdminNome] = useState(user.nome);
  const [adminEmail, setAdminEmail] = useState(user.email || '');
  const [adminSenha, setAdminSenha] = useState(user.senha || '');
  const [adminWhatsapp, setAdminWhatsapp] = useState(user.whatsapp || '');
  const [adminPerfilLabel, setAdminPerfilLabel] = useState(user.perfilLabel || '');
  const [adminFoto, setAdminFoto] = useState(user.fotoPerfil || '');
  const [adminCpf, setAdminCpf] = useState(user.cpf || '');
  const [adminDataNascimento, setAdminDataNascimento] = useState(user.dataNascimento || '');
  const [adminEndereco, setAdminEndereco] = useState(user.endereco || '');
  const [adminTipoSangue, setAdminTipoSangue] = useState(user.tipoSangue || '');
  const [adminAlergico, setAdminAlergico] = useState(user.alergico || '');
  const [adminContatoEmergenciaNome, setAdminContatoEmergenciaNome] = useState(user.contatoEmergenciaNome || '');
  const [adminContatoEmergenciaTelefone, setAdminContatoEmergenciaTelefone] = useState(user.contatoEmergenciaTelefone || '');

  // Advertising management states
  const [pubPaginas, setPubPaginas] = useState<string[]>([]);
  const [pubMetodo, setPubMetodo] = useState<'url' | 'upload'>('url');
  const [pubUrlInput, setPubUrlInput] = useState('');
  const [selectedSlideNum, setSelectedSlideNum] = useState<number>(1);
  const [activeConfigPage, setActiveConfigPage] = useState<string>('inicio');

  // Dynamic style mappings for the Privacy Area (Meu Cadastro Pessoal) to respect the active theme
  const currentTheme = THEME_COLORS.find(c => c.key === themeKey) || THEME_COLORS[0];
  const themeTextClass = themeKey === 'white' ? 'text-white' : currentTheme.text;
  const themeBorderFocusClass = themeKey === 'white' ? 'focus:border-neutral-400' : 'focus:border-orange-500';
  const themeButtonBgClass = themeKey === 'white' 
    ? 'bg-neutral-200 hover:bg-neutral-100 text-black shadow-sm' 
    : 'bg-orange-500 hover:brightness-110 text-white shadow-orange-500/10';
  const themeFileBgClass = themeKey === 'white' 
    ? 'file:bg-neutral-800 file:text-neutral-200 hover:file:bg-neutral-700' 
    : 'file:bg-orange-600 file:text-white hover:file:brightness-110';
  const themeShadowClass = themeKey === 'white' ? 'shadow-neutral-500/5' : 'shadow-orange-500/10';

  // Load configured settings for the selected slide on click
  const handleSelectSlide = (num: number) => {
    setSelectedSlideNum(num);
    const existingPub = publicidades.find((p) => p.slideNumero === num);
    if (existingPub) {
      setPubPaginas(existingPub.paginas || []);
      setPubUrlInput(!existingPub.imagemUrl.startsWith('data:image/') ? existingPub.imagemUrl : '');
    } else {
      setPubPaginas([]);
      setPubUrlInput('');
    }
  };

  // Mount sync once
  useEffect(() => {
    const existingPub = publicidades.find((p) => p.slideNumero === selectedSlideNum);
    if (existingPub) {
      setPubPaginas(existingPub.paginas || []);
      setPubUrlInput(!existingPub.imagemUrl.startsWith('data:image/') ? existingPub.imagemUrl : '');
    } else {
      setPubPaginas([]);
      setPubUrlInput('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTogglePageCheckbox = (itemId: string) => {
    const isChecked = pubPaginas.includes(itemId);
    const newPages = isChecked
      ? pubPaginas.filter(p => p !== itemId)
      : [...pubPaginas, itemId];
    
    setPubPaginas(newPages);

    const existingPub = publicidades.find((p) => p.slideNumero === selectedSlideNum);
    if (existingPub && onUpdatePublicidadePages) {
      onUpdatePublicidadePages(existingPub.id, newPages);
    }
  };

  const handleAddPubImage = () => {
    if (pubPaginas.length === 0) {
      alert('⚠️ Selecione pelo menos uma página de destino para a publicidade.');
      return;
    }
    if (pubMetodo === 'url') {
      if (!pubUrlInput.trim()) {
        alert('⚠️ Por favor insira uma URL de imagem válida.');
        return;
      }
      onAddPublicidade(pubUrlInput.trim(), pubPaginas, selectedSlideNum);
      setPubUrlInput('');
      alert(`Slide ${selectedSlideNum} configurado com sucesso!`);
    }
  };

  const handlePubFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (pubPaginas.length === 0) {
      alert('⚠️ Selecione pelo menos uma página de destino para a publicidade.');
      return;
    }
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          onAddPublicidade(event.target.result as string, pubPaginas, selectedSlideNum);
          alert(`Slide ${selectedSlideNum} carregado com sucesso!`);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const [pubToDelete, setPubToDelete] = useState<PublicidadeItem | null>(null);
  const [userToReject, setUserToReject] = useState<{ id: number; nome: string } | null>(null);
  const [scheduleToDelete, setScheduleToDelete] = useState<string | null>(null);
  const [notifToDelete, setNotifToDelete] = useState<string | null>(null);
  const [justificativaActionModal, setJustificativaActionModal] = useState<{
    just: JustificativaFalta;
    tipo: 'aprovar' | 'rejeitar';
  } | null>(null);
  const [justificativaObservacao, setJustificativaObservacao] = useState<string>('');

  // Helper function to normalize strings for comparison (case & accent insensitive)
  const normalizeStr = (str?: string) =>
    (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  // FILTRAGEM DO CRONOGRAMA DE TREINOS POR PERFIL E TURMA
  const cronogramaFiltrado = useMemo(() => {
    if (!trainingSchedules || trainingSchedules.length === 0) return [];

    const role = user?.tipo || 'aluno';

    // 1. ADMINISTRADOR: visualiza todas as aulas de todas as turmas cadastradas (sem qualquer filtro)
    if (role === 'admin' || isStrictAdmin(user)) {
      return trainingSchedules;
    }

    // 2. PROFESSOR / INSTRUTOR: visualiza apenas as turmas pelas quais é estritamente responsável
    if (role === 'professor' || role === 'instrutor') {
      return trainingSchedules.filter((item) => canUserViewTurma(item, user));
    }

    // 4. ALUNO: visualiza apenas as aulas das turmas em que está matriculado
    if (role === 'aluno') {
      const currentStudent = alunos.find(
        (a) =>
          (a.usuarioId && Number(a.usuarioId) === Number(user.id)) ||
          (user.cpf && a.cpf === user.cpf) ||
          (a.email && normalizeStr(a.email) === normalizeStr(user.email)) ||
          (a.nome && normalizeStr(a.nome) === normalizeStr(user.nome))
      );

      const enrolledTurmasSet = new Set<string>();

      const addTurmaRef = (val?: string) => {
        if (!val) return;
        val.split(',').forEach((t) => {
          const cleaned = normalizeStr(t);
          if (cleaned) enrolledTurmasSet.add(cleaned);
        });
      };

      if (currentStudent) {
        addTurmaRef(currentStudent.turma);
        addTurmaRef(currentStudent.turmaId);
        if (Array.isArray(currentStudent.turmaIds)) currentStudent.turmaIds.forEach((id) => addTurmaRef(id));
        if (Array.isArray(currentStudent.turmas)) currentStudent.turmas.forEach((t) => addTurmaRef(t));
      }
      if (user) {
        addTurmaRef((user as any).turma);
        addTurmaRef((user as any).turmaId);
        if (Array.isArray(user.turmaIds)) user.turmaIds.forEach((id) => addTurmaRef(id));
        if (Array.isArray(user.turmas)) user.turmas.forEach((t) => addTurmaRef(t));
        addTurmaRef(user.perfilLabel);
      }

      // Se o aluno não estiver matriculado em nenhuma turma, retornar lista vazia
      if (enrolledTurmasSet.size === 0) {
        return [];
      }

      return trainingSchedules.filter((item) => {
        const scheduleTurmaName = normalizeStr(item.nomeTurma || (item as any).nome);
        const scheduleId = normalizeStr(item.id);

        if (!scheduleTurmaName && !scheduleId) return false;

        for (const enrolled of enrolledTurmasSet) {
          if (
            scheduleTurmaName.includes(enrolled) ||
            enrolled.includes(scheduleTurmaName) ||
            scheduleId === enrolled
          ) {
            return true;
          }
        }
        return false;
      });
    }

    return trainingSchedules;
  }, [trainingSchedules, user, alunos]);

  const agendamentosExperimentais = (notificacoes || []).filter(
    (n) => n && (n.de === 'Visitante (Experimental)' || (typeof n.texto === 'string' && n.texto.includes('AULA EXPERIMENTAL')))
  );

  // Auto scroll slide every 1 minute
  useEffect(() => {
    if (carouselFotos.length === 0) return;
    const interval = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % carouselFotos.length);
    }, 60000);
    return () => clearInterval(interval);
  }, [carouselFotos]);

  const handlePrevSlide = () => {
    if (carouselFotos.length === 0) return;
    setCurrentSlide((prev) => (prev - 1 + carouselFotos.length) % carouselFotos.length);
  };

  const handleNextSlide = () => {
    if (carouselFotos.length === 0) return;
    setCurrentSlide((prev) => (prev + 1) % carouselFotos.length);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          onAdicionarFotoCarrossel(event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Helper stats (Regras do Dashboard Principal)
  // Contas operacionais: Alunos, Professores e Instrutores. Exclui administradores e contas híbridas de administração (URI CRUZ).
  const isOperationalUser = (u: User) => {
    const isAdminAccount =
      u.tipo === 'admin' ||
      u.email === 'admin@admin.com' ||
      u.email === 'uricruz@gmail.com' ||
      u.email === 'smerelatorios@gmail.com' ||
      (u.nome && (u.nome.toUpperCase().includes('ADMINISTRADOR') || u.nome.toUpperCase().includes('URI CRUZ') || u.nome.toUpperCase().includes('YURI CRUZ')));

    if (isAdminAccount) return false;

    return u.tipo === 'aluno' || u.tipo === 'professor' || u.tipo === 'instrutor';
  };

  // 1. Total de Cadastrados: Alunos, professores e instrutores APROVADOS (Admin) ou alunos das turmas sob responsabilidade (Professor/Instrutor).
  const totalCadastrados = isAdmin
    ? usuarios.filter((u) => isOperationalUser(u) && u.aprovado !== false).length
    : operationalAlunos.length;

  // 2. Cadastros Ativos: Alunos, professores e instrutores APROVADOS e ativos (Admin) ou alunos ativos das turmas sob responsabilidade (Professor/Instrutor).
  const cadastrosAtivos = isAdmin
    ? usuarios.filter((u) => {
        if (!isOperationalUser(u)) return false;
        if (u.aprovado === false) return false;

        // Se houver vinculo com cadastro de aluno em 'alunos', verificar se não está inativo
        const matchingAluno = alunos.find(
          (a) => a.usuarioId != null && Number(a.usuarioId) === Number(u.id)
        );

        if (matchingAluno && matchingAluno.ativo === false) {
          return false;
        }

        return true;
      }).length
    : operationalAlunos.filter((a) => a.ativo !== false).length;
  const hojeStr = getSaoPauloDateInfo().dateStr;
  const presencasHoje = checkinsConfirmados.filter((c) => c.data === hojeStr && operationalAlunos.some((a) => a.id === c.alunoId)).length;
  const pendentesCount = checkinsPendentes.filter((req) => operationalAlunos.some((a) => a.id === req.alunoId)).length;

  // Aniversariantes de hoje
  const getAniversariantesHoje = () => {
    const spInfo = getSaoPauloDateInfo();
    const parts = spInfo.dateStr.split('-');
    const dh = parseInt(parts[2], 10);
    const mh = parseInt(parts[1], 10);
    return operationalAlunos.filter((a) => {
      if (!a.dataNascimento) return false;
      const partes = a.dataNascimento.split('-');
      if (partes.length < 3) return false;
      return parseInt(partes[2], 10) === dh && parseInt(partes[1], 10) === mh;
    });
  };

  const aniversariantesHoje = getAniversariantesHoje();

  const meses = MONTH_NAMES_PTBR;

  return (
    <div className="space-y-6">
      {/* 0. HEADER PRINCIPAL & SELETOR DE MODO DO DASHBOARD */}
      <div className="bg-[#141414] p-4 sm:p-5 rounded-3xl border border-neutral-800 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 text-left">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-500">
              <BarChart2 className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
                <span>{isAdmin ? 'Painel de Gestão & Inteligência ACBJJ' : `Painel Operacional do Docente - ${user.nome}`}</span>
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                {isAdmin
                  ? 'Métricas auditáveis em tempo real para tomada de decisão estratégica e operacional'
                  : 'Acompanhamento operacional em tempo real das turmas sob sua responsabilidade'}
              </p>
            </div>
          </div>
        </div>

        {/* Switcher de Visão: Inteligência Executiva vs Operação Diária (Apenas Admin) */}
        {isAdmin ? (
          <div className="flex bg-[#0c0c0c] p-1 rounded-2xl border border-neutral-800 self-stretch md:self-auto shrink-0">
            <button
              onClick={() => setDashboardMode('inteligencia')}
              className={`flex-1 md:flex-initial flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                dashboardMode === 'inteligencia'
                  ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md font-extrabold'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Inteligência & Analytics</span>
            </button>
            <button
              onClick={() => setDashboardMode('operacional')}
              className={`flex-1 md:flex-initial flex items-center justify-center gap-2 py-2 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                dashboardMode === 'operacional'
                  ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md font-extrabold'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Operação Diária</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 bg-[#0c0c0c] px-3.5 py-1.5 rounded-xl border border-neutral-800 shrink-0 self-start md:self-auto">
            <Clock className="w-3.5 h-3.5 text-orange-500" />
            <span className="text-xs font-bold text-neutral-300 uppercase tracking-wider">Modo Operação Diária</span>
          </div>
        )}
      </div>

      {/* RENDERIZAÇÃO CONFORME MODO (Apenas Admin tem acesso à inteligência executiva) */}
      {isAdmin && dashboardMode === 'inteligencia' ? (
        <ManagementIntelligenceView
          analytics={executiveAnalytics}
          filters={analyticsFilters}
          onFilterChange={(newF) => setAnalyticsFilters((prev) => ({ ...prev, ...newF }))}
          turmas={turmas}
          professores={usuarios.filter((u) => u.tipo === 'professor' || u.tipo === 'instrutor')}
          onNavigateToTab={onNavigateToTab}
          currentUserRole={user.tipo}
        />
      ) : null}

      {isNonAdminStaff && pendingStaffExams.length > 0 && (
        <div className="bg-gradient-to-r from-orange-950/35 via-[#181412] to-amber-950/25 p-4 sm:p-5 rounded-2xl border-2 border-orange-500/45 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-orange-500/20 border border-orange-500/35 text-orange-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-orange-400 block">
                Avaliação Teórica Pendente ({user.tipo === 'instrutor' ? 'Instrutor' : 'Professor'})
              </span>
              <h3 className="text-sm sm:text-base font-black text-white mt-0.5">
                Você possui {pendingStaffExams.length}{' '}
                {pendingStaffExams.length === 1 ? 'prova teórica liberada' : 'provas teóricas liberadas'} para responder
              </h3>
              <p className="text-xs text-neutral-300 mt-0.5">
                {pendingStaffExams.map((e) => e.tituloProva).slice(0, 2).join(' • ')}
                {pendingStaffExams.length > 2 ? ` e mais ${pendingStaffExams.length - 2}` : ''}
              </p>
            </div>
          </div>
          {onNavigateToTab && (
            <button
              type="button"
              onClick={() => onNavigateToTab('minhasProvas')}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-black text-xs uppercase tracking-wider shadow-md cursor-pointer shrink-0"
            >
              Responder Agora
            </button>
          )}
        </div>
      )}

      {exibirPublicidadeAdmin && (
        <PublicidadeCarousel
          pagina="inicio"
          publicidades={publicidades}
          onRegistrarClique={onRegistrarCliquePublicidade}
          onRegistrarVisualizacao={onRegistrarVisualizacaoPublicidade}
        />
      )}

      {/* STATS BENTO GRID */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* CARD 1: TOTAL DE CADASTRADOS */}
        <div
          title={isAdmin
            ? "Quantidade total de alunos, professores e instrutores cadastrados no sistema, incluindo cadastros pendentes e aprovados. Contas administrativas não são contabilizadas."
            : "Quantidade total de alunos matriculados nas turmas sob sua responsabilidade docente."}
          className="bg-[#141414] p-4 sm:p-5 rounded-2xl border border-neutral-800 shadow-lg relative overflow-hidden group cursor-help transition-all duration-300 hover:border-orange-500/50"
        >
          <div className="absolute top-2 right-2 sm:top-0 sm:right-0 p-2 sm:p-4 text-orange-500/30 sm:text-orange-500/80 group-hover:scale-110 transition-transform pointer-events-none">
            <Users className="w-10 h-10 sm:w-16 sm:h-16" />
          </div>
          <div className="flex items-center gap-1.5 relative z-10">
            <p className="text-neutral-400 text-[10px] sm:text-xs font-bold uppercase tracking-wider">
              {isAdmin ? 'Total de Cadastrados' : 'Alunos da(s) Turma(s)'}
            </p>
            <Info className="w-3.5 h-3.5 text-neutral-500 hover:text-orange-400 transition" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-orange-500 mt-1.5 sm:mt-2 relative z-10">{totalCadastrados}</p>
          <div className="h-1 bg-gradient-to-r from-orange-500 to-red-500 absolute bottom-0 left-0 right-0 opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>

        {/* CARD 2: CADASTROS ATIVOS */}
        <div
          title={isAdmin
            ? "Quantidade de alunos, professores e instrutores aprovados e ativos no sistema. Contas administrativas e cadastros pendentes não são contabilizados."
            : "Quantidade de alunos ativos matriculados nas turmas sob sua responsabilidade docente."}
          className="bg-[#141414] p-4 sm:p-5 rounded-2xl border border-neutral-800 shadow-lg relative overflow-hidden group cursor-help transition-all duration-300 hover:border-emerald-500/50"
        >
          <div className="absolute top-2 right-2 sm:top-0 sm:right-0 p-2 sm:p-4 text-emerald-500/30 sm:text-emerald-500/80 group-hover:scale-110 transition-transform pointer-events-none">
            <UserCheck className="w-10 h-10 sm:w-16 sm:h-16" />
          </div>
          <div className="flex items-center gap-1.5 relative z-10">
            <p className="text-neutral-400 text-[10px] sm:text-xs font-bold uppercase tracking-wider">
              {isAdmin ? 'Cadastros Ativos' : 'Alunos Ativos'}
            </p>
            <Info className="w-3.5 h-3.5 text-neutral-500 hover:text-emerald-400 transition" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-emerald-500 mt-1.5 sm:mt-2 relative z-10">{cadastrosAtivos}</p>
          <div className="h-1 bg-gradient-to-r from-emerald-500 to-teal-500 absolute bottom-0 left-0 right-0 opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>

        {/* CARD 3: PRESENÇAS DE HOJE */}
        <div
          title="Quantidade de check-ins confirmados na data atual."
          className="bg-[#141414] p-4 sm:p-5 rounded-2xl border border-neutral-800 shadow-lg relative overflow-hidden group cursor-help transition-all duration-300 hover:border-blue-500/50"
        >
          <div className="absolute top-2 right-2 sm:top-0 sm:right-0 p-2 sm:p-4 text-blue-500/30 sm:text-blue-500/80 group-hover:scale-110 transition-transform pointer-events-none">
            <CheckCircle2 className="w-10 h-10 sm:w-16 sm:h-16" />
          </div>
          <div className="flex items-center gap-1.5 relative z-10">
            <p className="text-neutral-400 text-[10px] sm:text-xs font-bold uppercase tracking-wider">Presenças de Hoje</p>
            <Info className="w-3.5 h-3.5 text-neutral-500 hover:text-blue-400 transition" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-blue-500 mt-1.5 sm:mt-2 relative z-10">{presencasHoje}</p>
          <div className="h-1 bg-gradient-to-r from-blue-500 to-cyan-500 absolute bottom-0 left-0 right-0 opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>

        {/* CARD 4: CHECK-INS PENDENTES */}
        <div
          title="Quantidade de solicitações de check-in aguardando confirmação."
          className="bg-[#141414] p-4 sm:p-5 rounded-2xl border border-neutral-800 shadow-lg relative overflow-hidden group cursor-help transition-all duration-300 hover:border-amber-500/50"
        >
          <div className="absolute top-2 right-2 sm:top-0 sm:right-0 p-2 sm:p-4 text-amber-500/30 sm:text-amber-500/80 group-hover:scale-110 transition-transform pointer-events-none">
            <Clock className="w-10 h-10 sm:w-16 sm:h-16" />
          </div>
          <div className="flex items-center gap-1.5 relative z-10">
            <p className="text-[#a3a3a3] text-[10px] sm:text-xs font-bold uppercase tracking-wider">Check-ins Pendentes</p>
            <Info className="w-3.5 h-3.5 text-neutral-500 hover:text-amber-400 transition" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-amber-500 mt-1.5 sm:mt-2 relative z-10">{pendentesCount}</p>
          <div className="h-1 bg-gradient-to-r from-amber-500 to-orange-500 absolute bottom-0 left-0 right-0 opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </div>

      {/* PLACAR E CRONÔMETRO CBJJ (EXCLUSIVE ADMIN CARD) */}
      {user.tipo === 'admin' && onOpenPlacar && (
        <div className="bg-[#141414] p-5 rounded-3xl border-2 border-orange-500/40 bg-gradient-to-r from-orange-950/20 via-[#181818] to-red-950/20 shadow-2xl text-left hover:border-orange-500 transition group">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-orange-500/20 border border-orange-500/30 text-orange-400 rounded-2xl shrink-0 group-hover:scale-105 transition-transform">
                <Trophy className="w-8 h-8 text-orange-500 animate-pulse" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-orange-400 bg-orange-500/10 border border-orange-500/20 px-2 py-0.5 rounded-full inline-block mb-1">
                  MÓDULO EXCLUSIVO ADMINISTRADOR
                </span>
                <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <span>Placar e Cronômetro (CBJJ)</span>
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5 max-w-2xl leading-relaxed">
                  Gerenciamento oficial de lutas em tempo real segundo o regulamento da CBJJ. Painel de Operador (Controle), Telão de Exibição com sincronização instantânea e seleção inteligente de bandeiras.
                </p>
              </div>
            </div>

            <button
              onClick={onOpenPlacar}
              className="px-6 py-3 bg-orange-500 hover:bg-orange-400 text-black font-black text-xs uppercase tracking-widest rounded-2xl transition cursor-pointer shadow-lg shadow-orange-500/20 shrink-0 flex items-center justify-center gap-2"
            >
              <Timer className="w-4 h-4 text-black" />
              <span>ACESSAR PLACAR</span>
            </button>
          </div>
        </div>
      )}

      {/* SEÇÃO DE AULAS EXPERIMENTAIS (ADMIN ONLY) */}
      {user.tipo === 'admin' && agendamentosExperimentais.length > 0 && (
        <div className="bg-[#141414] p-6 rounded-2xl border-2 border-orange-500/30 bg-gradient-to-br from-orange-500/5 to-transparent shadow-lg text-left">
          <div className="flex items-center gap-2.5 mb-4 text-orange-500 border-b border-neutral-900 pb-3">
            <Calendar className="w-5.5 h-5.5 text-orange-500 animate-pulse" />
            <div>
              <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">Agendamentos de Aula Experimental</h3>
              <p className="text-[10px] text-neutral-400 mt-0.5">Notificações exclusivas de visitas e novos interessados agendados</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {agendamentosExperimentais.map((notif) => {
              const lines = notif.texto.split('\n');
              const waLine = lines.find((l) => l.toLowerCase().includes('whatsapp:'));
              const phoneOnly = waLine ? waLine.replace(/[^0-9]/g, '') : '';
              const waUrl = phoneOnly ? `https://wa.me/${phoneOnly.startsWith('55') ? phoneOnly : '55' + phoneOnly}` : '';

              return (
                <div key={notif.id} className="bg-neutral-950 p-4 rounded-xl border border-neutral-850 flex flex-col justify-between hover:border-orange-500/20 transition">
                  <div>
                    <span className="text-[10px] text-neutral-500 font-mono block mb-2">{notif.data}</span>
                    <p className="text-xs text-neutral-300 whitespace-pre-wrap leading-relaxed">{notif.texto}</p>
                  </div>
                  <div className="flex gap-2 mt-4 pt-3 border-t border-neutral-900">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] py-1.5 px-3 rounded-lg text-center transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Falar no WhatsApp
                      </a>
                    )}
                    <button
                      onClick={() => onRemoverNotificacao(notif.id)}
                      className="bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-[11px] py-1.5 px-3 rounded-lg transition cursor-pointer"
                    >
                      Remover
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PHOTO CAROUSEL (Renders only if photos are present) */}
      {carouselFotos.length > 0 && (
        <div className="relative w-full h-[260px] bg-neutral-900 rounded-3xl overflow-hidden shadow-2xl border border-neutral-800/80 group">
          <div
            className="flex flex-row flex-nowrap h-full transition-transform duration-700 ease-out"
            style={{ transform: `translate3d(-${currentSlide * 100}%, 0, 0)`, width: '100%' }}
          >
            {carouselFotos.map((foto, idx) => (
              <div
                key={idx}
                className="h-full w-full flex-shrink-0 shrink-0 bg-cover bg-center"
                style={{ backgroundImage: `url('${foto}')` }}
              />
            ))}
          </div>

          <button
            onClick={handlePrevSlide}
            className="absolute left-4 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-orange-500 text-white rounded-full w-10 h-10 flex items-center justify-center transition border border-white/10 opacity-0 group-hover:opacity-100 cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            onClick={handleNextSlide}
            className="absolute right-4 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-orange-500 text-white rounded-full w-10 h-10 flex items-center justify-center transition border border-white/10 opacity-0 group-hover:opacity-100 cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>

          {/* Indicator dots */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
            {carouselFotos.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentSlide(idx)}
                className={`w-2 h-2 rounded-full transition-all cursor-pointer ${
                  idx === currentSlide ? 'bg-orange-500 w-5' : 'bg-white/40'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      {/* ANIVERSARIANTES DE HOJE */}
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md">
        <div className="flex items-center gap-2 mb-4 text-amber-500 border-b border-neutral-900 pb-3">
          <Gift className="w-5 h-5" />
          <h3 className="text-base font-bold text-white">🎂 Aniversariantes de Hoje</h3>
        </div>

        <div className="space-y-3">
          {aniversariantesHoje.length > 0 ? (
            aniversariantesHoje.map((aluno) => (
              <div
                key={aluno.id}
                className="p-4 rounded-xl border-2 border-yellow-500/40 bg-gradient-to-r from-yellow-500/10 to-orange-500/10 flex items-center justify-between animate-birthday-glow"
              >
                <div className="flex items-center gap-3 text-left">
                  <span className="text-3xl">🎂</span>
                  <div>
                    <strong className="text-white text-sm block">{aluno.nome}</strong>
                    <span className="text-xs text-yellow-500/90 font-medium block mt-0.5">Completando mais um ano de vida hoje! 🎉</span>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className="text-center py-6 opacity-50 text-sm">Nenhum aluno faz aniversário hoje</div>
          )}
        </div>
      </div>

      {/* GRID DE PENDENCIAS E CALENDARIO */}
      {(() => {
        const myPendingCheckins = checkinsPendentes.filter((req) => alunos.some((a) => a.id === req.alunoId));
        const pendingJusts = justificativasFaltas.filter((j) => {
          if (DATA_CORTE_DADOS_REAIS && j.data < DATA_CORTE_DADOS_REAIS) return false;
          if (j.status !== 'pendente') return false;
          if (!isStrictAdmin(user)) {
            const student = alunos.find((a) => String(a.id) === String(j.alunoId) || Number(a.id) === Number(j.alunoId));
            if (student && isStudentAssignedToProfessor(student, user, turmas || [])) return true;
            if (j.professorNome && cleanProfessorBaseName(j.professorNome).toLowerCase().includes(cleanProfessorBaseName(user.nome).toLowerCase())) return true;
            return false;
          }
          return true;
        });
        const todayCheckins = checkinsConfirmados.filter((c) => c.data === hojeStr);
        const hasLeftColumnItems = myPendingCheckins.length > 0 || pendingJusts.length > 0 || todayCheckins.length > 0;

        return (
          <div className={`grid grid-cols-1 ${hasLeftColumnItems ? 'xl:grid-cols-2' : ''} gap-6`}>
            {hasLeftColumnItems && (
              <div className="space-y-6">
                {/* CHECK-INS PENDENTES */}
                {myPendingCheckins.length > 0 && (
                  <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md">
                    <div className="flex justify-between items-center mb-4 border-b border-neutral-900 pb-3">
                      <div className="flex items-center gap-2 text-orange-500">
                        <Clock className="w-5 h-5" />
                        <h3 className="text-base font-bold text-white">Check-ins Pendentes</h3>
                      </div>
                      <button
                        onClick={onAprovarTodosCheckins}
                        className="bg-orange-500/15 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/30 text-xs font-bold py-1.5 px-3 rounded-lg transition cursor-pointer"
                      >
                        Aprovar Todos
                      </button>
                    </div>

                    <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                      {myPendingCheckins.map((req, idx) => {
                        const student = alunos.find((a) => a.id === req.alunoId);
                        return (
                          <div
                            key={idx}
                            className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-800/80 flex justify-between items-center shadow-sm hover:border-neutral-700 transition"
                          >
                            <div className="text-left">
                              <span className="font-semibold text-white text-sm block">🥋 {student?.nome || 'Desconhecido'}</span>
                              <span className="text-xs text-neutral-500 block mt-0.5">Solução enviada para: {req.data}</span>
                            </div>
                            <button
                              onClick={() => onAprovarCheckin(req.alunoId, req.data)}
                              className="bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-bold text-xs py-1.5 px-4 rounded-lg transition shadow-md shadow-orange-500/10 cursor-pointer"
                            >
                              Aprovar
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* JUSTIFICATIVAS DE FALTA PENDENTES */}
                {pendingJusts.length > 0 && (
                  <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md">
                    <div className="flex items-center gap-2 mb-4 border-b border-neutral-900 pb-3 text-amber-500">
                      <AlertTriangle className="w-5 h-5" />
                      <h3 className="text-base font-bold text-white">Justificativas de Falta</h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {pendingJusts.map((just) => {
                        return (
                          <div
                            key={just.id}
                            className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-800/80 flex flex-col justify-between gap-3 shadow-sm hover:border-neutral-700 transition text-left"
                          >
                            <div className="space-y-2">
                              <div className="flex justify-between items-start">
                                <div>
                                  <span className="font-semibold text-white text-sm block">🥋 {just.alunoNome}</span>
                                  <span className="text-xs text-amber-500 block mt-0.5">Falta no dia: {just.data}</span>
                                </div>
                                <span className="bg-amber-500/10 text-amber-500 border border-amber-500/20 text-[9px] font-black uppercase px-2 py-0.5 rounded shrink-0">Pendente</span>
                              </div>
                              <div className="bg-neutral-900/60 p-2.5 rounded-lg border border-neutral-800 text-xs text-neutral-300 italic">
                                "{just.motivo}"
                              </div>
                            </div>
                            <div className="flex gap-2 justify-end mt-1">
                              <button
                                onClick={() => {
                                  setJustificativaActionModal({ just, tipo: 'aprovar' });
                                  setJustificativaObservacao('');
                                }}
                                className="bg-amber-500 hover:bg-amber-600 text-neutral-950 font-black text-[11px] py-1.5 px-3 rounded-lg transition cursor-pointer"
                              >
                                Aceitar & Abonar
                              </button>
                              <button
                                onClick={() => {
                                  setJustificativaActionModal({ just, tipo: 'rejeitar' });
                                  setJustificativaObservacao('');
                                }}
                                className="bg-red-600/20 hover:bg-red-600 text-neutral-300 hover:text-white border border-red-500/20 text-[11px] py-1.5 px-3 rounded-lg transition cursor-pointer"
                              >
                                Rejeitar
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* CHECK-INS CONFIRMADOS HOJE */}
                {todayCheckins.length > 0 && (
                  <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md">
                    <div className="flex items-center gap-2 mb-4 text-emerald-500 border-b border-neutral-900 pb-3">
                      <CheckCircle2 className="w-5 h-5" />
                      <h3 className="text-base font-bold text-white">Presenças Confirmadas Hoje</h3>
                    </div>

                    <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                      {todayCheckins.map((c, idx) => {
                        const student = alunos.find((a) => a.id === c.alunoId);
                        return (
                          <div
                            key={idx}
                            className="bg-[#1a1a1a] p-3 rounded-xl border border-neutral-800/60 flex items-center gap-3 text-left"
                          >
                            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                            <div>
                              <span className="font-semibold text-white text-sm block">{student?.nome}</span>
                              <span className="text-[10px] text-neutral-500 block mt-0.5">Confirmado para {c.data}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-6 flex flex-col justify-between h-full">
              {/* PALETA DE CORES DA ARENA (MINIMIZADA POR PADRÃO) */}
              {user.tipo === 'admin' && (() => {
                const activeThemeColor = THEME_COLORS.find((c) => c.key === themeKey);
                const activeColorHex = activeThemeColor?.hex || (themeKey && themeKey.startsWith('#') ? themeKey : '#f97316');
                const activeColorName = activeThemeColor?.name || (themeKey && themeKey.startsWith('#') ? `Hex ${themeKey}` : 'Laranja Elétrico');
                const isCurrentLight = isColorVeryLight(activeColorHex);

                return (
                  <div className="bg-[#141414] p-4 sm:p-5 rounded-2xl border border-neutral-800 shadow-md text-left transition-all duration-200">
                    {/* Cabeçalho Clicável para Minimizar/Maximizar */}
                    <button
                      type="button"
                      onClick={() => setIsPaletteExpanded((prev) => !prev)}
                      className="w-full flex items-center justify-between gap-3 text-left transition cursor-pointer select-none group focus:outline-none"
                      aria-expanded={isPaletteExpanded}
                    >
                      <div className="flex items-center gap-2.5 text-orange-500">
                        <Palette className="w-5 h-5 shrink-0" />
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm sm:text-base font-bold text-white uppercase tracking-wider">Paleta de Cores da Arena</h3>
                          <span className="text-[10px] uppercase font-extrabold tracking-wider px-2 py-0.5 rounded-md bg-neutral-900 border border-neutral-800 text-neutral-400 group-hover:text-neutral-200 transition">
                            {isPaletteExpanded ? 'Aberta' : 'Minimizada'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                        {/* Prévia da Cor Atual no Cabeçalho */}
                        <div className="flex items-center gap-1.5 bg-neutral-900/90 border border-neutral-800 px-2.5 py-1 rounded-lg">
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
                            style={{ backgroundColor: activeColorHex }}
                          />
                          <span className="text-xs font-semibold text-neutral-300 hidden sm:inline max-w-[120px] truncate">
                            {activeColorName}
                          </span>
                        </div>
                        <div className="p-1 rounded-lg text-neutral-400 group-hover:text-white bg-neutral-900 border border-neutral-800 transition">
                          {isPaletteExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </div>
                      </div>
                    </button>

                    {/* Conteúdo Expansível */}
                    {isPaletteExpanded && (
                      <div className="pt-4 border-t border-neutral-900 mt-4 space-y-4 animate-fade-in">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <p className="text-xs text-neutral-400">
                            Escolha uma das cores predefinidas ou abra o seletor estilo Paint para personalizar qualquer tonalidade:
                          </p>
                          {/* Botão para Abrir Seletor Estilo Paint */}
                          <button
                            type="button"
                            onClick={() => setShowPaintColorModal(true)}
                            className="flex items-center justify-center gap-2 bg-gradient-to-r from-neutral-800 to-neutral-850 hover:from-orange-950/40 hover:to-neutral-800 border border-neutral-700 hover:border-orange-500/60 text-white font-bold text-xs py-2 px-3.5 rounded-xl transition shadow-sm cursor-pointer shrink-0 active:scale-95"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-orange-400 animate-pulse" />
                            <span>Editar cores... (Estilo Paint)</span>
                          </button>
                        </div>

                        {/* Grade de Cores Predefinidas */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          {THEME_COLORS.map((color) => {
                            const isSelected = themeKey === color.key;
                            return (
                              <button
                                key={color.key}
                                type="button"
                                onClick={() => {
                                  onThemeChange(color.key);
                                }}
                                className={`flex items-center gap-2 p-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                  isSelected
                                    ? 'border-white text-white bg-white/5 shadow-sm'
                                    : 'border-neutral-800 text-neutral-400 hover:border-neutral-750 hover:text-white'
                                }`}
                              >
                                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: color.hex }} />
                                <span className="truncate">{color.name}</span>
                              </button>
                            );
                          })}

                          {/* Seletor Customizado Atual caso o themeKey seja um Hex personalizado */}
                          {themeKey && themeKey.startsWith('#') && (
                            <button
                              type="button"
                              onClick={() => setShowPaintColorModal(true)}
                              className="flex items-center gap-2 p-2.5 rounded-xl text-xs font-bold border border-white text-white bg-white/10 shadow-sm cursor-pointer col-span-2 sm:col-span-1"
                            >
                              <span
                                className="w-3 h-3 rounded-full shrink-0 border border-white/40"
                                style={{ backgroundColor: themeKey }}
                              />
                              <span className="truncate">Personalizada ({themeKey})</span>
                            </button>
                          )}
                        </div>

                        {/* Indicador Informativo da Logo em Uso (Regra Claro vs Escuro) */}
                        <div className="p-3 rounded-xl bg-neutral-900/80 border border-neutral-800 flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2.5">
                            <div
                              className="w-7 h-7 rounded-lg border border-white/20 flex items-center justify-center p-1 shrink-0 shadow-inner"
                              style={{ backgroundColor: activeColorHex }}
                            >
                              <img
                                src={isCurrentLight ? '/arenadocompetidor.webp' : '/logo-branca.webp'}
                                alt="Logo ativa"
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div className="text-left">
                              <span className="text-[11px] block font-semibold text-neutral-200">
                                {isCurrentLight ? (
                                  <span className="text-amber-400 font-bold">Cor muito clara detectada:</span>
                                ) : (
                                  <span className="text-neutral-300 font-bold">Contraste escuro/médio:</span>
                                )}{' '}
                                {isCurrentLight
                                  ? 'Utilizando a logo colorida (/arenadocompetidor.webp) para legibilidade.'
                                  : 'Utilizando a logo branca (/logo-branca.webp) com alto contraste.'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Modal Estilo Paint "Editar cores" */}
                    <ModalEditarCoresPaint
                      isOpen={showPaintColorModal}
                      currentColor={activeColorHex}
                      onClose={() => setShowPaintColorModal(false)}
                      onSelectColor={(newHex) => {
                        onThemeChange(newHex);
                      }}
                    />
                  </div>
                );
              })()}

              {/* CRONOGRAMA DE TREINOS SEMANAIS (CHECKLIST) */}
              <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md text-left flex-1 flex flex-col min-h-[320px]">
                <div className="flex items-center justify-between gap-2 mb-4 border-b border-neutral-900 pb-3 shrink-0">
                  <div className="flex items-center gap-2 text-orange-500">
                    <Calendar className="w-5.5 h-5.5 text-orange-500 shrink-0" />
                    <div>
                      <h3 className="text-base font-bold text-white uppercase tracking-wider">Cronograma de Treinos da Semana</h3>
                      <p className="text-xs text-neutral-400 mt-0.5 font-medium">Confira a agenda e a confirmação de treinos definidos pelos mestres</p>
                    </div>
                  </div>
                  <span className="text-[10px] text-neutral-400 font-semibold bg-neutral-900/80 px-2.5 py-1 rounded-full border border-neutral-800 shrink-0">
                    {cronogramaFiltrado.length} {cronogramaFiltrado.length === 1 ? 'aula' : 'aulas'}
                  </span>
                </div>

                {/* List training schedules filtered by logged user role */}
                <div className="flex-1 overflow-y-auto max-h-[550px] pr-1">
                  <div className={`grid grid-cols-1 ${!hasLeftColumnItems ? 'sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4' : 'sm:grid-cols-2'} gap-3`}>
                    {cronogramaFiltrado.length > 0 ? (
                      cronogramaFiltrado.map((item) => {
                        const resp = getTurmaOperationalResponsible(item, usuarios);

                        const hasInstrutor = resp ? resp.cargo === 'instrutor' : Boolean(
                          item.instrutorId ||
                          item.instrutorNome ||
                          (item as any).instrutor ||
                          (item as any).instrutorResponsavelNome
                        );

                        const instrutorDisplay = resp?.cargo === 'instrutor'
                          ? resp.nome.toUpperCase()
                          : (
                              item.instrutorNome ||
                              (item as any).instrutor ||
                              (item as any).instrutorResponsavelNome ||
                              (user.tipo === 'instrutor' ? user.nome : '')
                            )
                              .replace(/Y+URI/gi, 'YURI')
                              .replace(/\bURI\b/gi, 'YURI')
                              .toUpperCase();

                        const profDisplay = resp?.cargo === 'professor'
                          ? resp.nome.toUpperCase()
                          : (
                              item.professorNome ||
                              (item as any).professor ||
                              (item as any).professorResponsavelNome ||
                              (user.tipo === 'professor' ? user.nome : 'Não informado')
                            )
                              .replace(/Y+URI/gi, 'YURI')
                              .replace(/\bURI\b/gi, 'YURI')
                              .toUpperCase();

                        const turmaNome = (item.nomeTurma || (item as any).nome || 'Turma Geral').toUpperCase();
                        const cancelInfo = checkWeeklyClassCancellation(item, aulasCanceladas);
                        const isTotalmenteCancelada = cancelInfo.isFullyCancelled || item.status === 'cancelado';
                        const temCancelamento = cancelInfo.isCancelled;

                        return (
                          <div
                            key={item.id}
                            className={`p-4 rounded-xl border flex flex-col justify-between gap-3 text-xs animate-fade-in transition shadow-sm ${
                              isTotalmenteCancelada
                                ? 'bg-[#181414] border-red-900/40 hover:border-red-700/60'
                                : 'bg-[#1a1a1a] border-neutral-800/80 hover:border-neutral-700'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 border-b border-neutral-800/60 pb-2">
                              {/* 1. Nome da Aula / Turma */}
                              <div className={`font-extrabold text-xs sm:text-sm tracking-tight uppercase leading-snug break-words ${isTotalmenteCancelada ? 'line-through text-neutral-400' : 'text-white'}`}>
                                {turmaNome}
                              </div>

                              <span
                                className={`text-[9px] font-extrabold uppercase py-1 px-2.5 rounded-lg border tracking-wide select-none shrink-0 ${
                                  isTotalmenteCancelada
                                    ? 'bg-red-500/15 text-red-400 border-red-500/30'
                                    : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                }`}
                              >
                                {isTotalmenteCancelada ? 'Cancelada' : 'Confirmado'}
                              </span>
                            </div>

                            <div className="text-left space-y-1.5 pt-0.5">
                              {/* 2. Responsável Operacional: Se tem Instrutor, mostra APENAS Instrutor. Se não, mostra Professor */}
                              {hasInstrutor && instrutorDisplay ? (
                                <div className="text-xs text-sky-400 font-bold tracking-normal flex items-center gap-1.5 break-words">
                                  <span className="shrink-0 text-sm">🥋</span>
                                  <span className="break-words font-bold uppercase text-sky-400">Instrutor: {instrutorDisplay}</span>
                                </div>
                              ) : (
                                <div className="text-xs text-orange-500 font-bold tracking-normal flex items-center gap-1.5 break-words">
                                  <span className="shrink-0 text-sm">🥋</span>
                                  <span className="break-words font-bold uppercase text-orange-500">
                                    Professor: {profDisplay || 'Não informado'}
                                  </span>
                                </div>
                              )}

                              {/* 3. Dia da Semana */}
                              <div className="text-xs text-neutral-300 font-medium flex items-center gap-1.5 break-words">
                                <span className="shrink-0 text-sm">🗓️</span>
                                <span className="break-words">{formatDiasSemana(item.diaSemana)}</span>
                              </div>

                              {/* 4. Horário da Aula */}
                              <div className="text-xs text-neutral-400 font-medium flex items-center gap-1.5 break-words">
                                <span className="shrink-0 text-sm">⏰</span>
                                <span className="break-words">{item.horario}</span>
                              </div>

                              {/* Alerta de Cancelamento se houver */}
                              {temCancelamento && (
                                <div className="bg-red-500/10 border border-red-500/20 p-2.5 rounded-lg space-y-1 mt-1">
                                  <div className="text-[10px] font-bold text-red-400 uppercase tracking-wider flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-400" />
                                    <span>
                                      {cancelInfo.isFullyCancelled
                                        ? 'Aula cancelada nesta semana'
                                        : `Cancelada em: ${cancelInfo.cancelledDays.map((cd) => cd.dayName).join(', ')}`}
                                    </span>
                                  </div>
                                  {cancelInfo.cancelledDays.map((cd, idx) => (
                                    <p key={idx} className="text-[10px] text-neutral-300">
                                      <span className="font-semibold text-neutral-400">{cd.dayName}:</span> {cd.motivo}
                                    </p>
                                  ))}
                                  {cancelInfo.cancelledDays.length === 0 && cancelInfo.primaryMotivo && (
                                    <p className="text-[10px] text-neutral-300">
                                      {cancelInfo.primaryMotivo}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Botão Ver no Calendário */}
                            <div className="pt-2 border-t border-neutral-850 flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() => {
                                  if (onNavigateToTab) {
                                    onNavigateToTab('calendario');
                                  }
                                }}
                                className="text-[11px] font-bold text-orange-400 hover:text-orange-300 flex items-center gap-1.5 transition cursor-pointer"
                                title="Ver no calendário oficial"
                              >
                                <Calendar className="w-3.5 h-3.5" />
                                <span>Ver no Calendário</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-center py-8 opacity-50 text-xs col-span-full">
                        Nenhuma aula encontrada no cronograma para o seu perfil.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* PRESENÇA MENSAL GRIDS */}
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-md">
        <div className="flex items-center justify-between mb-4 border-b border-neutral-900 pb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2 text-orange-500">
            <Calendar className="w-5 h-5" />
            <h3 className="text-base font-bold text-white">Presença Mensal</h3>
          </div>
          <div className="flex gap-2 items-center flex-wrap">
            <select
              id="select-presenca-mensal-mes"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(parseInt(e.target.value, 10))}
              className="bg-[#1a1a1a] text-xs text-white border border-neutral-800 rounded-lg py-1 px-2.5 focus:border-orange-500 outline-none cursor-pointer font-medium"
            >
              {meses.map((m, i) => (
                <option key={i} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <select
              id="select-presenca-mensal-aluno"
              value={selectedStudent ? String(selectedStudent.id) : ''}
              onChange={(e) => {
                const chosenVal = e.target.value;
                const found =
                  operationalAlunos.find((a) => String(a.id) === chosenVal || Number(a.id) === Number(chosenVal)) ||
                  alunos.find((a) => String(a.id) === chosenVal || Number(a.id) === Number(chosenVal));
                if (found) {
                  setSelectedStudentId(found.id);
                }
              }}
              className="bg-[#1a1a1a] text-xs text-white border border-neutral-800 rounded-lg py-1 px-2.5 focus:border-orange-500 outline-none w-auto min-w-[140px] max-w-[200px] sm:max-w-xs cursor-pointer font-medium transition-colors"
            >
              {operationalAlunos.length > 0 ? (
                operationalAlunos.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.nome}
                  </option>
                ))
              ) : alunos.length > 0 ? (
                alunos.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.nome}
                  </option>
                ))
              ) : (
                <option value="">Nenhum aluno ativo</option>
              )}
            </select>
          </div>
        </div>

        <FrequencyCalendar
          key={`freq-cal-${selectedStudent?.id || 'none'}-${selectedMonth}`}
          student={selectedStudent}
          confirmedDates={selectedStudentConfirmedDates}
          justificativasFaltas={justificativasFaltas}
          selectedMonth={selectedMonth}
        />
      </div>



      {userToReject !== null && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2 text-red-500">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              Confirmar Recusa
            </h3>
            <p className="text-neutral-300 text-xs leading-relaxed mb-6">
              Deseja mesmo recusar o cadastro de <strong className="text-white">{userToReject.nome}</strong>? Esta ação removerá a solicitação de cadastro do sistema permanentemente.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setUserToReject(null)}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onDeletarUsuario(userToReject.id);
                  setUserToReject(null);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-red-600/15 transition cursor-pointer"
              >
                Confirmar Recusa
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {scheduleToDelete !== null && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2 text-red-500">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              Confirmar Exclusão
            </h3>
            <p className="text-neutral-300 text-xs leading-relaxed mb-6">
              Deseja excluir este treino da grade semanal? Esta ação removerá o horário e seus check-ins.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setScheduleToDelete(null)}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onDeleteTrainingSchedule(scheduleToDelete);
                  setScheduleToDelete(null);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-red-600/15 transition cursor-pointer"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {notifToDelete !== null && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2 text-red-500">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              Confirmar Exclusão de Notificação
            </h3>
            <p className="text-neutral-300 text-xs leading-relaxed mb-6">
              Deseja excluir esta notificação permanentemente para todos os usuários? Esta ação não pode ser desfeita.
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setNotifToDelete(null)}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  if (onRemoverNotificacao) {
                    onRemoverNotificacao(notifToDelete);
                  }
                  setNotifToDelete(null);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-red-600/15 transition cursor-pointer"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {pubToDelete !== null && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-sm w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2 text-red-500">
              <AlertTriangle className="w-5 h-5 text-red-500" />
              Excluir Imagem
            </h3>
            <p className="text-neutral-300 text-xs leading-relaxed mb-6">
              Tem certeza de que deseja excluir esta imagem?
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setPubToDelete(null)}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2 px-4 rounded-xl transition cursor-pointer border border-neutral-800"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onRemovePublicidade(pubToDelete.id);
                  setPubToDelete(null);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2 px-4 rounded-xl shadow-lg shadow-red-600/15 transition cursor-pointer"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL ELEGANTE: AÇÃO DE JUSTIFICATIVA DE FALTA (ABONAR OU REJEITAR) */}
      {justificativaActionModal !== null && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative text-left">
            <button
              onClick={() => {
                setJustificativaActionModal(null);
                setJustificativaObservacao('');
              }}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4 pb-3 border-b border-neutral-850">
              <div className={`p-2.5 rounded-2xl border ${
                justificativaActionModal.tipo === 'aprovar'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  : 'bg-red-950/80 border-red-500/30 text-red-400'
              }`}>
                {justificativaActionModal.tipo === 'aprovar' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <AlertTriangle className="w-6 h-6" />
                )}
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-tight">
                  {justificativaActionModal.tipo === 'aprovar' ? 'Aceitar & Abonar Falta' : 'Rejeitar Justificativa'}
                </h3>
                <p className="text-xs text-neutral-400">
                  {justificativaActionModal.tipo === 'aprovar'
                    ? 'A ausência será abonada na frequência do atleta'
                    : 'A justificativa será marcada como recusada'}
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-neutral-300 bg-neutral-900/60 p-4 rounded-2xl border border-neutral-800/80 mb-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-800">
                <div>
                  <span className="text-[10px] uppercase font-bold text-neutral-400 block">Atleta</span>
                  <span className="font-extrabold text-white text-sm">🥋 {justificativaActionModal.just.alunoNome}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-neutral-400 block">Data da Falta</span>
                  <span className="font-bold text-amber-400 text-xs">{justificativaActionModal.just.data}</span>
                </div>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-neutral-400 block mb-1">Motivo Informado pelo Atleta</span>
                <p className="italic text-neutral-300 bg-[#171717] p-2.5 rounded-xl border border-neutral-800">
                  "{justificativaActionModal.just.motivo}"
                </p>
              </div>
            </div>

            <div className="space-y-1.5 mb-5">
              <label className="text-[10px] font-black uppercase tracking-wider text-neutral-300 block">
                {justificativaActionModal.tipo === 'aprovar' ? 'Observação ou Mensagem da Academia (opcional)' : 'Motivo da Rejeição (opcional)'}
              </label>
              <textarea
                rows={2}
                value={justificativaObservacao}
                onChange={(e) => setJustificativaObservacao(e.target.value)}
                placeholder={justificativaActionModal.tipo === 'aprovar' ? 'Digite uma mensagem de abono ou observação...' : 'Digite o motivo da recusa...'}
                className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-amber-500 resize-none transition"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setJustificativaActionModal(null);
                  setJustificativaObservacao('');
                }}
                className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const resp = justificativaObservacao.trim() || undefined;
                  if (justificativaActionModal.tipo === 'aprovar') {
                    onAprovarJustificativa?.(justificativaActionModal.just.id, resp);
                  } else {
                    onRejeitarJustificativa?.(justificativaActionModal.just.id, resp);
                  }
                  setJustificativaActionModal(null);
                  setJustificativaObservacao('');
                }}
                className={`flex-1 py-2.5 font-black text-xs rounded-xl transition cursor-pointer shadow-lg flex items-center justify-center gap-1.5 ${
                  justificativaActionModal.tipo === 'aprovar'
                    ? 'bg-amber-500 hover:bg-amber-600 text-neutral-950 shadow-amber-500/20'
                    : 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/30'
                }`}
              >
                {justificativaActionModal.tipo === 'aprovar' ? 'Confirmar & Abonar' : 'Confirmar Rejeição'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
