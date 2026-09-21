import React, { useState, useMemo, useEffect } from 'react';
import {
  Printer,
  Eye,
  Calendar,
  CheckSquare,
  Square,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Users,
  ShieldCheck,
  Clock,
  Sparkles,
  FileText,
  User as UserIcon,
  Pin,
  Layers,
  X,
  Check,
  Loader2,
  Crown,
  Briefcase,
} from 'lucide-react';
import { User, Student, CarteirinhaConfig, UserCarteirinhaData, ClassUnit, stripTurmaFields } from '../types';
import {
  getUserCarteirinhaData,
  getPerfilCarteirinhaLabel,
  getCarteirinhaConfig,
  getPersonCandidateTurmas,
  CandidateTurmaItem,
  invalidateCarteirinhaCache,
  isCarteirinhaGoldActive,
  setCarteirinhaGoldActive,
  isUserAdminAccount,
} from '../utils/carteirinhaUtils';
import {
  openCarteirinhaInNewTab,
  printCarteirinhaInNewTab,
  openCarteirinhaBatchInNewTab,
  BatchPrintMode,
} from '../utils/carteirinhaPrintDocument';
import { findCanonicalStudentForUser } from '../utils/operationalEligibility';
import { getAuthHeaders } from '../utils/authHeaders';

