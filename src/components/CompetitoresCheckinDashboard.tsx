import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { User, Student, CheckinRequest, ClassUnit, Professor, JustificativaFalta } from '../types';
import { isAlunoOperacional } from '../utils/operationalEligibility';
import { getSaoPauloDateInfo, DATA_CORTE_DADOS_REAIS } from '../utils/scheduleUtils';
import { getTotalTreinosAluno, getDatasTreinosValidasAluno } from '../utils/attendanceUtils';
import { formatProfessorDisplayName, cleanProfessorBaseName, getTurmaOperationalResponsible } from '../utils/professorUtils';
import { isProtectedMasterAdminUser, normalizeAuthText, isStudentAssignedToProfessor, isStrictAdmin } from '../utils/authorizationUtils';
import {
  canDeleteJustification,
  canApproveJustification,
  canRejectJustification,
  isJustificationPending,
  getJustificationStatusDisplay,
} from '../utils/justificativasPermissions';
import { FrequencyCalendar, MONTH_NAMES_PTBR } from './FrequencyCalendar';
import {
  Users,
  UserCheck,
  UserX,
  Clock,
  CheckCircle2,
  TrendingUp,
  Award,
  Search,
  Filter,
  Calendar,
  Sparkles,
  ChevronRight,
  BarChart3,
  ListFilter,
  Check,
  CheckCheck,
  GraduationCap,
  Trophy,
  AlertTriangle,
  FileText,
  XCircle,
  Eye,
  MessageSquare,
  Trash2,
  Plus,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';

interface CompetitoresCheckinDashboardProps {
  currentUser: User;
  alunos: Student[];
  usuarios?: User[];
  checkinsPendentes: CheckinRequest[];
  checkinsConfirmados: CheckinRequest[];
  turmas?: ClassUnit[];
  professores?: Professor[];
  onAprovarCheckin: (alunoId: number, data: string) => void;
  onRejeitarCheckinSingle?: (alunoId: number, data: string) => void;
  onAprovarTodosCheckins: () => void;
  isAdmin: boolean;
  justificativasFaltas?: JustificativaFalta[];
  onAprovarJustificativa?: (id: string, resposta?: string, analisadoPor?: string) => Promise<boolean> | boolean | void;
  onRejeitarJustificativa?: (id: string, resposta?: string, analisadoPor?: string) => Promise<boolean> | boolean | void;
  onExcluirJustificativa?: (id: string) => Promise<boolean> | boolean | void;
  onAdicionarPresencaManual?: (alunoId: number, dataStr: string, turmaNome?: string, turmaId?: string, horario?: string) => void;
  onReverterFalta?: (id: string, motivoReversao?: string) => Promise<boolean> | boolean | void;
}

export default function CompetitoresCheckinDashboard({
  currentUser,
  alunos,
  usuarios = [],
  checkinsPendentes,
  checkinsConfirmados,
  turmas = [],
  professores = [],
  onAprovarCheckin,
  onRejeitarCheckinSingle,
  onAprovarTodosCheckins,
  isAdmin,
  justificativasFaltas = [],
  onAprovarJustificativa,
  onRejeitarJustificativa,
  onExcluirJustificativa,
  onAdicionarPresencaManual,
  onReverterFalta,
}: CompetitoresCheckinDashboardProps) {
  // Current Dates
  const hojeStr = getSaoPauloDateInfo().dateStr;
  const anoMesStr = hojeStr.substring(0, 7);
  const anoStr = hojeStr.substring(0, 4);

  // Manual Attendance Modal State (Admin)
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualAlunoId, setManualAlunoId] = useState<string>('');
  const [manualData, setManualData] = useState<string>(hojeStr);
  const [manualHorario, setManualHorario] = useState<string>('19:00');
  const [manualTurmaId, setManualTurmaId] = useState<string>('');
  const [manualTurmaNome, setManualTurmaNome] = useState<string>('');
  const [manualBuscaAluno, setManualBuscaAluno] = useState<string>('');
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterProfessor, setFilterProfessor] = useState<string>('todos');
  const [filterFaixa, setFilterFaixa] = useState<string>('todas');
  const [filterStatus, setFilterStatus] = useState<'todos' | 'presente_hoje' | 'ausente_hoje' | 'pendente'>('todos');
  const [filterData, setFilterData] = useState<string>('');
  const [selectedTabSection, setSelectedTabSection] = useState<'visao_geral' | 'aprovaCoes' | 'ranking' | 'historico' | 'justificativas'>('visao_geral');

  // Justificativas Filters State
  const [justSearchName, setJustSearchName] = useState('');
  const [justFilterStatus, setJustFilterStatus] = useState<'todas' | 'pendente' | 'aprovada' | 'rejeitada'>('todas');
  const [justFilterTurma, setJustFilterTurma] = useState('todas');
  const [justFilterProfessor, setJustFilterProfessor] = useState(() => {
    if (!isAdmin && currentUser) {
      return cleanProfessorBaseName(currentUser.nome);
    }
    return 'todos';
  });
  const [justDataInicio, setJustDataInicio] = useState('');
  const [justDataFim, setJustDataFim] = useState('');

  // Justificativa Details Modal State
  const [selectedJustification, setSelectedJustification] = useState<JustificativaFalta | null>(null);
  const [replyObservation, setReplyObservation] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const [feedbackModal, setFeedbackModal] = useState<{ tipo: 'sucesso' | 'erro'; mensagem: string } | null>(null);
  const [analisandoJustificativa, setAnalisandoJustificativa] = useState(false);

  // Reversão de Falta como Presença (Exclusivo Administrador)
  const isUserAdmin = Boolean(isAdmin || isStrictAdmin(currentUser) || currentUser?.tipo === 'admin');
  const [confirmRevertJustification, setConfirmRevertJustification] = useState<JustificativaFalta | null>(null);
  const [revertReason, setRevertReason] = useState<string>('');
  const [revertendoFalta, setRevertendoFalta] = useState<boolean>(false);

  // Student Frequency Calendar Modal
  const [studentCalendarModal, setStudentCalendarModal] = useState<Student | null>(null);
  const [calendarSelectedMonth, setCalendarSelectedMonth] = useState<number>(new Date().getMonth());

  const availableTeachers = useMemo(() => {
    const list: User[] = [];
    const seen = new Set<string>();

    if (usuarios && usuarios.length > 0) {
      usuarios.forEach((u) => {
        if (u.aprovado === false) return;
        const uidStr = String(u.id).trim().toLowerCase();
        const uCleanName = cleanProfessorBaseName(u.nome).toLowerCase();
        const isDirect = u.tipo === 'professor' || u.tipo === 'instrutor';
        const isMaster = isProtectedMasterAdminUser(u) || Number(u.id) === 349 || normalizeAuthText(u.nome).includes('yuri cruz');

        const hasTurma = turmas.some((t) => {
          const resp = getTurmaOperationalResponsible(t, usuarios);
          if (!resp) return false;
          if (resp.user && String(resp.user.id).trim().toLowerCase() === uidStr) return true;
          return cleanProfessorBaseName(resp.nome).toLowerCase() === uCleanName;
        });

        if (isDirect || isMaster || hasTurma) {
          if (!seen.has(uidStr)) {
            seen.add(uidStr);
            list.push(u);
          }
        }
      });
    }

    if (list.length === 0 && professores && professores.length > 0) {
      professores.forEach((p) => {
        const pidStr = String(p.id).trim().toLowerCase();
        if (!seen.has(pidStr)) {
          seen.add(pidStr);
          list.push({
            id: Number(p.id) || p.id,
            nome: p.nome,
            email: p.email,
            tipo: p.tipo || 'professor',
            aprovado: p.aprovado !== false,
            tratamento: p.tratamento,
            tituloExibicao: p.tituloExibicao,
          } as User);
        }
      });
    }

    return list.sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  }, [usuarios, professores, turmas]);

  const operationalAlunos = useMemo(() => {
    return alunos.filter((aluno) => isAlunoOperacional(aluno, usuarios));
  }, [alunos, usuarios]);

  const filteredAlunos = operationalAlunos.filter((aluno) => {
    if (!aluno) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      const matchNome = Boolean(aluno.nome && aluno.nome.toLowerCase().includes(q));
      const matchCpf = Boolean(aluno.cpf && aluno.cpf.includes(q));
      if (!matchNome && !matchCpf) return false;
    }

    if (isAdmin && filterProfessor !== 'todos') {
      if (filterProfessor === 'sem_professor') {
        if (aluno.professorResponsavelId) return false;
      } else {
        const selectedProf = availableTeachers.find((p) => String(p.id) === String(filterProfessor));
        const profBaseName = selectedProf ? cleanProfessorBaseName(selectedProf.nome).toLowerCase() : '';
        const alunoProfName = cleanProfessorBaseName(aluno.professorResponsavelNome || '').toLowerCase();

        const matchId = String(aluno.professorResponsavelId) === String(filterProfessor);
        const matchName = profBaseName && alunoProfName && (alunoProfName.includes(profBaseName) || profBaseName.includes(alunoProfName));
        if (!matchId && !matchName) return false;
      }
    }

    // Filter Faixa
    if (filterFaixa !== 'todas') {
      if (aluno.faixa?.toLowerCase() !== filterFaixa.toLowerCase()) return false;
    }

    // Filter Status
    if (filterStatus === 'presente_hoje') {
      const temPresencaHoje = getDatasTreinosValidasAluno(aluno, justificativasFaltas, DATA_CORTE_DADOS_REAIS).includes(hojeStr);
      if (!temPresencaHoje) return false;
    } else if (filterStatus === 'ausente_hoje') {
      const temPresencaHoje = getDatasTreinosValidasAluno(aluno, justificativasFaltas, DATA_CORTE_DADOS_REAIS).includes(hojeStr);
      if (temPresencaHoje) return false;
    } else if (filterStatus === 'pendente') {
      const temPendente = checkinsPendentes.some((p) => Number(p.alunoId) === Number(aluno.id));
      if (!temPendente) return false;
    }

    // Filter Specific Date checkin
    if (filterData.trim()) {
      const temNaData = getDatasTreinosValidasAluno(aluno, justificativasFaltas, DATA_CORTE_DADOS_REAIS).includes(filterData.trim());
      if (!temNaData) return false;
    }

    return true;
  });

  // Calculate Metrics Strictly with Operational Students
  const totalAlunos = operationalAlunos.length;
  const alunosPresentesHoje = operationalAlunos.filter((a) => {
    return getDatasTreinosValidasAluno(a, justificativasFaltas, DATA_CORTE_DADOS_REAIS).includes(hojeStr);
  });
  const totalPresentesHoje = alunosPresentesHoje.length;
  const totalAusentesHoje = Math.max(0, totalAlunos - totalPresentesHoje);

  // Relevant pending checkins for visible operational students
  const pendingCheckinsForVisibleStudents = checkinsPendentes.filter((req) =>
    operationalAlunos.some((a) => Number(a.id) === Number(req.alunoId))
  );

  // Calculate total confirmados accumulated (filtrando dados anteriores a 31/08 e neutralizados, incluindo faltas justificadas aprovadas)
  const totalCheckinsConfirmadosAcumulado = operationalAlunos.reduce((acc, a) => {
    return acc + getTotalTreinosAluno(a, justificativasFaltas, DATA_CORTE_DADOS_REAIS);
  }, 0);

  // Frequency average
  const mediaPresencasPorAluno = totalAlunos > 0 ? (totalCheckinsConfirmadosAcumulado / totalAlunos).toFixed(1) : '0';

  // Ranking of top students (ONLY OPERATIONAL, com corte de dados e neutralidade, incluindo presenças justificadas)
  const rankingAlunos = [...operationalAlunos]
    .sort((a, b) => {
      const aCount = getTotalTreinosAluno(a, justificativasFaltas, DATA_CORTE_DADOS_REAIS);
      const bCount = getTotalTreinosAluno(b, justificativasFaltas, DATA_CORTE_DADOS_REAIS);
      return bCount - aCount;
    })
    .slice(0, 10);

  // Unique list of belts for filter dropdown
  const faixasDisponiveis = Array.from(new Set(operationalAlunos.map((a) => a.faixa).filter(Boolean)));

  const selectedStudentForManual = useMemo(() => {
    if (!manualAlunoId) return null;
    return alunos.find((a) => String(a.id) === String(manualAlunoId));
  }, [manualAlunoId, alunos]);

  const alunosDisponiveisParaManual = useMemo(() => {
    return (alunos || [])
      .filter((a) => {
        if (!a) return false;
        if (!manualBuscaAluno.trim()) return true;
        const q = manualBuscaAluno.toLowerCase();
        return (
          (a.nome ? a.nome.toLowerCase().includes(q) : false) ||
          (a.cpf ? a.cpf.replace(/\D/g, '').includes(q.replace(/\D/g, '')) : false)
        );
      })
      .sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
  }, [alunos, manualBuscaAluno]);

  const handleConfirmManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualAlunoId) {
      alert('Por favor, selecione um aluno.');
      return;
    }
    if (!manualData) {
      alert('Por favor, informe a data da presença.');
      return;
    }
    if (!onAdicionarPresencaManual) {
      alert('Ação de presença manual não disponível.');
      return;
    }

    setIsSubmittingManual(true);
    try {
      const student = alunos.find((a) => String(a.id) === String(manualAlunoId));
      onAdicionarPresencaManual(
        Number(manualAlunoId),
        manualData,
        manualTurmaNome || student?.turma || '',
        manualTurmaId || student?.turmaId || '',
        manualHorario || '19:00'
      );
      setShowManualModal(false);
      setManualAlunoId('');
      setManualTurmaNome('');
      setManualTurmaId('');
      setManualBuscaAluno('');
      alert(`Presença manual de ${student?.nome || 'Aluno'} adicionada com sucesso para a data ${manualData}!`);
    } catch (err) {
      console.error('Erro ao adicionar presença manual:', err);
      alert('Erro ao registrar presença manual.');
    } finally {
      setIsSubmittingManual(false);
    }
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* TOP TITLE BAR */}
      <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-gradient-to-br from-orange-500/20 to-red-600/20 border border-orange-500/30 rounded-2xl text-orange-500">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
              Dashboard de Presença dos Competidores (Alunos)
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              {isAdmin
                ? 'Gestão centralizada e estatísticas completas de frequência de todas as turmas'
                : `Painel de frequência dos alunos das suas turmas (${currentUser.nome})`}
            </p>
          </div>
        </div>

        {/* SECTION NAVIGATION BUTTONS */}
        <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap gap-2 bg-[#1a1a1a] p-1.5 rounded-xl border border-neutral-850 text-xs w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSelectedTabSection('visao_geral')}
            className={`py-2 px-3 rounded-lg font-bold transition cursor-pointer flex items-center justify-center gap-1.5 text-center ${
              selectedTabSection === 'visao_geral'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Visão Geral</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedTabSection('aprovaCoes')}
            className={`py-2 px-3 rounded-lg font-bold transition cursor-pointer flex items-center justify-center gap-1.5 text-center ${
              selectedTabSection === 'aprovaCoes'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Aprovações</span>
            {pendingCheckinsForVisibleStudents.length > 0 && (
              <span className="px-1.5 py-0.2 bg-amber-400 text-black text-[10px] font-black rounded-full shrink-0">
                {pendingCheckinsForVisibleStudents.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSelectedTabSection('ranking')}
            className={`py-2 px-3 rounded-lg font-bold transition cursor-pointer flex items-center justify-center gap-1.5 text-center ${
              selectedTabSection === 'ranking'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Ranking</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedTabSection('historico')}
            className={`py-2 px-3 rounded-lg font-bold transition cursor-pointer flex items-center justify-center gap-1.5 text-center ${
              selectedTabSection === 'historico'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <ListFilter className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Lista & Histórico</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedTabSection('justificativas')}
            className={`py-2 px-3 rounded-lg font-bold transition cursor-pointer flex items-center justify-center gap-1.5 text-center col-span-2 sm:col-span-1 ${
              selectedTabSection === 'justificativas'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Justificativas de Ausência</span>
            {justificativasFaltas.filter((j) => j.status === 'pendente' && (!DATA_CORTE_DADOS_REAIS || j.data >= DATA_CORTE_DADOS_REAIS)).length > 0 && (
              <span className="px-1.5 py-0.2 bg-amber-400 text-black text-[10px] font-black rounded-full animate-pulse shrink-0">
                {justificativasFaltas.filter((j) => j.status === 'pendente' && (!DATA_CORTE_DADOS_REAIS || j.data >= DATA_CORTE_DADOS_REAIS)).length}
              </span>
            )}
          </button>
        </div>

        {/* ACTION BUTTON: Adicionar Presença Manual (Admin) */}
        {isAdmin && onAdicionarPresencaManual && (
          <button
            type="button"
            onClick={() => {
              setManualAlunoId('');
              setManualData(hojeStr);
              setManualHorario('19:00');
              setManualTurmaId('');
              setManualTurmaNome('');
              setManualBuscaAluno('');
              setShowManualModal(true);
            }}
            className="py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shadow-lg active:scale-95 bg-gradient-to-r from-orange-500 to-amber-600 hover:brightness-110 text-white shadow-orange-500/20 w-full md:w-auto shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Adicionar Presença Manual</span>
          </button>
        )}
      </div>

      {/* METRICS CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* Total Alunos */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-blue-400 mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider">Total de Alunos</span>
            <Users className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-white">{totalAlunos}</div>
          <p className="text-[9px] text-neutral-400 mt-1 font-semibold">Alunos cadastrados</p>
        </div>

        {/* Presentes Hoje */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-emerald-500/30 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-emerald-400 mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider">Presentes Hoje</span>
            <UserCheck className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-white">{totalPresentesHoje}</div>
          <p className="text-[9px] text-emerald-400/80 mt-1 font-semibold">Data: {hojeStr}</p>
        </div>

        {/* Ausentes Hoje */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-red-500/30 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-red-400 mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider">Ausentes Hoje</span>
            <UserX className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-white">{totalAusentesHoje}</div>
          <p className="text-[9px] text-red-400/80 mt-1 font-semibold">Sem check-in hoje</p>
        </div>

        {/* Pendentes */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-amber-500/30 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-amber-400 mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider">Pendentes</span>
            <Clock className="w-4 h-4 animate-pulse" />
          </div>
          <div className="text-2xl font-black text-white">{pendingCheckinsForVisibleStudents.length}</div>
          <p className="text-[9px] text-amber-400/80 mt-1 font-semibold">Aguardando treino</p>
        </div>

        {/* Total Confirmações Acumuladas */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-orange-400 mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider">Total Treinos</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-white">{totalCheckinsConfirmadosAcumulado}</div>
          <p className="text-[9px] text-neutral-400 mt-1 font-semibold">Presenças validadas</p>
        </div>

        {/* Frequência Média */}
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-purple-400 mb-2">
            <span className="text-[10px] font-black uppercase tracking-wider">Média / Aluno</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="text-2xl font-black text-white">{mediaPresencasPorAluno}</div>
          <p className="text-[9px] text-neutral-400 mt-1 font-semibold">Treinos por praticante</p>
        </div>
      </div>

      {/* FILTER & SEARCH CONTROL BAR (Exibido apenas quando não estiver na aba de Justificativas de Ausência) */}
      {selectedTabSection !== 'justificativas' && (
        <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 shadow-md space-y-3">
          <div className="text-xs font-bold text-neutral-300 flex items-center gap-2 border-b border-neutral-850 pb-2">
            <Filter className="w-4 h-4 text-orange-500" />
            <span>Filtros e Pesquisa de Presenças de Alunos</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Search by Name */}
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Buscar aluno por nome..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl pl-9 pr-3 py-2 text-xs focus:border-orange-500 outline-none transition"
              />
            </div>

            {isAdmin ? (
              <select
                value={filterProfessor}
                onChange={(e) => setFilterProfessor(e.target.value)}
                className="bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3 py-2 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
              >
                <option value="todos">Todos os Professores</option>
                {availableTeachers.map((prof) => (
                  <option key={prof.id} value={prof.id}>
                    {formatProfessorDisplayName(prof)}
                  </option>
                ))}
                <option value="sem_professor">Sem Professor Vinculado</option>
              </select>
            ) : (
              <div className="bg-[#1a1a1a] text-neutral-300 border border-neutral-800 rounded-xl px-3 py-2 text-xs flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-orange-500 shrink-0" />
                <span className="truncate">Suas Turmas / Alunos</span>
              </div>
            )}

            {/* Filter Faixa */}
            <select
              value={filterFaixa}
              onChange={(e) => setFilterFaixa(e.target.value)}
              className="bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3 py-2 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
            >
              <option value="todas">Todas as Faixas</option>
              {faixasDisponiveis.map((faixa) => (
                <option key={faixa} value={faixa}>
                  Faixa {faixa}
                </option>
              ))}
            </select>

            {/* Filter Status */}
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3 py-2 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
            >
              <option value="todos">Todos os Status</option>
              <option value="presente_hoje">Presentes Hoje ({hojeStr})</option>
              <option value="ausente_hoje">Ausentes Hoje</option>
              <option value="pendente">Com Solicitação Pendente</option>
            </select>

            {/* Filter Data */}
            <input
              type="date"
              value={filterData}
              onChange={(e) => setFilterData(e.target.value)}
              className="bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3 py-2 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
              title="Filtrar presenças em data específica"
            />
          </div>
        </div>
      )}

      {/* DYNAMIC SECTION CONTENTS */}

      {/* SECTION 1: VISÃO GERAL */}
      {selectedTabSection === 'visao_geral' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* LEFT: PENDING APPROVALS SUMMARY & QUICK ACTIONS */}
          <div className="lg:col-span-2 bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-500 animate-pulse" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Fila de Aprovação de Treinos ({pendingCheckinsForVisibleStudents.length})
                </h3>
              </div>
              {pendingCheckinsForVisibleStudents.length > 0 && (
                <button
                  type="button"
                  onClick={onAprovarTodosCheckins}
                  className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white font-extrabold text-xs py-1.5 px-3.5 rounded-xl transition shadow cursor-pointer flex items-center gap-1.5 active:scale-95"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Aprovar Todos</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {pendingCheckinsForVisibleStudents.length > 0 ? (
                pendingCheckinsForVisibleStudents.map((req, idx) => {
                  const student = alunos.find((a) => Number(a.id) === Number(req.alunoId));
                  return (
                    <div
                      key={idx}
                      className="bg-[#1a1a1a] p-3.5 rounded-xl border border-neutral-800 flex items-center justify-between gap-3 text-left hover:border-neutral-750 transition"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm">🥋 {student?.nome || `Aluno #${req.alunoId}`}</span>
                          {student?.faixa && (
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 border border-neutral-700">
                              {student.faixa}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-neutral-400 block font-mono">
                          📅 Data solicitada: <strong className="text-neutral-200">{req.data}</strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {onRejeitarCheckinSingle && (
                          <button
                            type="button"
                            onClick={() => onRejeitarCheckinSingle(req.alunoId, req.data)}
                            className="bg-red-950/80 hover:bg-red-900 border border-red-800 text-red-200 font-bold text-xs py-1.5 px-3 rounded-xl transition cursor-pointer flex items-center gap-1 shadow active:scale-95"
                            title="Rejeitar solicitação"
                          >
                            <span>Recusar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onAprovarCheckin(req.alunoId, req.data)}
                          className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs py-1.5 px-3.5 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow active:scale-95"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Aprovar Treino</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-10 opacity-50 text-xs text-neutral-400 bg-[#1a1a1a] rounded-xl border border-neutral-850">
                  Nenhuma solicitação de treino aguardando aprovação na fila.
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: MINI RANKING FREQUÊNCIA */}
          <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-4">
            <div className="flex items-center gap-2 border-b border-neutral-850 pb-3 text-amber-500">
              <Trophy className="w-5 h-5" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">Top 5 Alunos Mais Frequentes</h3>
            </div>

            <div className="space-y-2.5">
              {rankingAlunos.slice(0, 5).map((aluno, idx) => (
                <div
                  key={aluno.id}
                  className="bg-[#1a1a1a] p-3 rounded-xl border border-neutral-850 flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-xs shrink-0 ${
                        idx === 0
                          ? 'bg-yellow-500 text-black'
                          : idx === 1
                          ? 'bg-slate-300 text-black'
                          : idx === 2
                          ? 'bg-amber-700 text-white'
                          : 'bg-neutral-800 text-neutral-400'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div>
                      <strong className="text-white block font-bold leading-tight">{aluno.nome}</strong>
                      <span className="text-[10px] text-neutral-400">{aluno.faixa || 'Iniciante'}</span>
                    </div>
                  </div>

                  <div className="text-right font-mono">
                    <button
                      type="button"
                      onClick={() => setStudentCalendarModal(aluno)}
                      title="Ver Grade de Frequência do Aluno"
                      className="bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/20 px-2 py-0.5 rounded-lg transition cursor-pointer active:scale-95 text-right block"
                    >
                      <strong className="font-extrabold text-sm block">
                        {getTotalTreinosAluno(aluno, justificativasFaltas, DATA_CORTE_DADOS_REAIS)} ↗
                      </strong>
                      <span className="text-[9px] text-neutral-500 block">treinos</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: FILA DE APROVAÇÕES EXCLUSIVA */}
      {selectedTabSection === 'aprovaCoes' && (
        <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-4">
          <div className="flex justify-between items-center border-b border-neutral-850 pb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2 text-amber-500">
              <Clock className="w-5 h-5 animate-pulse" />
              <h3 className="text-base font-bold text-white uppercase tracking-wider">
                Gerenciamento de Solicitações Pendentes de Alunos
              </h3>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {isAdmin && onAdicionarPresencaManual && (
                <button
                  type="button"
                  onClick={() => {
                    setManualAlunoId('');
                    setManualData(hojeStr);
                    setManualHorario('19:00');
                    setManualTurmaId('');
                    setManualTurmaNome('');
                    setManualBuscaAluno('');
                    setShowManualModal(true);
                  }}
                  className="bg-neutral-800 hover:bg-neutral-700 text-amber-400 border border-amber-500/30 font-bold text-xs py-2 px-3 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-sm active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Presença Manual</span>
                </button>
              )}
              {pendingCheckinsForVisibleStudents.length > 0 && (
                <button
                  type="button"
                  onClick={onAprovarTodosCheckins}
                  className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs py-2 px-4 rounded-xl transition cursor-pointer flex items-center gap-2 shadow active:scale-95"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Aprovar Todos os Pendentes ({pendingCheckinsForVisibleStudents.length})</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {pendingCheckinsForVisibleStudents.length > 0 ? (
              pendingCheckinsForVisibleStudents.map((req, idx) => {
                const student = alunos.find((a) => Number(a.id) === Number(req.alunoId));
                return (
                  <div
                    key={idx}
                    className="bg-[#1a1a1a] p-4 rounded-xl border border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left"
                  >
                    <div>
                      <span className="font-bold text-white text-sm block">🥋 {student?.nome || `Aluno ID #${req.alunoId}`}</span>
                      <span className="text-xs text-neutral-400 block mt-0.5 font-mono">
                        Disparou solicitação de presença para: <strong className="text-white">{req.data}</strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {onRejeitarCheckinSingle && (
                        <button
                          type="button"
                          onClick={() => onRejeitarCheckinSingle(req.alunoId, req.data)}
                          className="bg-red-950/80 hover:bg-red-900 border border-red-800 text-red-200 font-bold text-xs py-2 px-3.5 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow active:scale-95"
                          title="Rejeitar solicitação"
                        >
                          <span>Recusar</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onAprovarCheckin(req.alunoId, req.data)}
                        className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs py-2 px-4 rounded-xl transition cursor-pointer flex items-center gap-2 shadow active:scale-95"
                      >
                        <Check className="w-4 h-4" />
                        <span>Aprovar Treino</span>
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-12 bg-[#1a1a1a] rounded-xl border border-neutral-850 opacity-60">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-white">Todas as solicitações de alunos já foram homologadas!</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: RANKING DE FREQUÊNCIA COMPLETO */}
      {selectedTabSection === 'ranking' && (
        <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-4">
          <div className="border-b border-neutral-850 pb-3">
            <h3 className="text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Trophy className="w-5 h-5 text-yellow-500" />
              Ranking Geral de Frequência e Treinos Concluídos
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Classificação por quantidade de check-ins homologados
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rankingAlunos.map((aluno, idx) => (
              <div
                key={aluno.id}
                className="bg-[#1a1a1a] p-4 rounded-xl border border-neutral-800 flex items-center justify-between text-left hover:border-neutral-750 transition"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
                      idx === 0
                        ? 'bg-yellow-500 text-black shadow-lg shadow-yellow-500/20'
                        : idx === 1
                        ? 'bg-slate-300 text-black'
                        : idx === 2
                        ? 'bg-amber-700 text-white'
                        : 'bg-neutral-800 text-neutral-300'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <div>
                    <strong className="text-white font-bold text-sm block">{aluno.nome}</strong>
                    <div className="flex items-center gap-2 text-xs text-neutral-400 mt-0.5">
                      <span>Faixa: <strong className="text-neutral-200">{aluno.faixa || 'Iniciante'}</strong></span>
                      {aluno.professorResponsavelNome && (
                        <span>• Prof: {aluno.professorResponsavelNome}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono shrink-0">
                  <span className="text-lg font-black text-orange-400">
                    {getTotalTreinosAluno(aluno, justificativasFaltas, DATA_CORTE_DADOS_REAIS)}
                  </span>
                  <span className="text-[10px] text-neutral-400 block uppercase font-sans font-bold">Aulas</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 4: HISTÓRICO & LISTAGEM COMPLETA DE ALUNOS */}
      {selectedTabSection === 'historico' && (
        <div className="bg-[#141414] p-5 sm:p-6 rounded-2xl border border-neutral-800 shadow-md space-y-4">
          <div className="border-b border-neutral-850 pb-3 flex justify-between items-center">
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <ListFilter className="w-5 h-5 text-orange-500" />
                Histórico Geral de Presença por Aluno ({filteredAlunos.length})
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Consulte a frequência detalhada e as últimas datas registradas de cada praticante
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {filteredAlunos.length > 0 ? (
              filteredAlunos.map((aluno) => {
                const totalTreinos = getTotalTreinosAluno(aluno, justificativasFaltas, DATA_CORTE_DADOS_REAIS);
                const datasValidas = getDatasTreinosValidasAluno(aluno, justificativasFaltas, DATA_CORTE_DADOS_REAIS);
                const presenteHoje = datasValidas.includes(hojeStr);
                const temPendente = checkinsPendentes.some((p) => Number(p.alunoId) === Number(aluno.id));
                const ultimasDatas = datasValidas
                  .slice(-3)
                  .reverse();

                return (
                  <div
                    key={aluno.id}
                    className="bg-[#1a1a1a] p-4 rounded-xl border border-neutral-800 hover:border-neutral-750 transition flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-left"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-white text-sm font-bold">{aluno.nome}</strong>
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 border border-neutral-700">
                          Faixa {aluno.faixa || 'Iniciante'}
                        </span>
                        {presenteHoje ? (
                          <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                            <UserCheck className="w-3 h-3" />
                            <span>Presente Hoje</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-neutral-900 text-neutral-500 border border-neutral-800">
                            Ausente Hoje
                          </span>
                        )}

                        {temPendente && (
                          <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center gap-1">
                            <Clock className="w-3 h-3 animate-pulse" />
                            <span>Aguardando Treino</span>
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-neutral-400 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
                        <span>Total treinos: <strong className="text-orange-400">{totalTreinos}</strong></span>
                        {aluno.professorResponsavelNome && (
                          <span>Professor: <strong className="text-neutral-300">{aluno.professorResponsavelNome}</strong></span>
                        )}
                        {ultimasDatas.length > 0 && (
                          <span className="text-neutral-500">
                            Últimos: {ultimasDatas.join(', ')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right font-mono space-y-1">
                      <span className="text-xs text-neutral-400 block font-sans">Aproveitamento</span>
                      <button
                        type="button"
                        onClick={() => setStudentCalendarModal(aluno)}
                        title="Ver Grade de Frequência Completa"
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/20 rounded-lg text-xs font-bold transition cursor-pointer active:scale-95"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{totalTreinos > 0 ? `${totalTreinos} presenças` : 'Ver Grade'} ↗</span>
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-12 bg-[#1a1a1a] rounded-xl border border-neutral-850 opacity-60">
                <Users className="w-8 h-8 text-neutral-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-neutral-300">Nenhum aluno encontrado com os filtros selecionados.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION: JUSTIFICATIVAS DE AUSÊNCIA */}
      {selectedTabSection === 'justificativas' && (
        <div className="space-y-6 animate-fade-in text-left">
          {/* SEARCH & FILTER BAR FOR JUSTIFICATIONS */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Filter className="w-4 h-4 text-orange-500" />
                <span>Filtros de Justificativa</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setJustSearchName('');
                  setJustFilterStatus('todas');
                  setJustFilterTurma('todas');
                  setJustFilterProfessor('todos');
                  setJustDataInicio('');
                  setJustDataFim('');
                }}
                className="text-xs text-neutral-400 hover:text-white transition underline"
              >
                Limpar Filtros
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
              {/* Search Name */}
              <div>
                <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                  Buscar Aluno
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-neutral-500" />
                  <input
                    type="text"
                    value={justSearchName}
                    onChange={(e) => setJustSearchName(e.target.value)}
                    placeholder="Nome do aluno..."
                    className="w-full bg-[#1a1a1a] border border-neutral-800 focus:border-orange-500 rounded-xl pl-9 pr-3 py-2 text-white placeholder-neutral-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                  Status
                </label>
                <select
                  value={justFilterStatus}
                  onChange={(e) => setJustFilterStatus(e.target.value as any)}
                  className="w-full bg-[#1a1a1a] border border-neutral-800 focus:border-orange-500 rounded-xl px-3 py-2 text-white focus:outline-none"
                >
                  <option value="todas">Todos os Status</option>
                  <option value="pendente">⏳ Aguardando Análise</option>
                  <option value="aprovada">✅ Presença Justificada</option>
                  <option value="rejeitada">❌ Falta Mantida</option>
                </select>
              </div>

              {/* Turma */}
              <div>
                <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                  Turma
                </label>
                <select
                  value={justFilterTurma}
                  onChange={(e) => setJustFilterTurma(e.target.value)}
                  className="w-full bg-[#1a1a1a] border border-neutral-800 focus:border-orange-500 rounded-xl px-3 py-2 text-white focus:outline-none"
                >
                  <option value="todas">Todas as Turmas</option>
                  {turmas.map((t) => (
                    <option key={t.id} value={t.nome}>
                      {t.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                  Professor
                </label>
                <select
                  value={justFilterProfessor}
                  onChange={(e) => setJustFilterProfessor(e.target.value)}
                  className="w-full bg-[#1a1a1a] border border-neutral-800 focus:border-orange-500 rounded-xl px-3 py-2 text-white focus:outline-none cursor-pointer"
                >
                  <option value="todos">Todos os Professores</option>
                  {availableTeachers.map((p) => (
                    <option key={p.id} value={cleanProfessorBaseName(p.nome)}>
                      {formatProfessorDisplayName(p)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Data Início */}
              <div>
                <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                  Data Início
                </label>
                <input
                  type="date"
                  value={justDataInicio}
                  onChange={(e) => setJustDataInicio(e.target.value)}
                  className="w-full bg-[#1a1a1a] border border-neutral-800 focus:border-orange-500 rounded-xl px-3 py-2 text-white focus:outline-none"
                />
              </div>

              {/* Data Fim */}
              <div>
                <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                  Data Fim
                </label>
                <input
                  type="date"
                  value={justDataFim}
                  onChange={(e) => setJustDataFim(e.target.value)}
                  className="w-full bg-[#1a1a1a] border border-neutral-800 focus:border-orange-500 rounded-xl px-3 py-2 text-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* LIST OF JUSTIFICATIONS */}
          <div className="space-y-3">
            {(() => {
              const list = justificativasFaltas.filter((just) => {
                // 1. Corte de dados antigos/fantasmas anteriores a 31/08
                if (DATA_CORTE_DADOS_REAIS && just.data < DATA_CORTE_DADOS_REAIS) {
                  return false;
                }

                if (justSearchName.trim()) {
                  if (!just.alunoNome.toLowerCase().includes(justSearchName.toLowerCase().trim())) {
                    return false;
                  }
                }
                if (justFilterStatus !== 'todas' && just.status !== justFilterStatus) {
                  return false;
                }
                if (justFilterTurma !== 'todas' && just.turma !== justFilterTurma) {
                  return false;
                }
                if (justFilterProfessor !== 'todos') {
                  const filterProfNorm = cleanProfessorBaseName(justFilterProfessor).toLowerCase();
                  const matchedProfUser = availableTeachers.find(
                    (p) => cleanProfessorBaseName(p.nome).toLowerCase() === filterProfNorm
                  );
                  const profId = matchedProfUser ? Number(matchedProfUser.id) : null;

                  // 1. Verificar o aluno da justificativa
                  const foundStudent = (alunos || []).find(
                    (a) => String(a.id) === String(just.alunoId) || Number(a.id) === Number(just.alunoId)
                  );

                  let isMatch = false;

                  if (foundStudent) {
                    // 1.1 Via isStudentAssignedToProfessor
                    if (matchedProfUser && isStudentAssignedToProfessor(foundStudent, matchedProfUser, turmas)) {
                      isMatch = true;
                    }

                    // 1.2 Via professorResponsavelId direto
                    if (!isMatch && profId !== null && foundStudent.professorResponsavelId !== undefined) {
                      if (Number(foundStudent.professorResponsavelId) === profId) isMatch = true;
                    }

                    // 1.3 Via professorResponsavelNome normalizado
                    if (!isMatch) {
                      const studentProfName = cleanProfessorBaseName(foundStudent.professorResponsavelNome || (foundStudent as any).professor || '').toLowerCase();
                      if (studentProfName && (studentProfName.includes(filterProfNorm) || filterProfNorm.includes(studentProfName))) {
                        isMatch = true;
                      }
                    }
                  }

                  // 2. Verificar a turma da justificativa
                  if (!isMatch) {
                    const matchedTurma = turmas?.find(
                      (t) => t.nome === just.turma || (just.turmaId && String(t.id) === String(just.turmaId))
                    );
                    if (matchedTurma) {
                      const opResp = getTurmaOperationalResponsible(matchedTurma, usuarios);
                      const turmaProfName = cleanProfessorBaseName(opResp?.nome || matchedTurma.professor || '').toLowerCase();
                      if (turmaProfName && (turmaProfName.includes(filterProfNorm) || filterProfNorm.includes(turmaProfName))) {
                        isMatch = true;
                      }
                      if (matchedProfUser && (Number(matchedTurma.professorId) === profId || Number(matchedTurma.instrutorId) === profId)) {
                        isMatch = true;
                      }
                    }
                  }

                  // 3. Campo direto just.professorNome
                  if (!isMatch) {
                    const directJustProf = cleanProfessorBaseName(just.professorNome || '').toLowerCase();
                    if (directJustProf && (directJustProf.includes(filterProfNorm) || filterProfNorm.includes(directJustProf))) {
                      isMatch = true;
                    }
                  }

                  if (!isMatch) return false;
                }
                if (justDataInicio && just.data < justDataInicio) {
                  return false;
                }
                if (justDataFim && just.data > justDataFim) {
                  return false;
                }
                return true;
              });

              if (list.length === 0) {
                return (
                  <div className="text-center py-12 bg-[#141414] rounded-2xl border border-neutral-800 opacity-60">
                    <FileText className="w-8 h-8 text-neutral-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-neutral-300">
                      Nenhuma justificativa encontrada para os filtros selecionados.
                    </p>
                  </div>
                );
              }

              return list.map((just) => {
                const dateFormatted = just.data.split('-').reverse().join('/');

                return (
                  <div
                    key={just.id}
                    className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 hover:border-neutral-750 transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-left"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-white text-sm font-bold">{just.alunoNome}</strong>
                        {(() => {
                          const statusInfo = getJustificationStatusDisplay(just.status);
                          return (
                            <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${statusInfo.badgeClass} flex items-center gap-1`}>
                              {just.status === 'pendente' && <Clock className="w-3 h-3 animate-pulse" />}
                              {just.status === 'aprovada' && <CheckCircle2 className="w-3 h-3" />}
                              {just.status === 'rejeitada' && <XCircle className="w-3 h-3" />}
                              <span>{statusInfo.badgeLabel}</span>
                            </span>
                          );
                        })()}
                      </div>

                      <div className="text-xs text-neutral-400 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
                        <span>Aula: <strong className="text-white">{dateFormatted}</strong></span>
                        {just.turma && <span>Turma: <strong className="text-orange-400">{just.turma}</strong></span>}
                        {just.horario && <span>Horário: <strong className="text-neutral-300">{just.horario}</strong></span>}
                        {(() => {
                          const matchedTurma = turmas?.find((t) => t.nome === just.turma || String((t as any).id) === String((just as any).turmaId));
                          const opResp = matchedTurma ? getTurmaOperationalResponsible(matchedTurma, usuarios) : null;
                          const displayProf = opResp?.label || just.professorNome;
                          if (!displayProf) return null;
                          return (
                            <span>
                              {opResp?.cargo === 'instrutor' ? 'Instrutor' : 'Prof'}: <strong className="text-neutral-300">{displayProf}</strong>
                            </span>
                          );
                        })()}
                      </div>

                      <p className="text-xs text-neutral-300 line-clamp-1 italic bg-[#1a1a1a] p-2 rounded-lg border border-neutral-850 mt-1">
                        "{just.motivo}"
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedJustification(just);
                          setReplyObservation(just.resposta || '');
                        }}
                        className="py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-750 hover:border-orange-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition cursor-pointer"
                      >
                        <Eye className="w-4 h-4 text-orange-500" />
                        <span>{just.status === 'pendente' ? 'Analisar Justificativa' : 'Ver Detalhes'}</span>
                      </button>

                      {onExcluirJustificativa && canDeleteJustification(currentUser, just, { alunos, turmas, usuarios }) && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(just.id);
                            setConfirmPermanentDelete(false);
                          }}
                          className="p-2.5 bg-neutral-900 hover:bg-red-950/40 border border-neutral-750 hover:border-red-500/50 text-neutral-400 hover:text-red-400 rounded-xl transition cursor-pointer"
                          title="Excluir justificativa definitivamente"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* DETAILS & ANALYSIS MODAL FOR JUSTIFICATION */}
      {selectedJustification && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in text-left">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-6 relative overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-4">
              <div className="flex items-center gap-3">
                <div className={`p-3 rounded-2xl border ${
                  selectedJustification.status === 'aprovada'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : selectedJustification.status === 'rejeitada'
                    ? 'bg-red-500/10 border-red-500/30 text-red-400'
                    : 'bg-orange-500/10 border-orange-500/30 text-orange-500'
                }`}>
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-wider">
                    {selectedJustification.status === 'pendente' ? 'Análise de Justificativa' : 'Detalhes da Justificativa'}
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    {selectedJustification.status === 'pendente'
                      ? 'Detalhes do envio e validação pela equipe'
                      : selectedJustification.status === 'aprovada'
                      ? 'Registro finalizado e presença abonada'
                      : 'Registro finalizado e falta mantida'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJustification(null)}
                className="text-neutral-500 hover:text-white transition cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            {/* RESOLVED STATUS BANNER (IF ALREADY PROCESSED) */}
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

            {/* DETAILS BODY */}
            <div className="space-y-3 text-xs">
              <div className="bg-[#1a1a1a] border border-neutral-800 rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Aluno:</span>
                  <strong className="text-white text-sm font-bold">{selectedJustification.alunoNome}</strong>
                </div>
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Data da Aula:</span>
                  <strong className="text-orange-400 font-bold">{selectedJustification.data.split('-').reverse().join('/')}</strong>
                </div>
                <div className="flex justify-between items-center text-neutral-400">
                  <span>Status:</span>
                  {(() => {
                    const statusInfo = getJustificationStatusDisplay(selectedJustification.status);
                    return (
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${statusInfo.badgeClass}`}>
                        {statusInfo.badgeLabel}
                      </span>
                    );
                  })()}
                </div>
                {selectedJustification.turma && (
                  <div className="flex justify-between items-center text-neutral-400">
                    <span>Turma:</span>
                    <strong className="text-neutral-200 font-semibold">{selectedJustification.turma}</strong>
                  </div>
                )}
                {selectedJustification.horario && (
                  <div className="flex justify-between items-center text-neutral-400">
                    <span>Horário:</span>
                    <strong className="text-neutral-200 font-semibold">{selectedJustification.horario}</strong>
                  </div>
                )}
                {selectedJustification.dataEnvio && (
                  <div className="flex justify-between items-center text-neutral-400">
                    <span>Enviado em:</span>
                    <strong className="text-neutral-400 font-mono">{selectedJustification.dataEnvio}</strong>
                  </div>
                )}
              </div>

              {/* MOTIVO BOX */}
              <div className="space-y-1.5">
                <span className="font-bold text-neutral-400 uppercase text-[10px] tracking-wider block">
                  Motivo Informado pelo Aluno:
                </span>
                <div className="bg-[#0d0d0d] border border-neutral-800 rounded-2xl p-4 text-neutral-200 leading-relaxed font-sans text-xs">
                  "{selectedJustification.motivo}"
                </div>
              </div>

              {/* IF ALREADY ANALYZED */}
              {(selectedJustification.analisadoPor || selectedJustification.dataAnalise) && (
                <div className="bg-neutral-900/60 border border-neutral-800 rounded-2xl p-3.5 space-y-1.5 text-xs text-neutral-400">
                  {selectedJustification.analisadoPor && (
                    <div className="flex justify-between items-center">
                      <span>Analisado por:</span>
                      <strong className="text-white font-semibold">{selectedJustification.analisadoPor}</strong>
                    </div>
                  )}
                  {selectedJustification.dataAnalise && (
                    <div className="flex justify-between items-center">
                      <span>Data da análise:</span>
                      <strong className="text-white font-mono">{selectedJustification.dataAnalise}</strong>
                    </div>
                  )}
                </div>
              )}

              {/* OBSERVATION TEXTAREA (EDITABLE ONLY IF PENDENTE) */}
              {selectedJustification.status === 'pendente' ? (
                <div className="space-y-1.5 pt-1">
                  <label className="font-bold text-neutral-400 uppercase text-[10px] tracking-wider block">
                    Observação / Resposta da Equipe (Opcional):
                  </label>
                  <textarea
                    value={replyObservation}
                    onChange={(e) => setReplyObservation(e.target.value)}
                    placeholder="Ex: Justificativa aceita / Motivo insuficiente..."
                    rows={2}
                    className="w-full bg-[#0d0d0d] border border-neutral-800 focus:border-orange-500 rounded-xl p-3 text-xs text-white placeholder-neutral-600 focus:outline-none transition resize-none"
                  />
                </div>
              ) : selectedJustification.resposta ? (
                <div className="space-y-1.5 pt-1">
                  <span className="font-bold text-neutral-400 uppercase text-[10px] tracking-wider block">
                    Observação / Resposta Registrada:
                  </span>
                  <div className="bg-[#0d0d0d] border border-neutral-800 rounded-xl p-3 text-xs text-neutral-200">
                    "{selectedJustification.resposta}"
                  </div>
                </div>
              ) : null}
            </div>

            {/* ACTION BUTTONS */}
            <div className="space-y-2.5 pt-2">
              {/* APPROVE / REJECT: EXCLUSIVELY AVAILABLE WHEN STATUS === 'pendente' */}
              {selectedJustification.status === 'pendente' && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={analisandoJustificativa || !canApproveJustification(currentUser, selectedJustification, { alunos, turmas, usuarios })}
                    onClick={async () => {
                      if (!onAprovarJustificativa || !selectedJustification) return;
                      setAnalisandoJustificativa(true);
                      const ok = await onAprovarJustificativa(
                        selectedJustification.id,
                        replyObservation.trim(),
                        currentUser.nome || 'Administrador'
                      );
                      setAnalisandoJustificativa(false);
                      if (ok) {
                        const alunoNome = selectedJustification.alunoNome;
                        setSelectedJustification(null);
                        setFeedbackModal({
                          tipo: 'sucesso',
                          mensagem: `Justificativa de ${alunoNome} aprovada e presença abonada.`
                        });
                      } else {
                        setFeedbackModal({
                          tipo: 'erro',
                          mensagem: 'Não foi possível aprovar esta justificativa. Veja detalhes abaixo e tente novamente.'
                        });
                      }
                    }}
                    className={`py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-700 hover:brightness-110 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-500/20 active:scale-95 ${analisandoJustificativa ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{analisandoJustificativa ? 'Aprovando...' : 'Aprovar (Presença)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={analisandoJustificativa || !canRejectJustification(currentUser, selectedJustification, { alunos, turmas, usuarios })}
                    onClick={async () => {
                      if (!onRejeitarJustificativa || !selectedJustification) return;
                      setAnalisandoJustificativa(true);
                      const ok = await onRejeitarJustificativa(
                        selectedJustification.id,
                        replyObservation.trim(),
                        currentUser.nome || 'Administrador'
                      );
                      setAnalisandoJustificativa(false);
                      if (ok) {
                        const alunoNome = selectedJustification.alunoNome;
                        setSelectedJustification(null);
                        setFeedbackModal({
                          tipo: 'sucesso',
                          mensagem: `Justificativa de ${alunoNome} rejeitada e falta mantida.`
                        });
                      } else {
                        setFeedbackModal({
                          tipo: 'erro',
                          mensagem: 'Não foi possível rejeitar esta justificativa. Veja detalhes abaixo e tente novamente.'
                        });
                      }
                    }}
                    className={`py-3 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-95 ${analisandoJustificativa ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <XCircle className="w-4 h-4" />
                    <span>{analisandoJustificativa ? 'Rejeitando...' : 'Rejeitar (Falta)'}</span>
                  </button>
                </div>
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
                  className={`w-full py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-700 hover:brightness-110 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-500/20 active:scale-95 cursor-pointer ${
                    revertendoFalta ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reverter como Presença</span>
                </button>
              )}

              {/* DELETE BUTTON (SUBJECT TO STRICT PERMISSIONS) */}
              {onExcluirJustificativa && canDeleteJustification(currentUser, selectedJustification, { alunos, turmas, usuarios }) && (
                <button
                  type="button"
                  disabled={analisandoJustificativa}
                  onClick={() => {
                    const idToDelete = selectedJustification.id;
                    setSelectedJustification(null);
                    setConfirmDeleteId(idToDelete);
                    setConfirmPermanentDelete(false);
                  }}
                  className="w-full py-2.5 px-4 bg-red-950/20 hover:bg-red-950/50 border border-red-900/40 hover:border-red-600/60 text-red-400 hover:text-red-300 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Excluir Justificativa Definitivamente</span>
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* CONFIRM DELETE MODAL (REINFORCED WITH CHECKBOX) */}
      {confirmDeleteId && createPortal(
        <div className="fixed inset-0 z-[10000] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in text-left">
          <div className="bg-[#141414] border border-red-500/40 rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-6 shadow-2xl">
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

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteId(null);
                  setConfirmPermanentDelete(false);
                }}
                className="py-3 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer"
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
                className={`py-3 px-4 bg-red-600 hover:bg-red-500 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition shadow-lg shadow-red-600/30 active:scale-95 ${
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

      {/* MODAL: LANÇAR PRESENÇA MANUAL DE ALUNO (EXCLUSIVO ADMIN) */}
      {showManualModal && createPortal(
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-orange-500/40 shadow-2xl relative animate-scale-in text-left space-y-4">
            <button
              type="button"
              onClick={() => setShowManualModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <XCircle className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-orange-500 border-b border-neutral-850 pb-3">
              <div className="p-3 bg-orange-500/10 border border-orange-500/20 rounded-2xl shrink-0">
                <Plus className="w-6 h-6 text-orange-500" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">Adicionar Presença Manual</h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Lançamento retroativo para competidores e alunos • Exclusivo Administrador
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmManualSubmit} className="space-y-3.5">
              {/* Busca e Seleção do Aluno */}
              <div>
                <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Localizar Aluno (Nome ou CPF)
                </label>
                <div className="relative mb-2">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-3" />
                  <input
                    type="text"
                    placeholder="Filtrar por nome ou CPF..."
                    value={manualBuscaAluno}
                    onChange={(e) => setManualBuscaAluno(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white pl-9 pr-3.5 py-2 rounded-xl border border-neutral-800 text-xs focus:border-orange-500 outline-none transition"
                  />
                </div>

                <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Aluno Selecionado *
                </label>
                <select
                  value={manualAlunoId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setManualAlunoId(id);
                    const stu = alunos.find((a) => String(a.id) === String(id));
                    if (stu) {
                      if (stu.turmaId) setManualTurmaId(stu.turmaId);
                      if (stu.turma) setManualTurmaNome(stu.turma);
                    }
                  }}
                  required
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
                >
                  <option value="">Selecione um aluno ({alunosDisponiveisParaManual.length} listados)...</option>
                  {alunosDisponiveisParaManual.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome} ({a.faixa || 'Iniciante'}{a.turma ? ` - ${a.turma}` : ''})
                    </option>
                  ))}
                </select>
              </div>

              {/* Data e Horário */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                    Data da Presença *
                  </label>
                  <input
                    type="date"
                    value={manualData}
                    onChange={(e) => setManualData(e.target.value)}
                    required
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
                  />
                  <span className="text-[10px] text-neutral-500 mt-1 block">
                    Permite datas retroativas
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                    Horário do Treino
                  </label>
                  <input
                    type="time"
                    value={manualHorario}
                    onChange={(e) => setManualHorario(e.target.value)}
                    className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
                  />
                </div>
              </div>

              {/* Turma */}
              <div>
                <label className="block text-xs font-bold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Turma
                </label>
                <select
                  value={manualTurmaId}
                  onChange={(e) => {
                    const tid = e.target.value;
                    setManualTurmaId(tid);
                    const t = turmas.find((item) => String(item.id) === String(tid));
                    setManualTurmaNome(t ? t.nome : '');
                  }}
                  className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs focus:border-orange-500 outline-none transition cursor-pointer"
                >
                  <option value="">Selecione uma turma...</option>
                  {(turmas || []).map((t: any) => (
                    <option key={t.id} value={t.id}>
                      {t.nome} {t.horario ? `(${t.horario})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-amber-500/10 border border-amber-500/20 p-3 rounded-xl flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-300/90 leading-relaxed">
                  A presença manual será imediatamente computada no total de presenças do aluno, adicionada ao seu calendário de frequência e gravada como confirmada no sistema.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-850">
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-white font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingManual}
                  className="py-2.5 px-5 bg-gradient-to-r from-orange-500 to-amber-600 hover:brightness-110 text-white font-extrabold rounded-xl text-xs transition cursor-pointer shadow-lg shadow-orange-500/20 active:scale-95 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmittingManual ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Gravando...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Confirmar Presença Manual</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
