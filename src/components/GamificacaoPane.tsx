import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Student,
  User,
  StudentGoalItem,
  AchievementItem,
  TipoCriterioRanking,
  RewardItem,
  RewardCategory,
  RewardRedemptionItem,
  StatusResgate,
  HistoricoMedalha,
  ClassUnit,
  JustificativaFalta,
  LedgerAuditItem,
  CheckinRequest,
} from '../types';
import { DATA_CORTE_DADOS_REAIS } from '../utils/scheduleUtils';
import { findCanonicalStudentForUser } from '../utils/operationalEligibility';
import { getTotalTreinosAluno } from '../utils/attendanceUtils';
import {
  Trophy,
  Flame,
  Award,
  Zap,
  Target,
  Medal,
  Star,
  CheckCircle,
  Plus,
  X,
  Search,
  Filter,
  TrendingUp,
  History,
  Info,
  Calendar,
  Sparkles,
  Gift,
  Shield,
  Crown,
  Check,
  ArrowRight,
  Clock,
  ChevronRight,
  ChevronDown,
  User as UserIcon,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Settings,
  AlertCircle,
  AlertTriangle,
  Save,
  Package,
  ListOrdered,
  Tag,
  DollarSign,
  FileText,
  RefreshCw,
  CheckCircle2,
  UserCheck,
  Sliders,
  RotateCcw,
  Lock,
  HelpCircle,
  CheckCheck,
  Loader2,
  Users,
} from 'lucide-react';
import {
  calculateGamificationProfile,
  calculateMultiCriteriaRankings,
  isTestAccount,
  ACHIEVEMENTS_CATALOG,
  LEVELS_CONFIG,
} from '../utils/gamificationEngine';
import { getSaoPauloDateInfo } from '../utils/scheduleUtils';
import { showConfirmation, showSuccess, showError, showWarning } from '../utils/feedbackManager';
import { getAuthHeaders } from '../utils/authHeaders';
import { XpProgressionLedgerModal } from './XpProgressionLedgerModal';

export type { RewardItem };

export type GamificacaoSubTab =
  | 'visao_geral'
  | 'conquistas'
  | 'metas'
  | 'recompensas'
  | 'competicao'
  | 'ranking'
  | 'frequencia'
  | 'auditoria';

interface GamificacaoPaneProps {
  currentUser?: User;
  targetStudent?: Student;
  alunos: Student[];
  turmas?: ClassUnit[];
  justificativasFaltas?: JustificativaFalta[];
  checkinsConfirmados?: CheckinRequest[];
  onSaveGoal?: (goal: StudentGoalItem) => void;
  onCompleteGoal?: (goalId: string, alunoId: number) => void;
  onAdicionarMedalha?: (alunoId: number, medalhaTipo: 'ouro' | 'prata' | 'bronze', evento: string) => void;
  onRemoverMedalha?: (historicoId: number, alunoId?: number) => void;
  onAjustarMedalhas?: (alunoId: number, deltaOuro: number, deltaPrata: number, deltaBronze: number, deltaPontos?: number) => void;
  initialTab?: GamificacaoSubTab | 'painel' | 'rankingPresenca';
}

export const REWARDS_CATALOG: RewardItem[] = [
  {
    id: 'rew-1',
    titulo: 'Grau Honorífico de Dedicação',
    descricao: 'Reconhecimento oficial de disciplina e assiduidade registrado na ficha do atleta.',
    nivelRequerido: 2,
    xpRequerido: 250,
    categoria: 'graduacao',
    icone: '🥋',
    badge: 'Iniciante Dedicado',
  },
  {
    id: 'rew-2',
    titulo: 'Certificado Digital de Destaque',
    descricao: 'Certificado oficial ACBJJ PRO para download e compartilhamento nas redes sociais.',
    nivelRequerido: 3,
    xpRequerido: 600,
    categoria: 'reconhecimento',
    icone: '📜',
    badge: 'Destaque Tatame',
  },
  {
    id: 'rew-3',
    titulo: 'Patch Bordado Oficial ACBJJ',
    descricao: 'Patch de alta definição para kimono com o brasão oficial da Arena do Competidor.',
    nivelRequerido: 4,
    xpRequerido: 1200,
    categoria: 'equipamento',
    icone: '🛡️',
    badge: 'Guerreiro de Elite',
    valorEstimado: 'R$ 45,00',
  },
  {
    id: 'rew-4',
    titulo: 'Isenção / Desconto em Torneio Interno',
    descricao: 'Bônus de 50% de desconto na taxa de inscrição da próxima Copa ACBJJ PRO.',
    nivelRequerido: 5,
    xpRequerido: 2000,
    categoria: 'campeonato',
    icone: '🏆',
    badge: 'Competidor Destemido',
    valorEstimado: 'R$ 80,00',
  },
  {
    id: 'rew-5',
    titulo: 'Rashguard / Camiseta Exclusiva',
    descricao: 'Camiseta de treino ou Rashguard dry-fit da equipe ACBJJ PRO Edição Limitada.',
    nivelRequerido: 6,
    xpRequerido: 3200,
    categoria: 'equipamento',
    icone: '👕',
    badge: 'Mestre Estrategista',
    valorEstimado: 'R$ 160,00',
  },
  {
    id: 'rew-6',
    titulo: 'Acesso à Masterclass VIP com Mestres',
    descricao: 'Treino fechado exclusivo com análise técnica personalizada e seminário avançado.',
    nivelRequerido: 7,
    xpRequerido: 4800,
    categoria: 'experiencia',
    icone: '⭐',
    badge: 'Campeão de Elite',
  },
  {
    id: 'rew-7',
    titulo: 'Troféu Anual & Destaque no Mural das Lendas',
    descricao: 'Premiação máxima com homenagem física e inclusão permanente no Hall da Fama da Arena.',
    nivelRequerido: 8,
    xpRequerido: 7000,
    categoria: 'reconhecimento',
    icone: '👑',
    badge: 'Lenda ACBJJ',
  },
];