export function parseUserRegistrationDate(user: User): Date | null {
  const raw = user.dataCadastro || (user as any).createdAt;
  if (!raw) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  if (typeof raw !== 'string') return null;

  const str = raw.trim();
  if (!str) return null;

  // DD/MM/YYYY or DD/MM/YYYY HH:mm
  if (/^\d{2}\/\d{2}\/\d{4}/.test(str)) {
    const parts = str.split(' ')[0].split('/');
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const year = parseInt(parts[2], 10);
    const d = new Date(year, month, day, 12, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }

  // YYYY-MM-DD or ISO
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function isUserRegisteredInLastNDays(user: User, days: number): boolean {
  const regDate = parseUserRegistrationDate(user);
  if (!regDate) return false;

  const now = new Date();
  const diffMs = now.getTime() - regDate.getTime();
  const maxDaysMs = days * 24 * 60 * 60 * 1000;

  return diffMs >= -86400000 && diffMs <= maxDaysMs;
}

export function isUserRegisteredInLast7Days(user: User): boolean {
  return isUserRegisteredInLastNDays(user, 7);
}

export function isUserRegisteredInLast15Days(user: User): boolean {
  return isUserRegisteredInLastNDays(user, 15);
}

export function isUserRegisteredInLast30Days(user: User): boolean {
  return isUserRegisteredInLastNDays(user, 30);
}

export function formatUserRegistrationDate(user: User): string {
  const regDate = parseUserRegistrationDate(user);
  if (!regDate) return user.dataCadastro || (user as any).createdAt || '—';
  const day = String(regDate.getDate()).padStart(2, '0');
  const month = String(regDate.getMonth() + 1).padStart(2, '0');
  const year = regDate.getFullYear();
  return `${day}/${month}/${year}`;
}

interface CarteirinhaBatchManagerProps {
  usuarios: User[];
  alunos?: Student[];
  turmas?: ClassUnit[];
  config?: CarteirinhaConfig;
  onUpdateAluno?: (updated: Student) => void;
  onUpdateUsuario?: (updated: User) => void;
}

export default function CarteirinhaBatchManager({
  usuarios,
  alunos = [],
  turmas = [],
  config: propConfig,
  onUpdateAluno,
  onUpdateUsuario,
}: CarteirinhaBatchManagerProps) {
  const config = propConfig || getCarteirinhaConfig();

  // Internal synchronized states
  const [localUsers, setLocalUsers] = useState<User[]>(usuarios);
  const [localAlunos, setLocalAlunos] = useState<Student[]>(alunos);

  useEffect(() => {
    setLocalUsers(usuarios);
  }, [usuarios]);

  useEffect(() => {
    setLocalAlunos(alunos);
  }, [alunos]);

  // Listen for credential and gold updates to trigger re-renders
  const [goldVersionTick, setGoldVersionTick] = useState<number>(0);
  useEffect(() => {
    const handleCredUpdate = () => {
      setGoldVersionTick((prev) => prev + 1);
    };
    window.addEventListener('arena_carteirinha_credentials_updated', handleCredUpdate);
    window.addEventListener('arena_carteirinha_config_updated', handleCredUpdate);
    return () => {
      window.removeEventListener('arena_carteirinha_credentials_updated', handleCredUpdate);
      window.removeEventListener('arena_carteirinha_config_updated', handleCredUpdate);
    };
  }, []);

  // Modal State for Fixing Turma
  const [fixingTurmaTarget, setFixingTurmaTarget] = useState<{
    user: User;
    student: Student | null;
    candidateTurmas: CandidateTurmaItem[];
    currentFixedId: string;
    isTargetAdmin: boolean;
    currentCustomText: string;
    currentCargoText: string;
  } | null>(null);

  const [modalOptionMode, setModalOptionMode] = useState<'turma' | 'default' | 'custom'>('default');
  const [selectedModalTurmaId, setSelectedModalTurmaId] = useState<string>('');
  const [customTurmaInput, setCustomTurmaInput] = useState<string>('');
  const [cargoInput, setCargoInput] = useState<string>('');
  const [customTextError, setCustomTextError] = useState<string | null>(null);
  const [isSavingFixedTurma, setIsSavingFixedTurma] = useState<boolean>(false);

  // Batch View Modal State
  const [batchModeModalOpen, setBatchModeModalOpen] = useState<boolean>(false);
  const [isGeneratingBatch, setIsGeneratingBatch] = useState<boolean>(false);

  // Helper to open modal with initialized values based on target profile and saved configuration
  const handleOpenFixTurma = (
    u: User,
    matchedStudent: Student | null,
    candidateTurmas: CandidateTurmaItem[],
    currentFixedTurmaId: string
  ) => {
    const isTargetAdmin = isUserAdminAccount(u, matchedStudent);
    const currentCustomText = String(
      u.carteirinhaTurmaTextoPersonalizado || matchedStudent?.carteirinhaTurmaTextoPersonalizado || ''
    ).trim();
    const currentCargoText = String(
      u.carteirinhaCargoTexto || matchedStudent?.carteirinhaCargoTexto || ''
    ).trim();

    setFixingTurmaTarget({
      user: u,
      student: matchedStudent || null,
      candidateTurmas,
      currentFixedId: currentFixedTurmaId,
      isTargetAdmin,
      currentCustomText,
      currentCargoText,
    });

    setCustomTextError(null);
    setCargoInput(currentCargoText);

    if (isTargetAdmin && (currentCustomText || currentCargoText)) {
      setModalOptionMode('custom');
      setCustomTurmaInput(currentCustomText);
      setSelectedModalTurmaId('');
    } else if (currentFixedTurmaId) {
      setModalOptionMode('turma');
      setSelectedModalTurmaId(currentFixedTurmaId);
      setCustomTurmaInput('');
    } else if (isTargetAdmin) {
      setModalOptionMode('custom');
      setCustomTurmaInput('');
      setSelectedModalTurmaId('');
    } else {
      setModalOptionMode('default');
      setSelectedModalTurmaId('');
      setCustomTurmaInput('');
    }
  };

  // Selection state
  const [selectedUserIds, setSelectedUserIds] = useState<Set<number | string>>(new Set());

  // Filter states
  const [activeFilterTab, setActiveFilterTab] = useState<'ativos' | 'ultimos7dias' | 'ultimos15dias' | 'ultimos30dias'>('ativos');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('todos');

  // Feedback notifications
  const [notification, setNotification] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification((curr) => (curr?.message === message ? null : curr));
    }, 5000);
  };

  // Handler to persist chosen fixed turma
  const handleSaveFixedTurma = async () => {
    if (!fixingTurmaTarget) return;
    const { user: targetUser, student: matchedStudent, isTargetAdmin } = fixingTurmaTarget;

    let newFixedTurmaIdForState: string | undefined = undefined;
    let newFixedTurmaIdForPayload: string | null = null;
    let newCustomTextForState: string | undefined = undefined;
    let newCustomTextForPayload: string | null = null;
    let newCargoTextForState: string | undefined = undefined;
    let newCargoTextForPayload: string | null = null;

    if (isTargetAdmin) {
      const cleanCargo = cargoInput.trim();
      newCargoTextForState = cleanCargo || undefined;
      newCargoTextForPayload = cleanCargo || null;
    }

    if (modalOptionMode === 'custom' && isTargetAdmin) {
      const cleanCustomText = customTurmaInput.trim();
      if (!cleanCustomText && !newCargoTextForState) {
        setCustomTextError('Por favor, digite o texto de Turma personalizada ou Cargo para a carteirinha.');
        return;
      }
      newFixedTurmaIdForState = undefined;
      newFixedTurmaIdForPayload = null;
      newCustomTextForState = cleanCustomText || undefined;
      newCustomTextForPayload = cleanCustomText || null;
    } else if (modalOptionMode === 'turma') {
      const chosenFixedTurmaId = selectedModalTurmaId.trim();
      if (!chosenFixedTurmaId) {
        setCustomTextError('Por favor, selecione uma das turmas da lista.');
        return;
      }
      newFixedTurmaIdForState = chosenFixedTurmaId;
      newFixedTurmaIdForPayload = chosenFixedTurmaId;
      newCustomTextForState = undefined;
      newCustomTextForPayload = null;
    } else {
      // 'default' (Exibição padrão)
      newFixedTurmaIdForState = undefined;
      newFixedTurmaIdForPayload = null;
      newCustomTextForState = undefined;
      newCustomTextForPayload = null;
    }

    setIsSavingFixedTurma(true);
    setCustomTextError(null);

    try {
      // 1. Salvar no aluno correspondente (se existir)
      let updatedStudent: Student | null = null;
      if (matchedStudent) {
        updatedStudent = {
          ...matchedStudent,
          carteirinhaTurmaFixadaId: newFixedTurmaIdForState,
          carteirinhaTurmaTextoPersonalizado: newCustomTextForState,
          carteirinhaCargoTexto: newCargoTextForState,
        };
        const studentPayload = {
          ...stripTurmaFields(updatedStudent),
          carteirinhaTurmaFixadaId: newFixedTurmaIdForPayload,
          carteirinhaTurmaTextoPersonalizado: newCustomTextForPayload,
          carteirinhaCargoTexto: newCargoTextForPayload,
        };
        const resStudent = await fetch('/api/cloudsql/students/save', {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(studentPayload),
        });
        const dataStudent = await resStudent.json().catch(() => ({}));
        if (!resStudent.ok || dataStudent.success === false) {
          throw new Error(dataStudent.message || dataStudent.error || 'Falha ao salvar dados da carteirinha do aluno');
        }
      }

      // 2. Salvar no usuário
      const updatedUser: User = {
        ...targetUser,
        carteirinhaTurmaFixadaId: newFixedTurmaIdForState,
        carteirinhaTurmaTextoPersonalizado: newCustomTextForState,
        carteirinhaCargoTexto: newCargoTextForState,
      };
      const userPayload = {
        ...stripTurmaFields(updatedUser),
        carteirinhaTurmaFixadaId: newFixedTurmaIdForPayload,
        carteirinhaTurmaTextoPersonalizado: newCustomTextForPayload,
        carteirinhaCargoTexto: newCargoTextForPayload,
      };
      const resUser = await fetch('/api/cloudsql/users/save', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(userPayload),
      });
      const dataUser = await resUser.json().catch(() => ({}));
      if (!resUser.ok || dataUser.success === false) {
        throw new Error(dataUser.message || dataUser.error || 'Falha ao salvar dados da carteirinha do usuário');
      }

      // 3. Confirmar persistência no backend antes de atualizar estado local (Regra 7)
      invalidateCarteirinhaCache();

      setLocalUsers((prev) =>
        prev.map((u) => (String(u.id) === String(targetUser.id) ? updatedUser : u))
      );
      if (updatedStudent) {
        setLocalAlunos((prev) =>
          prev.map((a) => (String(a.id) === String(updatedStudent!.id) ? updatedStudent! : a))
        );
        onUpdateAluno?.(updatedStudent);
      }
      onUpdateUsuario?.(updatedUser);

      showNotification(
        modalOptionMode === 'custom'
          ? (newCustomTextForState && newCargoTextForState
              ? `Turma "${newCustomTextForState}" e Cargo "${newCargoTextForState}" salvos com sucesso!`
              : newCustomTextForState
              ? `Texto personalizado "${newCustomTextForState}" fixado na carteirinha com sucesso!`
              : newCargoTextForState
              ? `Cargo "${newCargoTextForState}" salvo na carteirinha com sucesso!`
              : 'Configurações da carteirinha atualizadas com sucesso!')
          : newFixedTurmaIdForState
          ? 'Turma fixada na carteirinha com sucesso!'
          : 'Fixação de turma removida. A carteirinha exibirá todas as turmas vinculadas.',
        'success'
      );
      setFixingTurmaTarget(null);
    } catch (err: any) {
      showNotification(err.message || 'Erro ao salvar turma fixada.', 'error');
    } finally {
      setIsSavingFixedTurma(false);
    }
  };

  // Helper to check if a user is approved by the administrator
  const isUserApproved = (u: User) => {
    if (u.aprovado !== true) return false;
    if (u.status === 'pendente' || u.status === 'aguardando_aprovacao' || u.status === 'rejeitado') return false;
    return true;
  };

  // Helper to check if a user is canonically active and approved
  const isUserActiveAndApproved = (u: User) => {
    if (!isUserApproved(u)) return false;
    if (u.status === 'inativo' || u.status === 'cancelado' || u.status === 'revogado') return false;
    const cardData = getUserCarteirinhaData(u.id, u);
    return cardData.status === 'ativo';
  };

  // Base list: ONLY APPROVED AND ACTIVE ACCOUNTS
  const allActiveUsers = useMemo(() => {
    return localUsers.filter(isUserActiveAndApproved);
  }, [localUsers]);

  const last7DaysActiveUsers = useMemo(() => {
    return allActiveUsers.filter((u) => isUserRegisteredInLastNDays(u, 7));
  }, [allActiveUsers]);

  const last15DaysActiveUsers = useMemo(() => {
    return allActiveUsers.filter((u) => isUserRegisteredInLastNDays(u, 15));
  }, [allActiveUsers]);

  const last30DaysActiveUsers = useMemo(() => {
    return allActiveUsers.filter((u) => isUserRegisteredInLastNDays(u, 30));
  }, [allActiveUsers]);

  // Gold edition active users count
  const goldUsersCount = useMemo(() => {
    void goldVersionTick;
    return allActiveUsers.filter((u) => {
      const matched = findCanonicalStudentForUser(u, localAlunos);
      return isCarteirinhaGoldActive(u, matched);
    }).length;
  }, [allActiveUsers, localAlunos, goldVersionTick]);

  // Filtered users for table
  const displayUsers = useMemo(() => {
    void goldVersionTick;
    return allActiveUsers.filter((u) => {
      // Tab filter
      if (activeFilterTab === 'ultimos7dias' && !isUserRegisteredInLastNDays(u, 7)) return false;
      if (activeFilterTab === 'ultimos15dias' && !isUserRegisteredInLastNDays(u, 15)) return false;
      if (activeFilterTab === 'ultimos30dias' && !isUserRegisteredInLastNDays(u, 30)) return false;

      // Role and Gold filter
      if (filterRole === 'gold') {
        const matched = findCanonicalStudentForUser(u, localAlunos);
        if (!isCarteirinhaGoldActive(u, matched)) return false;
      } else if (filterRole !== 'todos' && u.tipo !== filterRole) {
        return false;
      }

      // Search term
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const nomeMatch = u.nome?.toLowerCase().includes(term);
        const emailMatch = u.email?.toLowerCase().includes(term);
        const cpfMatch = u.cpf?.replace(/\D/g, '').includes(term.replace(/\D/g, ''));
        if (!nomeMatch && !emailMatch && !cpfMatch) return false;
      }

      return true;
    });
  }, [allActiveUsers, activeFilterTab, filterRole, searchTerm, localAlunos, goldVersionTick]);

  // Selection handlers
  const handleToggleSelectUser = (id: number | string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (selectedUserIds.size === displayUsers.length && displayUsers.length > 0) {
      setSelectedUserIds(new Set());
    } else {
      const next = new Set<number | string>();
      displayUsers.forEach((u) => next.add(u.id));
      setSelectedUserIds(next);
    }
  };

  const handleSelectLast7Days = () => {
    const next = new Set<number | string>();
    last7DaysActiveUsers.forEach((u) => next.add(u.id));
    setSelectedUserIds(next);
    setActiveFilterTab('ultimos7dias');
    showNotification(`${last7DaysActiveUsers.length} usuários dos últimos 7 dias selecionados.`, 'info');
  };

  const handleSelectLast15Days = () => {
    const next = new Set<number | string>();
    last15DaysActiveUsers.forEach((u) => next.add(u.id));
    setSelectedUserIds(next);
    setActiveFilterTab('ultimos15dias');
    showNotification(`${last15DaysActiveUsers.length} usuários dos últimos 15 dias selecionados.`, 'info');
  };

  const handleSelectLast30Days = () => {
    const next = new Set<number | string>();
    last30DaysActiveUsers.forEach((u) => next.add(u.id));
    setSelectedUserIds(next);
    setActiveFilterTab('ultimos30dias');
    showNotification(`${last30DaysActiveUsers.length} usuários dos últimos 30 dias selecionados.`, 'info');
  };

  const handleSelectAllActive = () => {
    const next = new Set<number | string>();
    allActiveUsers.forEach((u) => next.add(u.id));
    setSelectedUserIds(next);
    setActiveFilterTab('ativos');
    showNotification(`${allActiveUsers.length} usuários com carteirinhas ativas selecionados.`, 'info');
  };

  const handleClearSelection = () => {
    setSelectedUserIds(new Set());
  };

  // Individual Actions
  const handleVerCarteirinhaIndividual = async (user: User) => {
    try {
      const cardData = getUserCarteirinhaData(user.id, user);
      const matchedStudent = findCanonicalStudentForUser(user, localAlunos);
      const isGoldEdition = isCarteirinhaGoldActive(user, matchedStudent);
      await openCarteirinhaInNewTab({
        user,
        student: matchedStudent || null,
        config,
        userCardData: cardData,
        turmas,
        isGoldEdition,
      });
    } catch (err) {
      console.error('Erro ao abrir visualização:', err);
      showNotification('Não foi possível abrir a visualização da carteirinha.', 'error');
    }
  };

  const handlePrintIndividual = async (user: User) => {
    try {
      const cardData = getUserCarteirinhaData(user.id, user);
      const matchedStudent = findCanonicalStudentForUser(user, localAlunos);
      const isGoldEdition = isCarteirinhaGoldActive(user, matchedStudent);
      await printCarteirinhaInNewTab({
        user,
        student: matchedStudent || null,
        config,
        userCardData: cardData,
        turmas,
        isGoldEdition,
      });
    } catch (err) {
      console.error('Erro ao abrir impressão:', err);
      showNotification('Não foi possível abrir a janela de impressão.', 'error');
    }
  };

  const handleToggleGold = async (targetUser: User) => {
    try {
      const matchedStudent = findCanonicalStudentForUser(targetUser, localAlunos);
      const isCurrentlyGold = isCarteirinhaGoldActive(targetUser, matchedStudent);
      const nextGoldState = !isCurrentlyGold;
      await setCarteirinhaGoldActive(targetUser, nextGoldState, matchedStudent);
      setGoldVersionTick((v) => v + 1);
      showNotification(
        nextGoldState
          ? `Edição Gold ativada para ${targetUser.nome}!`
          : `Edição Gold desativada para ${targetUser.nome} (retornado para Edição Padrão).`,
        'success'
      );
    } catch (err) {
      console.error('Erro ao alternar edição gold:', err);
      showNotification('Erro ao atualizar edição da carteirinha.', 'error');
    }
  };

  const handleVerSelecionadas = () => {
    const selectedUsers = allActiveUsers.filter((u) => selectedUserIds.has(u.id));
    if (selectedUsers.length === 0) {
      showNotification('Selecione ao menos uma carteirinha para visualizar.', 'error');
      return;
    }
    setBatchModeModalOpen(true);
  };

  const handleExecutarVerSelecionadas = async (mode: BatchPrintMode) => {
    const selectedUsers = allActiveUsers.filter((u) => selectedUserIds.has(u.id));
    if (selectedUsers.length === 0) {
      showNotification('Selecione ao menos uma carteirinha para visualizar.', 'error');
      setBatchModeModalOpen(false);
      return;
    }

    try {
      setIsGeneratingBatch(true);
      showNotification(`Gerando visualização combinada de ${selectedUsers.length} carteirinha(s)...`, 'info');

      const optionsList = selectedUsers.map((u) => {
        const cardData = getUserCarteirinhaData(u.id, u);
        const matchedStudent = findCanonicalStudentForUser(u, localAlunos);
        const isGoldEdition = isCarteirinhaGoldActive(u, matchedStudent);
        return {
          user: u,
          student: matchedStudent || null,
          config,
          userCardData: cardData,
          turmas,
          isGoldEdition,
          includePrintScript: false,
        };
      });

      await openCarteirinhaBatchInNewTab(optionsList, mode, config);
      setBatchModeModalOpen(false);
      showNotification('Visualização combinada aberta em nova aba!', 'success');
    } catch (err) {
      console.error('Erro ao gerar carteirinhas em lote:', err);
      showNotification('Ocorreu um erro ao abrir as carteirinhas combinadas.', 'error');
    } finally {
      setIsGeneratingBatch(false);
    }
  };

  const isAllVisibleSelected =
    displayUsers.length > 0 && displayUsers.every((u) => selectedUserIds.has(u.id));

  return (
    <div className="bg-[#141414] p-5 sm:p-6 rounded-3xl border border-neutral-800 space-y-6 animate-fade-in shadow-2xl">
      {/* SECTION HEADER */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-neutral-800/80 pb-5">
        <div>
          <div className="flex items-center gap-2 text-orange-500">
            <Printer className="w-5 h-5" />
            <h3 className="text-sm font-black text-white uppercase tracking-wider">
              Emissão e Visualização de Carteirinhas
            </h3>
          </div>
          <p className="text-xs text-neutral-400 mt-1">
            Visualização rápida em nova aba e impressão oficial de carteirinhas virtuais ativas.
          </p>
        </div>

        {/* Dynamic Metric Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-xl flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span className="text-[11px] font-extrabold text-emerald-400">
              {allActiveUsers.length} <span className="font-medium text-neutral-400">ATIVAS</span>
            </span>
          </div>

          <div className="bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-400" />
            <span className="text-[11px] font-extrabold text-amber-400">
              {goldUsersCount} <span className="font-medium text-amber-300/80">GOLD</span>
            </span>
          </div>

          <div className="bg-orange-500/10 border border-orange-500/20 px-3 py-1.5 rounded-xl flex items-center gap-2">
            <Clock className="w-4 h-4 text-orange-400" />
            <span className="text-[11px] font-extrabold text-orange-400">
              {last7DaysActiveUsers.length} <span className="font-medium text-neutral-400">ÚLTIMOS 7 DIAS</span>
            </span>
          </div>

          <div className="bg-blue-500/10 border border-blue-500/20 px-3 py-1.5 rounded-xl flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-blue-400" />
            <span className="text-[11px] font-extrabold text-blue-400">
              {selectedUserIds.size} <span className="font-medium text-neutral-400">SELECIONADAS</span>
            </span>
          </div>
        </div>
      </div>

      {/* FEEDBACK NOTIFICATION */}
      {notification && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 animate-fade-in ${
            notification.type === 'error'
              ? 'bg-red-950/80 border-red-500/40 text-red-300'
              : notification.type === 'info'
              ? 'bg-blue-950/80 border-blue-500/40 text-blue-300'
              : 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{notification.message}</span>
          </div>
          <button
            onClick={() => setNotification(null)}
            className="text-neutral-400 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* ACTION COMMAND CENTER */}
      <div className="bg-neutral-900/80 p-4 rounded-2xl border border-neutral-800 space-y-3">
        <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
          {/* Action on selected */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleVerSelecionadas}
              disabled={selectedUserIds.size === 0}
              className="bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 disabled:opacity-40 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs transition cursor-pointer shadow-lg shadow-orange-950/50 flex items-center justify-center gap-2 active:scale-95 uppercase tracking-wider"
              title="Abrir a visualização de todas as carteirinhas selecionadas"
            >
              <Eye className="w-4 h-4 text-white" />
              <span>Ver Carteirinhas Selecionadas ({selectedUserIds.size})</span>
            </button>
          </div>

          {/* Quick Selection Shortcuts */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              onClick={handleSelectAllActive}
              className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg font-bold transition cursor-pointer text-[11px]"
            >
              Marcar Todas Ativas
            </button>
            <button
              onClick={handleSelectLast7Days}
              className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-orange-400 rounded-lg font-bold transition cursor-pointer text-[11px]"
            >
              Marcar Últimos 7 Dias
            </button>
            <button
              onClick={handleSelectLast15Days}
              className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-amber-400 rounded-lg font-bold transition cursor-pointer text-[11px]"
            >
              Marcar Últimos 15 Dias
            </button>
            <button
              onClick={handleSelectLast30Days}
              className="px-2.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-yellow-400 rounded-lg font-bold transition cursor-pointer text-[11px]"
            >
              Marcar Últimos 30 Dias
            </button>
            {selectedUserIds.size > 0 && (
              <button
                onClick={handleClearSelection}
                className="px-2.5 py-1.5 bg-neutral-800 hover:bg-red-500/20 text-red-400 rounded-lg font-bold transition cursor-pointer text-[11px]"
              >
                Limpar Seleção ({selectedUserIds.size})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* FILTER TABS & SEARCH */}
      <div className="flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center">
        {/* Quick Filter Tabs */}
        <div className="flex flex-wrap bg-neutral-900 p-1 rounded-2xl border border-neutral-800 gap-1">
          <button
            onClick={() => setActiveFilterTab('ativos')}
            className={`py-1.5 px-3 rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 ${
              activeFilterTab === 'ativos'
                ? 'bg-orange-500 text-white shadow'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span>Somente Ativos</span>
            <span className="bg-black/30 text-white text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold">
              {allActiveUsers.length}
            </span>
          </button>
          <button
            onClick={() => setActiveFilterTab('ultimos7dias')}
            className={`py-1.5 px-3 rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 ${
              activeFilterTab === 'ultimos7dias'
                ? 'bg-orange-500 text-white shadow'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span>Últimos 7 dias</span>
            <span className="bg-white/20 text-white text-[9px] px-1.5 py-0.2 rounded-full font-mono font-bold">
              {last7DaysActiveUsers.length}
            </span>
          </button>
          <button
            onClick={() => setActiveFilterTab('ultimos15dias')}
            className={`py-1.5 px-3 rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 ${
              activeFilterTab === 'ultimos15dias'
                ? 'bg-orange-500 text-white shadow'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span>Últimos 15 dias</span>
            <span className="bg-white/20 text-white text-[9px] px-1.5 py-0.2 rounded-full font-mono font-bold">
              {last15DaysActiveUsers.length}
            </span>
          </button>
          <button
            onClick={() => setActiveFilterTab('ultimos30dias')}
            className={`py-1.5 px-3 rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 ${
              activeFilterTab === 'ultimos30dias'
                ? 'bg-orange-500 text-white shadow'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            <span>Últimos 30 dias</span>
            <span className="bg-white/20 text-white text-[9px] px-1.5 py-0.2 rounded-full font-mono font-bold">
              {last30DaysActiveUsers.length}
            </span>
          </button>
        </div>

        {/* Search & Profile Select */}
        <div className="flex flex-1 max-w-lg gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por nome, e-mail ou CPF..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-neutral-900 border border-neutral-800 text-white text-xs pl-10 pr-4 py-2 rounded-xl outline-none focus:border-orange-500 transition"
            />
          </div>

          <select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value)}
            className="bg-neutral-900 border border-neutral-800 text-white text-xs px-3 py-2 rounded-xl outline-none"
          >
            <option value="todos">Todos os Perfis</option>
            <option value="aluno">Atleta / Aluno</option>
            <option value="professor">Professor</option>
            <option value="instrutor">Instrutor</option>
            <option value="admin">Administrador</option>
            <option value="gold">👑 Somente Edição Gold</option>
          </select>
        </div>
      </div>

      {/* USERS TABLE WITH INDIVIDUAL & BULK EMISSION */}
      <div className="overflow-x-auto rounded-2xl border border-neutral-800">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-neutral-900/90 border-b border-neutral-800 text-[10px] text-neutral-400 font-extrabold uppercase tracking-wider">
              <th className="py-3 px-3 w-10 text-center">
                <button
                  type="button"
                  onClick={handleSelectAllVisible}
                  className="text-neutral-400 hover:text-white cursor-pointer transition flex items-center justify-center mx-auto"
                  title="Selecionar / Desmarcar todos visíveis"
                >
                  {isAllVisibleSelected ? (
                    <CheckSquare className="w-4 h-4 text-orange-500" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
              </th>
              <th className="py-3 px-3">Nome / Usuário</th>
              <th className="py-3 px-3">Perfil</th>
              <th className="py-3 px-3">Data Cadastro</th>
              <th className="py-3 px-3">Validade</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3 text-center">Edição</th>
              <th className="py-3 px-3 text-right">Ações de Emissão</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-900 text-xs">
            {displayUsers.length > 0 ? (
              displayUsers.map((u) => {
                const cardData = getUserCarteirinhaData(u.id, u);
                const isAtivo = cardData.status === 'ativo';
                const isSelected = selectedUserIds.has(u.id);
                const isLast7Days = isUserRegisteredInLast7Days(u);
                const formattedDate = formatUserRegistrationDate(u);

                const matchedStudent = findCanonicalStudentForUser(u, localAlunos);
                const candidateTurmas = getPersonCandidateTurmas(u, matchedStudent, turmas);
                const isTargetAdmin = isUserAdminAccount(u, matchedStudent);
                const currentFixedTurmaId = String(matchedStudent?.carteirinhaTurmaFixadaId || u.carteirinhaTurmaFixadaId || '').trim();
                const currentCustomTurmaTexto = String(u.carteirinhaTurmaTextoPersonalizado || matchedStudent?.carteirinhaTurmaTextoPersonalizado || '').trim();
                const currentCargoTexto = String(u.carteirinhaCargoTexto || matchedStudent?.carteirinhaCargoTexto || '').trim();

                const fixedTurmaObj = currentFixedTurmaId
                  ? candidateTurmas.find(
                      (t) => String(t.id).trim() === currentFixedTurmaId || t.nome.trim().toUpperCase() === currentFixedTurmaId.toUpperCase()
                    )
                  : null;

                return (
                  <tr
                    key={u.id}
                    className={`transition ${
                      isSelected
                        ? 'bg-orange-500/5 hover:bg-orange-500/10'
                        : 'hover:bg-neutral-900/60'
                    }`}
                  >
                    {/* Checkbox */}
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleSelectUser(u.id)}
                        className="text-neutral-400 hover:text-white cursor-pointer transition flex items-center justify-center mx-auto"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-orange-500" />
                        ) : (
                          <Square className="w-4 h-4 text-neutral-600" />
                        )}
                      </button>
                    </td>

                    {/* User Identity */}
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center font-bold text-white text-xs overflow-hidden shrink-0">
                          {u.fotoPerfil ? (
                            <img src={u.fotoPerfil} alt={u.nome} className="w-full h-full object-cover" />
                          ) : (
                            u.nome.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate max-w-[200px] sm:max-w-xs flex items-center gap-1.5">
                            <span>{u.nome}</span>
                            {isLast7Days && (
                              <span className="text-[8px] bg-orange-500/20 text-orange-400 border border-orange-500/30 px-1.5 py-0.2 rounded font-black tracking-tight shrink-0">
                                NOVO (7D)
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-neutral-500 truncate max-w-[200px] sm:max-w-xs">
                            {u.email}
                          </div>

                          {/* Status da Turma para Carteirinha */}
                          {isTargetAdmin && currentCustomTurmaTexto ? (
                            <div className="flex items-center gap-1 mt-1 text-[10px] text-orange-400 font-medium">
                              <Pin className="w-3 h-3 text-orange-400 shrink-0" />
                              <span>Texto Personalizado: <strong className="text-orange-300 font-semibold">{currentCustomTurmaTexto}</strong></span>
                            </div>
                          ) : candidateTurmas.length > 1 ? (
                            fixedTurmaObj ? (
                              <div className="flex items-center gap-1 mt-1 text-[10px] text-emerald-400 font-medium">
                                <Pin className="w-3 h-3 text-emerald-400 shrink-0" />
                                <span>Turma Fixada: <strong className="text-emerald-300 font-semibold">{fixedTurmaObj.nome}</strong></span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1 mt-1 text-[10px] text-amber-400/90 font-medium">
                                <Layers className="w-3 h-3 text-amber-400 shrink-0" />
                                <span>{candidateTurmas.length} turmas vinculadas (exibição padrão)</span>
                              </div>
                            )
                          ) : candidateTurmas.length === 1 ? (
                            <div className="text-[10px] text-neutral-400 mt-1 truncate max-w-[200px] sm:max-w-xs">
                              <span>Turma: {candidateTurmas[0].nome}</span>
                            </div>
                          ) : null}

                          {/* Cargo do Administrador para Carteirinha */}
                          {isTargetAdmin && currentCargoTexto && (
                            <div className="flex items-center gap-1 mt-0.5 text-[10px] text-amber-400 font-medium">
                              <Briefcase className="w-3 h-3 text-amber-400 shrink-0" />
                              <span>Cargo: <strong className="text-amber-300 font-semibold">{currentCargoTexto}</strong></span>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Profile */}
                    <td className="py-3 px-3">
                      <span className="text-[10px] bg-orange-500/10 text-orange-400 border border-orange-500/20 px-2 py-0.5 rounded-full font-bold uppercase whitespace-nowrap">
                        {getPerfilCarteirinhaLabel(u.tipo, u.perfilLabel)}
                      </span>
                    </td>

                    {/* Data Cadastro */}
                    <td className="py-3 px-3 font-mono text-neutral-300 whitespace-nowrap">
                      {formattedDate}
                    </td>

                    {/* Validade */}
                    <td className="py-3 px-3 font-mono font-bold text-white whitespace-nowrap">
                      {cardData.validade}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`text-[9px] px-2 py-0.5 rounded-full font-black uppercase tracking-wider border ${
                          cardData.status === 'ativo'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : cardData.status === 'inativo'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            : 'bg-red-500/10 text-red-400 border-red-500/30'
                        }`}
                      >
                        ● {cardData.status.toUpperCase()}
                      </span>
                    </td>

                    {/* Edição Gold / Padrão Toggle */}
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {(() => {
                        const isGoldActive = isCarteirinhaGoldActive(u, matchedStudent);
                        return (
                          <button
                            type="button"
                            onClick={() => handleToggleGold(u)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black tracking-wider transition cursor-pointer border shadow-sm active:scale-95 ${
                              isGoldActive
                                ? 'bg-gradient-to-r from-amber-500/20 via-yellow-500/30 to-amber-600/20 text-amber-300 border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.25)] hover:bg-amber-500/30'
                                : 'bg-neutral-800/80 hover:bg-neutral-700 text-neutral-400 hover:text-white border-neutral-700'
                            }`}
                            title={
                              isGoldActive
                                ? 'Edição Gold ATIVADA. Clique para alternar para Edição Padrão.'
                                : 'Edição Padrão. Clique para ATIVAR a Edição Gold para este atleta.'
                            }
                          >
                            {isGoldActive ? (
                              <>
                                <Crown className="w-3 h-3 text-amber-300 fill-amber-300/60" />
                                <span>GOLD</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3 h-3 text-neutral-500" />
                                <span>PADRÃO</span>
                              </>
                            )}
                          </button>
                        );
                      })()}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        {/* Botão Fixar Turma se o usuário tiver > 1 turma candidata OU for Administrador */}
                        {(candidateTurmas.length > 1 || isTargetAdmin) && (
                          <button
                            type="button"
                            onClick={() => {
                              handleOpenFixTurma(u, matchedStudent || null, candidateTurmas, currentFixedTurmaId);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer flex items-center gap-1 shadow active:scale-95 border ${
                              fixedTurmaObj || (isTargetAdmin && (currentCustomTurmaTexto || currentCargoTexto))
                                ? 'bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 border-emerald-500/40'
                                : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white border-neutral-700'
                            }`}
                            title={
                              isTargetAdmin && (currentCustomTurmaTexto || currentCargoTexto)
                                ? `Personalização na carteirinha: ${[currentCustomTurmaTexto ? `Turma "${currentCustomTurmaTexto}"` : '', currentCargoTexto ? `Cargo "${currentCargoTexto}"` : ''].filter(Boolean).join(', ')}. Clique para alterar.`
                                : fixedTurmaObj
                                ? `Turma fixa na carteirinha: ${fixedTurmaObj.nome}. Clique para alterar.`
                                : isTargetAdmin
                                ? 'Personalizar Turma e Cargo na carteirinha do administrador'
                                : 'Fixar uma única turma para impressão/exibição na carteirinha'
                            }
                          >
                            <Pin className={`w-3.5 h-3.5 ${fixedTurmaObj || (isTargetAdmin && (currentCustomTurmaTexto || currentCargoTexto)) ? 'text-emerald-400' : 'text-orange-400'}`} />
                            <span>
                              {fixedTurmaObj || (isTargetAdmin && (currentCustomTurmaTexto || currentCargoTexto))
                                ? isTargetAdmin
                                  ? 'Alterar Turma / Cargo'
                                  : 'Alterar Turma Fixa'
                                : isTargetAdmin
                                ? 'Personalizar Turma / Cargo'
                                : 'Fixar Turma'}
                            </span>
                          </button>
                        )}

                        <button
                          onClick={() => handleVerCarteirinhaIndividual(u)}
                          className="px-2.5 py-1 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white rounded-lg text-[10px] font-extrabold transition cursor-pointer flex items-center gap-1 shadow-md shadow-orange-950/40 active:scale-95"
                          title="Visualizar carteirinha em nova aba"
                        >
                          <Eye className="w-3.5 h-3.5 text-white" />
                          <span>Ver Carteirinha</span>
                        </button>

                        <button
                          onClick={() => handlePrintIndividual(u)}
                          className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white rounded-lg text-[10px] font-bold transition cursor-pointer flex items-center gap-1 shadow active:scale-95"
                          title="Imprimir carteirinha individual em folha única"
                        >
                          <Printer className="w-3.5 h-3.5 text-orange-400" />
                          <span>Imprimir</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8} className="text-center py-10 opacity-60 text-neutral-400">
                  Nenhum usuário encontrado para os critérios selecionados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* MODAL DE FIXAR TURMA NA CARTEIRINHA */}
      {fixingTurmaTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div
            className="bg-[#181818] border border-neutral-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-turma-fixa-title"
          >
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-neutral-800 flex items-center justify-between bg-neutral-900/60">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-400">
                  <Pin className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="modal-turma-fixa-title" className="text-sm font-bold text-white flex items-center gap-2">
                    Fixar Turma na Carteirinha
                  </h3>
                  <p className="text-xs text-neutral-400">
                    {fixingTurmaTarget.user.nome} • {getPerfilCarteirinhaLabel(fixingTurmaTarget.user.tipo, fixingTurmaTarget.user.perfilLabel)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSavingFixedTurma && setFixingTurmaTarget(null)}
                disabled={isSavingFixedTurma}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {/* Aviso de Regra de Negócio */}
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-start gap-2.5 text-xs text-amber-300">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <span className="font-semibold text-amber-200">Atenção:</span> Esta escolha é <strong>exclusivamente visual para impressão e exibição da carteirinha</strong>. A matrícula, cronograma, frequências e check-ins continuam ativos em todas as turmas reais do atleta/professor.
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-2">
                  Selecione a turma ou texto que aparecerá na carteirinha:
                </label>
                <div className="space-y-2">
                  {/* Opção 1: Turmas Candidatas Reais */}
                  {fixingTurmaTarget.candidateTurmas.map((t) => {
                    const isSelected = modalOptionMode === 'turma' && selectedModalTurmaId === String(t.id);
                    const isCurrentlySaved =
                      !fixingTurmaTarget.currentCustomText &&
                      (fixingTurmaTarget.currentFixedId === String(t.id) ||
                        fixingTurmaTarget.currentFixedId.toUpperCase() === t.nome.toUpperCase());

                    return (
                      <label
                        key={t.id}
                        className={`flex items-start gap-3 p-3 rounded-xl border transition cursor-pointer ${
                          isSelected
                            ? 'bg-orange-500/10 border-orange-500/50 text-white'
                            : 'bg-neutral-900/50 border-neutral-800 hover:border-neutral-700 text-neutral-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="modalTurmaFixaRadio"
                          value={String(t.id)}
                          checked={isSelected}
                          onChange={() => {
                            setModalOptionMode('turma');
                            setSelectedModalTurmaId(String(t.id));
                            setCustomTextError(null);
                          }}
                          className="mt-0.5 text-orange-500 focus:ring-orange-500 bg-neutral-800 border-neutral-700"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-xs">{t.nome}</span>
                            {isCurrentlySaved && (
                              <span className="text-[9px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded font-bold shrink-0">
                                Fixada Atualmente
                              </span>
                            )}
                          </div>
                          {(t.horario || t.diasSemana) && (
                            <div className="text-[11px] text-neutral-400 mt-0.5">
                              {t.horario && <span>Horário: {t.horario}</span>}
                              {t.horario && t.diasSemana && <span> • </span>}
                              {t.diasSemana && (
                                <span>Dias: {Array.isArray(t.diasSemana) ? t.diasSemana.join(', ') : t.diasSemana}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })}

                  {/* Opção 2: Exibição Padrão (Sem turma fixa) */}
                  <label
                    className={`flex items-start gap-3 p-3 rounded-xl border transition cursor-pointer ${
                      modalOptionMode === 'default'
                        ? 'bg-orange-500/10 border-orange-500/50 text-white'
                        : 'bg-neutral-900/50 border-neutral-800 hover:border-neutral-700 text-neutral-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="modalTurmaFixaRadio"
                      value="default"
                      checked={modalOptionMode === 'default'}
                      onChange={() => {
                        setModalOptionMode('default');
                        setSelectedModalTurmaId('');
                        setCustomTextError(null);
                      }}
                      className="mt-0.5 text-orange-500 focus:ring-orange-500 bg-neutral-800 border-neutral-700"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-xs">Exibição Padrão (Sem turma fixa)</div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">
                        Exibe todas as turmas vinculadas concatenadas na carteirinha (comportamento original).
                      </div>
                    </div>
                  </label>

                  {/* Opção 3: Texto Personalizado (Exclusivo do Administrador) */}
                  {fixingTurmaTarget.isTargetAdmin && (
                    <label
                      className={`flex flex-col gap-2 p-3 rounded-xl border transition cursor-pointer ${
                        modalOptionMode === 'custom'
                          ? 'bg-orange-500/10 border-orange-500/50 text-white'
                          : 'bg-neutral-900/50 border-neutral-800 hover:border-neutral-700 text-neutral-300'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="radio"
                          name="modalTurmaFixaRadio"
                          value="custom"
                          checked={modalOptionMode === 'custom'}
                          onChange={() => {
                            setModalOptionMode('custom');
                            setSelectedModalTurmaId('');
                            setCustomTextError(null);
                          }}
                          className="mt-0.5 text-orange-500 focus:ring-orange-500 bg-neutral-800 border-neutral-700"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-xs flex items-center gap-1.5">
                              Personalização da Carteirinha
                              <span className="text-[9px] bg-orange-500/20 text-orange-400 border border-orange-500/30 px-1.5 py-0.2 rounded font-black tracking-wider uppercase">
                                Exclusivo Admin
                              </span>
                            </span>
                            {(fixingTurmaTarget.currentCustomText || fixingTurmaTarget.currentCargoText) && (
                              <span className="text-[9px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded font-bold shrink-0">
                                Personalizado Atual
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-400 mt-0.5">
                            Defina livremente a Turma e/ou o Cargo que aparecerão na carteirinha do administrador.
                          </div>
                        </div>
                      </div>

                      {modalOptionMode === 'custom' && (
                        <div className="mt-3 pl-7 space-y-3" onClick={(e) => e.stopPropagation()}>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-[11px] font-semibold text-neutral-300">
                                Turma personalizada
                              </label>
                              <span className="text-[10px] text-neutral-500 font-normal">
                                Opcional
                              </span>
                            </div>
                            <input
                              type="text"
                              value={customTurmaInput}
                              onChange={(e) => {
                                setCustomTurmaInput(e.target.value);
                                if (customTextError) setCustomTextError(null);
                              }}
                              placeholder="Ex: EXECUTIVA"
                              maxLength={60}
                              autoFocus
                              className="w-full bg-neutral-950 border border-neutral-700 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 text-white rounded-lg px-3 py-2 text-xs placeholder:text-neutral-600 transition"
                            />
                            <div className="text-[10px] text-neutral-400 mt-0.5">
                              Texto livre que substitui a turma na carteirinha.
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="block text-[11px] font-semibold text-neutral-300">
                                Cargo (aparecerá na carteirinha)
                              </label>
                              <span className="text-[10px] text-neutral-500 font-normal">
                                Opcional
                              </span>
                            </div>
                            <input
                              type="text"
                              value={cargoInput}
                              onChange={(e) => {
                                setCargoInput(e.target.value);
                                if (customTextError) setCustomTextError(null);
                              }}
                              placeholder="Ex: Fundador & Head Coach"
                              maxLength={60}
                              className="w-full bg-neutral-950 border border-neutral-700 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 text-white rounded-lg px-3 py-2 text-xs placeholder:text-neutral-600 transition"
                            />
                            <div className="text-[10px] text-neutral-400 mt-0.5">
                              Exibido no espaço acima da Graduação na carteirinha (onde ficaria o professor).
                            </div>
                          </div>

                          {customTextError && (
                            <p className="text-[11px] text-red-400 font-medium flex items-center gap-1 mt-1">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              {customTextError}
                            </p>
                          )}
                        </div>
                      )}
                    </label>
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 sm:p-5 border-t border-neutral-800 flex items-center justify-end gap-2 bg-neutral-900/60">
              <button
                type="button"
                disabled={isSavingFixedTurma}
                onClick={() => setFixingTurmaTarget(null)}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSavingFixedTurma}
                onClick={handleSaveFixedTurma}
                className="px-4 py-2 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-lg shadow-orange-950/40 disabled:opacity-50"
              >
                {isSavingFixedTurma ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Salvar Turma Fixada</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE SELEÇÃO DE MODO DE VISUALIZAÇÃO EM LOTE */}
      {batchModeModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#171717] border border-neutral-700/80 rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="p-5 border-b border-neutral-800 flex items-center justify-between bg-neutral-900/60">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center text-orange-400">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
                      Visualização Combinada
                    </h3>
                    <span className="text-[10px] bg-orange-500 text-white font-black px-2 py-0.5 rounded-full font-mono">
                      {selectedUserIds.size} selecionada{selectedUserIds.size > 1 ? 's' : ''}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Todas as carteirinhas serão abertas juntas em uma única aba do navegador.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isGeneratingBatch}
                onClick={() => setBatchModeModalOpen(false)}
                className="text-neutral-400 hover:text-white p-1.5 rounded-xl hover:bg-neutral-800 transition cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: Escolha do Modo */}
            <div className="p-5 space-y-3.5">
              <p className="text-xs font-semibold text-neutral-300">
                Selecione o formato de layout desejado para visualização e impressão:
              </p>

              {/* Opção 1: Frente e Verso (Lado a Lado com Corte) */}
              <button
                type="button"
                disabled={isGeneratingBatch}
                onClick={() => handleExecutarVerSelecionadas('ambos')}
                className="w-full text-left p-4 rounded-2xl border border-orange-500/40 bg-gradient-to-r from-orange-950/20 via-neutral-900 to-neutral-900 hover:border-orange-500 hover:bg-orange-950/30 transition cursor-pointer group shadow-lg flex items-start gap-3.5"
              >
                <div className="w-8 h-8 rounded-xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0 mt-0.5 group-hover:scale-105 transition">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-sm text-white group-hover:text-orange-400 transition">
                      Frente e Verso (Lado a Lado)
                    </span>
                    <span className="text-[9px] bg-orange-500/20 text-orange-400 border border-orange-500/30 px-2 py-0.5 rounded-full font-bold uppercase shrink-0">
                      Recomendado
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Exibe a frente e o verso de cada competidor emparelhados lado a lado, separados pela linha vertical tracejada para dobra e plastificação/encadernação.
                  </p>
                </div>
              </button>

              {/* Opção 2: Somente Frentes */}
              <button
                type="button"
                disabled={isGeneratingBatch}
                onClick={() => handleExecutarVerSelecionadas('frente')}
                className="w-full text-left p-4 rounded-2xl border border-neutral-800 bg-neutral-900/60 hover:border-neutral-700 hover:bg-neutral-800/80 transition cursor-pointer group flex items-start gap-3.5"
              >
                <div className="w-8 h-8 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-neutral-300 shrink-0 mt-0.5 group-hover:scale-105 transition">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-white group-hover:text-orange-400 transition">
                      Somente Frentes
                    </span>
                    <span className="text-[9px] bg-neutral-800 text-neutral-400 border border-neutral-700 px-2 py-0.5 rounded-full font-bold uppercase shrink-0">
                      Grid Contínuo
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Exibe apenas a face frontal com foto, graduação e dados de todas as carteirinhas em grade otimizada para corte.
                  </p>
                </div>
              </button>

              {/* Opção 3: Somente Versos */}
              <button
                type="button"
                disabled={isGeneratingBatch}
                onClick={() => handleExecutarVerSelecionadas('verso')}
                className="w-full text-left p-4 rounded-2xl border border-neutral-800 bg-neutral-900/60 hover:border-neutral-700 hover:bg-neutral-800/80 transition cursor-pointer group flex items-start gap-3.5"
              >
                <div className="w-8 h-8 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center text-neutral-300 shrink-0 mt-0.5 group-hover:scale-105 transition">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-white group-hover:text-orange-400 transition">
                      Somente Versos
                    </span>
                    <span className="text-[9px] bg-neutral-800 text-neutral-400 border border-neutral-700 px-2 py-0.5 rounded-full font-bold uppercase shrink-0">
                      Grid Contínuo
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                    Exibe apenas a face traseira com termos oficiais, QR Code e códigos de autenticação de todas as carteirinhas.
                  </p>
                </div>
              </button>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-neutral-800 flex items-center justify-between bg-neutral-900/60">
              <span className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                {isGeneratingBatch ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-400" />
                    <span>Processando carteirinhas...</span>
                  </>
                ) : (
                  <span>A impressão manual estará disponível na nova aba.</span>
                )}
              </span>
              <button
                type="button"
                disabled={isGeneratingBatch}
                onClick={() => setBatchModeModalOpen(false)}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