export default function GamificacaoPane({
  currentUser,
  targetStudent,
  alunos,
  turmas = [],
  justificativasFaltas = [],
  checkinsConfirmados = [],
  onSaveGoal,
  onCompleteGoal,
  onAdicionarMedalha,
  onRemoverMedalha,
  onAjustarMedalhas,
  initialTab = 'visao_geral',
}: GamificacaoPaneProps) {
  // Normalize initialTab for backward compatibility
  const normalizedInitialTab: GamificacaoSubTab = useMemo(() => {
    if (initialTab === 'auditoria' && currentUser?.tipo !== 'admin') return 'visao_geral';
    if (initialTab === 'painel') return 'visao_geral';
    if (initialTab === 'rankingPresenca' || initialTab === 'frequencia') return 'ranking';
    if (initialTab === 'competicao') return 'ranking';
    return (initialTab as GamificacaoSubTab) || 'visao_geral';
  }, [initialTab, currentUser?.tipo]);

  const [activeTab, setActiveTab] = useState<GamificacaoSubTab>(normalizedInitialTab);

  // Autorização RBAC Estrita (Prompt 4.1):
  // Apenas Administradores (currentUser.tipo === 'admin') podem executar mutações administrativas
  const isAdmin = currentUser?.tipo === 'admin';
  const isTeacherOrAdmin = currentUser?.tipo === 'admin' || currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor';
  const isAlunoDirectMode = Boolean(targetStudent) || currentUser?.tipo === 'aluno';

  // Helper de fetch autenticado para rotas protegidas (Prompt 4.1 RBAC & Ownership)
  const authFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    let headers: Record<string, string> = {};
    if (init?.headers) {
      if (init.headers instanceof Headers) {
        init.headers.forEach((val, key) => {
          headers[key] = val;
        });
      } else if (Array.isArray(init.headers)) {
        init.headers.forEach(([k, v]) => {
          headers[k] = v;
        });
      } else {
        headers = { ...init.headers } as Record<string, string>;
      }
    }
    const merged = getAuthHeaders(headers);
    if (!merged['Authorization'] && currentUser) {
      const token = (currentUser as any).token || (currentUser.uid ? `token-${currentUser.uid}` : (currentUser.id ? `token-${currentUser.id}` : ''));
      if (token) {
        merged['Authorization'] = `Bearer ${token}`;
      }
    }
    return fetch(input, {
      ...init,
      headers: merged,
    });
  };

  // Helper de parse seguro para mitigar timeouts e respostas não-JSON (Prompt 5)
  const parseJsonSafe = async (res: Response) => {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(
        res.status >= 500
          ? 'O servidor demorou demais para responder. Tente novamente em instantes.'
          : `Resposta inesperada do servidor (status ${res.status}).`
      );
    }
  };

  // Find current student object - ONLY if the logged in user is actually a student
  const currentStudent = useMemo(() => {
    if (targetStudent) return targetStudent;
    if (!currentUser || currentUser.tipo !== 'aluno') return null;
    return findCanonicalStudentForUser(currentUser, alunos);
  }, [targetStudent, currentUser, alunos]);

  // For Admin/Teacher inspector, persist the selected athlete id without resetting on re-render
  const [selectedAdminStudentId, setSelectedAdminStudentId] = useState<number | null>(() => {
    if (targetStudent?.id) return targetStudent.id;
    if (currentStudent?.id) return currentStudent.id;
    return alunos[0]?.id ?? null;
  });

  const [studentSearchTerm, setStudentSearchTerm] = useState<string>('');
  const [turmaFilter, setTurmaFilter] = useState<string>('todas');

  const turmasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    // Primary Source of Truth: Real turmas array
    if (Array.isArray(turmas) && turmas.length > 0) {
      turmas.forEach((t) => {
        if (t && t.nome && t.nome.trim()) {
          const cleanName = t.nome.trim();
          // Never include raw numeric IDs or 'Turma <id>'
          if (!/^\d{5,}$/.test(cleanName) && !/^turma\s+\d{5,}$/i.test(cleanName)) {
            set.add(cleanName);
          }
        }
      });
    }
    // Fallback only if turmas prop not present, filtering out raw IDs
    if (set.size === 0 && Array.isArray(alunos)) {
      alunos.forEach((a) => {
        if (a.turma && a.turma.trim()) {
          const raw = a.turma.trim();
          if (!/^\d{5,}$/.test(raw) && !/^turma\s+\d{5,}$/i.test(raw)) {
            set.add(raw);
          }
        }
      });
    }
    return Array.from(set).sort();
  }, [turmas, alunos]);

  const [showTestAccounts, setShowTestAccounts] = useState<boolean>(false);

  const filteredInspectorStudents = useMemo(() => {
    let list = alunos;
    if (!showTestAccounts) {
      list = list.filter((a) => a && !isTestAccount(a));
    }
    if (turmaFilter === 'todas') return list;
    return list.filter((a) => {
      if (!a) return false;
      const cleanStudentTurma = (a.turma || '').trim();
      if (cleanStudentTurma.toLowerCase() === turmaFilter.toLowerCase()) return true;
      if (Array.isArray(turmas) && turmas.length > 0 && a.turmaId) {
        const matched = turmas.find((t) => t && String(t.id).trim() === String(a.turmaId).trim());
        if (matched && matched.nome && matched.nome.trim().toLowerCase() === turmaFilter.toLowerCase()) {
          return true;
        }
      }
      return false;
    });
  }, [alunos, turmaFilter, turmas, showTestAccounts]);

  const searchedInspectorStudents = useMemo(() => {
    if (!studentSearchTerm.trim()) return filteredInspectorStudents;
    const term = studentSearchTerm.toLowerCase().trim();
    return filteredInspectorStudents.filter((a) => {
      if (!a) return false;
      const nome = (a.nome || '').toLowerCase();
      const faixa = (a.faixa || '').toLowerCase();
      return nome.includes(term) || faixa.includes(term);
    });
  }, [filteredInspectorStudents, studentSearchTerm]);

  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState<boolean>(false);
  const studentDropdownRef = useRef<HTMLDivElement>(null);

  // Fecha o dropdown ao clicar fora do componente
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (studentDropdownRef.current && !studentDropdownRef.current.contains(event.target as Node)) {
        setIsStudentDropdownOpen(false);
      }
    };
    if (isStudentDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isStudentDropdownOpen]);

  // Sincronização Estrita: NUNCA permitir que selectedAdminStudentId aponte para um ID inexistente na lista da turma
  useEffect(() => {
    if (isAlunoDirectMode) return;
    if (selectedAdminStudentId == null) {
      if (filteredInspectorStudents.length > 0) {
        setSelectedAdminStudentId(filteredInspectorStudents[0].id);
      }
      return;
    }
    const aindaExiste = filteredInspectorStudents.some((a) => a.id === selectedAdminStudentId);
    if (!aindaExiste) {
      setSelectedAdminStudentId(filteredInspectorStudents[0]?.id ?? null);
    }
  }, [filteredInspectorStudents, selectedAdminStudentId, isAlunoDirectMode]);

  const handleTurmaFilterChange = (novaTurma: string) => {
    setTurmaFilter(novaTurma);
    setStudentSearchTerm('');
    if (novaTurma !== 'todas') {
      const match = alunos.find((a) => {
        if (!a) return false;
        if ((a.turma || '').trim().toLowerCase() === novaTurma.toLowerCase()) return true;
        if (Array.isArray(turmas) && turmas.length > 0 && a.turmaId) {
          const matched = turmas.find((t) => t && String(t.id).trim() === String(a.turmaId).trim());
          if (matched && matched.nome && matched.nome.trim().toLowerCase() === novaTurma.toLowerCase()) {
            return true;
          }
        }
        return false;
      });
      setSelectedAdminStudentId(match ? match.id : null);
    }
  };

  // Base inspected student from selector
  const baseInspectedStudent = useMemo(() => {
    if (isAlunoDirectMode) {
      if (targetStudent) return targetStudent;
      if (currentStudent) {
        const fresh = alunos.find((a) => a.id === currentStudent.id);
        return fresh || currentStudent;
      }
      return null;
    }
    // Admin / Professor mode
    if (selectedAdminStudentId !== null && selectedAdminStudentId !== undefined) {
      const found = filteredInspectorStudents.find((a) => a.id === selectedAdminStudentId) || alunos.find((a) => a.id === selectedAdminStudentId);
      if (found) return found;
    }
    return filteredInspectorStudents[0] || alunos[0] || null;
  }, [isAlunoDirectMode, targetStudent, currentStudent, selectedAdminStudentId, filteredInspectorStudents, alunos]);

  // Live attributes, fetched checkins and pending checkin counter from database for inspected student
  const [fetchedCheckins, setFetchedCheckins] = useState<string[]>([]);
  const [fetchedCheckinsPendentesCount, setFetchedCheckinsPendentesCount] = useState<number>(0);
  const [fetchedStudentData, setFetchedStudentData] = useState<Partial<Student> | null>(null);
  const [ledgerBalances, setLedgerBalances] = useState<{
    alunoId: string;
    xpProgressaoValido: number;
    xpGasto: number;
    xpReservado: number;
    xpDisponivel: number;
    nivel: number;
    tituloNivel: string;
    iconeNivel: string;
    badgeCorNivel?: string;
    proximoNivel?: number | null;
    xpParaProximoNivel?: number;
    progressoNivelPct?: number;
    totalTransacoes?: number;
  } | null>(null);

  // Inspected student with real-time merged attributes from database
  const inspectedStudent: Student | null = useMemo(() => {
    if (!baseInspectedStudent) return null;
    if (!fetchedStudentData) return baseInspectedStudent;
    return {
      ...baseInspectedStudent,
      ...fetchedStudentData,
      id: baseInspectedStudent.id,
      nome: baseInspectedStudent.nome || fetchedStudentData.nome || 'Atleta',
    };
  }, [baseInspectedStudent, fetchedStudentData]);

  // Medal deletion modal state
  const [medalToDelete, setMedalToDelete] = useState<HistoricoMedalha | null>(null);

  // Medal adjust counters modal state
  const [showAdjustMedalsModal, setShowAdjustMedalsModal] = useState<boolean>(false);
  const [adjustOuro, setAdjustOuro] = useState<number>(0);
  const [adjustPrata, setAdjustPrata] = useState<number>(0);
  const [adjustBronze, setAdjustBronze] = useState<number>(0);
  const [adjustPontos, setAdjustPontos] = useState<number>(0);

  // Local Goals & Achievements State
  const [customGoals, setCustomGoals] = useState<StudentGoalItem[]>([]);
  const [customAchievements, setCustomAchievements] = useState<AchievementItem[]>([]);

  // Achievement Revoke Modal State
  const [achievementToRevoke, setAchievementToRevoke] = useState<AchievementItem | null>(null);
  const [revokeMotivo, setRevokeMotivo] = useState<string>('Revogação manual por administrador');
  const [isRevokingAchievement, setIsRevokingAchievement] = useState<boolean>(false);

  // Dynamic Rewards & Redemptions State
  const [rewardsList, setRewardsList] = useState<RewardItem[]>(REWARDS_CATALOG);
  const [redemptionsList, setRedemptionsList] = useState<RewardRedemptionItem[]>([]);
  const [isLoadingRewards, setIsLoadingRewards] = useState<boolean>(false);
  const [rewardCategoryFilter, setRewardCategoryFilter] = useState<string>('todas');
  const [rewardStatusFilter, setRewardStatusFilter] = useState<'todas' | 'ativas' | 'inativas'>('todas');
  const [rewardSearchQuery, setRewardSearchQuery] = useState<string>('');

  // Per-student derived resgates map (Never leaks between athletes)
  const resgatesRealizados = useMemo(() => {
    const map: Record<string, boolean> = {};
    if (!inspectedStudent) return map;
    const targetIdStr = String(inspectedStudent.id);
    const targetCpfClean = inspectedStudent.cpf ? inspectedStudent.cpf.replace(/\D/g, '') : '';

    redemptionsList.forEach((rg) => {
      const matchId = rg.alunoId != null && String(rg.alunoId) === targetIdStr;
      const matchCpf = Boolean(targetCpfClean && rg.alunoCpf && rg.alunoCpf.replace(/\D/g, '') === targetCpfClean);
      if ((matchId || matchCpf) && rg.status !== 'estornado' && rg.status !== 'cancelado') {
        map[rg.recompensaId] = true;
      }
    });
    return map;
  }, [redemptionsList, inspectedStudent]);

  // Admin Modals State
  const [showRewardModal, setShowRewardModal] = useState<boolean>(false);
  const [editingReward, setEditingReward] = useState<RewardItem | null>(null);
  const [rewardToDelete, setRewardToDelete] = useState<RewardItem | null>(null);
  const [isDeletingReward, setIsDeletingReward] = useState<boolean>(false);
  const [showRedemptionsModal, setShowRedemptionsModal] = useState<boolean>(false);
  const [redemptionFilterStatus, setRedemptionFilterStatus] = useState<string>('todas');
  const [isSavingReward, setIsSavingReward] = useState<boolean>(false);

  // Reward Form Fields
  const [formTitulo, setFormTitulo] = useState<string>('');
  const [formDescricao, setFormDescricao] = useState<string>('');
  const [formNivel, setFormNivel] = useState<number>(1);
  const [formXP, setFormXP] = useState<number>(100);
  const [formCategoria, setFormCategoria] = useState<RewardCategory>('reconhecimento');
  const [formIcone, setFormIcone] = useState<string>('🎁');
  const [formBadge, setFormBadge] = useState<string>('');
  const [formValorEstimado, setFormValorEstimado] = useState<string>('');
  const [formRegrasResgate, setFormRegrasResgate] = useState<string>('');
  const [formLimiteEstoque, setFormLimiteEstoque] = useState<string>('');
  const [formRegraTipo, setFormRegraTipo] = useState<'AND' | 'OR'>('AND');
  const [formAtivo, setFormAtivo] = useState<boolean>(true);

  // Rejection Modal State
  const [showRejectModal, setShowRejectModal] = useState<boolean>(false);
  const [rejectRedemptionId, setRejectRedemptionId] = useState<string | null>(null);
  const [rejectMotivo, setRejectMotivo] = useState<string>('');
  const [isRejecting, setIsRejecting] = useState<boolean>(false);

  // Goals Cycle Filter State
  const [goalsCycleTab, setGoalsCycleTab] = useState<'atual' | 'historico' | 'todas'>('atual');
  const [timelineFilter, setTimelineFilter] = useState<string>('todas');

  // Ledger State (Student & Admin)
  const [alunoLedgerEntries, setAlunoLedgerEntries] = useState<LedgerAuditItem[]>([]);
  const [adminLedgerEntries, setAdminLedgerEntries] = useState<LedgerAuditItem[]>([]);
  const [isLoadingLedger, setIsLoadingLedger] = useState<boolean>(false);
  const [adminLedgerFilterAluno, setAdminLedgerFilterAluno] = useState<string>('todos');
  const [adminLedgerFilterEvento, setAdminLedgerFilterEvento] = useState<string>('todos');
  const [isXpLedgerModalOpen, setIsXpLedgerModalOpen] = useState<boolean>(false);

  // Manual XP Adjustment Modal State (Admin only)
  const [showManualAdjustmentModal, setShowManualAdjustmentModal] = useState<boolean>(false);
  const [adjAlunoId, setAdjAlunoId] = useState<string>('');
  const [adjDeltaXp, setAdjDeltaXp] = useState<number>(50);
  const [adjNatureza, setAdjNatureza] = useState<'CREDITO' | 'DEBITO'>('CREDITO');
  const [adjCategoria, setAdjCategoria] = useState<string>('bonificacao');
  const [adjMotivo, setAdjMotivo] = useState<string>('');
  const [isApplyingAdjustment, setIsApplyingAdjustment] = useState<boolean>(false);

  // Ledger Reconciliation State (Admin only)
  const [showReconcileReportModal, setShowReconcileReportModal] = useState<boolean>(false);
  const [reconcileReport, setReconcileReport] = useState<any>(null);
  const [isRunningReconcile, setIsRunningReconcile] = useState<boolean>(false);

  // Fetch Rewards and Redemptions on Mount / Update
  const fetchRewardsAndRedemptions = async () => {
    try {
      setIsLoadingRewards(true);
      const resgatesUrl = (currentUser?.tipo === 'aluno' && currentStudent?.id)
        ? `/api/cloudsql/gamificacao/resgates?alunoId=${currentStudent.id}`
        : '/api/cloudsql/gamificacao/resgates';
      const [resRew, resResg] = await Promise.all([
        authFetch('/api/cloudsql/gamificacao/recompensas').then(parseJsonSafe).catch(() => ({ success: false })),
        authFetch(resgatesUrl).then(parseJsonSafe).catch(() => ({ success: false })),
      ]);

      if (resRew?.success && Array.isArray(resRew.recompensas) && resRew.recompensas.length > 0) {
        setRewardsList(resRew.recompensas);
      }
      if (resResg?.success && Array.isArray(resResg.resgates)) {
        setRedemptionsList(resResg.resgates);
      }
    } catch (err) {
      console.warn('[Gamification] Sync notice:', err);
    } finally {
      setIsLoadingRewards(false);
    }
  };

  useEffect(() => {
    fetchRewardsAndRedemptions();
  }, []);


  // Effective union of checkins for inspected student
  const effectiveCheckins = useMemo(() => {
    const base = Array.isArray(inspectedStudent?.checkins) ? inspectedStudent.checkins : [];
    const set = new Set(base);
    for (const c of fetchedCheckins) {
      if (c) set.add(c);
    }
    return Array.from(set);
  }, [inspectedStudent?.checkins, fetchedCheckins]);

  // Calculate profile for active inspected student (Merged with Official XP Ledger)
  const profile = useMemo(() => {
    if (!inspectedStudent) return null;
    const baseProfile = calculateGamificationProfile(
      inspectedStudent,
      effectiveCheckins,
      inspectedStudent.historicoProvas || [],
      customGoals.filter((g) => String(g.alunoId) === String(inspectedStudent.id)),
      customAchievements.filter((a) => String(a.alunoId) === String(inspectedStudent.id))
    );

    // Se houver saldos oficiais do XP Ledger para o atleta inspecionado, eles são a autoridade máxima e oficial
    if (ledgerBalances && String(ledgerBalances.alunoId) === String(inspectedStudent.id) && baseProfile) {
      const currentLevelObj = LEVELS_CONFIG.find((l) => l.nivel === ledgerBalances.nivel) || LEVELS_CONFIG[0];
      const xpValido = Number(ledgerBalances.xpProgressaoValido) || 0;
      const minXP = currentLevelObj?.minXP || 0;
      const xpNivelAtual = Math.max(0, xpValido - minXP);
      const xpProximoNivel = (currentLevelObj?.maxXP && currentLevelObj.maxXP < 999999)
        ? (currentLevelObj.maxXP - minXP + 1)
        : 1000;
      const rawProgressoPct = ledgerBalances.progressoNivelPct !== undefined
        ? Number(ledgerBalances.progressoNivelPct) || 0
        : Math.min(100, Math.round((xpNivelAtual / xpProximoNivel) * 100));
      const progressoNivelPct = xpValido < 0 ? 0 : rawProgressoPct;

      return {
        ...baseProfile,
        xpTotal: xpValido,
        xpDisponivel: Math.max(0, Number(ledgerBalances.xpDisponivel ?? 0)),
        xpGasto: Number(ledgerBalances.xpGasto) || 0,
        xpReservado: Number(ledgerBalances.xpReservado) || 0,
        nivel: Number(ledgerBalances.nivel) || baseProfile.nivel || 1,
        nivelTitulo: ledgerBalances.tituloNivel || baseProfile.nivelTitulo || 'Iniciante',
        nivelIcone: ledgerBalances.iconeNivel || baseProfile.nivelIcone || '🥋',
        xpNivelAtual: xpValido < 0 ? 0 : xpNivelAtual,
        xpProximoNivel,
        progressoNivelPercent: isNaN(progressoNivelPct) ? 0 : progressoNivelPct,
      };
    }

    return baseProfile;
  }, [inspectedStudent, effectiveCheckins, customGoals, customAchievements, ledgerBalances]);

  // Ranking states
  const [rankingCriterio, setRankingCriterio] = useState<TipoCriterioRanking>(() => {
    if (initialTab === 'competicao') return 'competicao';
    if (initialTab === 'frequencia' || initialTab === 'rankingPresenca') return 'frequencia_total';
    return 'xp';
  });

  useEffect(() => {
    setActiveTab(normalizedInitialTab);
    if (initialTab === 'competicao') {
      setRankingCriterio('competicao');
    } else if (initialTab === 'frequencia' || initialTab === 'rankingPresenca') {
      setRankingCriterio('frequencia_total');
    }
  }, [initialTab, normalizedInitialTab]);
  const [rankingFaixaFilter, setRankingFaixaFilter] = useState<string>('todas');
  const [rankingFaixaEtaria, setRankingFaixaEtaria] = useState<'todos' | 'adulto' | 'infantil'>('todos');
  const [rankingSearch, setRankingSearch] = useState<string>('');
  const [rankingMesFiltro, setRankingMesFiltro] = useState<string>('todos');
  const [officialRanking, setOfficialRanking] = useState<any[] | null>(null);

  // Busca do Ranking Oficial do Ledger (Fonte B)
  const fetchOfficialRanking = useCallback(() => {
    authFetch('/api/cloudsql/gamificacao/ranking')
      .then(parseJsonSafe)
      .then((data) => {
        if (data?.success && Array.isArray(data.ranking)) {
          setOfficialRanking(data.ranking);
        }
      })
      .catch((err) => console.warn('[Gamification] Error fetching official ranking:', err));
  }, []);

  useEffect(() => {
    fetchOfficialRanking();
  }, [fetchOfficialRanking]);

  // Listener para atualização do ranking em tempo real na mesma sessão
  useEffect(() => {
    const handleGamificationUpdated = () => {
      fetchOfficialRanking();
    };
    window.addEventListener('arena_gamification_updated', handleGamificationUpdated);
    return () => {
      window.removeEventListener('arena_gamification_updated', handleGamificationUpdated);
    };
  }, [fetchOfficialRanking]);

  const officialBalancesMap = useMemo(() => {
    const map: Record<string, any> = {};
    if (officialRanking) {
      for (const r of officialRanking) {
        map[String(r.alunoId)] = {
          alunoId: String(r.alunoId),
          xpProgressaoValido: Number(r.xpProgressaoValido) || 0,
          xpDisponivel: Number(r.xpDisponivel) || 0,
          pontosCompeticao: Number(r.pontosCompeticao) || 0,
          medalhasOuro: Number(r.medalhasOuro) || 0,
          medalhasPrata: Number(r.medalhasPrata) || 0,
          medalhasBronze: Number(r.medalhasBronze) || 0,
          ...(r.totalTreinos !== undefined && r.totalTreinos !== null
            ? { totalTreinos: Number(r.totalTreinos) || 0 }
            : {}),
          ...(r.treinosMesAtual !== undefined && r.treinosMesAtual !== null
            ? { treinosMesAtual: Number(r.treinosMesAtual) || 0 }
            : {}),
        };
      }
    }
    return map;
  }, [officialRanking]);

  // Mapa de presenças confirmadas reais de todos os alunos do sistema
  const checkinsMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    if (Array.isArray(checkinsConfirmados) && checkinsConfirmados.length > 0) {
      for (const c of checkinsConfirmados) {
        if (!c || !c.data) continue;
        const st = String(c.status || '').toLowerCase();
        if (st && st !== 'confirmado' && st !== 'confirmada' && st !== 'aprovado') continue;
        const aid = String(c.alunoId || (c as any).userId || '');
        if (!aid) continue;
        if (!map[aid]) map[aid] = [];
        if (!map[aid].includes(c.data)) {
          map[aid].push(c.data);
        }
      }
    }
    return map;
  }, [checkinsConfirmados]);

  // Lista dinâmica de meses em que existe pelo menos um treino registrado
  const availableMonths = useMemo(() => {
    const monthsSet = new Set<string>();

    const addDate = (d: any) => {
      if (!d || typeof d !== 'string') return;
      const clean = (d.includes('T') ? d.split('T')[0] : d.split(' ')[0]).trim();
      if (/^\d{4}-\d{2}/.test(clean)) {
        monthsSet.add(clean.slice(0, 7));
      }
    };

    if (Array.isArray(checkinsConfirmados)) {
      for (const c of checkinsConfirmados) {
        if (!c) continue;
        const st = String(c.status || '').toLowerCase();
        if (!st || st === 'confirmado' || st === 'confirmada' || st === 'aprovado') {
          addDate(c.data);
        }
      }
    }

    if (checkinsMap) {
      for (const dates of Object.values(checkinsMap)) {
        if (Array.isArray(dates)) {
          dates.forEach(addDate);
        }
      }
    }

    if (Array.isArray(alunos)) {
      for (const a of alunos) {
        if (Array.isArray(a.checkins)) {
          a.checkins.forEach(addDate);
        }
      }
    }

    if (Array.isArray(justificativasFaltas)) {
      for (const j of justificativasFaltas) {
        if (j && j.status === 'aprovada' && j.data) {
          addDate(j.data);
        }
      }
    }

    return Array.from(monthsSet).sort((a, b) => b.localeCompare(a));
  }, [checkinsConfirmados, checkinsMap, alunos, justificativasFaltas]);

  // Formata "YYYY-MM" para formato amigável em pt-BR (ex: "Setembro/2026")
  const formatMonthLabel = useCallback((yearMonth: string) => {
    if (!yearMonth || yearMonth === 'todos') return 'Todos os meses';
    const parts = yearMonth.split('-');
    if (parts.length < 2) return yearMonth;
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    if (isNaN(year) || isNaN(month) || month < 1 || month > 12) return yearMonth;
    const monthNames = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    return `${monthNames[month - 1]}/${year}`;
  }, []);

  const allRankedStudents = useMemo(() => {
    return calculateMultiCriteriaRankings(alunos, rankingCriterio, rankingFaixaFilter, currentUser?.id, {
      officialLedgerBalances: officialBalancesMap,
      checkinsMap,
      justificativasFaltas,
      mesFiltroFrequencia: rankingCriterio === 'frequencia_total' ? rankingMesFiltro : undefined,
      faixaEtariaFilter: rankingCriterio === 'xp' ? rankingFaixaEtaria : 'todos',
    });
  }, [alunos, rankingCriterio, rankingFaixaFilter, currentUser, officialBalancesMap, checkinsMap, justificativasFaltas, rankingMesFiltro, rankingFaixaEtaria]);

  const rankedStudents = useMemo(() => {
    if (!rankingSearch.trim()) return allRankedStudents;
    const term = rankingSearch.toLowerCase().trim();
    return allRankedStudents.filter((s) => (s.nome || '').toLowerCase().includes(term) || (s.faixa || '').toLowerCase().includes(term));
  }, [allRankedStudents, rankingSearch]);

  // Top 5 Ranking Destaques alinhado ao critério ativo (Mês Atual ou Frequência Geral)
  const top5Ranking = useMemo(() => {
    return allRankedStudents.slice(0, 5);
  }, [allRankedStudents]);

  // Sorter helpers for Competition and Frequency
  const eligibleAlunos = useMemo(() => {
    return (alunos || []).filter((a) => {
      const st = String((a as any).status || 'ativo').toLowerCase();
      const isInactive =
        (a as any).ativo === false ||
        st === 'pendente' ||
        st === 'aguardando' ||
        st === 'aguardando_aprovacao' ||
        st === 'rejeitado' ||
        st === 'inativo' ||
        st === 'bloqueado' ||
        st === 'desativado';
      return !isInactive;
    });
  }, [alunos]);

  // Pontuação de competição oficial para ordenação e pódio (Fonte B como única fonte de verdade)
  const getAlunoPontosComp = useCallback((a: Student) => {
    const official = officialBalancesMap[String(a.id)];
    if (official?.pontosCompeticao != null) {
      return Number(official.pontosCompeticao);
    }
    const gold = Number(a.medalhasOuro) || 0;
    const silver = Number(a.medalhasPrata) || 0;
    const bronze = Number(a.medalhasBronze) || 0;
    return Number(a.pontosCompeticao) ?? (gold * 300 + silver * 200 + bronze * 150);
  }, [officialBalancesMap]);

  const sortedComp = useMemo(() => {
    return [...eligibleAlunos].sort((a, b) => getAlunoPontosComp(b) - getAlunoPontosComp(a));
  }, [eligibleAlunos, getAlunoPontosComp]);

  const top3Comp = sortedComp.slice(0, 3);

  // Frequência real consolidada (Ledger Oficial ou Check-ins Confirmados + Faltas Justificadas)
  const getAlunoTotalTreinos = useCallback((a: Student) => {
    const realCheckins = checkinsMap[String(a.id)] || [];
    const alunoCheckins = Array.isArray(a.checkins) ? a.checkins : [];
    const mergedCheckins = Array.from(new Set([...alunoCheckins, ...realCheckins]));
    const alunoWithRealCheckins = { ...a, checkins: mergedCheckins };
    const calculatedTotal = getTotalTreinosAluno(alunoWithRealCheckins, justificativasFaltas, DATA_CORTE_DADOS_REAIS);
    const official = officialBalancesMap[String(a.id)];
    const officialTotal = official?.totalTreinos != null ? Number(official.totalTreinos) : 0;
    return Math.max(officialTotal, calculatedTotal);
  }, [officialBalancesMap, checkinsMap, justificativasFaltas]);

  const sortedFreq = useMemo(() => {
    return [...eligibleAlunos].sort((a, b) => {
      const aCount = getAlunoTotalTreinos(a);
      const bCount = getAlunoTotalTreinos(b);
      return bCount - aCount;
    });
  }, [eligibleAlunos, getAlunoTotalTreinos]);

  // Mantido para compatibilidade, utilizando top5Ranking do critério ativo
  const top5Freq = top5Ranking;

  // Shared Rank Calculations
  const getSharedRankComp = (index: number, list: Student[]) => {
    if (index === 0) return 1;
    let rank = 1;
    for (let i = 1; i <= index; i++) {
      const prevVal = getAlunoPontosComp(list[i - 1]);
      const currVal = getAlunoPontosComp(list[i]);
      if (currVal < prevVal) {
        rank = i + 1;
      }
    }
    return rank;
  };

  // Frequency 30 Days Calculation
  const calculate30DaysPresence = (student?: Student | null) => {
    const target = student || inspectedStudent;
    if (!target) return '0%';
    const checkinList = !student && effectiveCheckins.length > 0 ? effectiveCheckins : (target.checkins || []);
    if (!checkinList.length) return '0%';
    const spInfo = getSaoPauloDateInfo();
    const hoje = new Date(spInfo.year, spInfo.month - 1, spInfo.day);
    const data30DiasAtras = new Date(hoje);
    data30DiasAtras.setDate(hoje.getDate() - 30);

    const treinosUltimos30Dias = checkinList.filter((c: string) => {
      const dataTreino = new Date(c);
      return dataTreino >= data30DiasAtras && dataTreino <= hoje;
    }).length;

    const totalAulasEstimadas = 12; // Média estimada de 3 aulas por semana em 4 semanas
    const porcentagem = Math.min(100, Math.round((treinosUltimos30Dias / totalAulasEstimadas) * 100));
    return `${porcentagem}%`;
  };

  // My rank placement in Competition and Frequency
  const myCompIndex = sortedComp.findIndex((a) => a.id === inspectedStudent?.id);
  const myLeaderboardRank = myCompIndex >= 0 ? getSharedRankComp(myCompIndex, sortedComp) : null;

  // Posição e dados de frequência do aluno inspecionado calculados a partir de allRankedStudents (que já respeita rankingCriterio e filtro de mês)
  const myRankedItem = useMemo(() => {
    if (!inspectedStudent?.id) return null;
    return allRankedStudents.find((s) => s.alunoId === inspectedStudent.id) || null;
  }, [allRankedStudents, inspectedStudent]);

  const myFreqSharedRank = myRankedItem?.posicao ?? null;

  const myCurrentTreinosCount = useMemo(() => {
    if (!myRankedItem) return 0;
    if (rankingCriterio === 'frequencia_mes') {
      return myRankedItem.treinosMesAtual;
    }
    return myRankedItem.totalTreinos;
  }, [myRankedItem, rankingCriterio]);

  // Achievement Filter
  const [achievementCatFilter, setAchievementCatFilter] = useState<string>('todas');
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementItem | null>(null);

  // New Goal Modal State
  const [showNewGoalModal, setShowNewGoalModal] = useState(false);
  const [newGoalTitulo, setNewGoalTitulo] = useState('');
  const [newGoalDescricao, setNewGoalDescricao] = useState('');
  const [newGoalTipo, setNewGoalTipo] = useState<'semanal' | 'mensal' | 'competicao' | 'graduacao' | 'personalizada'>('semanal');
  const [newGoalAlvo, setNewGoalAlvo] = useState<number>(3);
  const [newGoalUnidade, setNewGoalUnidade] = useState<string>('treinos');
  const [newGoalXP, setNewGoalXP] = useState<number>(150);

  // Add Medal Modal State (for Admin/Professor)
  const [showAddMedalModal, setShowAddMedalModal] = useState(false);
  const [medalType, setMedalType] = useState<'ouro' | 'prata' | 'bronze'>('ouro');
  const [medalEvento, setMedalEvento] = useState('');

  const handleCreateGoalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem criar metas.');
      return;
    }
    if (!newGoalTitulo.trim() || !inspectedStudent) return;

    const newGoal: StudentGoalItem = {
      id: `goal-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      alunoId: inspectedStudent.id,
      alunoNome: inspectedStudent.nome,
      titulo: newGoalTitulo.trim(),
      descricao: newGoalDescricao.trim() || undefined,
      tipo: newGoalTipo,
      metaAlvo: Number(newGoalAlvo) || 1,
      progressoAtual: 0,
      unidade: newGoalUnidade,
      dataInicio: new Date().toISOString().split('T')[0],
      dataLimite: newGoalTipo === 'semanal' ? 'Fim da Semana' : newGoalTipo === 'mensal' ? 'Fim do Mês' : 'A Combinar',
      status: 'em_andamento',
      recompensaXP: Number(newGoalXP) || 100,
      automatica: false,
      criadoPor: currentUser?.tipo || 'admin',
    };

    try {
      const res = await authFetch('/api/cloudsql/gamificacao/goals/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newGoal),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        showError('Erro ao Salvar Meta', data?.error || 'Falha no servidor ao salvar meta.');
        return;
      }

      const saved = data.goal || newGoal;
      setCustomGoals((prev) => [saved, ...prev.filter((g) => g.id !== saved.id)]);
      if (onSaveGoal) onSaveGoal(saved);

      setShowNewGoalModal(false);
      setNewGoalTitulo('');
      setNewGoalDescricao('');
      showSuccess('Meta Criada!', `A meta "${saved.titulo}" foi cadastrada com sucesso para o atleta.`);
    } catch (err: any) {
      console.error('[Gamification] Goal save error:', err);
      showError('Erro de Conexão', err?.message || String(err));
    }
  };

  const handleCompleteGoalClick = async (goalId: string) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem concluir metas manualmente.');
      return;
    }
    if (!inspectedStudent) return;

    try {
      const res = await authFetch('/api/cloudsql/gamificacao/goals/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goalId, alunoId: inspectedStudent.id }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        showError('Erro ao Concluir Meta', data?.error || 'Falha no servidor ao concluir meta.');
        return;
      }

      if (data.balances) {
        setLedgerBalances(data.balances);
      }
      if (data.goal) {
        setCustomGoals((prev) => prev.map((g) => (g.id === goalId ? { ...g, ...data.goal } : g)));
      }
      if (onCompleteGoal) onCompleteGoal(goalId, inspectedStudent.id);
      showSuccess('Meta Concluída!', 'Meta marcada como concluída e XP creditado no saldo do atleta.');
    } catch (err: any) {
      console.error('[Gamification] Goal complete notice:', err);
      showError('Erro ao Concluir Meta', err?.message || String(err));
    }
  };

  const handleRevokeGoalClick = async (goalId: string) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem reverter conclusões de metas.');
      return;
    }
    if (!inspectedStudent) return;

    try {
      const res = await authFetch('/api/cloudsql/gamificacao/goals/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goalId, alunoId: inspectedStudent.id }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        showError('Erro ao Reverter Meta', data?.error || 'Falha no servidor ao reverter meta.');
        return;
      }

      if (data.balances) {
        setLedgerBalances(data.balances);
      }
      if (data.goal) {
        setCustomGoals((prev) => prev.map((g) => (g.id === goalId ? { ...g, ...data.goal } : g)));
      }
      showSuccess('Conclusão Revertida!', 'A meta voltou ao status em andamento e o XP foi estornado.');
    } catch (err: any) {
      console.error('[Gamification] Goal revoke notice:', err);
      showError('Erro ao Reverter Meta', err?.message || String(err));
    }
  };

  const handleDeleteGoalClick = async (goalId: string) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem excluir metas.');
      return;
    }
    if (!inspectedStudent) return;
    const confirmed = await showConfirmation({
      title: 'Excluir Meta Personalizada?',
      message: 'Deseja realmente excluir esta meta personalizada do atleta? Se a meta tiver histórico no Ledger, ela será arquivada preservando a rastreabilidade contábil.',
      confirmLabel: 'Excluir Meta',
      cancelLabel: 'Cancelar',
      destructive: true,
      category: 'CONFIRMAÇÃO',
    });
    if (!confirmed) return;

    try {
      const res = await authFetch('/api/cloudsql/gamificacao/goals/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goalId, alunoId: inspectedStudent.id }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        showError('Erro ao Excluir Meta', data?.error || 'Falha no servidor ao excluir meta.');
        return;
      }
      setCustomGoals((prev) => prev.filter((g) => g.id !== goalId));
      showSuccess('Meta Removida', 'A meta personalizada foi removida com sucesso.');
    } catch (err: any) {
      console.error('[Gamification] Goal delete notice:', err);
      showError('Erro ao Excluir Meta', err?.message || String(err));
    }
  };

  // Fetch custom goals, achievements, confirmed checkins, pending checkins count, and live student stats whenever the inspected student changes
  const loadStudentGamificationData = useCallback(async (targetId?: number | string) => {
    const aid = targetId || baseInspectedStudent?.id;
    if (!aid) return;
    try {
      const [resAluno, resLedger] = await Promise.all([
        authFetch(`/api/cloudsql/gamificacao/aluno/${aid}`),
        authFetch(`/api/cloudsql/gamificacao/ledger/${aid}`),
      ]);
      const data = await parseJsonSafe(resAluno);
      if (data?.success) {
        if (data.balances && typeof data.balances === 'object') {
          setLedgerBalances(data.balances);
        }
        if (Array.isArray(data.goals)) {
          setCustomGoals(data.goals);
        }
        if (Array.isArray(data.achievements)) {
          setCustomAchievements(data.achievements);
        }
        if (Array.isArray(data.checkins)) {
          setFetchedCheckins(data.checkins);
        }
        if (typeof data.checkinsPendentesCount === 'number') {
          setFetchedCheckinsPendentesCount(data.checkinsPendentesCount);
        } else {
          setFetchedCheckinsPendentesCount(0);
        }
        if (data.aluno && typeof data.aluno === 'object') {
          const activeMedalhas = Array.isArray(data.medalhas) && data.medalhas.length > 0
            ? data.medalhas.filter((m: any) => m.status !== 'revogada')
            : (Array.isArray(data.aluno.historicoMedalhas) ? data.aluno.historicoMedalhas : []);
          setFetchedStudentData({
            ...data.aluno,
            historicoMedalhas: activeMedalhas,
          });
        }
      }
      if (resLedger.ok) {
        const ledgerData = await parseJsonSafe(resLedger);
        if (ledgerData?.success && Array.isArray(ledgerData.entries)) {
          setAlunoLedgerEntries(ledgerData.entries);
        }
      }
    } catch (err) {
      console.warn('[Gamification] Student data load notice:', err);
    }
  }, [baseInspectedStudent?.id]);

  useEffect(() => {
    if (!baseInspectedStudent?.id) {
      setCustomGoals([]);
      setCustomAchievements([]);
      setFetchedCheckins([]);
      setFetchedCheckinsPendentesCount(0);
      setFetchedStudentData(null);
      setLedgerBalances(null);
      setAlunoLedgerEntries([]);
      return;
    }
    setCustomGoals([]);
    setCustomAchievements([]);
    setFetchedCheckins([]);
    setFetchedCheckinsPendentesCount(0);
    setFetchedStudentData(null);
    setLedgerBalances(null);
    setAlunoLedgerEntries([]);
    loadStudentGamificationData(baseInspectedStudent.id);
  }, [baseInspectedStudent?.id, loadStudentGamificationData]);

  // Listener para sincronizar os dados do aluno inspecionado quando qualquer alteração contábil ocorrer
  useEffect(() => {
    const handleGamificationUpdated = (e: any) => {
      const detailAlunoId = e?.detail?.alunoId;
      if (baseInspectedStudent?.id && (!detailAlunoId || String(detailAlunoId) === String(baseInspectedStudent.id))) {
        loadStudentGamificationData(baseInspectedStudent.id);
      }
    };
    window.addEventListener('arena_gamification_updated', handleGamificationUpdated);
    return () => {
      window.removeEventListener('arena_gamification_updated', handleGamificationUpdated);
    };
  }, [baseInspectedStudent?.id, loadStudentGamificationData]);

  const handleGrantAchievement = async (ach: AchievementItem) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem conceder conquistas.');
      return;
    }
    if (!inspectedStudent) return;

    try {
      const res = await authFetch('/api/cloudsql/gamificacao/achievements/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: ach.id,
          alunoId: inspectedStudent.id,
          pontosXP: ach.pontosXP || 100,
          titulo: ach.titulo,
        }),
      });

      const data = await parseJsonSafe(res);
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.details || 'Falha ao desbloquear conquista no servidor');
      }

      const serverAch = data.achievement || {
        ...ach,
        alunoId: inspectedStudent.id,
        desbloqueado: true,
        progressoAtual: ach.progressoTotal,
        dataDesbloqueio: new Date().toISOString(),
      };

      setCustomAchievements((prev) => {
        const without = prev.filter((a) => !(a.id === ach.id && String(a.alunoId) === String(inspectedStudent.id)));
        return [...without, serverAch];
      });

      if (data.balances) {
        const novoXp = data.balances.xpProgressaoValido ?? data.balances.xpDisponivel ?? data.balances.xpTotal;
        setFetchedStudentData((prev) => ({
          ...(prev || {}),
          xpTotal: novoXp,
          nivel: data.balances.nivel ?? prev?.nivel ?? inspectedStudent?.nivel,
        }));
        setLedgerBalances(data.balances);
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('arena_gamification_updated', { detail: { alunoId: inspectedStudent.id } }));
      }

      if (currentUser?.tipo === 'admin') {
        loadAdminLedger();
      }

      showSuccess(
        'Conquista Desbloqueada!',
        `A conquista "${ach.titulo}" foi concedida para ${inspectedStudent.nome} (+${ach.pontosXP || 100} XP creditados no Ledger).`
      );
    } catch (err: any) {
      console.error('[Gamification] Grant achievement error:', err);
      showError('Erro ao Conceder Conquista', err?.message || String(err));
    }
  };

  const handleOpenRevokeAchievementModal = (ach: AchievementItem) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem revogar conquistas.');
      return;
    }
    if (!inspectedStudent) return;
    setAchievementToRevoke(ach);
    setRevokeMotivo('Revogação manual por administrador');
  };

  const handleConfirmRevokeAchievement = async () => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem revogar conquistas.');
      return;
    }
    if (!achievementToRevoke || !inspectedStudent) return;
    const cleanMotivo = revokeMotivo.trim();
    if (!cleanMotivo) {
      showWarning('Motivo Obrigatório', 'Por favor, informe o motivo da revogação da conquista.');
      return;
    }

    setIsRevokingAchievement(true);
    try {
      const res = await authFetch('/api/cloudsql/gamificacao/achievements/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: achievementToRevoke.id,
          alunoId: inspectedStudent.id,
          motivo: cleanMotivo,
        }),
      });

      const data = await parseJsonSafe(res);
      if (!res.ok || data.success === false) {
        throw new Error(data.error || data.details || 'Falha ao revogar conquista no servidor');
      }

      const lockedAch: AchievementItem = data.achievement || {
        ...achievementToRevoke,
        alunoId: inspectedStudent.id,
        desbloqueado: false,
        status: 'revogada',
        progressoAtual: 0,
        dataDesbloqueio: undefined,
      };

      setCustomAchievements((prev) => {
        const without = prev.filter((a) => !(a.id === achievementToRevoke.id && String(a.alunoId) === String(inspectedStudent.id)));
        return [...without, lockedAch];
      });

      if (data.balances) {
        const novoXp = data.balances.xpProgressaoValido ?? data.balances.xpDisponivel ?? data.balances.xpTotal;
        setFetchedStudentData((prev) => ({
          ...(prev || {}),
          xpTotal: novoXp,
          nivel: data.balances.nivel ?? prev?.nivel ?? inspectedStudent?.nivel,
        }));
        setLedgerBalances(data.balances);
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('arena_gamification_updated', { detail: { alunoId: inspectedStudent.id } }));
      }

      if (currentUser?.tipo === 'admin') {
        loadAdminLedger();
      }

      const achNome = achievementToRevoke.titulo || 'Conquista';
      setAchievementToRevoke(null);
      setRevokeMotivo('Revogação manual por administrador');

      showSuccess(
        'Conquista Revogada!',
        `A conquista "${achNome}" foi revogada com sucesso. O lançamento de estorno de XP foi gravado no Ledger contábil.`
      );
    } catch (err: any) {
      console.error('[Gamification] Revoke achievement error:', err);
      showError('Erro ao Revogar Conquista', err?.message || String(err));
    } finally {
      setIsRevokingAchievement(false);
    }
  };

  const handleOpenAdjustMedals = () => {
    if (!inspectedStudent) return;
    const g = inspectedStudent.medalhasOuro || 0;
    const s = inspectedStudent.medalhasPrata || 0;
    const b = inspectedStudent.medalhasBronze || 0;
    const p = inspectedStudent.pontosCompeticao ?? (g * 300 + s * 200 + b * 150);
    setAdjustOuro(g);
    setAdjustPrata(s);
    setAdjustBronze(b);
    setAdjustPontos(p);
    setShowAdjustMedalsModal(true);
  };

  const handleSaveAdjustMedalsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedStudent) return;
    const currentOuro = inspectedStudent.medalhasOuro || 0;
    const currentPrata = inspectedStudent.medalhasPrata || 0;
    const currentBronze = inspectedStudent.medalhasBronze || 0;
    const currentPontos = inspectedStudent.pontosCompeticao || 0;

    const deltaOuro = Number(adjustOuro) - currentOuro;
    const deltaPrata = Number(adjustPrata) - currentPrata;
    const deltaBronze = Number(adjustBronze) - currentBronze;
    const deltaPontos = Number(adjustPontos) - currentPontos;

    if (onAjustarMedalhas) {
      const targetId = inspectedStudent.id;
      setShowAdjustMedalsModal(false);
      await onAjustarMedalhas(targetId, deltaOuro, deltaPrata, deltaBronze, deltaPontos);
      loadStudentGamificationData(targetId);
      return;
    }
    setShowAdjustMedalsModal(false);
  };

  const handleAddMedalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedStudent || !onAdicionarMedalha) return;
    const targetId = inspectedStudent.id;
    const eventName = medalEvento || 'Torneio Interno ACBJJ';
    setShowAddMedalModal(false);
    setMedalEvento('');
    await onAdicionarMedalha(targetId, medalType, eventName);
    loadStudentGamificationData(targetId);
  };

  // Admin Reward Handlers
  const handleOpenCreateReward = () => {
    setEditingReward(null);
    setFormTitulo('');
    setFormDescricao('');
    setFormNivel(1);
    setFormXP(100);
    setFormCategoria('reconhecimento');
    setFormIcone('🎁');
    setFormBadge('');
    setFormValorEstimado('');
    setFormRegrasResgate('');
    setFormLimiteEstoque('');
    setFormRegraTipo('AND');
    setFormAtivo(true);
    setShowRewardModal(true);
  };

  const handleOpenEditReward = (rew: RewardItem) => {
    setEditingReward(rew);
    setFormTitulo(rew.titulo);
    setFormDescricao(rew.descricao);
    setFormNivel(rew.nivelRequerido);
    setFormXP(rew.xpRequerido);
    setFormCategoria((rew.categoria as RewardCategory) || 'reconhecimento');
    setFormIcone(rew.icone || '🎁');
    setFormBadge(rew.badge || '');
    setFormValorEstimado(rew.valorEstimado || '');
    setFormRegrasResgate(rew.regrasResgate || '');
    setFormLimiteEstoque(
      rew.estoqueTotal !== null && rew.estoqueTotal !== undefined
        ? String(rew.estoqueTotal)
        : rew.limiteEstoque !== null && rew.limiteEstoque !== undefined
        ? String(rew.limiteEstoque)
        : ''
    );
    setFormRegraTipo(rew.regraTipo || 'AND');
    setFormAtivo(rew.ativo !== false);
    setShowRewardModal(true);
  };

  const handleSaveRewardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem criar ou editar recompensas.');
      return;
    }
    if (!formTitulo.trim() || !formDescricao.trim()) return;

    setIsSavingReward(true);
    const newId = editingReward ? editingReward.id : `rew-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    const parsedEstoque = formLimiteEstoque.trim() ? Math.max(0, Number(formLimiteEstoque)) : null;

    const rewardPayload: RewardItem = {
      id: newId,
      titulo: formTitulo.trim(),
      descricao: formDescricao.trim(),
      nivelRequerido: Number(formNivel) || 1,
      xpRequerido: Number(formXP) || 0,
      categoria: formCategoria,
      icone: formIcone || '🎁',
      badge: formBadge.trim() || undefined,
      valorEstimado: formValorEstimado.trim() || undefined,
      regrasResgate: formRegrasResgate.trim() || undefined,
      limiteEstoque: parsedEstoque,
      estoqueTotal: parsedEstoque,
      regraTipo: formRegraTipo,
      ativo: formAtivo,
      ordem: editingReward?.ordem !== undefined ? editingReward.ordem : rewardsList.length + 1,
    };

    // Optimistic UI Update
    setRewardsList((prev) => {
      if (editingReward) {
        return prev.map((r) => (r.id === editingReward.id ? { ...r, ...rewardPayload } : r));
      }
      return [...prev, rewardPayload];
    });

    try {
      await authFetch('/api/cloudsql/gamificacao/recompensas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rewardPayload),
      });
      fetchRewardsAndRedemptions();
      showSuccess('Recompensa Salva', `A recompensa "${rewardPayload.titulo}" foi salva com sucesso no catálogo.`);
    } catch (err) {
      console.warn('[Gamification] Save reward notice:', err);
    } finally {
      setIsSavingReward(false);
      setShowRewardModal(false);
    }
  };

  const handleToggleRewardAtivo = async (rew: RewardItem) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem alterar o status de recompensas.');
      return;
    }
    const novoStatus = !rew.ativo;
    setRewardsList((prev) => prev.map((r) => (r.id === rew.id ? { ...r, ativo: novoStatus } : r)));

    try {
      await authFetch(`/api/cloudsql/gamificacao/recompensas/${rew.id}/toggle-ativo`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: rew.id }),
      });
    } catch (err) {
      console.warn('[Gamification] Toggle reward notice:', err);
    }
  };

  const handleMoveRewardOrder = async (index: number, direction: 'up' | 'down') => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem reordenar recompensas.');
      return;
    }
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= rewardsList.length) return;

    const listCopy = [...rewardsList];
    const temp = listCopy[index];
    listCopy[index] = listCopy[targetIndex];
    listCopy[targetIndex] = temp;

    const reordered = listCopy.map((r, i) => ({ ...r, ordem: i + 1 }));
    setRewardsList(reordered);

    try {
      await authFetch('/api/cloudsql/gamificacao/recompensas/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedIds: reordered.map((r) => r.id) }),
      });
    } catch (err) {
      console.warn('[Gamification] Reorder notice:', err);
    }
  };

  const handleDeleteReward = (rew: RewardItem) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem excluir recompensas.');
      return;
    }
    setRewardToDelete(rew);
  };

  const handleConfirmDeleteReward = async () => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem excluir recompensas.');
      return;
    }
    if (!rewardToDelete) return;
    const rew = rewardToDelete;
    setIsDeletingReward(true);
    setRewardsList((prev) => prev.filter((r) => r.id !== rew.id));

    try {
      await authFetch(`/api/cloudsql/gamificacao/recompensas/${rew.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
      showSuccess('Recompensa Excluída', 'A recompensa foi removida do catálogo.');
    } catch (err) {
      console.warn('[Gamification] Delete reward notice:', err);
    } finally {
      setIsDeletingReward(false);
      setRewardToDelete(null);
    }
  };

  const handleResgatarRecompensa = async (rewId: string) => {
    const targetReward = rewardsList.find((r) => r.id === rewId);
    if (!targetReward) return;
    const targetStudentObj = inspectedStudent || (currentStudent || null);
    if (!targetStudentObj) {
      showWarning('Nenhum Atleta Selecionado', 'Selecione um atleta para solicitar o resgate.');
      return;
    }

    const currentNivel = profile?.nivel || 1;
    const currentXpDisp = profile?.xpDisponivel !== undefined ? profile.xpDisponivel : (profile?.xpTotal || 0);

    const meetsLevel = currentNivel >= targetReward.nivelRequerido;
    const meetsXP = currentXpDisp >= targetReward.xpRequerido;
    const isOr = targetReward.regraTipo === 'OR';
    const isEligible = isOr ? (meetsLevel || meetsXP) : (meetsLevel && meetsXP);

    if (!isEligible) {
      if (isOr) {
        showWarning(
          'Requisitos Não Atendidos',
          `Esta recompensa requer Nível ${targetReward.nivelRequerido} OU ${targetReward.xpRequerido} XP Disponíveis. O atleta possui Nível ${currentNivel} e ${currentXpDisp} XP Disponíveis.`
        );
      } else {
        showWarning(
          'Requisitos Não Atendidos',
          `Esta recompensa requer Nível ${targetReward.nivelRequerido} E ${targetReward.xpRequerido} XP Disponíveis. O atleta possui Nível ${currentNivel} e ${currentXpDisp} XP Disponíveis.`
        );
      }
      return;
    }

    if (targetReward.estoqueDisponivel !== undefined && targetReward.estoqueDisponivel !== null && targetReward.estoqueDisponivel <= 0) {
      showWarning('Estoque Esgotado', 'Esta recompensa está com estoque esgotado no momento.');
      return;
    }

    const confirmed = await showConfirmation({
      title: 'Confirmar Solicitação de Resgate?',
      message: `Deseja solicitar o resgate de "${targetReward.titulo}" por ${targetReward.xpRequerido} XP Disponíveis? O valor ficará reservado até a aprovação e entrega oficial.`,
      confirmLabel: 'Confirmar Resgate',
      cancelLabel: 'Cancelar',
      destructive: false,
      category: 'CONFIRMAÇÃO',
    });
    if (!confirmed) return;

    try {
      const res = await authFetch('/api/cloudsql/gamificacao/recompensas/resgatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recompensaId: rewId,
          alunoId: targetStudentObj.id,
          alunoNome: targetStudentObj.nome,
          alunoCpf: targetStudentObj.cpf || '',
        }),
      });
      const data = await parseJsonSafe(res);

      if (!res.ok || !data?.success) {
        showError('Erro no Resgate', data?.error || 'Não foi possível processar o resgate. Verifique o saldo de XP e o estoque.');
        return;
      }

      if (data?.resgate) {
        setRedemptionsList((prev) => [data.resgate, ...prev.filter((r) => r.id !== data.resgate.id)]);
      }
      if (data?.balances) {
        setLedgerBalances(data.balances);
      }
      fetchRewardsAndRedemptions();

      showSuccess(
        'Resgate Solicitado com Sucesso!',
        `Reconhecimento "${targetReward.titulo}" solicitado para o atleta ${targetStudentObj.nome}. A equipe foi notificada para providenciar a entrega.`
      );
    } catch (err) {
      console.warn('[Gamification] Redemption notice:', err);
      showError('Erro de Conexão', 'Não foi possível se comunicar com o servidor ao processar o resgate.');
    }
  };

  const handleUpdateRedemptionStatus = async (
    redemptionId: string,
    novoStatus: StatusResgate,
    observacoes?: string
  ) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem alterar o status de solicitações de resgate.');
      return;
    }
    setRedemptionsList((prev) =>
      prev.map((rg) => (rg.id === redemptionId ? { ...rg, status: novoStatus, observacoes: observacoes || rg.observacoes } : rg))
    );

    try {
      const res = await authFetch(`/api/cloudsql/gamificacao/resgates/${redemptionId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: novoStatus,
          observacoes,
          atendidoPor: currentUser?.nome || 'Administração ACBJJ',
        }),
      });
      const data = await parseJsonSafe(res);
      if (data?.balances) {
        setLedgerBalances(data.balances);
      }
      fetchRewardsAndRedemptions();
    } catch (err) {
      console.warn('[Gamification] Update redemption status notice:', err);
    }
  };

  const handleOpenRejectModal = (redemptionId: string) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem recusar resgates.');
      return;
    }
    setRejectRedemptionId(redemptionId);
    setRejectMotivo('');
    setShowRejectModal(true);
  };

  const handleConfirmReject = async () => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem recusar resgates.');
      return;
    }
    if (!rejectRedemptionId) return;
    if (!rejectMotivo.trim() || rejectMotivo.trim().length < 3) {
      showWarning('Motivo Obrigatório', 'Por favor, informe o motivo detalhado da recusa (mínimo 3 caracteres).');
      return;
    }

    setIsRejecting(true);
    try {
      await handleUpdateRedemptionStatus(rejectRedemptionId, 'recusado', rejectMotivo.trim());
      setShowRejectModal(false);
      setRejectRedemptionId(null);
      setRejectMotivo('');
      showSuccess('Resgate Recusado', 'A solicitação foi recusada e o saldo de XP foi restaurado para o atleta.');
    } finally {
      setIsRejecting(false);
    }
  };

  const handleEstornoResgate = async (redemptionId: string) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem estornar resgates.');
      return;
    }
    const targetRedemption = redemptionsList.find((r) => r.id === redemptionId);
    if (!targetRedemption) return;
    if (targetRedemption.status === 'estornado' || targetRedemption.status === 'cancelado') {
      showWarning('Status Incompatível', 'Esta solicitação já se encontra estornada ou cancelada.');
      return;
    }

    const confirmed = await showConfirmation({
      title: 'Estornar Solicitação de Resgate?',
      message: `Deseja estornar esta solicitação de resgate de "${targetRedemption.recompensaTitulo || 'Recompensa'}"? O XP será estornado no Ledger contábil e o item retornará ao estoque.`,
      confirmLabel: 'Confirmar Estorno',
      cancelLabel: 'Voltar',
      destructive: false,
      category: 'CONFIRMAÇÃO',
    });
    if (!confirmed) return;

    setRedemptionsList((prev) =>
      prev.map((rg) => (rg.id === redemptionId ? { ...rg, status: 'estornado', observacoes: (rg.observacoes ? `${rg.observacoes} - ` : '') + 'Estornado pela Administração' } : rg))
    );

    try {
      const res = await authFetch('/api/cloudsql/gamificacao/resgates/estorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: redemptionId, motivo: 'Estorno administrativo solicitado via painel' }),
      });
      const data = await parseJsonSafe(res);
      if (data?.balances) {
        setLedgerBalances(data.balances);
      }
      fetchRewardsAndRedemptions();
      showSuccess('Estorno Concluído', 'O resgate foi estornado com sucesso no Ledger e o item voltou ao estoque.');
    } catch (err) {
      console.warn('[Gamification] Estorno redemption notice:', err);
    }
  };

  // Load Admin Ledger Audit Entries
  const loadAdminLedger = async () => {
    if (!isAdmin) return;
    setIsLoadingLedger(true);
    try {
      const url = adminLedgerFilterAluno && adminLedgerFilterAluno !== 'todos'
        ? `/api/cloudsql/gamificacao/ledger/${adminLedgerFilterAluno}`
        : '/api/cloudsql/gamificacao/ledger';
      const res = await authFetch(url);
      const data = await parseJsonSafe(res);
      if (data?.success && Array.isArray(data.entries)) {
        setAdminLedgerEntries(data.entries);
      }
    } catch (err) {
      console.warn('[Gamification] Admin ledger load error:', err);
    } finally {
      setIsLoadingLedger(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'auditoria' && isAdmin) {
      loadAdminLedger();
    }
  }, [activeTab, adminLedgerFilterAluno, isAdmin]);

  // Open Manual XP Adjustment Modal (Admin only)
  const handleOpenManualAdjustmentModal = () => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem realizar ajustes manuais no ledger.');
      return;
    }
    setAdjAlunoId(inspectedStudent ? String(inspectedStudent.id) : (alunos[0] ? String(alunos[0].id) : ''));
    setAdjDeltaXp(50);
    setAdjNatureza('CREDITO');
    setAdjCategoria('bonificacao');
    setAdjMotivo('');
    setShowManualAdjustmentModal(true);
  };

  // Submit Manual XP Adjustment (Admin only)
  const handleSubmitManualAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem registrar ajustes no Ledger.');
      return;
    }
    if (!adjAlunoId) {
      showWarning('Campo Obrigatório', 'Selecione o atleta que receberá o ajuste.');
      return;
    }
    if (!adjMotivo.trim() || adjMotivo.trim().length < 5) {
      showWarning('Motivo Inválido', 'O motivo é obrigatório e deve ter pelo menos 5 caracteres.');
      return;
    }
    const val = Number(adjDeltaXp);
    if (isNaN(val) || val <= 0) {
      showWarning('Valor Inválido', 'O valor de XP deve ser um número positivo.');
      return;
    }
    if (val < 50) {
      showWarning('Valor Mínimo', 'O valor mínimo para ajuste manual é 50 XP.');
      return;
    }
    if (val % 50 !== 0) {
      showWarning(
        'Intervalo de 50 em 50',
        'A quantidade de XP deve ser autorizada de 50 em 50 (ex: 50, 100, 150, 200, 250, 300, 350, 400...).'
      );
      return;
    }

    const finalDelta = adjNatureza === 'CREDITO' ? val : -val;
    const targetStudentObj = alunos.find((a) => String(a.id) === String(adjAlunoId));

    const confirmed = await showConfirmation({
      title: 'Confirmar Ajuste Manual no Ledger?',
      message: `Deseja registrar ${finalDelta > 0 ? '+' : ''}${finalDelta} XP para o atleta ${targetStudentObj?.nome || adjAlunoId}? Esta operação tem impacto contábil imediato no XP Ledger.`,
      confirmLabel: 'Aplicar Ajuste Contábil',
      cancelLabel: 'Cancelar',
      destructive: finalDelta < 0,
      category: 'CONFIRMAÇÃO',
    });
    if (!confirmed) return;

    setIsApplyingAdjustment(true);
    try {
      const res = await authFetch('/api/cloudsql/gamificacao/ledger/ajuste', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alunoId: adjAlunoId,
          deltaXp: finalDelta,
          natureza: adjNatureza === 'CREDITO' ? 'CREDITO_PROGRESSAO' : 'ESTORNO_ADMINISTRATIVO',
          motivo: adjMotivo.trim(),
          categoria: adjCategoria,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        showError('Erro no Ajuste', data?.error || 'Erro ao registrar ajuste manual no Ledger.');
        return;
      }

      if (inspectedStudent && String(inspectedStudent.id) === String(adjAlunoId) && data.balances) {
        setLedgerBalances(data.balances);
      }

      showSuccess(
        'Ajuste Registrado!',
        `Ajuste de ${finalDelta > 0 ? '+' : ''}${finalDelta} XP registrado com sucesso no Ledger.`
      );
      setShowManualAdjustmentModal(false);
      loadAdminLedger();
    } catch (err) {
      console.warn('[Gamification] Manual adjustment error:', err);
      showError('Erro de Conexão', 'Falha ao registrar ajuste manual.');
    } finally {
      setIsApplyingAdjustment(false);
    }
  };

  // Run Ledger Reconciliation (Audit / Consistency check)
  const handleRunReconcile = async (dryRun: boolean = true) => {
    if (!isAdmin) {
      showWarning('Acesso Negado', 'Somente administradores podem executar reconciliação.');
      return;
    }
    setIsRunningReconcile(true);
    try {
      let res = await authFetch('/api/cloudsql/gamificacao/ledger/reconciliar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun }),
      });
      if (!res.ok && res.status === 404) {
        res = await authFetch('/api/cloudsql/gamificacao/reconciliar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dryRun }),
        });
      }
      const data = await parseJsonSafe(res);
      if (data?.success) {
        setReconcileReport(data.report);
        setShowReconcileReportModal(true);
        if (!dryRun) {
          loadAdminLedger();
          // Atualizar ranking e dados dos alunos
          fetchOfficialRanking();
          showSuccess('Reconciliação Concluída', `${data.report?.acoesExecutadas?.lancamentosInseridos || 0} lançamentos inseridos com sucesso.`);
        }
      } else {
        showError('Erro na Reconciliação', data?.error || 'Erro ao reconciliar ledger.');
      }
    } catch (err) {
      console.warn('[Gamification] Reconcile error:', err);
      showError('Erro de Conexão', 'Falha ao conectar com o serviço de reconciliação.');
    } finally {
      setIsRunningReconcile(false);
    }
  };

  const navTabs: Array<{ id: GamificacaoSubTab; label: string; icon: any }> = [
    { id: 'visao_geral', label: 'Visão Geral', icon: TrendingUp },
    { id: 'ranking', label: 'Ranking & Competições', icon: Trophy },
    { id: 'conquistas', label: 'Conquistas', icon: Award },
    { id: 'metas', label: 'Metas', icon: Target },
    { id: 'recompensas', label: 'Gratificações & Recompensas', icon: Gift },
    ...(currentUser?.tipo === 'admin'
      ? [{ id: 'auditoria' as GamificacaoSubTab, label: 'Auditoria & Ledger', icon: Shield }]
      : []),
  ];

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Header & Unified Sub-Tabs Navigation */}
      <div className="bg-[#141414] p-4 sm:p-5 rounded-3xl border border-neutral-800 shadow-xl flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-gradient-to-br from-orange-500 to-red-600 rounded-2xl shadow-lg shadow-orange-500/20 text-white shrink-0">
            <Zap className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight uppercase">
                Gamificação, Metas & Conquistas
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30">
                ACBJJ PRO
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Central Unificada de Desempenho, Competições, Pódios, Níveis de XP e Frequência
            </p>
          </div>
        </div>

        {/* 7 Unified Sub-Tabs Buttons */}
        <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap items-center gap-1.5 bg-neutral-900/90 p-1.5 rounded-2xl border border-neutral-800 w-full xl:w-auto">
          {navTabs.map((tab, idx) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer text-center ${
                  idx === navTabs.length - 1 ? 'col-span-2 sm:col-span-1' : ''
                } ${
                  active
                    ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md shadow-orange-500/20'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Admin / Professor Student Inspector */}
      {isTeacherOrAdmin && !isAlunoDirectMode && alunos.length > 0 && activeTab !== 'ranking' && activeTab !== 'competicao' && (
        <div className="bg-neutral-900/80 p-4 rounded-2xl border border-neutral-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs shadow-lg">
          <div className="flex items-center gap-2.5 text-neutral-200">
            <div className="p-2 bg-orange-500/10 rounded-xl border border-orange-500/20 text-orange-400">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <span className="font-extrabold uppercase tracking-wider block text-white text-[11px]">
                Atleta Inspecionado
              </span>
              <span className="text-[10px] text-neutral-400">
                Selecione o aluno para auditar XP, medalhas, histórico e conquistas
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {turmasDisponiveis.length > 1 && (
              <div className="relative w-full sm:w-44">
                <select
                  value={turmaFilter}
                  onChange={(e) => handleTurmaFilterChange(e.target.value)}
                  className="bg-[#1c1c1c] border border-neutral-750 text-neutral-300 rounded-xl px-3 py-2 text-xs font-semibold outline-none focus:border-orange-500 transition w-full cursor-pointer shadow-inner"
                  title="Filtrar atletas por turma"
                >
                  <option value="todas">Todas as Turmas</option>
                  {turmasDisponiveis.map((t) => (
                    <option key={t} value={t}>
                      {String(t).toLowerCase().startsWith('turma') ? t : `Turma: ${t}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative flex-1 md:w-80" ref={studentDropdownRef}>
              <button
                type="button"
                onClick={() => setIsStudentDropdownOpen((prev) => !prev)}
                className="bg-[#1c1c1c] border border-neutral-700 hover:border-orange-500/70 text-white rounded-xl px-3.5 py-2 text-xs font-bold outline-none transition w-full flex items-center justify-between gap-2 shadow-inner text-left"
                title="Clique para pesquisar ou trocar o atleta inspecionado"
              >
                <div className="flex items-center gap-2 truncate">
                  <UserIcon className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span className="truncate">
                    {inspectedStudent ? `${inspectedStudent.nome} • ${inspectedStudent.faixa || 'Branca'}` : 'Selecione um atleta'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {inspectedStudent && (
                    <span className="text-[10px] font-black bg-orange-500/20 text-orange-400 border border-orange-500/30 px-1.5 py-0.5 rounded">
                      {inspectedStudent.pontosCompeticao || 0} pts
                    </span>
                  )}
                  <ChevronDown className={`w-3.5 h-3.5 text-neutral-400 transition-transform duration-200 ${isStudentDropdownOpen ? 'rotate-180 text-orange-400' : ''}`} />
                </div>
              </button>

              {isStudentDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[#181818] border border-neutral-700 rounded-2xl shadow-2xl overflow-hidden backdrop-blur-md">
                  <div className="p-2 border-b border-neutral-800 bg-[#141414]">
                    <div className="relative flex items-center">
                      <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 pointer-events-none" />
                      <input
                        type="text"
                        value={studentSearchTerm}
                        onChange={(e) => setStudentSearchTerm(e.target.value)}
                        placeholder="Buscar por nome ou faixa..."
                        autoFocus
                        className="w-full bg-[#202020] text-white text-xs rounded-lg pl-8 pr-3 py-1.5 border border-neutral-700 focus:border-orange-500 outline-none transition"
                      />
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto divide-y divide-neutral-800/60 custom-scrollbar">
                    {searchedInspectorStudents.length === 0 ? (
                      <div className="p-3 text-center text-xs text-neutral-500 font-medium">
                        Nenhum atleta encontrado para "{studentSearchTerm}".
                      </div>
                    ) : (
                      searchedInspectorStudents.map((a) => {
                        const isSelected = inspectedStudent?.id === a.id;
                        const pts = getAlunoPontosComp(a);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => {
                              setSelectedAdminStudentId(a.id);
                              setIsStudentDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition ${
                              isSelected
                                ? 'bg-orange-500/15 text-orange-400 font-black'
                                : 'text-neutral-200 hover:bg-neutral-800 hover:text-white font-semibold'
                            }`}
                          >
                            <span className="truncate">{a.nome}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] text-neutral-400">{a.faixa || 'Faixa Branca'}</span>
                              <span className="text-[10px] font-extrabold bg-neutral-800 text-neutral-300 px-1.5 py-0.5 rounded">
                                {pts} pts
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {fetchedCheckinsPendentesCount > 0 && (
              <div
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold shadow-sm"
                title={`${fetchedCheckinsPendentesCount} check-in(s) registrado(s) aguardando confirmação do professor`}
              >
                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
                <span>{fetchedCheckinsPendentesCount} pendente{fetchedCheckinsPendentesCount > 1 ? 's' : ''}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Empty / Loading State if no inspected student is available */}
      {(!inspectedStudent || alunos.length === 0) && (
        <div className="bg-[#141414] p-10 rounded-3xl border border-neutral-800 text-center space-y-3">
          <Info className="w-10 h-10 text-neutral-600 mx-auto animate-pulse" />
          <h4 className="text-sm font-bold text-neutral-300">Nenhum atleta selecionado para visualização</h4>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            Cadastre ou selecione um atleta na barra acima para acompanhar a evolução técnica, histórico de medalhas, ranking e conquistas no tatame.
          </p>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 1: VISÃO GERAL                                                        */}
      {/* ========================================================================= */}
      {activeTab === 'visao_geral' && profile && (
        <div className="space-y-6">
          {/* URGENT NEGATIVE XP WARNING BANNER */}
          {profile.xpTotal < 0 && (
            <div
              id="banner-xp-negativo-alerta"
              className="relative overflow-hidden p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-red-950/95 via-rose-950/90 to-red-950/95 border-2 border-red-500 shadow-[0_0_40px_rgba(239,68,68,0.55)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-pulse"
            >
              <div className="flex items-start sm:items-center gap-4">
                <div className="relative p-3.5 bg-red-600/30 text-red-400 rounded-2xl border border-red-500/60 shadow-lg shrink-0">
                  <AlertTriangle className="w-8 h-8 text-red-400 animate-bounce" />
                  <span className="absolute -top-1 -right-1 flex h-4 w-4">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-4 w-4 bg-red-500"></span>
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black uppercase tracking-wider animate-pulse shadow-sm">
                      URGENTE • PUNIÇÃO ATIVA
                    </span>
                    <h4 className="text-sm sm:text-base font-black text-red-100 tracking-wide uppercase">
                      XP NEGATIVO — REGULARIZE SUAS FALTAS
                    </h4>
                  </div>
                  <p className="text-xs text-red-200/90 mt-1 max-w-2xl leading-relaxed">
                    Seu saldo oficial de XP está negativo (<strong className="text-white font-black text-sm">{profile.xpTotal.toLocaleString('pt-BR')} XP</strong>) devido a penalidades de <strong>-100 XP por falta oficializada sem justificativa</strong>. Justifique ausências futuras dentro do prazo de 24h ou procure a coordenação para regularização.
                  </p>
                </div>
              </div>
              <button
                id="btn-ver-extrato-xp-negativo-banner"
                type="button"
                onClick={() => setIsXpLedgerModalOpen(true)}
                className="shrink-0 w-full md:w-auto px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black rounded-xl transition-all shadow-lg shadow-red-600/50 active:scale-95 cursor-pointer flex items-center justify-center gap-2"
              >
                <FileText className="w-4 h-4" />
                <span>Ver Extrato de Penalidades</span>
              </button>
            </div>
          )}

          {/* Level Progress Hero Card */}
          <div className={`relative overflow-hidden p-6 sm:p-8 rounded-3xl border shadow-2xl transition-all ${
            profile.xpTotal < 0
              ? 'bg-gradient-to-br from-[#220d0d] via-[#1a0f0f] to-[#120a0a] border-red-500/60 shadow-[0_0_30px_rgba(239,68,68,0.25)]'
              : 'bg-gradient-to-br from-[#1c1c1c] via-[#161616] to-[#0f0f0f] border-neutral-800'
          }`}>
            <div className={`absolute top-0 right-0 w-80 h-80 rounded-full blur-3xl pointer-events-none ${
              profile.xpTotal < 0 ? 'bg-red-600/15' : 'bg-orange-500/10'
            }`} />
            <div className="absolute bottom-0 left-0 w-60 h-60 bg-red-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              {/* Student Level & Badge */}
              <div className="flex items-center gap-4">
                <div className="relative">
                  <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center text-3xl sm:text-4xl shadow-xl border-2 ${
                    profile.xpTotal < 0
                      ? 'bg-gradient-to-br from-red-600 to-rose-700 shadow-red-600/40 border-red-400 animate-pulse'
                      : 'bg-gradient-to-br from-orange-500 to-red-600 shadow-orange-500/30 border-orange-400'
                  }`}>
                    {profile.nivelIcone || '🥋'}
                  </div>
                  <div className={`absolute -bottom-2 -right-2 bg-black font-black text-[10px] px-2 py-0.5 rounded-full border shadow-md ${
                    profile.xpTotal < 0 ? 'text-red-400 border-red-500/60' : 'text-orange-400 border-orange-500/50'
                  }`}>
                    LVL {profile.nivel}
                  </div>
                </div>
                <div>
                  <span className={`text-[10px] uppercase font-black tracking-widest block ${
                    profile.xpTotal < 0 ? 'text-red-400' : 'text-orange-400'
                  }`}>
                    Nível de Experiência no Tatame
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {profile.nivelTitulo}
                  </h3>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Atleta: <span className="text-neutral-200 font-bold">{profile.alunoNome}</span> • Faixa: {inspectedStudent?.faixa || 'Faixa Branca'}
                  </p>
                </div>
              </div>

              {/* Total Progression XP Card */}
              <div className={`p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 shrink-0 shadow-lg transition-all ${
                profile.xpTotal < 0
                  ? 'bg-red-950/90 border-2 border-red-500 shadow-[0_0_25px_rgba(239,68,68,0.4)] animate-pulse'
                  : 'bg-neutral-950/90 border border-orange-500/30'
              }`}>
                <div className="flex items-center gap-4">
                  <div className={`p-3 rounded-xl shrink-0 ${
                    profile.xpTotal < 0
                      ? 'bg-red-500/20 text-red-400 border border-red-500/50'
                      : 'bg-orange-500/15 text-orange-400 border border-orange-500/30'
                  }`}>
                    {profile.xpTotal < 0 ? <AlertTriangle className="w-6 h-6 animate-bounce" /> : <Zap className="w-6 h-6" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] uppercase font-black text-neutral-400 block tracking-wider">
                        XP de Progressão
                      </span>
                      {profile.xpTotal < 0 && (
                        <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-red-600 text-white animate-pulse">
                          NEGATIVO
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className={`text-2xl sm:text-3xl font-black ${
                        profile.xpTotal < 0
                          ? 'text-red-400 drop-shadow-[0_0_12px_rgba(239,68,68,0.8)]'
                          : 'text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-amber-300 to-yellow-400'
                      }`}>
                        {profile.xpTotal.toLocaleString('pt-BR')}
                      </span>
                      <span className={`text-xs font-bold ${profile.xpTotal < 0 ? 'text-red-400' : 'text-orange-400'}`}>
                        XP
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  id="btn-ver-extrato-xp-progressao"
                  type="button"
                  onClick={() => setIsXpLedgerModalOpen(true)}
                  className={`sm:ml-auto flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-extrabold rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer ${
                    profile.xpTotal < 0
                      ? 'bg-red-600/30 hover:bg-red-600/50 border border-red-500 text-red-200 hover:text-white'
                      : 'bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/40 hover:border-orange-500/60 text-orange-400 hover:text-orange-300'
                  }`}
                  title="Ver extrato detalhado de XP de Progressão auditado pelo livro-razão"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Ver Extrato</span>
                </button>
              </div>
            </div>

            {/* Official 4-Pillar Ledger Balance Grid */}
            <div className="relative z-10 grid grid-cols-2 md:grid-cols-4 gap-3 mt-6 pt-5 border-t border-neutral-800/80">
              <div 
                id="card-xp-progressao-pilar"
                onClick={() => setIsXpLedgerModalOpen(true)}
                className={`p-3.5 rounded-2xl cursor-pointer transition-all group relative ${
                  profile.xpTotal < 0
                    ? 'bg-red-950/40 border-2 border-red-500/80 shadow-[0_0_18px_rgba(239,68,68,0.3)] animate-pulse'
                    : 'bg-[#121212] border border-neutral-800/90 hover:border-orange-500/50'
                }`}
                title="Clique para ver o extrato detalhado de XP de Progressão"
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <div className="flex items-center gap-2">
                    {profile.xpTotal < 0 ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-red-400 group-hover:scale-110 transition-transform animate-bounce" />
                    ) : (
                      <Zap className="w-3.5 h-3.5 text-orange-400 group-hover:scale-110 transition-transform" />
                    )}
                    <span className={`text-[10px] font-black uppercase tracking-wider ${
                      profile.xpTotal < 0 ? 'text-red-400' : 'text-neutral-400 group-hover:text-orange-300'
                    }`}>
                      XP Progressão {profile.xpTotal < 0 ? '⚠️' : ''}
                    </span>
                  </div>
                  <span className={`text-[9px] font-bold opacity-80 group-hover:opacity-100 flex items-center gap-0.5 ${
                    profile.xpTotal < 0 ? 'text-red-400' : 'text-orange-400'
                  }`}>
                    Extrato →
                  </span>
                </div>
                <div className={`text-lg sm:text-xl font-black transition-colors ${
                  profile.xpTotal < 0
                    ? 'text-red-400'
                    : 'text-white group-hover:text-orange-400'
                }`}>
                  {profile.xpTotal.toLocaleString('pt-BR')}
                  <span className={`text-[10px] ml-1 ${profile.xpTotal < 0 ? 'text-red-400' : 'text-orange-400'}`}>XP</span>
                </div>
                <p className={`text-[9px] mt-0.5 ${
                  profile.xpTotal < 0 ? 'text-red-300 font-semibold' : 'text-neutral-500 group-hover:text-neutral-400'
                }`}>
                  {profile.xpTotal < 0 ? 'Penalidade de faltas ativa' : 'Ver origem dos lançamentos'}
                </p>
              </div>

              <div className="p-3.5 bg-[#121212] rounded-2xl border border-emerald-500/30">
                <div className="flex items-center gap-2 mb-1">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">XP Disponível</span>
                </div>
                <div className="text-lg sm:text-xl font-black text-emerald-300">
                  {(profile.xpDisponivel ?? profile.xpTotal).toLocaleString('pt-BR')}
                  <span className="text-[10px] text-emerald-400 ml-1">XP</span>
                </div>
                <p className="text-[9px] text-neutral-500 mt-0.5">Saldo livre para resgatar prêmios</p>
              </div>

              <div className="p-3.5 bg-[#121212] rounded-2xl border border-amber-500/30">
                <div className="flex items-center gap-2 mb-1">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">XP Reservado</span>
                </div>
                <div className="text-lg sm:text-xl font-black text-amber-300">
                  {(profile.xpReservado ?? 0).toLocaleString('pt-BR')}
                  <span className="text-[10px] text-amber-400 ml-1">XP</span>
                </div>
                <p className="text-[9px] text-neutral-500 mt-0.5">Em resgates pendentes de análise</p>
              </div>

              <div className="p-3.5 bg-[#121212] rounded-2xl border border-neutral-800/90">
                <div className="flex items-center gap-2 mb-1">
                  <Gift className="w-3.5 h-3.5 text-neutral-400" />
                  <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">XP Gasto</span>
                </div>
                <div className="text-lg sm:text-xl font-black text-neutral-300">
                  {(profile.xpGasto ?? 0).toLocaleString('pt-BR')}
                  <span className="text-[10px] text-neutral-400 ml-1">XP</span>
                </div>
                <p className="text-[9px] text-neutral-500 mt-0.5">Histórico de resgates concluídos</p>
              </div>
            </div>

            {/* Rule Explanatory Banner */}
            <div className="relative z-10 mt-3 p-3 bg-neutral-900/60 rounded-xl border border-neutral-800 flex items-center gap-2.5 text-[11px] text-neutral-400">
              <Info className="w-4 h-4 text-orange-400 shrink-0" />
              <span>
                <strong className="text-neutral-200">Regra Contábil Oficial:</strong> O XP de Progressão reflete toda a sua dedicação no tatame e <strong>nunca diminui com resgates</strong>. O nível esportivo do atleta é 100% preservado.
              </span>
            </div>

            {/* Level Progress Bar */}
            <div className="mt-5 pt-4 border-t border-neutral-800/80 space-y-2">
              <div className="flex justify-between items-center text-xs font-bold">
                <span className="text-neutral-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-yellow-400" />
                  Progresso para o Nível {profile.nivel + 1}
                </span>
                <span className="text-orange-400 font-mono">
                  {profile.xpNivelAtual} / {profile.xpProximoNivel} XP ({profile.progressoNivelPercent}%)
                </span>
              </div>
              <div className="w-full bg-neutral-900 h-3.5 rounded-full overflow-hidden p-0.5 border border-neutral-850 shadow-inner">
                <div
                  className="h-full bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-400 rounded-full transition-all duration-500 shadow-md shadow-orange-500/40"
                  style={{ width: `${Math.max(4, profile.progressoNivelPercent)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Quick Metrics Bento Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Streak / Chama */}
            <div className="bg-[#161616] p-4 rounded-2xl border border-orange-500/30 bg-gradient-to-br from-orange-500/5 to-transparent relative overflow-hidden flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-orange-400">Chama do Tatame</span>
                  <Flame className="w-5 h-5 text-orange-500 animate-bounce" />
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl sm:text-3xl font-black text-white">{profile.streakSemanas}</span>
                  <span className="text-xs font-bold text-neutral-400">sem. ativas</span>
                </div>
                <div className="flex items-center gap-2 mt-1 text-[10px] text-neutral-400 font-medium">
                  <span>Recorde: <strong>{profile.streakRecorde} sem.</strong></span>
                  <span>•</span>
                  <span>Dias: <strong>{profile.streakDias || 0}d</strong></span>
                </div>
              </div>

              <div className="mt-3 pt-2 border-t border-orange-500/20">
                {profile.treinosMesAtual >= 2 ? (
                  <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <CheckCircle className="w-3 h-3" /> Semana Atual: Ativa ✓
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <Clock className="w-3 h-3" /> Semana Atual: {profile.treinosMesAtual}/2 treinos
                  </span>
                )}
              </div>
            </div>

            {/* Treinos / Presenças */}
            <div className="bg-[#161616] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">Presenças Totais</span>
                  <CheckCircle className="w-5 h-5 text-emerald-500" />
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl sm:text-3xl font-black text-white">{profile.totalTreinos}</span>
                  <span className="text-xs font-bold text-neutral-400">confirmados</span>
                </div>
                <p className="text-[10px] text-neutral-400 mt-1">{profile.treinosMesAtual} no mês atual</p>
              </div>
              {fetchedCheckinsPendentesCount > 0 && (
                <div className="mt-3 pt-2 border-t border-amber-500/20 flex items-center justify-between text-[10px]">
                  <span className="text-amber-400 font-bold flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-400 animate-pulse" />
                    Pendente:
                  </span>
                  <span className="font-extrabold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    +{fetchedCheckinsPendentesCount} aguardando
                  </span>
                </div>
              )}
            </div>

            {/* Medalhas & Pontos de Competição */}
            <div className="bg-[#161616] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">Pódios & Competição</span>
                  <Trophy className="w-5 h-5 text-yellow-500" />
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl sm:text-3xl font-black text-white">{profile.totalMedalhas}</span>
                  <span className="text-xs font-bold text-neutral-400">pódios ({inspectedStudent?.pontosCompeticao || 0} pts)</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-bold mt-1 text-neutral-400">
                  <span className="text-yellow-400">🥇 {profile.medalhasOuro}</span>
                  <span className="text-neutral-300">🥈 {profile.medalhasPrata}</span>
                  <span className="text-amber-600">🥉 {profile.medalhasBronze}</span>
                </div>
              </div>
              {isTeacherOrAdmin && (
                <div className="mt-3 pt-2 border-t border-neutral-800 flex items-center gap-2">
                  {onAdicionarMedalha && (
                    <button
                      type="button"
                      onClick={() => setShowAddMedalModal(true)}
                      className="text-[10px] text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 cursor-pointer transition"
                    >
                      <Plus className="w-3 h-3" /> Medalha
                    </button>
                  )}
                  {onAjustarMedalhas && (
                    <button
                      type="button"
                      onClick={handleOpenAdjustMedals}
                      className="text-[10px] text-neutral-400 hover:text-neutral-200 font-bold flex items-center gap-1 ml-auto cursor-pointer transition"
                    >
                      <Sliders className="w-3 h-3" /> Ajustar
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Conquistas & Metas */}
            <div className="bg-[#161616] p-4 rounded-2xl border border-neutral-800 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-400">Conquistas & Metas</span>
                  <Award className="w-5 h-5 text-purple-400" />
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-2xl sm:text-3xl font-black text-white">
                    {profile.totalConquistasDesbloqueadas}
                  </span>
                  <span className="text-xs font-bold text-neutral-400">/ {profile.totalConquistasDisponiveis}</span>
                </div>
                <p className="text-[10px] text-neutral-400 mt-1">{profile.metasConcluidas} metas concluídas</p>
              </div>
              <div className="mt-3 pt-2 border-t border-neutral-800 text-[10px] text-neutral-500 font-medium">
                Desbloqueie conquistas para bônus de XP
              </div>
            </div>
          </div>

          {/* Official Ledger Extrato / History Timeline */}
          <div className="bg-[#141414] p-5 sm:p-6 rounded-3xl border border-neutral-800 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-neutral-850">
              <div className="flex items-center gap-2 text-orange-500">
                <History className="w-5 h-5" />
                <h4 className="text-sm font-black text-white uppercase tracking-wider">
                  Extrato Contábil & Linha do Tempo de XP
                </h4>
              </div>

              {/* Event Type Filter Chips */}
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: 'todas', label: 'Todas' },
                  { id: 'checkin', label: 'Treinos' },
                  { id: 'streak', label: 'Streaks' },
                  { id: 'medalha', label: 'Medalhas' },
                  { id: 'conquista', label: 'Conquistas' },
                  { id: 'meta', label: 'Metas' },
                  { id: 'resgate', label: 'Resgates' },
                  { id: 'estorno', label: 'Estornos' },
                  { id: 'ajuste', label: 'Ajustes' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setTimelineFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      timelineFilter === f.id
                        ? 'bg-orange-500 text-black font-black shadow-sm'
                        : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Entries Display: Prioritize official Ledger Entries, fallback to profile.historicoXP */}
            {alunoLedgerEntries && alunoLedgerEntries.length > 0 ? (
              <div className="space-y-2.5">
                {alunoLedgerEntries
                  .filter((entry) => {
                    if (timelineFilter === 'todas') return true;
                    const ev = (entry.tipoEvento || entry.evento || '').toLowerCase();
                    const cat = (entry.categoria || '').toLowerCase();
                    if (timelineFilter === 'checkin') return ev.includes('checkin') || cat.includes('frequencia') || cat.includes('presenca');
                    if (timelineFilter === 'streak') return ev.includes('streak') || cat.includes('streak');
                    if (timelineFilter === 'medalha') return ev.includes('medalha') || cat.includes('competicao');
                    if (timelineFilter === 'conquista') return ev.includes('conquista');
                    if (timelineFilter === 'meta') return ev.includes('meta');
                    if (timelineFilter === 'resgate') return ev.includes('resgate');
                    if (timelineFilter === 'estorno') return ev.includes('estorno') || ev.includes('reversao');
                    if (timelineFilter === 'ajuste') return ev.includes('ajuste') || cat.includes('ajuste');
                    return true;
                  })
                  .map((entry) => {
                    const delta = Number(entry.deltaXp) || 0;
                    const isCredit = (entry.natureza || '').includes('CREDITO') || delta > 0;
                    const eventStr = (entry.tipoEvento || entry.evento || '').toLowerCase();
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between p-3 bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-850 rounded-xl transition"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                              isCredit
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                : 'bg-red-500/10 border-red-500/30 text-red-400'
                            }`}
                          >
                            {eventStr.includes('checkin') ? (
                              <CheckCircle className="w-4 h-4 text-emerald-400" />
                            ) : eventStr.includes('medalha') ? (
                              <Trophy className="w-4 h-4 text-yellow-400" />
                            ) : eventStr.includes('streak') ? (
                              <Flame className="w-4 h-4 text-orange-400" />
                            ) : eventStr.includes('conquista') ? (
                              <Award className="w-4 h-4 text-purple-400" />
                            ) : eventStr.includes('meta') ? (
                              <Target className="w-4 h-4 text-teal-400" />
                            ) : eventStr.includes('resgate') ? (
                              <Gift className="w-4 h-4 text-amber-400" />
                            ) : eventStr.includes('estorno') || eventStr.includes('reversao') ? (
                              <RotateCcw className="w-4 h-4 text-red-400" />
                            ) : (
                              <Zap className="w-4 h-4 text-orange-400" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-bold text-white">
                                {entry.descricao || entry.tipoEvento || entry.evento || 'Lançamento de XP'}
                              </p>
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-400 uppercase font-mono">
                                {entry.categoria || 'Geral'}
                              </span>
                            </div>
                            <p className="text-[11px] text-neutral-400 mt-0.5">
                              {entry.motivo || entry.descricao || 'Lançamento oficial auditado no Ledger'}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className={`text-xs font-black block font-mono ${
                              isCredit ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {isCredit ? `+${Math.abs(delta)}` : `-${Math.abs(delta)}`} XP
                          </span>
                          <span className="text-[9px] text-neutral-500 block">
                            {entry.createdAt ? (
                              (() => {
                                try {
                                  return new Date(entry.createdAt).toLocaleDateString('pt-BR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  });
                                } catch {
                                  return String(entry.createdAt);
                                }
                              })()
                            ) : '—'}
                          </span>
                          {entry.saldoPosterior != null && (
                            <span className="text-[9px] text-neutral-400 font-mono block">
                              Saldo: {entry.saldoPosterior} XP
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="space-y-2.5">
                {(profile?.historicoXP || [])
                  .filter((item) => {
                    if (timelineFilter === 'todas') return true;
                    if (timelineFilter === 'checkin') return item.tipo === 'checkin';
                    if (timelineFilter === 'streak') return item.tipo === 'streak';
                    if (timelineFilter === 'medalha') return item.tipo === 'medalha';
                    if (timelineFilter === 'conquista') return item.tipo === 'conquista';
                    if (timelineFilter === 'meta') return item.tipo === 'meta';
                    return item.tipo === timelineFilter;
                  })
                  .map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between p-3 bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-850 rounded-xl transition"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0">
                          {item.tipo === 'checkin' && <CheckCircle className="w-4 h-4 text-emerald-400" />}
                          {item.tipo === 'medalha' && <Trophy className="w-4 h-4 text-yellow-400" />}
                          {item.tipo === 'streak' && <Flame className="w-4 h-4 text-orange-400" />}
                          {item.tipo === 'avaliacao' && <Star className="w-4 h-4 text-blue-400" />}
                          {item.tipo === 'meta' && <Target className="w-4 h-4 text-purple-400" />}
                          {item.tipo === 'conquista' && <Award className="w-4 h-4 text-amber-400" />}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white">{item.acao}</p>
                          <p className="text-[11px] text-neutral-400">{item.descricao}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-xs font-black text-orange-400 font-mono">+{item.xp} XP</span>
                        <span className="text-[9px] text-neutral-500 block">{item.data}</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 2: CONQUISTAS                                                         */}
      {/* ========================================================================= */}
      {activeTab === 'conquistas' && profile && (
        <div className="space-y-6">
          {/* Header & Filter */}
          <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Award className="w-5 h-5 text-purple-400" />
                Mural de Conquistas & Medalhas
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Desbloqueie marcos históricos no tatame e acumule bônus de XP
              </p>
            </div>

            {/* Category Filter Chips */}
            <div className="grid grid-cols-3 sm:flex sm:flex-row sm:flex-wrap gap-1.5 bg-neutral-900 p-1.5 rounded-xl border border-neutral-800 w-full sm:w-auto">
              {[
                { id: 'todas', label: 'Todas' },
                { id: 'frequencia', label: 'Frequência' },
                { id: 'competicao', label: 'Competição' },
                { id: 'graduacao', label: 'Graduação' },
                { id: 'avaliacao', label: 'Avaliação' },
                { id: 'metas', label: 'Metas' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setAchievementCatFilter(cat.id)}
                  className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer text-center justify-center flex items-center ${
                    achievementCatFilter === cat.id
                      ? 'bg-purple-600 text-white shadow-md'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  <span className="truncate">{cat.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Achievements Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {profile.conquistas
              .filter((ach) => achievementCatFilter === 'todas' || ach.categoria === achievementCatFilter)
              .map((ach) => {
                const percent = Math.min(100, Math.round((ach.progressoAtual / ach.progressoTotal) * 100));

                return (
                  <div
                    key={ach.id}
                    className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                      ach.desbloqueado
                        ? 'bg-gradient-to-br from-[#1c1626] to-[#121118] border-purple-500/40 shadow-lg shadow-purple-500/10'
                        : 'bg-[#141414] border-neutral-800/80 opacity-75'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex justify-between items-start">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl shadow-md border ${
                              ach.desbloqueado
                                ? 'bg-gradient-to-br from-purple-500 to-indigo-600 border-purple-400 text-white'
                                : 'bg-neutral-900 border-neutral-800 text-neutral-600'
                            }`}
                          >
                            {ach.categoria === 'competicao' && '🏆'}
                            {ach.categoria === 'frequencia' && '🔥'}
                            {ach.categoria === 'graduacao' && '🥋'}
                            {ach.categoria === 'avaliacao' && '⭐'}
                            {ach.categoria === 'metas' && '🎯'}
                            {ach.categoria === 'especial' && '👑'}
                          </div>
                          <div>
                            <span
                              className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                ach.raridade === 'lendaria'
                                  ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30'
                                  : ach.raridade === 'epica'
                                  ? 'bg-purple-500/20 text-purple-400 border-purple-500/30'
                                  : ach.raridade === 'rara'
                                  ? 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                                  : 'bg-neutral-800 text-neutral-400 border-neutral-700'
                              }`}
                            >
                              {ach.raridade}
                            </span>
                            <h4 className="text-sm font-bold text-white mt-1">{ach.titulo}</h4>
                          </div>
                        </div>

                        <span className="text-xs font-black text-amber-400 flex items-center gap-0.5">
                          +{ach.pontosXP} XP
                        </span>
                      </div>

                      <p className="text-xs text-neutral-400 leading-relaxed">{ach.descricao}</p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-neutral-850 space-y-2">
                      <div className="flex justify-between items-center text-[10px] font-bold">
                        <span className={ach.desbloqueado ? 'text-emerald-400 font-extrabold' : 'text-neutral-400'}>
                          {ach.desbloqueado ? 'Conquistado ✓' : `Progresso: ${ach.progressoAtual}/${ach.progressoTotal}`}
                        </span>
                        <span className="text-neutral-400">{percent}%</span>
                      </div>
                      <div className="w-full bg-neutral-900 h-2 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            ach.desbloqueado ? 'bg-gradient-to-r from-purple-500 to-indigo-500' : 'bg-neutral-700'
                          }`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>

                      {/* Admin Controls for Individual Achievement */}
                      {isAdmin && inspectedStudent && (
                        <div className="pt-2 border-t border-neutral-850/60 flex items-center justify-end gap-2">
                          {ach.desbloqueado ? (
                            <button
                              type="button"
                              onClick={() => handleOpenRevokeAchievementModal(ach)}
                              className="py-1 px-2.5 rounded-lg bg-red-950/40 hover:bg-red-900/60 text-red-400 border border-red-800/50 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer"
                              title="Revogar e bloquear esta conquista para o aluno"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Revogar Conquista</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleGrantAchievement(ach)}
                              className="py-1 px-2.5 rounded-lg bg-purple-900/40 hover:bg-purple-800/60 text-purple-300 border border-purple-700/50 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer shadow-sm"
                              title="Conceder e desbloquear imediatamente esta conquista (+XP)"
                            >
                              <Sparkles className="w-3 h-3 text-purple-400" />
                              <span>Conceder (+{ach.pontosXP} XP)</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 3: METAS                                                              */}
      {/* ========================================================================= */}
      {activeTab === 'metas' && profile && (
        <div className="space-y-6">
          {/* Goals Header & Create Goal Button */}
          <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Target className="w-5 h-5 text-emerald-400" />
                Metas & Desafios Personalizados
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Estabeleça objetivos com prazo e ganhe bonificações de XP
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {/* Cycle Filter: Atual vs Histórico */}
              <div className="flex items-center gap-1 bg-neutral-900 p-1 rounded-xl border border-neutral-800">
                {[
                  { id: 'atual', label: 'Ciclo Atual (Em Andamento)' },
                  { id: 'historico', label: 'Histórico (Concluídas)' },
                  { id: 'todas', label: 'Todas' },
                ].map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setGoalsCycleTab(c.id as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      goalsCycleTab === c.id
                        ? 'bg-emerald-500 text-black font-black shadow-sm'
                        : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {isAdmin && (
                <button
                  onClick={() => setShowNewGoalModal(true)}
                  className="py-2 px-3.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-black font-extrabold text-xs rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer ml-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nova Meta</span>
                </button>
              )}
            </div>
          </div>

          {/* Goals List Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {profile.metas
              .filter((goal) => {
                if (goalsCycleTab === 'atual') return goal.status !== 'concluida';
                if (goalsCycleTab === 'historico') return goal.status === 'concluida';
                return true;
              })
              .map((goal) => {
              const isDone = goal.status === 'concluida';
              const percent = Math.min(100, Math.round((goal.progressoAtual / goal.metaAlvo) * 100));

              return (
                <div
                  key={goal.id}
                  className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                    isDone
                      ? 'bg-gradient-to-br from-emerald-950/20 to-neutral-900 border-emerald-500/40'
                      : 'bg-[#161616] border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
                            isDone
                              ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                              : 'bg-orange-500/20 text-orange-400 border-orange-500/30'
                          }`}
                        >
                          {isDone ? 'Concluída ✓' : goal.tipo}
                        </span>
                        <span className="text-xs text-neutral-400 font-medium">Prazo: {goal.dataLimite}</span>
                      </div>

                      <span className="text-xs font-black text-amber-400 flex items-center gap-1">
                        <Zap className="w-3.5 h-3.5" /> +{goal.recompensaXP} XP
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-white">{goal.titulo}</h4>
                      {goal.descricao && (
                        <p className="text-xs text-neutral-400 mt-1 leading-relaxed">{goal.descricao}</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-neutral-855 space-y-2">
                    <div className="flex justify-between items-center text-xs font-bold">
                      <span className="text-neutral-300">
                        {goal.progressoAtual} de {goal.metaAlvo} {goal.unidade}
                      </span>
                      <span className="font-mono text-emerald-400">{percent}%</span>
                    </div>
                    <div className="w-full bg-neutral-900 h-2.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isDone ? 'bg-emerald-500' : 'bg-gradient-to-r from-orange-500 to-amber-400'
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>

                    <div className="pt-2 flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-[10px] text-neutral-400">
                        {isDone && goal.dataConclusao && (
                          <span className="text-emerald-400 font-semibold">Concluída em {goal.dataConclusao}</span>
                        )}
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-1.5 ml-auto">
                          {!isDone ? (
                            <button
                              onClick={() => handleCompleteGoalClick(goal.id)}
                              className="py-1.5 px-3 bg-neutral-850 hover:bg-neutral-800 text-emerald-400 hover:text-emerald-300 border border-emerald-500/30 rounded-xl text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              <span>Marcar como Concluída</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => handleRevokeGoalClick(goal.id)}
                              className="py-1 px-2.5 bg-neutral-850 hover:bg-neutral-800 text-yellow-400 hover:text-yellow-300 border border-yellow-500/30 rounded-xl text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                              title="Reabrir meta em andamento"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reverter Conclusão</span>
                            </button>
                          )}

                          <button
                            onClick={() => handleDeleteGoalClick(goal.id)}
                            className="py-1 px-2 bg-neutral-850 hover:bg-red-950/40 text-neutral-400 hover:text-red-400 border border-neutral-800 rounded-xl text-[10px] transition cursor-pointer"
                            title="Excluir meta"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 4: GRATIFICAÇÕES & RECOMPENSAS (ADMINISTRÁVEL & DINÂMICA)            */}
      {/* ========================================================================= */}
      {activeTab === 'recompensas' && profile && (
        <div className="space-y-6">
          {/* Header Principal & Controles de Gestão */}
          <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-gradient-to-br from-amber-500 to-yellow-600 rounded-2xl text-black font-black shadow-lg shadow-amber-500/20">
                <Gift className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-white uppercase tracking-wider">
                    🎁 Gratificações & Recompensas ACBJJ PRO
                  </h3>
                  {isTeacherOrAdmin && (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      Painel de Gestão
                    </span>
                  )}
                </div>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Benefícios, premiações e reconhecimentos conquistados por nível de XP, frequência e mérito
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
              <div className="bg-neutral-900 px-3.5 py-2 rounded-2xl border border-neutral-800 flex items-center gap-3 shrink-0">
                <div>
                  <span className="text-[10px] text-neutral-400 font-bold uppercase block">Seu Nível Atual</span>
                  <span className="text-sm font-black text-yellow-400">LVL {profile.nivel} • {profile.xpTotal} XP</span>
                </div>
              </div>

              {isTeacherOrAdmin && (
                <>
                  <button
                    onClick={() => setShowRedemptionsModal(true)}
                    className="py-2.5 px-3.5 bg-neutral-850 hover:bg-neutral-800 text-amber-400 border border-amber-500/30 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-2 cursor-pointer shadow-md"
                  >
                    <ListOrdered className="w-4 h-4" />
                    <span>Solicitações ({redemptionsList.filter((r) => r.status === 'solicitado' || r.status === 'em_analise').length})</span>
                  </button>

                  <button
                    onClick={handleOpenCreateReward}
                    className="py-2.5 px-4 bg-gradient-to-r from-amber-500 to-yellow-600 hover:brightness-110 text-black font-black text-xs uppercase tracking-wider rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-amber-500/20 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nova Gratificação</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Filtros e Busca */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar gratificação por nome, descrição ou selo..."
                  value={rewardSearchQuery}
                  onChange={(e) => setRewardSearchQuery(e.target.value)}
                  className="w-full bg-[#1a1a1a] text-white text-xs rounded-xl pl-9 pr-3 py-2 border border-neutral-750 outline-none focus:border-amber-500 transition"
                />
              </div>

              {rewardSearchQuery && (
                <button
                  onClick={() => setRewardSearchQuery('')}
                  className="p-2 text-neutral-400 hover:text-white bg-neutral-800 rounded-xl transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Categorias Pills */}
            <div className="grid grid-cols-3 sm:flex sm:flex-row sm:flex-wrap items-center gap-1.5 w-full md:w-auto">
              {[
                { id: 'todas', label: 'Todas' },
                { id: 'reconhecimento', label: 'Reconhecimento' },
                { id: 'equipamento', label: 'Equipamentos' },
                { id: 'graduacao', label: 'Graduação' },
                { id: 'campeonato', label: 'Campeonatos' },
                { id: 'experiencia', label: 'Experiência' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setRewardCategoryFilter(cat.id)}
                  className={`py-1.5 px-2 rounded-xl text-xs font-bold transition cursor-pointer text-center justify-center flex items-center ${
                    rewardCategoryFilter === cat.id
                      ? 'bg-amber-500 text-black font-black shadow-md'
                      : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                  }`}
                >
                  <span className="truncate">{cat.label}</span>
                </button>
              ))}

              {isTeacherOrAdmin && (
                <div className="flex items-center gap-1 pl-2 border-l border-neutral-800">
                  <select
                    value={rewardStatusFilter}
                    onChange={(e) => setRewardStatusFilter(e.target.value as any)}
                    className="bg-neutral-900 text-neutral-300 text-xs rounded-xl px-2.5 py-1.5 border border-neutral-800 outline-none focus:border-amber-500"
                  >
                    <option value="todas">Status: Todos</option>
                    <option value="ativas">Somente Ativas</option>
                    <option value="inativas">Somente Inativas</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Rewards Grid */}
          {(() => {
            const filteredRewards = rewardsList.filter((rew) => {
              // Status filter for admins vs students
              if (!isTeacherOrAdmin && rew.ativo === false) return false;
              if (rewardStatusFilter === 'ativas' && rew.ativo === false) return false;
              if (rewardStatusFilter === 'inativas' && rew.ativo !== false) return false;

              // Category filter
              if (rewardCategoryFilter !== 'todas' && rew.categoria !== rewardCategoryFilter) return false;

              // Search query
              if (rewardSearchQuery.trim()) {
                const term = rewardSearchQuery.toLowerCase().trim();
                const matchTitle = rew.titulo.toLowerCase().includes(term);
                const matchDesc = rew.descricao.toLowerCase().includes(term);
                const matchBadge = rew.badge ? rew.badge.toLowerCase().includes(term) : false;
                if (!matchTitle && !matchDesc && !matchBadge) return false;
              }

              return true;
            });

            if (filteredRewards.length === 0) {
              return (
                <div className="bg-[#141414] p-12 rounded-3xl border border-neutral-800 text-center space-y-3">
                  <Gift className="w-12 h-12 text-neutral-600 mx-auto" />
                  <h4 className="text-base font-bold text-white">Nenhuma gratificação encontrada</h4>
                  <p className="text-xs text-neutral-400 max-w-md mx-auto">
                    Não encontramos recompensas com os filtros selecionados. Tente ajustar os termos de busca ou categoria.
                  </p>
                  {isTeacherOrAdmin && (
                    <button
                      onClick={handleOpenCreateReward}
                      className="mt-2 py-2 px-4 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs rounded-xl transition inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Cadastrar Nova Recompensa</span>
                    </button>
                  )}
                </div>
              );
            }

            return (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredRewards.map((rew, index) => {
                  const isOr = rew.regraTipo === 'OR';
                  const meetsNivel = profile.nivel >= rew.nivelRequerido;
                  const meetsXpTotal = profile.xpTotal >= rew.xpRequerido;
                  const isUnlocked = isOr ? (meetsNivel || meetsXpTotal) : (meetsNivel && meetsXpTotal);
                  const xpDisponivelAtual = profile.xpDisponivel !== undefined ? profile.xpDisponivel : profile.xpTotal;
                  const hasSufficientAvailableXp = xpDisponivelAtual >= rew.xpRequerido;
                  const isOutOfStock = rew.estoqueDisponivel !== undefined && rew.estoqueDisponivel !== null && rew.estoqueDisponivel <= 0;
                  const isResgatado = resgatesRealizados[rew.id];
                  const isInactive = rew.ativo === false;

                  return (
                    <div
                      key={rew.id}
                      className={`p-5 rounded-2xl border transition-all flex flex-col justify-between relative overflow-hidden ${
                        isInactive
                          ? 'bg-[#121212] border-neutral-850 opacity-50'
                          : isUnlocked
                          ? 'bg-gradient-to-br from-[#1a1712] via-[#151412] to-[#101010] border-amber-500/40 shadow-xl shadow-amber-500/5'
                          : 'bg-[#141414] border-neutral-800/70 opacity-70 hover:opacity-100'
                      }`}
                    >
                      {/* Admin Top Action Bar */}
                      {isTeacherOrAdmin && (
                        <div className="flex items-center justify-between pb-3 mb-3 border-b border-neutral-800/80 text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-neutral-900 text-neutral-400 border border-neutral-800">
                              #{index + 1}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                                isInactive
                                  ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                                  : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              }`}
                            >
                              {isInactive ? 'Inativa' : 'Ativa'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            {/* Reorder Buttons */}
                            <button
                              title="Mover para cima/esquerda"
                              disabled={index === 0}
                              onClick={() => handleMoveRewardOrder(index, 'up')}
                              className="p-1 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-md disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              title="Mover para baixo/direita"
                              disabled={index === filteredRewards.length - 1}
                              onClick={() => handleMoveRewardOrder(index, 'down')}
                              className="p-1 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-md disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>

                            {/* Toggle Active */}
                            <button
                              title={isInactive ? 'Ativar Recompensa' : 'Pausar/Desativar Recompensa'}
                              onClick={() => handleToggleRewardAtivo(rew)}
                              className={`p-1 rounded-md transition cursor-pointer ${
                                isInactive
                                  ? 'text-neutral-500 hover:text-emerald-400 hover:bg-neutral-800'
                                  : 'text-emerald-400 hover:text-amber-400 hover:bg-neutral-800'
                              }`}
                            >
                              {isInactive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>

                            {/* Edit */}
                            <button
                              title="Editar Recompensa"
                              onClick={() => handleOpenEditReward(rew)}
                              className="p-1 text-amber-400 hover:text-amber-300 hover:bg-neutral-800 rounded-md transition cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Delete */}
                            <button
                              title="Excluir Recompensa"
                              onClick={() => handleDeleteReward(rew)}
                              className="p-1 text-red-400 hover:text-red-300 hover:bg-neutral-800 rounded-md transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-3">
                        <div className="flex justify-between items-start">
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-500/10 border border-amber-500/30 flex items-center justify-center text-2xl shadow-md">
                            {rew.icone || '🎁'}
                          </div>

                          <div className="flex flex-col items-end gap-1">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
                                isUnlocked
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                  : 'bg-neutral-800 text-neutral-400 border-neutral-700'
                              }`}
                            >
                              {isUnlocked ? 'Desbloqueado' : `Requer LVL ${rew.nivelRequerido} ${isOr ? 'OU' : 'E'} ${rew.xpRequerido} XP`}
                            </span>

                            {rew.estoqueTotal !== null && rew.estoqueTotal !== undefined && (
                              <span
                                className={`px-2 py-0.5 rounded-md text-[8px] font-bold uppercase tracking-wider border ${
                                  isOutOfStock
                                    ? 'bg-red-500/20 text-red-400 border-red-500/30'
                                    : 'bg-neutral-900 text-neutral-300 border-neutral-750'
                                }`}
                              >
                                {isOutOfStock ? 'Esgotado' : `Estoque: ${rew.estoqueDisponivel ?? rew.estoqueTotal}/${rew.estoqueTotal}`}
                              </span>
                            )}

                            {rew.badge && (
                              <span className="px-2 py-0.5 rounded-md text-[8px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                {rew.badge}
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <h4 className="text-sm font-bold text-white">{rew.titulo}</h4>
                          <p className="text-xs text-neutral-400 mt-1 leading-relaxed">{rew.descricao}</p>
                          {rew.valorEstimado && (
                            <p className="text-[11px] text-amber-400/90 font-medium mt-1">
                              💎 Valor Estimado: {rew.valorEstimado}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-neutral-850 space-y-3">
                        <div className="flex justify-between items-center text-xs">
                          <span className="text-neutral-400">XP de Resgate:</span>
                          <span className="font-mono text-amber-400 font-bold">{rew.xpRequerido} XP</span>
                        </div>

                        {isUnlocked ? (
                          isResgatado ? (
                            <button
                              disabled
                              className="w-full py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 bg-emerald-600/30 text-emerald-400 border border-emerald-500/40 cursor-default shadow-md"
                            >
                              <Check className="w-4 h-4" />
                              <span>Solicitado / Resgatado</span>
                            </button>
                          ) : isOutOfStock ? (
                            <button
                              disabled
                              className="w-full py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 bg-neutral-900 text-neutral-500 border border-neutral-800 cursor-not-allowed"
                            >
                              <span>Estoque Esgotado</span>
                            </button>
                          ) : !hasSufficientAvailableXp ? (
                            <button
                              disabled
                              className="w-full py-2 px-3 rounded-xl font-bold text-[11px] flex items-center justify-center gap-1.5 bg-neutral-900 text-amber-500/80 border border-amber-500/30 cursor-not-allowed text-center"
                              title={`Necessário ${rew.xpRequerido} XP Disponíveis. Você possui ${xpDisponivelAtual} XP Disponíveis.`}
                            >
                              <span>XP Disp. Insuficiente ({xpDisponivelAtual}/{rew.xpRequerido})</span>
                            </button>
                          ) : (
                            <button
                              onClick={() => handleResgatarRecompensa(rew.id)}
                              className="w-full py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shadow-md bg-gradient-to-r from-amber-500 to-yellow-600 hover:brightness-110 text-black"
                            >
                              <Gift className="w-4 h-4" />
                              <span>Solicitar Reconhecimento</span>
                            </button>
                          )
                        ) : (
                          <div className="w-full py-2 px-3 bg-neutral-900 text-neutral-500 text-[11px] font-bold rounded-xl text-center border border-neutral-800">
                            Requer LVL {rew.nivelRequerido} {isOr ? 'OU' : 'E'} {rew.xpRequerido} XP (Faltam {Math.max(0, rew.xpRequerido - profile.xpTotal)} XP)
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}


      {/* ========================================================================= */}
      {/* ABA UNIFICADA: RANKING OFICIAL MULTI-CRITÉRIOS                            */}
      {/* ========================================================================= */}
      {(activeTab === 'ranking' || activeTab === 'competicao' || activeTab === 'frequencia') && (
        <div className="space-y-6">
          {/* Controls & Filter Bar */}
          <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-yellow-500" />
                  Ranking Oficial da Academia
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Classificação baseada em mérito, frequência, medalhas e XP
                </p>
              </div>

              {/* Criteria Selector Chips */}
              <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap gap-1.5 bg-neutral-900 p-1.5 rounded-2xl border border-neutral-800 w-full md:w-auto">
                {[
                  { id: 'xp', label: 'Geral por XP', icon: Zap },
                  { id: 'competicao', label: 'Competição & Medalhas', icon: Trophy },
                  { id: 'frequencia_mes', label: 'Mês Atual', icon: Calendar },
                  { id: 'frequencia_total', label: 'Frequência Geral', icon: Flame },
                ].map((crit) => {
                  const Icon = crit.icon;
                  const active = rankingCriterio === crit.id;
                  return (
                    <button
                      key={crit.id}
                      onClick={() => setRankingCriterio(crit.id as any)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-3 sm:px-3.5 rounded-xl text-xs font-bold transition cursor-pointer text-center ${
                        active
                          ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white shadow-md shadow-orange-500/20'
                          : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{crit.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filter by Belt & Search */}
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-3 border-t border-neutral-850">
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar atleta por nome ou faixa..."
                  value={rankingSearch}
                  onChange={(e) => setRankingSearch(e.target.value)}
                  className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl pl-10 pr-4 py-2 text-xs focus:border-orange-500 outline-none transition"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <Filter className="w-4 h-4 text-neutral-400 shrink-0" />
                  <select
                    value={rankingFaixaFilter}
                    onChange={(e) => setRankingFaixaFilter(e.target.value)}
                    className="bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-orange-500 transition w-full sm:w-48"
                  >
                    <option value="todas">Todas as Faixas</option>
                    <option value="branca">Faixa Branca</option>
                    <option value="azul">Faixa Azul</option>
                    <option value="roxa">Faixa Roxa</option>
                    <option value="marrom">Faixa Marrom</option>
                    <option value="preta">Faixa Preta</option>
                    <option value="kids">Graduações Kids</option>
                  </select>
                </div>

                {/* Sub-ranking por Faixa Etária (exclusivo da aba Geral por XP) */}
                {rankingCriterio === 'xp' && (
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <Users className="w-4 h-4 text-orange-400 shrink-0" />
                    <div className="flex gap-1.5 bg-neutral-900 p-1.5 rounded-2xl border border-neutral-800">
                      {[
                        { id: 'todos', label: 'Geral' },
                        { id: 'adulto', label: 'Adulto' },
                        { id: 'infantil', label: 'Infantil' },
                      ].map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setRankingFaixaEtaria(cat.id as any)}
                          className={`py-1.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                            rankingFaixaEtaria === cat.id
                              ? 'bg-gradient-to-r from-orange-500 to-red-600 text-white'
                              : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Seletor de Mês (exibido na aba Frequência Geral) */}
                {rankingCriterio === 'frequencia_total' && (
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <Calendar className="w-4 h-4 text-orange-400 shrink-0" />
                    <select
                      value={rankingMesFiltro}
                      onChange={(e) => setRankingMesFiltro(e.target.value)}
                      className="bg-[#1c1c1c] border border-neutral-750 text-white rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-orange-500 transition w-full sm:w-48 cursor-pointer"
                      title="Filtrar por mês de treino"
                    >
                      <option value="todos">Todos os meses</option>
                      {availableMonths.map((m) => (
                        <option key={m} value={m}>
                          {formatMonthLabel(m)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* CRITÉRIO ATIVO: COMPETIÇÃO & MEDALHAS (Módulo Detalhado do Atleta) */}
          {rankingCriterio === 'competicao' && (
            <div className="space-y-6">
              {/* Minhas Medalhas Conquistadas Grid */}
              <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <h4 className="text-xs font-extrabold text-neutral-400 uppercase tracking-widest">
                    Minhas Medalhas Conquistadas ({inspectedStudent?.nome || 'Atleta'})
                  </h4>
                  {isTeacherOrAdmin && inspectedStudent && (
                    <div className="flex items-center gap-2">
                      {onAjustarMedalhas && (
                        <button
                          type="button"
                          onClick={handleOpenAdjustMedals}
                          className="py-1 px-2.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-750 text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Sliders className="w-3 h-3 text-orange-400" />
                          <span>Ajustar Contadores</span>
                        </button>
                      )}
                      {onAdicionarMedalha && (
                        <button
                          type="button"
                          onClick={() => setShowAddMedalModal(true)}
                          className="py-1 px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Adicionar Medalha</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div className="bg-gradient-to-br from-[#ffd700]/10 to-transparent p-5 rounded-2xl border border-[#ffd700]/20 text-center">
                    <Trophy className="w-10 h-10 text-yellow-500 mx-auto mb-3 drop-shadow-[0_2px_4px_rgba(250,204,21,0.3)]" />
                    <p className="text-2xl sm:text-3xl font-black text-yellow-500">{inspectedStudent?.medalhasOuro || 0}</p>
                    <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider block mt-1">Ouro (300 XP)</span>
                  </div>
                  <div className="bg-gradient-to-br from-[#c0c0c0]/10 to-transparent p-5 rounded-2xl border border-[#c0c0c0]/20 text-center">
                    <Trophy className="w-10 h-10 text-neutral-300 mx-auto mb-3 drop-shadow-[0_2px_4px_rgba(255,255,255,0.2)]" />
                    <p className="text-2xl sm:text-3xl font-black text-neutral-300">{inspectedStudent?.medalhasPrata || 0}</p>
                    <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider block mt-1">Prata (200 XP)</span>
                  </div>
                  <div className="bg-gradient-to-br from-[#cd7f32]/10 to-transparent p-5 rounded-2xl border border-[#cd7f32]/20 text-center">
                    <Trophy className="w-10 h-10 text-amber-600 mx-auto mb-3 drop-shadow-[0_2px_4px_rgba(217,119,6,0.3)]" />
                    <p className="text-2xl sm:text-3xl font-black text-orange-600">{inspectedStudent?.medalhasBronze || 0}</p>
                    <span className="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider block mt-1">Bronze (150 XP)</span>
                  </div>
                </div>
              </div>

              {/* Histórico Detalhado de Medalhas */}
              <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-orange-400" />
                    <h4 className="text-xs font-extrabold text-neutral-300 uppercase tracking-wider">
                      Histórico de Medalhas & Conquistas ({inspectedStudent?.nome || 'Atleta'})
                    </h4>
                  </div>
                  <span className="text-[10px] font-bold text-neutral-400">
                    {inspectedStudent?.historicoMedalhas?.length || 0} registro(s) no histórico
                  </span>
                </div>

                {inspectedStudent?.historicoMedalhas && inspectedStudent.historicoMedalhas.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {inspectedStudent.historicoMedalhas.map((item) => {
                      const isOuro = item.tipo === 'ouro';
                      const isPrata = item.tipo === 'prata';
                      const medalBorder = isOuro ? 'border-yellow-500/30 bg-yellow-500/5' : isPrata ? 'border-neutral-400/30 bg-neutral-400/5' : 'border-amber-600/30 bg-amber-600/5';
                      const badgeColor = isOuro ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30' : isPrata ? 'bg-neutral-300/20 text-neutral-200 border-neutral-300/30' : 'bg-amber-600/20 text-amber-400 border-amber-600/30';
                      const medalEmoji = isOuro ? '🥇' : isPrata ? '🥈' : '🥉';
                      const formattedDate = item.dataConcessao ? new Date(item.dataConcessao).toLocaleDateString('pt-BR') : 'Data não informada';

                      return (
                        <div
                          key={item.id}
                          className={`p-4 rounded-xl border ${medalBorder} flex items-start justify-between gap-3 shadow-sm transition`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="text-2xl shrink-0 select-none">{medalEmoji}</span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border ${badgeColor}`}>
                                  {item.tipo} (+{item.pontosXP || (isOuro ? 300 : isPrata ? 200 : 150)} XP)
                                </span>
                                <span className="text-[10px] text-neutral-400 font-medium">
                                  {formattedDate}
                                </span>
                              </div>
                              <p className="text-xs font-bold text-white mt-1 truncate">
                                {item.evento}
                              </p>
                              {item.concedidoPor && (
                                <p className="text-[10px] text-neutral-400 mt-0.5">
                                  Concedido por: <span className="text-neutral-300 font-medium">{item.concedidoPor}</span>
                                </p>
                              )}
                            </div>
                          </div>

                          {isTeacherOrAdmin && onRemoverMedalha && (
                            <button
                              type="button"
                              onClick={() => setMedalToDelete(item)}
                              title="Remover Medalha do Histórico"
                              className="p-1.5 rounded-lg bg-neutral-900/80 hover:bg-red-950/60 text-neutral-400 hover:text-red-400 border border-neutral-800 hover:border-red-900/50 transition shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-neutral-900/40 p-4 rounded-xl border border-neutral-850/60 text-center space-y-1">
                    <p className="text-xs text-neutral-400">
                      {((inspectedStudent?.medalhasOuro || 0) + (inspectedStudent?.medalhasPrata || 0) + (inspectedStudent?.medalhasBronze || 0) > 0)
                        ? 'O atleta possui medalhas acumuladas no cadastro geral. Novos registros concedidos serão listados detalhadamente com opção de estorno.'
                        : 'Nenhum registro de medalha cadastrado no histórico deste atleta.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Colocação no Ranking & Desempenho */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md text-center flex flex-col justify-center items-center py-8">
                  <Trophy className="w-12 h-12 text-orange-500 mb-3" />
                  <span className="text-xs text-neutral-400 font-extrabold uppercase tracking-widest">Minha Colocação no Ranking de Competição</span>
                  <p className="text-5xl font-black text-orange-500 mt-4">
                    {(inspectedStudent?.pontosCompeticao || 0) > 0 && myLeaderboardRank ? `#${myLeaderboardRank}` : '—'}
                  </p>
                  <p className="text-xs text-neutral-500 mt-2">Dentre os competidores ativos da Arena</p>
                  <p className="text-xs text-neutral-400 font-semibold mt-4">Total Acumulado: {inspectedStudent?.pontosCompeticao || 0} pontos</p>
                </div>

                <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md text-center flex flex-col justify-center items-center py-8">
                  <Flame className="w-12 h-12 text-orange-500 mb-3" />
                  <span className="text-xs text-neutral-400 font-extrabold uppercase tracking-widest">Frequência dos últimos 30 dias</span>
                  <p className="text-5xl font-black text-emerald-500 mt-4">{calculate30DaysPresence()}</p>
                  <p className="text-xs text-neutral-500 mt-2">Comparecimento aos tatames da Arena</p>
                </div>
              </div>
            </div>
          )}

          {/* CRITÉRIO ATIVO: FREQUÊNCIA (Header e Top 5 Destaques da Academia) */}
          {(rankingCriterio === 'frequencia_total' || rankingCriterio === 'frequencia_mes') && (
            <div className="space-y-6">
              {/* Header de Frequência */}
              <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-gradient-to-br from-orange-500 to-red-600 rounded-2xl text-white font-black shadow-lg shadow-orange-500/20">
                    <Flame className="w-6 h-6 animate-pulse" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white uppercase tracking-wider">
                      Quadro Geral de Frequência & Assiduidade
                    </h3>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Ranking geral e mensal por comparecimento, constância e treinos nos tatames
                    </p>
                  </div>
                </div>

                <div className="bg-neutral-900 p-3 rounded-2xl border border-neutral-800 flex items-center gap-4">
                  <div>
                    <span className="text-[10px] text-neutral-400 font-bold uppercase block">Frequência 30 Dias</span>
                    <span className="text-sm font-black text-emerald-400">{calculate30DaysPresence()}</span>
                  </div>
                  <div className="h-6 w-px bg-neutral-800" />
                  <div>
                    <span className="text-[10px] text-neutral-400 font-bold uppercase block">
                      {rankingCriterio === 'frequencia_mes'
                        ? 'Treinos no Mês Atual'
                        : rankingMesFiltro !== 'todos'
                        ? `Treinos em ${formatMonthLabel(rankingMesFiltro)}`
                        : 'Treinos Confirmados'}
                    </span>
                    <span className="text-sm font-black text-orange-400">{myCurrentTreinosCount} treinos</span>
                  </div>
                </div>
              </div>

              {/* Status / Encouragement Message */}
              {myCurrentTreinosCount === 0 ? (
                <div className="p-4 rounded-2xl border border-neutral-800 bg-neutral-900/60 text-center">
                  <p className="text-sm font-extrabold text-neutral-400 uppercase tracking-wider flex items-center justify-center gap-2">
                    <Flame className="w-4 h-4 text-neutral-500" />
                    {rankingCriterio === 'frequencia_mes'
                      ? 'Ainda Sem Treinos no Mês Atual'
                      : rankingMesFiltro !== 'todos'
                      ? `Sem Treinos em ${formatMonthLabel(rankingMesFiltro)}`
                      : 'Ainda Sem Treinos Registrados'}
                  </p>
                  <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed">
                    {inspectedStudent?.nome || 'O atleta'} ainda não possui presenças confirmadas no período selecionado. Realize o check-in nos treinos para subir no ranking de frequência!
                  </p>
                </div>
              ) : myFreqSharedRank && myFreqSharedRank >= 4 ? (
                <div className="p-4 rounded-2xl border border-orange-500/30 bg-orange-500/10 text-center animate-pulse">
                  <p className="text-sm font-extrabold text-orange-400 uppercase tracking-wider flex items-center justify-center gap-2">
                    <Trophy className="w-4 h-4 text-orange-400" />
                    Força nos Treinos, Guerreiro!
                  </p>
                  <p className="text-xs text-neutral-300 mt-1.5 leading-relaxed">
                    {inspectedStudent?.nome || 'Você'} está em <strong className="text-white">#{myFreqSharedRank}º lugar</strong> no ranking de presença{rankingCriterio === 'frequencia_mes' ? ' do mês atual' : rankingMesFiltro !== 'todos' ? ` de ${formatMonthLabel(rankingMesFiltro)}` : ''}. 
                    Aumente seu ritmo de treinos e conquiste também o seu lugar no pódio! Oss.
                  </p>
                </div>
              ) : myFreqSharedRank ? (
                <div className="p-4 rounded-2xl border border-yellow-500/40 bg-yellow-500/10 text-center">
                  <p className="text-sm font-extrabold text-yellow-400 uppercase tracking-wider flex items-center justify-center gap-2">
                    <Crown className="w-4 h-4 text-yellow-400" />
                    Parabéns, Campeão da Disciplina!
                  </p>
                  <p className="text-xs text-neutral-200 mt-1.5 leading-relaxed">
                    {inspectedStudent?.nome || 'Você'} está no pódio de frequência em <strong className="text-yellow-400">#{myFreqSharedRank}º lugar</strong>{rankingCriterio === 'frequencia_mes' ? ' do mês atual' : rankingMesFiltro !== 'todos' ? ` de ${formatMonthLabel(rankingMesFiltro)}` : ''}! 
                    Mantenha a chama do tatame sempre acesa com a sua constância. Oss! 🥋🔥
                  </p>
                </div>
              ) : null}

              {/* Top 5 Frequência Cards */}
              <div className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 shadow-md">
                <div className="flex items-center gap-2 mb-6 pb-3 border-b border-neutral-900">
                  <Flame className="w-5.5 h-5.5 text-orange-500" />
                  <div>
                    <h3 className="text-base font-bold text-white uppercase tracking-wider">
                      {rankingCriterio === 'frequencia_mes'
                        ? 'Top 5 - Destaques de Frequência do Mês Atual'
                        : rankingMesFiltro !== 'todos'
                        ? `Top 5 - Destaques de Frequência (${formatMonthLabel(rankingMesFiltro)})`
                        : 'Top 5 - Destaques Gerais de Frequência da Academia'}
                    </h3>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {rankingCriterio === 'frequencia_mes'
                        ? 'Alunos com maior comparecimento no mês corrente'
                        : rankingMesFiltro !== 'todos'
                        ? `Alunos com maior comparecimento em ${formatMonthLabel(rankingMesFiltro)}`
                        : 'Alunos mais presentes nos tatames da Arena'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
                  {top5Ranking.map((aluno, index) => (
                    <div
                      key={aluno.alunoId}
                      className={`p-4 rounded-xl border text-center relative overflow-hidden group transition-all shadow-md ${
                        aluno.alunoId === inspectedStudent?.id
                          ? 'bg-orange-500/10 border-orange-500/40'
                          : 'bg-[#1a1a1a] border-neutral-800/80 hover:border-orange-500/30'
                      }`}
                    >
                      <div className="absolute top-2 left-2 w-5 h-5 rounded-full bg-orange-500/10 text-orange-400 flex items-center justify-center font-bold text-xs">
                        #{aluno.posicao || index + 1}
                      </div>
                      <Flame className="w-8 h-8 text-orange-500 mx-auto mb-2 opacity-80 group-hover:scale-110 transition-transform" />
                      <strong className="text-white text-xs block truncate mt-1">
                        {aluno.nome} {aluno.alunoId === inspectedStudent?.id && <span className="text-[10px] text-orange-400 block">(Você)</span>}
                      </strong>
                      <span className="text-[9px] text-neutral-400 font-bold uppercase block mt-1">{aluno.faixa}</span>
                      <p className="text-orange-500 text-sm font-black mt-3">
                        {rankingCriterio === 'frequencia_mes' ? aluno.treinosMesAtual : aluno.totalTreinos} treinos
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Podium Display for Top 3 */}
          {rankedStudents.length > 0 && (
            <div className="py-6 px-4 bg-neutral-950/60 rounded-3xl border border-neutral-850">
              <div className="flex flex-row justify-center items-end gap-3 sm:gap-6 md:gap-8 max-w-xl mx-auto">
                {/* 2nd Place (Silver) */}
                {rankedStudents[1] ? (
                  <div className="flex-1 flex flex-col items-center order-1">
                    <div className="relative flex flex-col items-center group mb-2">
                      <div className="w-14 h-14 sm:w-18 sm:h-18 bg-gradient-to-b from-neutral-200 via-neutral-300 to-neutral-500 rounded-2xl border-2 border-neutral-300 shadow-xl flex flex-col items-center justify-center">
                        <Trophy className="w-7 h-7 sm:w-9 sm:h-9 text-neutral-900" />
                        <span className="absolute -bottom-2 bg-neutral-300 text-neutral-900 text-[8px] sm:text-[9px] font-black px-2 py-0.5 rounded-full border border-neutral-400 uppercase">
                          2º Lugar
                        </span>
                      </div>
                    </div>
                    <div className="text-center mt-3 max-w-[110px]">
                      <p className="font-bold text-neutral-200 text-xs truncate">{rankedStudents[1].nome}</p>
                      <p className="text-[10px] text-neutral-400 uppercase truncate">{rankedStudents[1].faixa}</p>
                      <span className="text-[11px] font-black text-neutral-300 block mt-0.5">
                        {rankingCriterio === 'xp'
                          ? `${rankedStudents[1].xpTotal} XP`
                          : rankingCriterio === 'competicao'
                          ? `${rankedStudents[1].pontosCompeticao} pts`
                          : rankingCriterio === 'frequencia_mes'
                          ? `${rankedStudents[1].treinosMesAtual} treinos`
                          : `${rankedStudents[1].totalTreinos} treinos`}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 order-1" />
                )}

                {/* 1st Place (Gold) */}
                {rankedStudents[0] ? (
                  <div className="flex-1 flex flex-col items-center order-2 -translate-y-3 sm:-translate-y-5">
                    <div className="relative flex flex-col items-center group mb-2">
                      <div className="absolute inset-0 bg-yellow-500/20 blur-xl rounded-full animate-pulse" />
                      <div className="relative w-16 h-16 sm:w-22 sm:h-22 bg-gradient-to-b from-yellow-300 via-amber-400 to-yellow-600 rounded-2xl border-2 border-yellow-300 shadow-2xl flex flex-col items-center justify-center">
                        <Trophy className="w-9 h-9 sm:w-11 sm:h-11 text-yellow-950 animate-bounce" />
                        <span className="absolute -bottom-2.5 bg-yellow-400 text-yellow-950 text-[9px] sm:text-[10px] font-black px-2.5 py-0.5 rounded-full border border-yellow-300 uppercase shadow-lg">
                          1º Lugar
                        </span>
                      </div>
                    </div>
                    <div className="text-center mt-3 max-w-[125px]">
                      <p className="font-extrabold text-white text-xs sm:text-sm truncate">{rankedStudents[0].nome}</p>
                      <p className="text-[10px] text-yellow-500 font-bold uppercase truncate">{rankedStudents[0].faixa}</p>
                      <span className="text-xs sm:text-sm font-black text-yellow-400 block mt-0.5">
                        {rankingCriterio === 'xp'
                          ? `${rankedStudents[0].xpTotal} XP`
                          : rankingCriterio === 'competicao'
                          ? `${rankedStudents[0].pontosCompeticao} pts`
                          : rankingCriterio === 'frequencia_mes'
                          ? `${rankedStudents[0].treinosMesAtual} treinos`
                          : `${rankedStudents[0].totalTreinos} treinos`}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 order-2" />
                )}

                {/* 3rd Place (Bronze) */}
                {rankedStudents[2] ? (
                  <div className="flex-1 flex flex-col items-center order-3">
                    <div className="relative flex flex-col items-center group mb-2">
                      <div className="w-14 h-14 sm:w-18 sm:h-18 bg-gradient-to-b from-amber-600 via-amber-700 to-amber-900 rounded-2xl border-2 border-amber-500 shadow-xl flex flex-col items-center justify-center">
                        <Trophy className="w-7 h-7 sm:w-9 sm:h-9 text-amber-100" />
                        <span className="absolute -bottom-2 bg-amber-700 text-amber-100 text-[8px] sm:text-[9px] font-black px-2 py-0.5 rounded-full border border-amber-500 uppercase">
                          3º Lugar
                        </span>
                      </div>
                    </div>
                    <div className="text-center mt-3 max-w-[110px]">
                      <p className="font-bold text-neutral-200 text-xs truncate">{rankedStudents[2].nome}</p>
                      <p className="text-[10px] text-neutral-400 uppercase truncate">{rankedStudents[2].faixa}</p>
                      <span className="text-[11px] font-black text-amber-500 block mt-0.5">
                        {rankingCriterio === 'xp'
                          ? `${rankedStudents[2].xpTotal} XP`
                          : rankingCriterio === 'competicao'
                          ? `${rankedStudents[2].pontosCompeticao} pts`
                          : rankingCriterio === 'frequencia_mes'
                          ? `${rankedStudents[2].treinosMesAtual} treinos`
                          : `${rankedStudents[2].totalTreinos} treinos`}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 order-3" />
                )}
              </div>
            </div>
          )}

          {/* Full Table of Ranked Students */}
          <div className="bg-[#141414] rounded-3xl border border-neutral-800 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#1a1a1a] text-neutral-400 uppercase tracking-wider font-extrabold text-[10px] border-b border-neutral-850">
                  <tr>
                    <th className="py-3 px-4 text-center w-16">Posição</th>
                    <th className="py-3 px-4">Atleta</th>
                    <th className="py-3 px-4">Faixa</th>
                    <th className="py-3 px-4 text-center">Nível</th>
                    <th className="py-3 px-4 text-center">Treinos</th>
                    <th className="py-3 px-4 text-center">Medalhas</th>
                    <th className="py-3 px-4 text-right">Pontuação</th>
                    {isTeacherOrAdmin && !isAlunoDirectMode && (
                      <th className="py-3 px-4 text-center w-24">Ações</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-850 font-medium">
                  {rankedStudents.map((st) => (
                    <tr
                      key={st.alunoId}
                      className={`transition ${
                        st.alunoId === inspectedStudent?.id
                          ? 'bg-orange-500/15 hover:bg-orange-500/20 border-l-4 border-l-orange-500'
                          : st.isCurrentUser
                          ? 'bg-neutral-800/50 hover:bg-neutral-800/80'
                          : 'hover:bg-neutral-900/60'
                      }`}
                    >
                      {/* Position */}
                      <td className="py-3 px-4 text-center font-black">
                        {st.posicao === 1 && <span className="text-yellow-400 text-sm">🥇 1º</span>}
                        {st.posicao === 2 && <span className="text-neutral-300 text-sm">🥈 2º</span>}
                        {st.posicao === 3 && <span className="text-amber-600 text-sm">🥉 3º</span>}
                        {st.posicao > 3 && <span className="text-neutral-400">#{st.posicao}</span>}
                      </td>

                      {/* Name & Photo */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-neutral-800 flex items-center justify-center font-bold text-white uppercase shrink-0 overflow-hidden border border-neutral-700">
                            {st.fotoPerfil ? (
                              <img src={st.fotoPerfil} alt={st.nome} className="w-full h-full object-cover" />
                            ) : (
                              st.nome.charAt(0)
                            )}
                          </div>
                          <div>
                            <span className="font-bold text-white block">
                              {st.nome} {st.isCurrentUser && <span className="text-orange-400 text-[10px] font-black uppercase">(Você)</span>}
                              {isTeacherOrAdmin && !isAlunoDirectMode && st.alunoId === inspectedStudent?.id && (
                                <span className="ml-1.5 text-[9px] font-extrabold text-orange-400 bg-orange-500/20 border border-orange-500/30 px-1.5 py-0.5 rounded">
                                  Inspecionado
                                </span>
                              )}
                            </span>
                            <span className="text-[10px] text-neutral-500">{st.streakSemanas} sem. de chama</span>
                          </div>
                        </div>
                      </td>

                      {/* Belt */}
                      <td className="py-3 px-4 text-neutral-300 font-semibold">{st.faixa}</td>

                      {/* Level */}
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-neutral-900 text-orange-400 text-[10px] font-black border border-neutral-800">
                          LVL {st.nivel}
                        </span>
                      </td>

                      {/* Trainings */}
                      <td className="py-3 px-4 text-center font-bold text-neutral-200">
                        {rankingCriterio === 'frequencia_mes' ? (
                          <>
                            <span className="text-emerald-400 font-extrabold">{st.treinosMesAtual}</span>{' '}
                            <span className="text-[10px] text-neutral-500 font-normal">({st.totalTreinosHistorico ?? st.totalTreinos} total)</span>
                          </>
                        ) : rankingCriterio === 'frequencia_total' && rankingMesFiltro !== 'todos' ? (
                          <>
                            <span className="text-blue-400 font-extrabold">{st.totalTreinos}</span>{' '}
                            <span className="text-[10px] text-neutral-500 font-normal">({st.totalTreinosHistorico ?? st.totalTreinos} total)</span>
                          </>
                        ) : (
                          <>
                            {st.totalTreinos} <span className="text-[10px] text-neutral-500 font-normal">({st.treinosMesAtual} mês)</span>
                          </>
                        )}
                      </td>

                      {/* Medals */}
                      <td className="py-3 px-4 text-center font-bold">
                        <div className="flex items-center justify-center gap-1.5 text-[11px]">
                          <span className="text-yellow-400">{st.medalhasOuro}🥇</span>
                          <span className="text-neutral-300">{st.medalhasPrata}🥈</span>
                          <span className="text-amber-600">{st.medalhasBronze}🥉</span>
                        </div>
                      </td>

                      {/* Score Value depending on Criteria */}
                      <td className="py-3 px-4 text-right font-black">
                        {rankingCriterio === 'xp' && (
                          <span className={st.xpTotal < 0 ? "text-red-400 text-sm font-black animate-pulse" : "text-orange-400 text-sm"}>
                            {st.xpTotal.toLocaleString('pt-BR')} XP
                          </span>
                        )}
                        {rankingCriterio === 'competicao' && (
                          <span className="text-yellow-400 text-sm">{st.pontosCompeticao} pts</span>
                        )}
                        {rankingCriterio === 'frequencia_mes' && (
                          <span className="text-emerald-400 text-sm">{st.treinosMesAtual} treinos</span>
                        )}
                        {rankingCriterio === 'frequencia_total' && (
                          <span className="text-blue-400 text-sm">{st.totalTreinos} treinos</span>
                        )}
                      </td>

                      {/* Action Button for Teacher/Admin */}
                      {isTeacherOrAdmin && !isAlunoDirectMode && (
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedAdminStudentId(st.alunoId)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition cursor-pointer border ${
                              st.alunoId === inspectedStudent?.id
                                ? 'bg-orange-500 text-black border-orange-400 shadow'
                                : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border-neutral-700'
                            }`}
                          >
                            {st.alunoId === inspectedStudent?.id ? 'Ativo' : 'Inspecionar'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 6: AUDITORIA & LIVRO RAZÃO DE XP (XP LEDGER) - ADMIN ONLY             */}
      {/* ========================================================================= */}
      {activeTab === 'auditoria' && currentUser?.tipo === 'admin' && (
        <div className="space-y-6">
          {/* Header e Ações Administrativas */}
          <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-gradient-to-br from-purple-600 to-indigo-700 rounded-2xl text-white font-black shadow-lg shadow-purple-600/20">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-white uppercase tracking-wider">
                    Livro Razão de XP (XP Ledger) & Auditoria
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    Autoridade Contábil Oficial
                  </span>
                </div>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Extrato imutável de transações contábeis, créditos, débitos, reservas, estornos e idempotência
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
              <button
                type="button"
                onClick={handleOpenManualAdjustmentModal}
                className="py-2.5 px-3.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-black text-xs uppercase tracking-wider rounded-xl transition flex items-center gap-1.5 shadow-lg shadow-purple-600/20 cursor-pointer"
              >
                <Sliders className="w-4 h-4" />
                <span>Ajuste Manual de XP</span>
              </button>

              <button
                type="button"
                disabled={isRunningReconcile}
                onClick={() => handleRunReconcile(true)}
                className="py-2.5 px-3.5 bg-neutral-850 hover:bg-neutral-800 text-purple-300 border border-purple-500/30 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer shadow-md disabled:opacity-50"
                title="Executar verificação de consistência e integridade do Ledger (Dry Run)"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRunningReconcile ? 'animate-spin' : ''}`} />
                <span>Auditar Consistência</span>
              </button>

              <button
                type="button"
                disabled={isRunningReconcile}
                onClick={() => handleRunReconcile(false)}
                className="py-2.5 px-3.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer shadow-md disabled:opacity-50"
                title="Executar reconciliação do Ledger e gravar lançamentos faltantes (Check-ins, Justificativas, Medalhas, Streaks)"
              >
                <Shield className={`w-3.5 h-3.5 ${isRunningReconcile ? 'animate-spin' : ''}`} />
                <span>Reconciliar Ledger</span>
              </button>

              <button
                type="button"
                disabled={isLoadingLedger}
                onClick={loadAdminLedger}
                className="p-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded-xl border border-neutral-800 transition cursor-pointer"
                title="Atualizar dados do Ledger"
              >
                <RefreshCw className={`w-4 h-4 ${isLoadingLedger ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Filtros da Auditoria */}
          <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              {/* Filtro por Aluno */}
              <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                <span className="text-[10px] font-bold text-neutral-400 uppercase">Atleta:</span>
                <select
                  value={adminLedgerFilterAluno}
                  onChange={(e) => setAdminLedgerFilterAluno(e.target.value)}
                  className="bg-neutral-900 text-white text-xs rounded-xl px-3 py-2 border border-neutral-800 outline-none focus:border-purple-500 w-full"
                >
                  <option value="todos">Todos os Atletas</option>
                  {alunos.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.nome} ({a.faixa})
                    </option>
                  ))}
                </select>
              </div>

              {/* Filtro por Evento */}
              <div className="flex items-center gap-1.5 min-w-[160px]">
                <span className="text-[10px] font-bold text-neutral-400 uppercase">Evento:</span>
                <select
                  value={adminLedgerFilterEvento}
                  onChange={(e) => setAdminLedgerFilterEvento(e.target.value)}
                  className="bg-neutral-900 text-white text-xs rounded-xl px-3 py-2 border border-neutral-800 outline-none focus:border-purple-500"
                >
                  <option value="todos">Todos os Eventos</option>
                  <option value="checkin">Check-in</option>
                  <option value="streak">Streak / Sequência</option>
                  <option value="medalha">Medalha de Competição</option>
                  <option value="conquista">Conquista</option>
                  <option value="meta">Meta Concluída</option>
                  <option value="resgate">Resgate de Gratificação</option>
                  <option value="estorno">Estorno</option>
                  <option value="ajuste">Ajuste Manual</option>
                </select>
              </div>
            </div>

            <div className="text-xs text-neutral-400 font-mono">
              Total de registros: <strong className="text-purple-300">{adminLedgerEntries.length}</strong>
            </div>
          </div>

          {/* Tabela do Livro Razão */}
          <div className="bg-[#141414] rounded-3xl border border-neutral-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#181818] border-b border-neutral-800 text-neutral-400 uppercase text-[10px] tracking-wider font-bold">
                    <th className="py-3 px-4">Data / ID</th>
                    <th className="py-3 px-4">Atleta</th>
                    <th className="py-3 px-4">Categoria / Evento</th>
                    <th className="py-3 px-4">Natureza</th>
                    <th className="py-3 px-4 text-center">Delta XP</th>
                    <th className="py-3 px-4 text-center">Saldo Resultante</th>
                    <th className="py-3 px-4">Motivo & Chave</th>
                    <th className="py-3 px-4">Operador</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-850">
                  {(() => {
                    const filtered = adminLedgerEntries.filter((item) => {
                      if (adminLedgerFilterEvento !== 'todos') {
                        const cat = (item.categoria || '').toLowerCase();
                        const nat = (item.natureza || '').toLowerCase();
                        if (adminLedgerFilterEvento === 'checkin' && !cat.includes('checkin')) return false;
                        if (adminLedgerFilterEvento === 'streak' && !cat.includes('streak')) return false;
                        if (adminLedgerFilterEvento === 'medalha' && !cat.includes('medalha')) return false;
                        if (adminLedgerFilterEvento === 'conquista' && !cat.includes('conquista')) return false;
                        if (adminLedgerFilterEvento === 'meta' && !cat.includes('meta')) return false;
                        if (adminLedgerFilterEvento === 'resgate' && !cat.includes('resgate') && !nat.includes('resgate')) return false;
                        if (adminLedgerFilterEvento === 'estorno' && !cat.includes('estorno') && !nat.includes('estorno')) return false;
                        if (adminLedgerFilterEvento === 'ajuste' && !cat.includes('ajuste') && !nat.includes('ajuste') && !nat.includes('manual')) return false;
                      }
                      return true;
                    });

                    if (filtered.length === 0) {
                      return (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-neutral-500">
                            <Shield className="w-10 h-10 mx-auto text-neutral-700 mb-2" />
                            <p className="font-bold text-sm text-neutral-400">Nenhum lançamento no Ledger encontrado</p>
                            <p className="text-xs text-neutral-500 mt-0.5">
                              Ajuste os filtros de atleta ou tipo de evento para visualizar o histórico.
                            </p>
                          </td>
                        </tr>
                      );
                    }

                    return filtered.map((entry) => {
                      const isCredit = (entry.deltaXp ?? 0) >= 0;
                      const studentObj = alunos.find((a) => String(a.id) === String(entry.alunoId));

                      return (
                        <tr key={entry.id} className="hover:bg-neutral-900/50 transition">
                          <td className="py-3 px-4 font-mono text-neutral-400">
                            <div>
                              {entry.data ||
                                (entry.createdAt
                                  ? (() => {
                                      try {
                                        return new Date(entry.createdAt).toLocaleDateString('pt-BR');
                                      } catch {
                                        return String(entry.createdAt);
                                      }
                                    })()
                                  : '—')}
                            </div>
                            <span className="text-[9px] text-neutral-600 block">#{String(entry.id).slice(-8)}</span>
                          </td>

                          <td className="py-3 px-4">
                            <strong className="text-white block font-bold">{studentObj?.nome || `ID: ${entry.alunoId}`}</strong>
                            {studentObj?.faixa && (
                              <span className="text-[10px] text-neutral-400 uppercase font-semibold">{studentObj.faixa}</span>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-neutral-800 text-neutral-300 border border-neutral-700">
                              {entry.categoria || 'Geral'}
                            </span>
                          </td>

                          <td className="py-3 px-4 font-mono text-[10px]">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border ${
                                entry.natureza?.includes('CREDITO')
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : entry.natureza?.includes('ESTORNO') || entry.natureza?.includes('CANCEL')
                                  ? 'bg-red-500/15 text-red-400 border-red-500/30'
                                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                              }`}
                            >
                              {entry.natureza || 'CREDITO'}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-center font-mono font-black text-sm">
                            <span className={isCredit ? 'text-emerald-400' : 'text-red-400'}>
                              {isCredit ? `+${entry.deltaXp}` : entry.deltaXp} XP
                            </span>
                          </td>

                          <td className="py-3 px-4 text-center font-mono text-xs text-neutral-300">
                            {entry.saldoPosterior !== undefined ? (
                              <span className="font-bold text-white">{entry.saldoPosterior} XP</span>
                            ) : (
                              '—'
                            )}
                          </td>

                          <td className="py-3 px-4 max-w-[200px]">
                            <p className="text-neutral-300 text-xs truncate" title={entry.motivo}>
                              {entry.motivo || 'Lançamento automático'}
                            </p>
                            {entry.idempotencyKey && (
                              <span className="text-[9px] font-mono text-neutral-600 block truncate" title={entry.idempotencyKey}>
                                key: {entry.idempotencyKey}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-neutral-400 text-xs truncate max-w-[120px]">
                            {entry.operador || 'Sistema (Auto)'}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAIS: CRIAR META & ATRIBUIR MEDALHA                                     */}
      {/* ========================================================================= */}

      {/* MODAL: CRIAR NOVA META */}
      {showNewGoalModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative text-left">
            <button
              onClick={() => setShowNewGoalModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 text-emerald-400 mb-5 pb-3 border-b border-neutral-900">
              <Target className="w-6 h-6" />
              <div>
                <h3 className="text-lg font-black text-white">Criar Nova Meta</h3>
                <p className="text-xs text-neutral-400">Atleta: {inspectedStudent?.nome}</p>
              </div>
            </div>

            <form onSubmit={handleCreateGoalSubmit} className="space-y-4">
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                  Título da Meta *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Comparecer a 4 treinos nesta semana"
                  value={newGoalTitulo}
                  onChange={(e) => setNewGoalTitulo(e.target.value)}
                  className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                  Descrição ou Estratégia
                </label>
                <textarea
                  rows={2}
                  placeholder="Instruções e plano para atingir o objetivo..."
                  value={newGoalDescricao}
                  onChange={(e) => setNewGoalDescricao(e.target.value)}
                  className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Tipo de Meta
                  </label>
                  <select
                    value={newGoalTipo}
                    onChange={(e) => setNewGoalTipo(e.target.value as any)}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500 font-bold"
                  >
                    <option value="semanal">Semanal</option>
                    <option value="mensal">Mensal</option>
                    <option value="competicao">Competição</option>
                    <option value="graduacao">Graduação</option>
                    <option value="personalizada">Personalizada</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Meta Alvo (Quantidade)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newGoalAlvo}
                    onChange={(e) => setNewGoalAlvo(Number(e.target.value))}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Unidade
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="treinos, medalhas, etc."
                    value={newGoalUnidade}
                    onChange={(e) => setNewGoalUnidade(e.target.value)}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Recompensa em XP
                  </label>
                  <input
                    type="number"
                    min={10}
                    step={10}
                    required
                    value={newGoalXP}
                    onChange={(e) => setNewGoalXP(Number(e.target.value))}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-neutral-900">
                <button
                  type="button"
                  onClick={() => setShowNewGoalModal(false)}
                  className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-black font-extrabold text-xs rounded-xl transition cursor-pointer shadow-md"
                >
                  Salvar Meta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ATRIBUIR MEDALHA */}
      {showAddMedalModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative text-left">
            <button
              onClick={() => setShowAddMedalModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 text-yellow-500 mb-5 pb-3 border-b border-neutral-900">
              <Medal className="w-6 h-6" />
              <div>
                <h3 className="text-lg font-black text-white">Atribuir Medalha de Competição</h3>
                <p className="text-xs text-neutral-400">Atleta: {inspectedStudent?.nome}</p>
              </div>
            </div>

            <form onSubmit={handleAddMedalSubmit} className="space-y-4">
              {isTeacherOrAdmin && alunos.length > 1 && (
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Atleta Selecionado *
                  </label>
                  <select
                    value={inspectedStudent?.id || alunos[0]?.id}
                    onChange={(e) => setSelectedAdminStudentId(Number(e.target.value))}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-yellow-500 font-bold"
                  >
                    {alunos.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} ({a.faixa || 'Faixa Branca'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                  Tipo da Medalha
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'ouro', label: 'Ouro 🥇 (300 pts)', color: 'border-yellow-500 text-yellow-400 bg-yellow-500/10' },
                    { id: 'prata', label: 'Prata 🥈 (200 pts)', color: 'border-neutral-300 text-neutral-300 bg-neutral-300/10' },
                    { id: 'bronze', label: 'Bronze 🥉 (150 pts)', color: 'border-amber-600 text-amber-500 bg-amber-600/10' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMedalType(m.id as any)}
                      className={`py-3 px-2 rounded-xl text-xs font-bold border transition text-center cursor-pointer ${
                        medalType === m.id ? `${m.color} ring-2 ring-orange-500` : 'border-neutral-800 bg-neutral-900 text-neutral-400'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                  Nome do Torneio / Evento *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Campeonato Estadual ACBJJ PRO 2026"
                  value={medalEvento}
                  onChange={(e) => setMedalEvento(e.target.value)}
                  className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-yellow-500"
                />
              </div>

              <div className="flex gap-2 pt-3 border-t border-neutral-900">
                <button
                  type="button"
                  onClick={() => setShowAddMedalModal(false)}
                  className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-gradient-to-r from-yellow-500 to-amber-600 hover:brightness-110 text-black font-extrabold text-xs rounded-xl transition cursor-pointer shadow-md"
                >
                  Salvar Medalha (+XP)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REVOGAR CONQUISTA COM MOTIVO E ESTORNO NO LEDGER */}
      {achievementToRevoke && inspectedStudent && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1150] flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative text-left">
            <button
              onClick={() => {
                if (!isRevokingAchievement) {
                  setAchievementToRevoke(null);
                  setRevokeMotivo('Revogação manual por administrador');
                }
              }}
              disabled={isRevokingAchievement}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer disabled:opacity-40"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-red-400 mb-4 pb-3 border-b border-neutral-850">
              <div className="p-2.5 bg-red-950/80 rounded-2xl border border-red-500/30">
                <AlertCircle className="w-6 h-6 text-red-400" />
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-tight">
                  Revogar Conquista
                </h3>
                <p className="text-xs text-neutral-400">
                  Estorno de pontuação e registro contábil no Ledger
                </p>
              </div>
            </div>

            <div className="space-y-3.5 text-xs text-neutral-300 bg-neutral-900/60 p-4 rounded-2xl border border-neutral-800/80 mb-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-800">
                <div>
                  <span className="text-[10px] uppercase font-bold text-neutral-400 block">Atleta</span>
                  <span className="font-extrabold text-white text-sm">{inspectedStudent.nome}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-neutral-400 block">Estorno Previsto</span>
                  <span className="font-black text-red-400 text-sm">-{achievementToRevoke.pontosXP || 100} XP</span>
                </div>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-neutral-400 block">Conquista Selecionada</span>
                <div className="flex items-center gap-2.5 mt-1.5 p-2 bg-[#171717] rounded-xl border border-neutral-800">
                  <span className="text-xl">🏆</span>
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-white text-xs block truncate">{achievementToRevoke.titulo}</span>
                    <span className="text-[11px] text-neutral-400 block line-clamp-2">{achievementToRevoke.descricao}</span>
                  </div>
                </div>
              </div>

              <div className="p-3 bg-red-950/30 border border-red-900/40 rounded-xl text-red-300 text-[11px] space-y-1">
                <p className="font-bold flex items-center gap-1.5 text-red-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Efeito Contábil no Ledger:
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-neutral-300 pl-1">
                  <li>O status da conquista será alterado para <strong>revogada</strong>.</li>
                  <li>Será lançado um <strong>estorno contábil de -{achievementToRevoke.pontosXP || 100} XP</strong> no histórico do atleta.</li>
                  <li>O histórico de auditoria permanecerá preservado de forma imutável.</li>
                </ul>
              </div>
            </div>

            <div className="space-y-1.5 mb-5">
              <label className="text-[10px] font-black uppercase tracking-wider text-neutral-300 block">
                Motivo da Revogação *
              </label>
              <textarea
                rows={2}
                value={revokeMotivo}
                onChange={(e) => setRevokeMotivo(e.target.value)}
                disabled={isRevokingAchievement}
                placeholder="Informe o motivo detalhado da revogação..."
                className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-red-500 resize-none transition disabled:opacity-50"
              />
              <span className="text-[10px] text-neutral-500 block">
                Este motivo ficará registrado permanentemente na auditoria do Ledger.
              </span>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={isRevokingAchievement}
                onClick={() => {
                  setAchievementToRevoke(null);
                  setRevokeMotivo('Revogação manual por administrador');
                }}
                className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isRevokingAchievement || !revokeMotivo.trim()}
                onClick={handleConfirmRevokeAchievement}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white font-black text-xs rounded-xl transition cursor-pointer shadow-lg shadow-red-600/30 flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isRevokingAchievement ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Estornando...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Confirmar Revogação</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMAR EXCLUSÃO DE MEDALHA COM REVERSÃO EM CASCATA */}
      {medalToDelete && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1150] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative text-left">
            <button
              onClick={() => setMedalToDelete(null)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-red-500 mb-4 pb-3 border-b border-neutral-850">
              <div className="p-2.5 bg-red-500/10 rounded-2xl border border-red-500/20">
                <AlertCircle className="w-6 h-6 text-red-500" />
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-tight">
                  Remover Medalha do Histórico
                </h3>
                <p className="text-xs text-neutral-400">
                  Estorno de premiação competitiva
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs text-neutral-300 bg-neutral-900/60 p-4 rounded-2xl border border-neutral-800/80 mb-5">
              <p>
                Deseja realmente remover a medalha de{' '}
                <span className="font-extrabold text-amber-400 uppercase">
                  {medalToDelete.tipo}
                </span>{' '}
                do evento <strong className="text-white">"{medalToDelete.evento}"</strong> conquistada por{' '}
                <strong className="text-white">{inspectedStudent?.nome || 'Atleta'}</strong>?
              </p>
              <div className="p-3 bg-red-950/30 border border-red-900/40 rounded-xl text-red-400 text-[11px] space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Efeito do estorno em cascata:
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-neutral-400 pl-1">
                  <li>Serão debitados <strong>{medalToDelete.pontosXP || (medalToDelete.tipo === 'ouro' ? 300 : medalToDelete.tipo === 'prata' ? 200 : 150)} XP</strong> da pontuação de competição do atleta.</li>
                  <li>A contagem de medalhas de {medalToDelete.tipo} será reduzida em 1.</li>
                </ul>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMedalToDelete(null)}
                className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targetMedal = medalToDelete;
                  const targetStudent = inspectedStudent;
                  setMedalToDelete(null);
                  if (onRemoverMedalha && targetStudent) {
                    await onRemoverMedalha(targetMedal.id, targetStudent.id);
                    loadStudentGamificationData(targetStudent.id);
                  }
                }}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white font-black text-xs rounded-xl transition cursor-pointer shadow-lg shadow-red-600/30"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: AJUSTAR CONTADORES DE MEDALHAS */}
      {showAdjustMedalsModal && inspectedStudent && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative text-left">
            <button
              onClick={() => setShowAdjustMedalsModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 text-orange-400 mb-4 pb-3 border-b border-neutral-900">
              <Sliders className="w-6 h-6 text-orange-400" />
              <div>
                <h3 className="text-lg font-black text-white">Ajustar Contadores de Medalhas</h3>
                <p className="text-xs text-neutral-400">Atleta: <span className="text-white font-bold">{inspectedStudent.nome}</span></p>
              </div>
            </div>

            <div className="space-y-4 my-4">
              <div className="p-3 bg-neutral-900/60 rounded-xl border border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🥇</span>
                    <div>
                      <span className="text-xs font-bold text-yellow-400 block">Medalhas de Ouro</span>
                      <span className="text-[10px] text-neutral-400">+300 XP por medalha</span>
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={adjustOuro}
                    onChange={(e) => {
                      const val = Math.max(0, parseInt(e.target.value) || 0);
                      setAdjustOuro(val);
                      setAdjustPontos(val * 300 + adjustPrata * 200 + adjustBronze * 150);
                    }}
                    className="w-20 bg-[#1c1c1c] text-white font-bold text-center border border-neutral-700 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-yellow-500"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🥈</span>
                    <div>
                      <span className="text-xs font-bold text-neutral-300 block">Medalhas de Prata</span>
                      <span className="text-[10px] text-neutral-400">+200 pts por medalha</span>
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={adjustPrata}
                    onChange={(e) => {
                      const val = Math.max(0, parseInt(e.target.value) || 0);
                      setAdjustPrata(val);
                      setAdjustPontos(adjustOuro * 300 + val * 200 + adjustBronze * 150);
                    }}
                    className="w-20 bg-[#1c1c1c] text-white font-bold text-center border border-neutral-700 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-neutral-400"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🥉</span>
                    <div>
                      <span className="text-xs font-bold text-amber-600 block">Medalhas de Bronze</span>
                      <span className="text-[10px] text-neutral-400">+150 pts por medalha</span>
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={adjustBronze}
                    onChange={(e) => {
                      const val = Math.max(0, parseInt(e.target.value) || 0);
                      setAdjustBronze(val);
                      setAdjustPontos(adjustOuro * 300 + adjustPrata * 200 + val * 150);
                    }}
                    className="w-20 bg-[#1c1c1c] text-white font-bold text-center border border-neutral-700 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-amber-600"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-neutral-800/80">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🏆</span>
                    <div>
                      <span className="text-xs font-bold text-orange-400 block">Pontos de Competição</span>
                      <span className="text-[10px] text-neutral-400">Total calculado para o ranking oficial</span>
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max="99999"
                    value={adjustPontos}
                    onChange={(e) => setAdjustPontos(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-24 bg-[#1c1c1c] text-white font-bold text-center border border-neutral-700 rounded-lg px-2 py-1.5 text-sm outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300/90 text-[11px]">
                <p className="flex items-center gap-1 font-bold">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  Histórico Oficial:
                </p>
                <p className="text-neutral-400 mt-0.5">
                  Ao salvar, os pontos de competição e medalhas serão registrados no histórico oficial (Fonte B). O nível e o XP de progressão do atleta não são alterados.
                </p>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdjustMedalsModal(false)}
                className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveAdjustMedalsSubmit}
                className="flex-1 py-2.5 bg-gradient-to-r from-orange-500 to-amber-600 hover:brightness-110 text-black font-extrabold text-xs rounded-xl transition cursor-pointer shadow-lg shadow-orange-500/20"
              >
                Salvar Contadores
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CADASTRAR / EDITAR GRATIFICAÇÃO (ADMINISTRATIVO)                    */}
      {/* ========================================================================= */}
      {showRewardModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-2xl w-full border border-neutral-800 shadow-2xl relative text-left my-8 max-h-[90vh] flex flex-col">
            <button
              onClick={() => setShowRewardModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer z-10"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-amber-400 mb-4 pb-3 border-b border-neutral-850 shrink-0">
              <div className="p-2.5 bg-amber-500/10 rounded-2xl border border-amber-500/20">
                <Gift className="w-6 h-6 text-amber-400" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white uppercase tracking-tight">
                  {editingReward ? 'Editar Gratificação & Recompensa' : 'Nova Gratificação & Recompensa'}
                </h3>
                <p className="text-xs text-neutral-400">
                  Configure os critérios, benefícios e requisitos de resgate desta premiação
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveRewardSubmit} className="space-y-4 overflow-y-auto pr-1 flex-1">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Título da Gratificação *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Desconto de 50% na Anuidade ou Kimono Oficial"
                    value={formTitulo}
                    onChange={(e) => setFormTitulo(e.target.value)}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-amber-500 transition"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Categoria
                  </label>
                  <select
                    value={formCategoria}
                    onChange={(e) => setFormCategoria(e.target.value as RewardCategory)}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-amber-500"
                  >
                    <option value="reconhecimento">Reconhecimento</option>
                    <option value="equipamento">Equipamento</option>
                    <option value="graduacao">Graduação</option>
                    <option value="campeonato">Campeonato</option>
                    <option value="experiencia">Experiência</option>
                    <option value="outros">Outros</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                  Descrição Completa *
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Descreva detalhadamente o benefício, como funciona e o que o atleta receberá..."
                  value={formDescricao}
                  onChange={(e) => setFormDescricao(e.target.value)}
                  className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-amber-500 resize-none transition"
                />
              </div>

              {/* Ícone e Atalhos Rápidos */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                  Ícone / Emoji Representativo
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={formIcone}
                    onChange={(e) => setFormIcone(e.target.value)}
                    maxLength={4}
                    className="w-16 text-center text-xl bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl py-2 outline-none focus:border-amber-500"
                  />
                  <div className="flex flex-wrap gap-1.5 flex-1">
                    {['🎁', '🥋', '🥇', '🥈', '🥉', '👕', '🎟️', '🏆', '⭐', '🛡️', '💎', '🎓', '⚡', '🔥'].map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setFormIcone(emoji)}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm transition cursor-pointer ${
                          formIcone === emoji
                            ? 'bg-amber-500/20 border border-amber-500 text-white'
                            : 'bg-[#1e1e1e] hover:bg-neutral-800 border border-neutral-800 text-neutral-300'
                        }`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Requisitos de Desbloqueio */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Nível Mínimo (LVL)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={formNivel}
                    onChange={(e) => setFormNivel(Number(e.target.value) || 1)}
                    className="w-full bg-[#202020] text-white border border-neutral-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    XP Mínimo Requerido
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={formXP}
                    onChange={(e) => setFormXP(Number(e.target.value) || 0)}
                    className="w-full bg-[#202020] text-white border border-neutral-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500 font-mono"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Selo / Badge (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: OFICIAL ACBJJ"
                    value={formBadge}
                    onChange={(e) => setFormBadge(e.target.value)}
                    className="w-full bg-[#202020] text-white border border-neutral-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Valor Estimado (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: R$ 250,00"
                    value={formValorEstimado}
                    onChange={(e) => setFormValorEstimado(e.target.value)}
                    className="w-full bg-[#202020] text-white border border-neutral-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Regra de Desbloqueio e Controle de Estoque */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Operador dos Requisitos (Regra)
                  </label>
                  <select
                    value={formRegraTipo}
                    onChange={(e) => setFormRegraTipo(e.target.value as 'AND' | 'OR')}
                    className="w-full bg-[#202020] text-white border border-neutral-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500 font-bold"
                  >
                    <option value="AND">E (Requer Nível E XP Mínimo)</option>
                    <option value="OR">OU (Requer Nível OU XP Mínimo)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Limite de Estoque (opcional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="Ilimitado (em branco)"
                    value={formLimiteEstoque}
                    onChange={(e) => setFormLimiteEstoque(e.target.value)}
                    className="w-full bg-[#202020] text-white border border-neutral-700 rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </div>

              {/* Regras e Instruções */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                  Regras e Instruções de Resgate
                </label>
                <input
                  type="text"
                  placeholder="Ex: Retirar na secretaria ou solicitar agendamento com a coordenação técnica"
                  value={formRegrasResgate}
                  onChange={(e) => setFormRegrasResgate(e.target.value)}
                  className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-amber-500 transition"
                />
              </div>

              {/* Status Ativo Toggle */}
              <div className="flex items-center justify-between p-3.5 bg-[#181818] rounded-2xl border border-neutral-800">
                <div>
                  <span className="text-xs font-bold text-white block">Disponibilidade da Gratificação</span>
                  <span className="text-[11px] text-neutral-400">
                    Gratificações ativas aparecem imediatamente no catálogo para todos os alunos e atletas
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setFormAtivo(!formAtivo)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 ${
                    formAtivo
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                  }`}
                >
                  {formAtivo ? <CheckCircle2 className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{formAtivo ? 'Ativa' : 'Inativa (Pausada)'}</span>
                </button>
              </div>

              {/* Modal Buttons */}
              <div className="flex gap-2 pt-3 border-t border-neutral-900 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowRewardModal(false)}
                  className="flex-1 py-3 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingReward}
                  className="flex-1 py-3 bg-gradient-to-r from-amber-500 to-yellow-600 hover:brightness-110 text-black font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingReward ? 'Salvando...' : editingReward ? 'Salvar Alterações' : 'Criar Gratificação'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SOLICITAÇÕES DE RESGATE & HISTÓRICO (ADMINISTRATIVO)                */}
      {/* ========================================================================= */}
      {showRedemptionsModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-3xl w-full border border-neutral-800 shadow-2xl relative text-left my-8 max-h-[90vh] flex flex-col">
            <button
              onClick={() => setShowRedemptionsModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer z-10"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center justify-between pb-4 mb-4 border-b border-neutral-850 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/10 rounded-2xl border border-amber-500/20">
                  <ListOrdered className="w-6 h-6 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white uppercase tracking-tight">
                    Solicitações de Resgate & Gratificações
                  </h3>
                  <p className="text-xs text-neutral-400">
                    Acompanhe e despache as premiações solicitadas pelos atletas e competidores
                  </p>
                </div>
              </div>

              <button
                onClick={fetchRewardsAndRedemptions}
                className="p-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-xl border border-neutral-800 transition cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                title="Recarregar solicitações"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRewards ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Atualizar</span>
              </button>
            </div>

            {/* Status Filter Tabs */}
            <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap gap-1.5 pb-3 border-b border-neutral-900 shrink-0">
              {[
                { id: 'todas', label: 'Todas as Solicitações' },
                { id: 'solicitado', label: 'Pendentes / Solicitadas' },
                { id: 'em_analise', label: 'Em Análise' },
                { id: 'entregue', label: 'Entregues / Concluídas' },
                { id: 'cancelado', label: 'Canceladas' },
              ].map((tab, idx) => (
                <button
                  key={tab.id}
                  onClick={() => setRedemptionFilterStatus(tab.id)}
                  className={`py-1.5 px-2.5 rounded-xl text-xs font-bold transition cursor-pointer text-center justify-center flex items-center ${
                    idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    redemptionFilterStatus === tab.id
                      ? 'bg-amber-500 text-black font-black'
                      : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                </button>
              ))}
            </div>

            {/* Redemptions List */}
            <div className="overflow-y-auto space-y-3 pt-3 pr-1 flex-1">
              {(() => {
                const filtered = redemptionsList.filter((rg) => {
                  if (redemptionFilterStatus !== 'todas' && rg.status !== redemptionFilterStatus) return false;
                  return true;
                });

                if (filtered.length === 0) {
                  return (
                    <div className="p-12 text-center text-neutral-500 space-y-2">
                      <Gift className="w-10 h-10 mx-auto text-neutral-700" />
                      <p className="text-xs font-bold text-neutral-400">Nenhuma solicitação de resgate encontrada</p>
                      <p className="text-[11px] text-neutral-500">
                        Quando os atletas solicitarem suas recompensas desbloqueadas, elas aparecerão aqui para despacho.
                      </p>
                    </div>
                  );
                }

                return filtered.map((rg) => {
                  const targetReward = rewardsList.find((r) => r.id === rg.recompensaId);

                  return (
                    <div
                      key={rg.id}
                      className="p-4 bg-[#181818] rounded-2xl border border-neutral-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-3 transition"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-base">{targetReward?.icone || '🎁'}</span>
                          <h4 className="text-sm font-black text-white">
                            {targetReward?.titulo || rg.recompensaId}
                          </h4>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
                              rg.status === 'entregue'
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                : rg.status === 'em_analise'
                                ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30'
                                : rg.status === 'cancelado'
                                ? 'bg-red-500/20 text-red-400 border-red-500/30'
                                : 'bg-orange-500/20 text-orange-400 border-orange-500/30'
                            }`}
                          >
                            {rg.status === 'entregue'
                              ? 'Entregue ✓'
                              : rg.status === 'em_analise'
                              ? 'Em Análise'
                              : rg.status === 'cancelado'
                              ? 'Cancelado'
                              : 'Solicitado'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400">
                          <span>
                            Atleta: <strong className="text-white">{rg.alunoNome || 'Atleta'}</strong>
                          </span>
                          <span>•</span>
                          <span>Data: {rg.dataSolicitacao}</span>
                          {rg.atendidoPor && (
                            <>
                              <span>•</span>
                              <span>Atendido por: {rg.atendidoPor}</span>
                            </>
                          )}
                        </div>

                        {rg.observacoes && (
                          <p className="text-[11px] text-neutral-400 italic bg-[#202020] px-2.5 py-1 rounded-lg border border-neutral-750">
                            Obs: {rg.observacoes}
                          </p>
                        )}
                      </div>

                      {/* Action Status Selector */}
                      <div className="flex items-center gap-2 w-full md:w-auto justify-end pt-2 md:pt-0 border-t md:border-t-0 border-neutral-800">
                        {rg.status !== 'entregue' && (
                          <button
                            onClick={() => handleUpdateRedemptionStatus(rg.id, 'entregue', 'Entregue com sucesso')}
                            className="py-1.5 px-3 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Marcar Entregue</span>
                          </button>
                        )}

                        {rg.status === 'solicitado' && (
                          <button
                            onClick={() => handleUpdateRedemptionStatus(rg.id, 'em_analise', 'Em separação no estoque')}
                            className="py-1.5 px-3 bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-400 border border-yellow-500/30 rounded-xl text-xs font-bold transition cursor-pointer"
                          >
                            Em Análise
                          </button>
                        )}

                        {rg.status !== 'cancelado' && rg.status !== 'estornado' && rg.status !== 'entregue' && (
                          <button
                            onClick={() => handleOpenRejectModal(rg.id)}
                            className="py-1.5 px-2.5 bg-neutral-900 hover:bg-red-950/40 text-neutral-400 hover:text-red-400 border border-neutral-800 rounded-xl text-xs transition cursor-pointer"
                            title="Recusar solicitação informando o motivo detalhado"
                          >
                            Recusar
                          </button>
                        )}

                        {rg.status !== 'cancelado' && rg.status !== 'estornado' ? (
                          <button
                            onClick={() => handleEstornoResgate(rg.id)}
                            className="py-1.5 px-2.5 bg-neutral-900 hover:bg-red-950/40 text-neutral-400 hover:text-red-400 border border-neutral-800 rounded-xl text-xs transition cursor-pointer"
                            title="Estornar/cancelar solicitação e liberar benefício para o atleta"
                          >
                            Estornar / Cancelar
                          </button>
                        ) : (
                          <span className="text-[10px] text-neutral-500 font-bold px-2 py-1 bg-neutral-900 rounded-lg">
                            Estornado / Liberado
                          </span>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Custom Confirmation Modal for Deleting Reward */}
      {rewardToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[999999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto animate-fade-in">
            <div
              className="bg-neutral-900 border border-neutral-700/90 rounded-2xl w-full max-w-md p-6 shadow-2xl shadow-black/90 flex flex-col gap-5 relative z-[1000000]"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-red-950/80 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0 shadow-lg shadow-red-950/50">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-bold text-neutral-100 leading-snug">
                    Excluir Gratificação
                  </h3>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Tem certeza que deseja desativar/excluir a recompensa{' '}
                    <strong className="text-amber-400 font-bold">"{rewardToDelete.titulo}"</strong>?
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-neutral-950/90 border border-neutral-800/90 rounded-xl text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-400 font-semibold text-[11px]">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Aviso de Catálogo:
                </div>
                <p className="text-[11px] leading-relaxed text-neutral-400">
                  A recompensa não aparecerá mais para resgate pelos alunos na loja de XP.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-800">
                <button
                  type="button"
                  disabled={isDeletingReward}
                  onClick={() => setRewardToDelete(null)}
                  className="px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl border border-neutral-700 transition"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isDeletingReward}
                  onClick={handleConfirmDeleteReward}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white font-bold text-xs rounded-xl shadow-lg shadow-red-950/50 transition active:scale-95 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirmar Exclusão</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL: AJUSTE MANUAL DE XP (ADMIN ONLY) */}
      {showManualAdjustmentModal &&
        createPortal(
          <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
            <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative text-left">
              <button
                onClick={() => setShowManualAdjustmentModal(false)}
                className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-3 text-purple-400 mb-4 pb-3 border-b border-neutral-850">
                <div className="p-2.5 bg-purple-600/20 rounded-2xl border border-purple-500/30">
                  <Sliders className="w-6 h-6 text-purple-400" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white uppercase tracking-tight">
                    Ajuste Manual de XP
                  </h3>
                  <p className="text-xs text-neutral-400">
                    Lançamento com auditoria no Livro Razão oficial (XP Ledger)
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmitManualAdjustment} className="space-y-4">
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Atleta Beneficiário *
                  </label>
                  <select
                    value={adjAlunoId}
                    onChange={(e) => setAdjAlunoId(e.target.value)}
                    required
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-purple-500 font-bold"
                  >
                    <option value="">Selecione um atleta...</option>
                    {alunos.map((a) => (
                      <option key={a.id} value={String(a.id)}>
                        {a.nome} ({a.faixa})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                      Operação Contábil
                    </label>
                    <select
                      value={adjNatureza}
                      onChange={(e) => setAdjNatureza(e.target.value as 'CREDITO' | 'DEBITO')}
                      className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-purple-500 font-bold"
                    >
                      <option value="CREDITO">Crédito (+XP)</option>
                      <option value="DEBITO">Débito / Estorno (-XP)</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400">
                        Quantidade de XP *
                      </label>
                      <span className="text-[9px] text-purple-400 font-bold">50 em 50</span>
                    </div>
                    <div className="relative flex items-center">
                      <button
                        type="button"
                        onClick={() => setAdjDeltaXp((prev) => Math.max(50, (Number(prev) || 50) - 50))}
                        className="px-2.5 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-l-xl text-xs font-bold border-y border-l border-neutral-750 transition cursor-pointer select-none"
                        title="Diminuir 50 XP"
                      >
                        -50
                      </button>
                      <input
                        type="number"
                        min={50}
                        step={50}
                        required
                        value={adjDeltaXp === 0 ? '' : adjDeltaXp}
                        onChange={(e) => {
                          const v = e.target.value;
                          setAdjDeltaXp(v === '' ? 0 : Number(v));
                        }}
                        onBlur={() => {
                          if (!adjDeltaXp || adjDeltaXp < 50) {
                            setAdjDeltaXp(50);
                          }
                        }}
                        className="w-full bg-[#1c1c1c] text-white border-y border-neutral-750 py-2 text-xs text-center outline-none focus:border-purple-500 font-mono font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => setAdjDeltaXp((prev) => Math.max(50, (Number(prev) || 0) + 50))}
                        className="px-2.5 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-r-xl text-xs font-bold border-y border-r border-neutral-750 transition cursor-pointer select-none"
                        title="Aumentar 50 XP"
                      >
                        +50
                      </button>
                    </div>
                  </div>
                </div>

                {/* ATALHOS RÁPIDOS DE 50 EM 50 */}
                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1.5">
                    Atalhos Rápidos (de 50 em 50)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[50, 100, 150, 200, 250, 300, 350, 400, 500, 1000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAdjDeltaXp(preset)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition cursor-pointer ${
                          adjDeltaXp === preset
                            ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30 ring-1 ring-purple-400'
                            : 'bg-neutral-850 text-neutral-300 hover:bg-neutral-800 hover:text-white border border-neutral-750'
                        }`}
                      >
                        {preset} XP
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-neutral-500 mt-1.5">
                    Valores autorizados: múltiplos de 50 (50, 100, 150, 200, 250, 300, 350, 400...).
                  </p>
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Categoria do Ajuste
                  </label>
                  <select
                    value={adjCategoria}
                    onChange={(e) => setAdjCategoria(e.target.value)}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-purple-500 font-bold"
                  >
                    <option value="bonificacao">Bonificação por Mérito / Destaque</option>
                    <option value="campeonato">Premiação Extra de Campeonato</option>
                    <option value="correcao">Correção de Lançamento / Saldo</option>
                    <option value="seminario">Participação em Seminário Técnico</option>
                    <option value="outros">Outros Motivos Administrativos</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                    Justificativa / Motivo Obrigatório (Mínimo 5 caracteres) *
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Explique detalhadamente a razão deste ajuste para a auditoria contábil..."
                    value={adjMotivo}
                    onChange={(e) => setAdjMotivo(e.target.value)}
                    className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-purple-500 resize-none transition"
                  />
                </div>

                <div className="flex gap-2 pt-3 border-t border-neutral-900">
                  <button
                    type="button"
                    onClick={() => setShowManualAdjustmentModal(false)}
                    className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isApplyingAdjustment}
                    className="flex-1 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:brightness-110 text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-lg shadow-purple-600/30 disabled:opacity-50"
                  >
                    {isApplyingAdjustment ? 'Gravando no Ledger...' : 'Gravar Ajuste'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL: RELATÓRIO DE RECONCILIAÇÃO CONTÁBIL */}
      {showReconcileReportModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative text-left">
            <button
              onClick={() => setShowReconcileReportModal(false)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-emerald-400 mb-4 pb-3 border-b border-neutral-850">
              <div className="p-2.5 bg-emerald-500/20 rounded-2xl border border-emerald-500/30">
                <Shield className="w-6 h-6 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white uppercase tracking-tight">
                  Relatório de Reconciliação Contábil
                </h3>
                <p className="text-xs text-neutral-400">
                  Resultado da auditoria de integridade do XP Ledger
                </p>
              </div>
            </div>

            <div className="space-y-3 my-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                  <span className="text-[10px] text-neutral-400 font-bold uppercase block">Status da Auditoria</span>
                  <span className={`text-sm font-black ${reconcileReport?.classificacao?.inconsistentesCorrigiveis ? 'text-amber-400' : 'text-emerald-400'}`}>
                    {reconcileReport?.classificacao?.inconsistentesCorrigiveis
                      ? `${reconcileReport.classificacao.inconsistentesCorrigiveis} Divergências`
                      : '100% Consistente'}
                  </span>
                </div>

                <div className="bg-[#181818] p-3.5 rounded-2xl border border-neutral-800">
                  <span className="text-[10px] text-neutral-400 font-bold uppercase block">Modo</span>
                  <span className="text-sm font-black text-white">
                    {reconcileReport?.dryRun ? 'Auditoria (Dry Run)' : 'Execução Aplicada'}
                  </span>
                </div>
              </div>

              {/* Contadores Analisados */}
              {reconcileReport?.analisados && (
                <div className="bg-[#181818] p-3.5 rounded-2xl border border-neutral-800 space-y-1.5 text-xs">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Fontes Analisadas</span>
                  <div className="grid grid-cols-2 gap-2 text-neutral-300">
                    <div>Check-ins: <span className="font-mono font-bold text-white">{reconcileReport.analisados.checkins || 0}</span></div>
                    <div>Justificativas: <span className="font-mono font-bold text-white">{reconcileReport.analisados.justificativas || 0}</span></div>
                    <div>Medalhas: <span className="font-mono font-bold text-white">{reconcileReport.analisados.medalhas || 0}</span></div>
                    <div>Streaks Seman.: <span className="font-mono font-bold text-white">{reconcileReport.analisados.streaks || 0}</span></div>
                  </div>
                </div>
              )}

              <div className="bg-[#181818] p-3.5 rounded-2xl border border-neutral-800 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-neutral-400">Lançamentos Coerentes:</span>
                  <span className="font-mono text-emerald-400 font-bold">
                    {reconcileReport?.classificacao?.coerentes || 0}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-neutral-400">Inconsistências Corrigíveis:</span>
                  <span className={`font-mono font-bold ${reconcileReport?.classificacao?.inconsistentesCorrigiveis ? 'text-amber-400' : 'text-neutral-400'}`}>
                    {reconcileReport?.classificacao?.inconsistentesCorrigiveis || 0}
                  </span>
                </div>
                {!reconcileReport?.dryRun && (
                  <div className="flex justify-between items-center text-xs border-t border-neutral-800 pt-2">
                    <span className="text-neutral-400">Lançamentos Inseridos:</span>
                    <span className="font-mono text-purple-400 font-bold">
                      +{reconcileReport?.acoesExecutadas?.lancamentosInseridos || 0}
                    </span>
                  </div>
                )}
              </div>

              {reconcileReport?.detalhesInconsistencias && reconcileReport.detalhesInconsistencias.length > 0 && (
                <div className="p-3 bg-[#181818] rounded-xl border border-neutral-800 text-xs text-neutral-300 max-h-36 overflow-y-auto space-y-1">
                  <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block mb-1">
                    Itens Identificados ({reconcileReport.detalhesInconsistencias.length})
                  </span>
                  {reconcileReport.detalhesInconsistencias.slice(0, 15).map((item: any, idx: number) => (
                    <div key={idx} className="text-[11px] font-mono text-neutral-300 flex justify-between border-b border-neutral-850 pb-1">
                      <span>[{item.tipo}] Aluno {item.alunoId}: {item.motivo}</span>
                      <span className="text-emerald-400 font-bold">+{item.deltaXp} XP</span>
                    </div>
                  ))}
                  {reconcileReport.detalhesInconsistencias.length > 15 && (
                    <p className="text-[10px] text-neutral-500 italic text-center pt-1">
                      ...e mais {reconcileReport.detalhesInconsistencias.length - 15} itens
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-3 border-t border-neutral-900">
              {reconcileReport?.dryRun && (reconcileReport?.classificacao?.inconsistentesCorrigiveis || 0) > 0 && (
                <button
                  type="button"
                  disabled={isRunningReconcile}
                  onClick={() => handleRunReconcile(false)}
                  className="flex-1 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer shadow-lg disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Executar Correção Agora</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowReconcileReportModal(false)}
                className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Fechar Relatório
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: RECUSAR SOLICITAÇÃO DE RESGATE COM MOTIVO */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative text-left">
            <button
              onClick={() => {
                setShowRejectModal(false);
                setRejectRedemptionId(null);
                setRejectMotivo('');
              }}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-red-400 mb-4 pb-3 border-b border-neutral-850">
              <div className="p-2.5 bg-red-950/80 rounded-2xl border border-red-500/40">
                <AlertCircle className="w-6 h-6 text-red-400" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white uppercase tracking-tight">
                  Recusar Solicitação
                </h3>
                <p className="text-xs text-neutral-400">
                  O XP reservado será estornado ao atleta e o item retornará ao estoque
                </p>
              </div>
            </div>

            <div className="space-y-4 my-2">
              <div>
                <label className="text-[10px] font-black uppercase tracking-wider text-neutral-400 block mb-1">
                  Motivo da Recusa (obrigatório) *
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Informe o motivo da recusa (ex: falta de estoque de tamanho, critérios não validados)..."
                  value={rejectMotivo}
                  onChange={(e) => setRejectMotivo(e.target.value)}
                  className="w-full bg-[#1c1c1c] text-white border border-neutral-750 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-red-500 resize-none transition"
                />
              </div>

              <div className="flex gap-2 pt-2 border-t border-neutral-900">
                <button
                  type="button"
                  onClick={() => {
                    setShowRejectModal(false);
                    setRejectRedemptionId(null);
                    setRejectMotivo('');
                  }}
                  className="flex-1 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-400 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={isRejecting || !rejectMotivo.trim()}
                  onClick={handleConfirmReject}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white font-black text-xs uppercase tracking-wider rounded-xl transition cursor-pointer shadow-lg shadow-red-600/30 disabled:opacity-50"
                >
                  {isRejecting ? 'Recusando...' : 'Confirmar Recusa'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Extrato Auditado de XP de Progressão */}
      <XpProgressionLedgerModal
        isOpen={isXpLedgerModalOpen}
        onClose={() => setIsXpLedgerModalOpen(false)}
        alunoId={inspectedStudent?.id || targetStudent?.id || currentUser?.alunoId || currentUser?.id}
        alunoNome={inspectedStudent?.nome || targetStudent?.nome || currentUser?.nome}
        alunoFaixa={inspectedStudent?.faixa || targetStudent?.faixa}
        alunoFoto={inspectedStudent?.foto || inspectedStudent?.fotoPerfil}
        currentUser={currentUser}
        initialEntries={alunoLedgerEntries}
        initialBalances={ledgerBalances}
      />

    </div>
  );
}
