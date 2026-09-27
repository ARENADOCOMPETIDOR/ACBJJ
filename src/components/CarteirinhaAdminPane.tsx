import React, { useState, useRef } from 'react';
import { User, Student, CarteirinhaConfig, UserCarteirinhaData, ClassUnit } from '../types';
import {
  Wallet,
  Settings,
  Users,
  Shield,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  RotateCw,
  RotateCcw,
  Eye,
  FileText,
  Upload,
  Palette,
  Sliders,
  Sparkles,
  Check,
  History,
  X,
  Search,
  Printer,
  Calendar,
  Trash2,
  Loader2,
  Image as ImageIcon,
  ShieldAlert,
  QrCode,
  Lock,
  KeyRound,
  EyeOff,
} from 'lucide-react';
import CarteirinhaCard from './CarteirinhaCard';
import CarteirinhaAuthenticator from './CarteirinhaAuthenticator';
import CarteirinhaBatchManager from './CarteirinhaBatchManager';
import {
  getCarteirinhaConfig,
  saveCarteirinhaConfig,
  DEFAULT_CARTEIRINHA_CONFIG,
  getUserCarteirinhaDataMap,
  getUserCarteirinhaData,
  updateUserCarteirinhaStatus,
  renewUserCarteirinhaValidade,
  issueNewViaUserCarteirinha,
  getPerfilCarteirinhaLabel,
  isUserAdminAccount,
  isAdminCarteirinhaGoldActive,
  setAdminCarteirinhaGoldActive,
  isCarteirinhaGoldActive,
} from '../utils/carteirinhaUtils';
import { getSaoPauloDateInfo } from '../utils/scheduleUtils';
import { findCanonicalStudentForUser } from '../utils/operationalEligibility';

interface CarteirinhaAdminPaneProps {
  usuarios: User[];
  alunos: Student[];
  turmas?: ClassUnit[];
  currentUser?: User | null;
  onDeletarUsuario?: (idOrUid: number | string, userObj?: User) => Promise<void> | void;
  onUpdateAluno?: (updated: Student) => void;
  onUpdateUsuario?: (updated: User) => void;
}

export default function CarteirinhaAdminPane({
  usuarios,
  alunos,
  turmas = [],
  currentUser,
  onDeletarUsuario,
  onUpdateAluno,
  onUpdateUsuario,
}: CarteirinhaAdminPaneProps) {
  const [activeSubTab, setActiveSubTab] = useState<'dashboard' | 'personalizacao' | 'visualizacao' | 'usuarios' | 'validacao'>('dashboard');

  // Redirecionar 'personalizacao' para 'dashboard' ao carregar para não deixar a tela em branco
  React.useEffect(() => {
    if ((activeSubTab as string) === 'personalizacao') {
      setActiveSubTab('dashboard');
    }
  }, [activeSubTab]);

  // Config state
  const [config, setConfig] = useState<CarteirinhaConfig>(getCarteirinhaConfig);

  // Loading & Action States
  const [isSavingVisuals, setIsSavingVisuals] = useState(false);
  const [isSavingWatermark, setIsSavingWatermark] = useState(false);
  const [isResettingWatermark, setIsResettingWatermark] = useState(false);
  const [isResettingVisuals, setIsResettingVisuals] = useState(false);

  // User deletion & authentication states
  const [userToAuthenticate, setUserToAuthenticate] = useState<User | null>(null);
  const [authPasswordInput, setAuthPasswordInput] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [deleteUserError, setDeleteUserError] = useState<string | null>(null);

  // Action-Specific Centered Inline Messages State
  const [inlineFeedback, setInlineFeedback] = useState<{
    slot: 'visual' | 'watermark' | 'bottom';
    text: string;
    type: 'success' | 'error';
    id: number;
  } | null>(null);

  const showInlineFeedback = (
    slot: 'visual' | 'watermark' | 'bottom',
    text: string,
    type: 'success' | 'error' = 'success'
  ) => {
    const id = Date.now();
    setInlineFeedback({ slot, text, type, id });
    setTimeout(() => {
      setInlineFeedback((curr) => (curr?.id === id ? null : curr));
    }, 4000);
  };

  // Image File Input Ref
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);

  // User Map State
  const [userMapVersion, setUserMapVersion] = useState(0);

  // User filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('todos');
  const [filterStatus, setFilterStatus] = useState('todos');

  // Visualização Carteirinha sub-tab state
  const [visualizacaoSearch, setVisualizacaoSearch] = useState('');
  const [visualizacaoRoleFilter, setVisualizacaoRoleFilter] = useState<'todos' | 'aluno' | 'professor' | 'instrutor' | 'admin'>('todos');
  const [selectedVisualizacaoId, setSelectedVisualizacaoId] = useState<string>('');

  // Guard check: Non-admins cannot access administration of carteirinhas
  if (currentUser?.tipo !== 'admin') {
    return (
      <div className="bg-[#141414] border border-red-500/30 p-8 rounded-3xl text-center space-y-4 max-w-md mx-auto my-8 shadow-2xl animate-scale-in">
        <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl w-14 h-14 mx-auto flex items-center justify-center">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-black text-white uppercase tracking-wider">Acesso Negado</h3>
        <p className="text-xs text-neutral-400 leading-relaxed">
          O Módulo de Gestão das Carteiras Virtuais é de uso exclusivo do perfil Administrador.
        </p>
      </div>
    );
  }

  // Modal State for Emission History
  const [selectedUserForHistory, setSelectedUserForHistory] = useState<User | null>(null);

  // Modal State for Custom Renewal
  const [selectedUserForRenewal, setSelectedUserForRenewal] = useState<User | null>(null);
  const [customValidade, setCustomValidade] = useState('DEZ/2027');
  const [renewalError, setRenewalError] = useState<string | null>(null);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  // Modal State for Confirmation (Inativar / Cancel / Reativar / Nova Via)
  const [confirmModal, setConfirmModal] = useState<{
    type: 'inativar' | 'cancel' | 'reativar' | 'nova_via';
    user: User;
    title: string;
    message: string;
    defaultMotivo?: string;
    nextVia?: number;
  } | null>(null);
  const [modalMotivo, setModalMotivo] = useState('');

  // Reference User for Real-Time Preview (Uses Logged-in Admin / Academy Account)
  const referenceUser: User = currentUser || usuarios.find((u) => u.tipo === 'admin') || usuarios[0] || {
    id: 1,
    senha: '',
    nome: 'PROFESSOR YURI CRUZ',
    email: 'admin@arenadocompetidor.com.br',
    tipo: 'admin',
    aprovado: true,
    fotoPerfil: '',
    whatsapp: '(98) 99999-9999',
    endereco: 'São Luís / MA',
    tipoSangue: 'O+',
    alergico: 'Não',
    dataNascimento: '1985-05-20',
    perfilLabel: 'Administrador',
    faixa: 'Faixa Preta'
  };

  const referenceStudent: Student | null = null;
  const referenceCardData = getUserCarteirinhaData(`user-${referenceUser.id}`);
  const isReferenceAdmin = isUserAdminAccount(referenceUser, referenceStudent);
  const [isGoldActive, setIsGoldActive] = useState<boolean>(() =>
    isAdminCarteirinhaGoldActive(referenceUser, referenceStudent)
  );

  const handleToggleGold = (enabled: boolean) => {
    setIsGoldActive(enabled);
    setAdminCarteirinhaGoldActive(enabled, referenceUser, referenceStudent);
  };

  // Handlers
  const handleSaveVisuals = async () => {
    setIsSavingVisuals(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      saveCarteirinhaConfig(config);
      showInlineFeedback('bottom', 'Alterações visuais aplicadas com sucesso!');
    } catch (err) {
      showInlineFeedback('bottom', 'Não foi possível aplicar as alterações.', 'error');
    } finally {
      setIsSavingVisuals(false);
    }
  };

  const handleSaveWatermark = async () => {
    setIsSavingWatermark(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      saveCarteirinhaConfig(config);
      showInlineFeedback('watermark', "Configurações da marca d'água salvas com sucesso.");
    } catch (err) {
      showInlineFeedback('watermark', "Não foi possível aplicar as alterações.", 'error');
    } finally {
      setIsSavingWatermark(false);
    }
  };

  const handleResetWatermark = async () => {
    setIsResettingWatermark(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const resetWatermarkConfig = {
        ...config,
        textoMarcaDagua: DEFAULT_CARTEIRINHA_CONFIG.textoMarcaDagua,
        fonteMarcaDagua: DEFAULT_CARTEIRINHA_CONFIG.fonteMarcaDagua,
        tamanhoFonteMarcaDagua: DEFAULT_CARTEIRINHA_CONFIG.tamanhoFonteMarcaDagua,
        opacidadeMarcaDagua: DEFAULT_CARTEIRINHA_CONFIG.opacidadeMarcaDagua,
        offsetXMarcaDagua: DEFAULT_CARTEIRINHA_CONFIG.offsetXMarcaDagua,
        offsetYMarcaDagua: DEFAULT_CARTEIRINHA_CONFIG.offsetYMarcaDagua,
        rotacaoMarcaDagua: DEFAULT_CARTEIRINHA_CONFIG.rotacaoMarcaDagua,
        posicaoMarcaDagua: DEFAULT_CARTEIRINHA_CONFIG.posicaoMarcaDagua,
      };
      setConfig(resetWatermarkConfig);
      saveCarteirinhaConfig(resetWatermarkConfig);
      showInlineFeedback('watermark', "Configurações padrão da marca d'água restauradas com sucesso.");
    } catch (err) {
      showInlineFeedback('watermark', "Não foi possível restaurar a marca d'água.", 'error');
    } finally {
      setIsResettingWatermark(false);
    }
  };

  const handleResetVisualIdentity = async () => {
    setIsResettingVisuals(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const restoredConfig: CarteirinhaConfig = {
        ...config,
        corPrincipal: '#0f0f0f',
        corSecundaria: '#1a1a1a',
        usarGradient: true,
        logoPrincipalUrl: '',
        logoUsarBranca: false,
      };
      setConfig(restoredConfig);
      saveCarteirinhaConfig(restoredConfig);
      if (logoFileInputRef.current) {
        logoFileInputRef.current.value = '';
      }
      showInlineFeedback('visual', 'Padrões visuais restaurados com sucesso!');
    } catch (err) {
      showInlineFeedback('visual', 'Não foi possível restaurar a identidade visual.', 'error');
    } finally {
      setIsResettingVisuals(false);
    }
  };

  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/svg+xml'];
    if (!validTypes.includes(file.type)) {
      showInlineFeedback('visual', 'Formato de imagem inválido. Utilize PNG, JPG, JPEG ou SVG.', 'error');
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      showInlineFeedback('visual', 'A imagem excede o limite de tamanho de 4MB.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        const newConfig = { ...config, logoPrincipalUrl: result };
        setConfig(newConfig);
        saveCarteirinhaConfig(newConfig);
        showInlineFeedback('visual', 'Logomarca enviada e salva com sucesso!');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    const newConfig = { ...config, logoPrincipalUrl: '' };
    setConfig(newConfig);
    saveCarteirinhaConfig(newConfig);
    if (logoFileInputRef.current) {
      logoFileInputRef.current.value = '';
    }
    showInlineFeedback('visual', 'Logomarca removida. Padrão Arena do Competidor reativado.');
  };

  const handleOpenDeleteUser = (user: User) => {
    setAuthPasswordInput('');
    setAuthError(null);
    setShowAuthPassword(false);
    setUserToAuthenticate(user);
  };

  const handleConfirmAuthPassword = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!userToAuthenticate) return;

    if (authPasswordInput.trim() !== '321654') {
      setAuthError('Senha de autenticação incorreta. Acesso negado.');
      return;
    }

    // Authentication succeeded: proceed to the final delete confirmation modal
    const user = userToAuthenticate;
    setUserToAuthenticate(null);
    setAuthPasswordInput('');
    setAuthError(null);
    setDeleteUserError(null);
    setUserToDelete(user);
  };

  const handleCancelAuth = () => {
    setUserToAuthenticate(null);
    setAuthPasswordInput('');
    setAuthError(null);
    setShowAuthPassword(false);
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete || !onDeletarUsuario) return;
    setIsDeletingUser(true);
    setDeleteUserError(null);
    try {
      await onDeletarUsuario(userToDelete.id, userToDelete);
      setUserToDelete(null);
    } catch (err: any) {
      setDeleteUserError(err?.message || 'Erro ao excluir usuário.');
    } finally {
      setIsDeletingUser(false);
    }
  };

  // User status updates
  const handleOpenInactivate = (user: User) => {
    const defaultMotivo = 'Afastamento temporário / Inativação administrativa';
    setModalMotivo(defaultMotivo);
    setConfirmModal({
      type: 'inativar',
      user,
      title: 'Inativar Carteirinha',
      message: `Atenção: Ao inativar a carteirinha de ${user.nome}, o status passará para INATIVO (laranja) e o titular ficará impossibilitado de registrar presenças no terminal de ponto ou autenticar a carteirinha.`,
      defaultMotivo,
    });
  };

  const handleOpenReactivate = (user: User) => {
    const defaultMotivo = 'Regularização administrativa / Reativação autorizada';
    setModalMotivo(defaultMotivo);
    setConfirmModal({
      type: 'reativar',
      user,
      title: 'Reativar Carteirinha',
      message: `Para reativar a carteirinha de ${user.nome}, confirme o motivo da liberação. O status retornará para ATIVO (verde) e os acessos no terminal de ponto serão restabelecidos.`,
      defaultMotivo,
    });
  };

  const handleOpenCancel = (user: User) => {
    const defaultMotivo = 'Desligamento / Cancelamento formal de matrícula';
    setModalMotivo(defaultMotivo);
    setConfirmModal({
      type: 'cancel',
      user,
      title: 'Cancelar Carteirinha',
      message: `Tem certeza que deseja CANCELAR a carteirinha de ${user.nome}? O status passará para CANCELADO (vermelho) e o acesso ao terminal de ponto será bloqueado. Para reativá-la posteriormente, será necessário justificar o motivo.`,
      defaultMotivo,
    });
  };

  const handleOpenNovaVia = (user: User) => {
    const cardData = getUserCarteirinhaData(user.id, user);
    const nextVia = (cardData.viasEmitidas || 1) + 1;
    const defaultMotivo = `Emissão de ${nextVia}ª via por perda/extravio`;
    setModalMotivo(defaultMotivo);
    setConfirmModal({
      type: 'nova_via',
      user,
      title: `Emitir Nova Via (${nextVia}ª Via)`,
      message: `Deseja emitir a ${nextVia}ª Via da carteirinha para ${user.nome}? O verso da carteirinha passará a exibir VIA ${String(nextVia).padStart(2, '0')} e a ação será registrada no histórico.`,
      defaultMotivo,
      nextVia,
    });
  };

  const handleRenewUser = async (user: User, novaValidade: string) => {
    if (isSubmittingAction) return;
    const cleanVal = (novaValidade || '').trim().toUpperCase();
    if (!cleanVal) {
      setRenewalError('Por favor, informe uma validade válida.');
      return;
    }
    setRenewalError(null);
    setIsSubmittingAction(true);
    try {
      const result = await renewUserCarteirinhaValidade(
        user.id,
        cleanVal,
        `Renovação efetuada no Painel Administrativo`,
        user
      );

      if (!result.success) {
        const errorMsg = result.error || 'Falha ao gravar renovação no servidor.';
        setRenewalError(errorMsg);
        showInlineFeedback('bottom', `Não foi possível renovar a validade: ${errorMsg}`, 'error');
        return;
      }

      setUserMapVersion((v) => v + 1);
      setSelectedUserForRenewal(null);
      setRenewalError(null);
      showInlineFeedback('bottom', `Validade renovada com sucesso para ${user.nome}! (${cleanVal})`, 'success');
    } catch (err: any) {
      const errorMsg = err?.message || 'Falha de rede ao renovar validade.';
      setRenewalError(errorMsg);
      showInlineFeedback('bottom', `Erro ao salvar renovação: ${errorMsg}`, 'error');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmModal || isSubmittingAction) return;
    const { type, user } = confirmModal;
    const finalMotivo = modalMotivo.trim() || confirmModal.defaultMotivo || 'Ação executada pelo administrador';

    setIsSubmittingAction(true);
    try {
      if (type === 'inativar') {
        const res = await updateUserCarteirinhaStatus(user.id, 'inativo', finalMotivo, user);
        if (!res.success) {
          showInlineFeedback('bottom', `Falha ao inativar carteirinha: ${res.error || 'Erro no servidor'}`, 'error');
          return;
        }
        setUserMapVersion((v) => v + 1);
        showInlineFeedback('bottom', `Carteirinha de ${user.nome} INATIVADA com sucesso!`, 'success');
      } else if (type === 'reativar') {
        const res = await updateUserCarteirinhaStatus(user.id, 'ativo', finalMotivo, user);
        if (!res.success) {
          showInlineFeedback('bottom', `Falha ao reativar carteirinha: ${res.error || 'Erro no servidor'}`, 'error');
          return;
        }
        setUserMapVersion((v) => v + 1);
        showInlineFeedback('bottom', `Carteirinha de ${user.nome} REATIVADA com sucesso!`, 'success');
      } else if (type === 'cancel') {
        const res = await updateUserCarteirinhaStatus(user.id, 'cancelado', finalMotivo, user);
        if (!res.success) {
          showInlineFeedback('bottom', `Falha ao cancelar carteirinha: ${res.error || 'Erro no servidor'}`, 'error');
          return;
        }
        setUserMapVersion((v) => v + 1);
        showInlineFeedback('bottom', `Carteirinha de ${user.nome} CANCELADA com sucesso!`, 'success');
      } else if (type === 'nova_via') {
        const res = await issueNewViaUserCarteirinha(user.id, finalMotivo, user);
        if (!res.success) {
          showInlineFeedback('bottom', `Falha ao emitir nova via: ${res.error || 'Erro no servidor'}`, 'error');
          return;
        }
        setUserMapVersion((v) => v + 1);
        showInlineFeedback('bottom', `Nova via emitida com sucesso para ${user.nome}!`, 'success');
      }

      setConfirmModal(null);
      setModalMotivo('');
    } catch (err: any) {
      showInlineFeedback('bottom', `Erro na operação: ${err?.message || 'Falha de conexão com o servidor.'}`, 'error');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  // Helper to identify administrative accounts (including hybrid URI CRUZ)
  const isAdminAccount = (u: User) => {
    return (
      u.tipo === 'admin' ||
      u.email === 'admin@admin.com' ||
      u.email === 'uricruz@gmail.com' ||
      u.email === 'smerelatorios@gmail.com' ||
      u.email === 'acbjj@acbjj.com.br' ||
      (u.nome && (u.nome.toUpperCase().includes('ADMINISTRADOR') || u.nome.toUpperCase().includes('URI CRUZ') || u.nome.toUpperCase().includes('YURI CRUZ')))
    );
  };

  // Only APPROVED users have active carteirinhas issued
  // Exclude fake/duplicate student records for URI CRUZ / Admin
  const validApprovedUsers = React.useMemo(() => {
    const approved = usuarios.filter((u) => {
      if (u.aprovado !== true) return false;
      if (u.status === 'pendente' || u.status === 'aguardando_aprovacao' || u.status === 'rejeitado') return false;
      // URI CRUZ / Admin can NEVER be an 'aluno'
      if (u.tipo === 'aluno' && isAdminAccount(u)) return false;
      return true;
    });

    // Deduplicate admin accounts so only 1 master Admin is counted
    const clean: User[] = [];
    let seenAdmin = false;
    for (const u of approved) {
      if (isAdminAccount(u)) {
        if (seenAdmin) continue;
        seenAdmin = true;
      }
      clean.push(u);
    }
    return clean;
  }, [usuarios]);

  // Dashboard calculations
  const allUsersCount = validApprovedUsers.length;
  let totalEmitidas = 0;
  let ativasCount = 0;
  let inativasCount = 0;
  let canceladasCount = 0;
  let proximasVencimentoCount = 0;

  const currentYear = getSaoPauloDateInfo().year;
  const expiringUsers: { user: User; data: UserCarteirinhaData }[] = [];

  validApprovedUsers.forEach((u) => {
    const cardData = getUserCarteirinhaData(u.id, u);
    totalEmitidas += cardData.viasEmitidas || 1;
    if (cardData.status === 'ativo') ativasCount++;
    else if (cardData.status === 'inativo') inativasCount++;
    else if (cardData.status === 'cancelado') canceladasCount++;

    // Check expiration date
    if ((cardData?.validade && typeof cardData.validade === 'string' && cardData.validade.includes(String(currentYear))) || cardData?.status === 'inativo') {
      proximasVencimentoCount++;
      expiringUsers.push({ user: u, data: cardData });
    }
  });

  // Profile counts (Only approved users, strictly valid operational/admin profiles)
  const roleCounts = {
    aluno: validApprovedUsers.filter((u) => !isAdminAccount(u) && u.tipo === 'aluno').length,
    professor: validApprovedUsers.filter((u) => !isAdminAccount(u) && u.tipo === 'professor').length,
    instrutor: validApprovedUsers.filter((u) => !isAdminAccount(u) && u.tipo === 'instrutor').length,
    admin: validApprovedUsers.filter((u) => isAdminAccount(u)).length,
  };

  // Filtered Users List (ONLY APPROVED & VALID CARTEIRINHAS)
  const filteredUsers = validApprovedUsers.filter((u) => {
    const matchSearch =
      u.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (u.cpf && u.cpf.includes(searchTerm));
    const matchRole = filterRole === 'todos' || u.tipo === filterRole;
    const cardData = getUserCarteirinhaData(u.id, u);
    const matchStatus = filterStatus === 'todos' || cardData.status === filterStatus;
    return matchSearch && matchRole && matchStatus;
  });

  // Unified list of all registered people for Visualizacao Carteirinha
  const allVisualizacaoPeople = React.useMemo(() => {
    const list: Array<{
      id: string;
      nome: string;
      email: string;
      cpf: string;
      tipo: 'aluno' | 'professor' | 'instrutor' | 'admin';
      perfilLabel: string;
      turmaNome: string;
      user: User;
      student: Student | null;
      fotoPerfil?: string;
    }> = [];
    const seenStudentIds = new Set<number>();
    const seenUserIds = new Set<number | string>();

    // 1. Process valid approved users (Admin, Professores, Instrutores, Alunos com conta)
    for (const u of validApprovedUsers) {
      if (!u || !u.id) continue;
      const uidKey = String(u.id);
      if (seenUserIds.has(uidKey)) continue;
      seenUserIds.add(uidKey);

      const matchedStudent = findCanonicalStudentForUser(u, alunos);
      if (matchedStudent && matchedStudent.id) {
        seenStudentIds.add(matchedStudent.id);
      }

      const isAdmin = isUserAdminAccount(u, matchedStudent);
      const rawRole = (u.tipo || 'aluno').toLowerCase();
      let roleType: 'aluno' | 'professor' | 'instrutor' | 'admin' = 'aluno';
      if (isAdmin) {
        roleType = 'admin';
      } else if (rawRole === 'professor' || rawRole === 'mestre') {
        roleType = 'professor';
      } else if (rawRole === 'instrutor' || rawRole === 'instrutor auxiliar') {
        roleType = 'instrutor';
      } else {
        roleType = 'aluno';
      }

      const perfilLabel = getPerfilCarteirinhaLabel(roleType, u.perfilLabel || (matchedStudent as any)?.perfilLabel);

      let turmaNome = '—';
      if (matchedStudent?.turma) {
        turmaNome = matchedStudent.turma;
      } else if (u.turmas && u.turmas.length > 0) {
        turmaNome = Array.isArray(u.turmas) ? u.turmas.join(', ') : String(u.turmas);
      } else if (u.turma) {
        turmaNome = u.turma;
      }

      list.push({
        id: `user-${u.id}`,
        nome: u.nome || matchedStudent?.nome || 'Sem Nome',
        email: u.email || matchedStudent?.email || '',
        cpf: u.cpf || matchedStudent?.cpf || '',
        tipo: roleType,
        perfilLabel,
        turmaNome,
        user: u,
        student: matchedStudent || null,
        fotoPerfil: u.fotoPerfil || matchedStudent?.fotoPerfil || '',
      });
    }

    // 2. Add remaining alunos (students without a distinct user account)
    for (const a of (alunos || [])) {
      if (!a || !a.id || seenStudentIds.has(a.id)) continue;
      seenStudentIds.add(a.id);

      const syntheticUser = {
        id: a.id,
        uid: String(a.id),
        nome: a.nome,
        email: a.email || '',
        senha: '',
        tipo: 'aluno' as const,
        cpf: a.cpf || '',
        fotoPerfil: a.fotoPerfil || '',
        faixa: a.faixa || 'Branca',
        turmaId: a.turmaId,
        turmas: a.turmas || (a.turma ? [a.turma] : []),
        turma: a.turma || '',
        aprovado: true,
        status: 'ativo',
        whatsapp: (a as any).whatsapp || '',
        endereco: (a as any).endereco || '',
        tipoSangue: (a as any).tipoSangue || '',
        alergico: (a as any).alergico || '',
        dataNascimento: (a as any).dataNascimento || '',
      } as any as User;

      const matchedTurma = turmas?.find((t) => t.id === a.turmaId);
      const turmaNome = a.turma || matchedTurma?.nome || '—';

      list.push({
        id: `student-${a.id}`,
        nome: a.nome,
        email: a.email || '',
        cpf: a.cpf || '',
        tipo: 'aluno',
        perfilLabel: 'Atleta / Competidor',
        turmaNome,
        user: syntheticUser,
        student: a,
        fotoPerfil: a.fotoPerfil || '',
      });
    }

    return list.sort((a, b) => a.nome.localeCompare(b.nome));
  }, [validApprovedUsers, alunos, turmas]);

  // Filtered people for Visualizacao Carteirinha
  const filteredVisualizacaoPeople = React.useMemo(() => {
    const term = visualizacaoSearch.trim().toLowerCase();
    const cleanDigits = term.replace(/\D/g, '');
    return allVisualizacaoPeople.filter((p) => {
      if (visualizacaoRoleFilter !== 'todos' && p.tipo !== visualizacaoRoleFilter) {
        return false;
      }
      if (!term) return true;
      const matchNome = p.nome.toLowerCase().includes(term);
      const matchEmail = p.email.toLowerCase().includes(term);
      const matchTurma = p.turmaNome.toLowerCase().includes(term);
      const matchPerfil = p.perfilLabel.toLowerCase().includes(term);
      const matchCpf = cleanDigits.length >= 3 && p.cpf.replace(/\D/g, '').includes(cleanDigits);
      return matchNome || matchEmail || matchTurma || matchPerfil || matchCpf;
    });
  }, [allVisualizacaoPeople, visualizacaoSearch, visualizacaoRoleFilter]);

  // Selected person for Visualizacao Carteirinha
  const selectedVisualizacaoPerson = React.useMemo(() => {
    if (selectedVisualizacaoId) {
      const found = allVisualizacaoPeople.find((p) => p.id === selectedVisualizacaoId);
      if (found) return found;
    }
    return filteredVisualizacaoPeople[0] || allVisualizacaoPeople[0] || null;
  }, [selectedVisualizacaoId, filteredVisualizacaoPeople, allVisualizacaoPeople]);

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* HEADER SECTION */}
      <div className="bg-gradient-to-r from-neutral-900 via-[#181818] to-neutral-900 p-5 sm:p-6 rounded-3xl border border-neutral-800 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center shadow-lg shadow-orange-500/20 shrink-0">
              <Wallet className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-wider">
                Módulo de Gestão das Carteiras Virtuais
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Administração completa, emissão oficial e controle de validade
              </p>
            </div>
          </div>
        </div>

        {/* SUB-TABS SELECTOR - ROBUST, FULL-WIDTH & CONTAINED */}
        <div className="bg-neutral-950/90 p-1.5 sm:p-2 rounded-2xl border border-neutral-800/80 w-full overflow-hidden">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 w-full">
            <button
              type="button"
              onClick={() => setActiveSubTab('dashboard')}
              title="Painel & Métricas"
              className={`min-w-0 w-full px-2.5 sm:px-4 py-2.5 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-2 text-center overflow-hidden ${
                activeSubTab === 'dashboard'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-900/60'
              }`}
            >
              <Sliders className="w-4 h-4 shrink-0" />
              <span className="truncate">Painel & Métricas</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('visualizacao')}
              title="Visualização Carteirinha"
              className={`min-w-0 w-full px-2.5 sm:px-4 py-2.5 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-2 text-center overflow-hidden ${
                activeSubTab === 'visualizacao'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-900/60'
              }`}
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span className="truncate">Visualização Carteirinha</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('usuarios')}
              title="Atletas e Emissões"
              className={`min-w-0 w-full px-2.5 sm:px-4 py-2.5 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-2 text-center overflow-hidden ${
                activeSubTab === 'usuarios'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-900/60'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span className="truncate">Atletas e Emissões</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('validacao')}
              title="Validar QR Code"
              className={`min-w-0 w-full px-2.5 sm:px-4 py-2.5 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-2 text-center overflow-hidden ${
                activeSubTab === 'validacao'
                  ? 'bg-orange-500 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-900/60'
              }`}
            >
              <QrCode className="w-4 h-4 shrink-0 text-emerald-400" />
              <span className="truncate">Validar QR Code</span>
            </button>
          </div>
        </div>
      </div>

      {/* SUB-TAB 1: DASHBOARD & METRICS */}
      {activeSubTab === 'dashboard' && (
        <div className="space-y-6 animate-fade-in">
          {/* STATS GRID */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-1">
              <span className="text-[10px] text-neutral-500 font-extrabold uppercase tracking-wider block">
                Total de Carteirinhas
              </span>
              <div className="text-2xl font-black text-white">{allUsersCount}</div>
              <span className="text-[9px] text-neutral-400 block">{totalEmitidas} vias registradas</span>
            </div>

            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-1 border-l-4 border-l-emerald-500">
              <span className="text-[10px] text-emerald-400 font-extrabold uppercase tracking-wider block">
                Ativas
              </span>
              <div className="text-2xl font-black text-emerald-400">{ativasCount}</div>
              <span className="text-[9px] text-neutral-400 block">Válidas para acesso</span>
            </div>

            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-1 border-l-4 border-l-amber-500">
              <span className="text-[10px] text-amber-400 font-extrabold uppercase tracking-wider block">
                Inativas
              </span>
              <div className="text-2xl font-black text-amber-400">{inativasCount}</div>
              <span className="text-[9px] text-neutral-400 block">Bloqueadas temporariamente</span>
            </div>

            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-1 border-l-4 border-l-red-500">
              <span className="text-[10px] text-red-400 font-extrabold uppercase tracking-wider block">
                Vencidas / Alerta
              </span>
              <div className="text-2xl font-black text-red-400">{proximasVencimentoCount}</div>
              <span className="text-[9px] text-neutral-400 block">Exigem renovação</span>
            </div>

            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-1 border-l-4 border-l-neutral-600">
              <span className="text-[10px] text-neutral-400 font-extrabold uppercase tracking-wider block">
                Canceladas
              </span>
              <div className="text-2xl font-black text-neutral-300">{canceladasCount}</div>
              <span className="text-[9px] text-neutral-400 block">Invalidadas</span>
            </div>

            <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-1 border-l-4 border-l-orange-500">
              <span className="text-[10px] text-orange-400 font-extrabold uppercase tracking-wider block">
                Validade Média
              </span>
              <div className="text-lg font-black text-orange-400">12 Meses</div>
              <span className="text-[9px] text-neutral-400 block">Padrão anual ACBJJ</span>
            </div>
          </div>

          {/* DISTRIBUTION BY PROFILE */}
          <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-4">
            <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
              <Users className="w-4 h-4 text-orange-500" />
              <span>Distribuição de Carteirinhas por Perfil de Usuário</span>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-neutral-900/80 p-3.5 rounded-xl border border-neutral-800 text-center">
                <span className="text-[10px] text-neutral-400 font-extrabold uppercase block">Atletas / Alunos</span>
                <span className="text-xl font-black text-white">{roleCounts.aluno}</span>
              </div>
              <div className="bg-neutral-900/80 p-3.5 rounded-xl border border-neutral-800 text-center">
                <span className="text-[10px] text-orange-400 font-extrabold uppercase block">Professores</span>
                <span className="text-xl font-black text-white">{roleCounts.professor}</span>
              </div>
              <div className="bg-neutral-900/80 p-3.5 rounded-xl border border-neutral-800 text-center">
                <span className="text-[10px] text-blue-400 font-extrabold uppercase block">Instrutores</span>
                <span className="text-xl font-black text-white">{roleCounts.instrutor}</span>
              </div>
              <div className="bg-neutral-900/80 p-3.5 rounded-xl border border-neutral-800 text-center">
                <span className="text-[10px] text-emerald-400 font-extrabold uppercase block">Administradores</span>
                <span className="text-xl font-black text-white">{roleCounts.admin}</span>
              </div>
            </div>
          </div>

          {/* EXPIRING CARDS QUICK RENEWAL ALERT */}
          <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-4">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-orange-500 animate-pulse" />
                <span>Carteirinhas com Vencimento Próximo ou Exigindo Renovação ({expiringUsers.length})</span>
              </h3>
            </div>

            {expiringUsers.length > 0 ? (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {expiringUsers.map(({ user, data }) => (
                  <div
                    key={user.id}
                    className="bg-neutral-900 p-3.5 rounded-xl border border-neutral-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 hover:border-neutral-700 transition"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center font-black text-white text-xs overflow-hidden shrink-0">
                        {user.fotoPerfil ? (
                          <img src={user.fotoPerfil} alt={user.nome} className="w-full h-full object-cover" />
                        ) : (
                          user.nome.charAt(0)
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{user.nome}</span>
                          <span className="text-[9px] bg-orange-500/10 text-orange-400 border border-orange-500/20 px-1.5 py-0.5 rounded uppercase font-bold">
                            {user.tipo || 'aluno'}
                          </span>
                        </div>
                        <span className="text-[10px] text-neutral-400 block">
                          Validade Atual: <strong className="text-white">{data.validade}</strong> | Status:{' '}
                          <span className={data.status === 'ativo' ? 'text-emerald-400' : 'text-amber-400'}>
                            {data.status.toUpperCase()}
                          </span>
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => setSelectedUserForRenewal(user)}
                      className="w-full sm:w-auto bg-orange-500 hover:bg-orange-600 text-white font-bold px-3 py-1.5 rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-md active:scale-95"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Renovar Validade (+1 Ano)</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-xs text-neutral-500">
                Todas as carteirinhas estão com validades vigentes e regulares.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB: VISUALIZAÇÃO CARTEIRINHA (BUSCA POR NOME/PERFIL E RENDERIZAÇÃO OFICIAL) */}
      {activeSubTab === 'visualizacao' && (
        <div className="space-y-6 animate-fade-in">
          {/* HEADER / INTRO */}
          <div className="bg-[#141414] p-5 sm:p-6 rounded-3xl border border-neutral-800 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
            <div className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-orange-400 tracking-wider flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                Consulta e Visualização Oficial
              </span>
              <h3 className="text-base sm:text-lg font-black text-white">
                Visualização de Carteirinhas Oficiais
              </h3>
              <p className="text-xs text-neutral-400">
                Busque por nome, e-mail ou CPF para visualizar a credencial oficial ativa de qualquer atleta, professor, instrutor ou administrador.
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="px-3 py-1.5 bg-neutral-900 border border-neutral-800 text-neutral-300 font-bold rounded-xl flex items-center gap-2">
                <Users className="w-4 h-4 text-orange-400" />
                <span>{allVisualizacaoPeople.length} Membros Cadastrados</span>
              </span>
            </div>
          </div>

          {/* TWO-COLUMN GRID: SEARCH LIST & CARD DISPLAY */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: SEARCH & SELECTION LIST (5 COLS) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-[#141414] p-4 sm:p-5 rounded-3xl border border-neutral-800 space-y-4 shadow-xl">
                {/* SEARCH INPUT */}
                <div className="relative">
                  <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Buscar por nome, e-mail ou CPF..."
                    value={visualizacaoSearch}
                    onChange={(e) => setVisualizacaoSearch(e.target.value)}
                    className="w-full bg-neutral-900 border border-neutral-800 text-white text-xs pl-10 pr-9 py-2.5 rounded-2xl outline-none focus:border-orange-500 transition"
                  />
                  {visualizacaoSearch && (
                    <button
                      type="button"
                      onClick={() => setVisualizacaoSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white p-0.5 cursor-pointer"
                      title="Limpar busca"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* ROLE FILTER BUTTONS */}
                <div className="flex flex-wrap gap-1.5">
                  {(['todos', 'aluno', 'professor', 'instrutor', 'admin'] as const).map((r) => {
                    const labels: Record<string, string> = {
                      todos: 'Todos',
                      aluno: 'Atletas',
                      professor: 'Professores',
                      instrutor: 'Instrutores',
                      admin: 'Admin',
                    };
                    const isActive = visualizacaoRoleFilter === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setVisualizacaoRoleFilter(r)}
                        className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider transition cursor-pointer border ${
                          isActive
                            ? 'bg-orange-500/20 text-orange-400 border-orange-500/40 shadow-sm'
                            : 'bg-neutral-900/80 text-neutral-400 border-neutral-800 hover:text-white hover:border-neutral-700'
                        }`}
                      >
                        {labels[r]}
                      </button>
                    );
                  })}
                </div>

                {/* LIST OF PEOPLE */}
                <div className="space-y-2 max-h-[580px] overflow-y-auto pr-1">
                  {filteredVisualizacaoPeople.length > 0 ? (
                    filteredVisualizacaoPeople.map((person) => {
                      const isSelected = selectedVisualizacaoPerson?.id === person.id;
                      const roleBadgeStyles: Record<string, string> = {
                        admin: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
                        professor: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
                        instrutor: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
                        aluno: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
                      };

                      return (
                        <div
                          key={person.id}
                          onClick={() => setSelectedVisualizacaoId(person.id)}
                          className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 text-left ${
                            isSelected
                              ? 'bg-orange-500/10 border-orange-500/50 shadow-md ring-1 ring-orange-500/30'
                              : 'bg-neutral-900/60 border-neutral-800/80 hover:bg-neutral-900 hover:border-neutral-700'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center font-bold text-white text-xs overflow-hidden shrink-0">
                              {person.fotoPerfil ? (
                                <img src={person.fotoPerfil} alt={person.nome} className="w-full h-full object-cover" />
                              ) : (
                                person.nome.charAt(0)
                              )}
                            </div>
                            <div className="min-w-0">
                              <span className="font-extrabold text-white text-xs block truncate">
                                {person.nome}
                              </span>
                              <div className="flex items-center gap-2 mt-0.5 text-[10px] text-neutral-400 truncate">
                                <span className={`px-1.5 py-0.5 rounded font-bold uppercase border text-[9px] ${roleBadgeStyles[person.tipo] || 'bg-neutral-800 text-neutral-300 border-neutral-700'}`}>
                                  {person.perfilLabel}
                                </span>
                                {person.turmaNome !== '—' && (
                                  <span className="truncate text-neutral-500">
                                    • {person.turmaNome}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center">
                            {isSelected ? (
                              <div className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-pulse"></div>
                            ) : (
                              <Eye className="w-4 h-4 text-neutral-600 hover:text-neutral-400" />
                            )}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-12 text-center text-neutral-500 space-y-2">
                      <Search className="w-6 h-6 mx-auto text-neutral-600" />
                      <p className="text-xs font-bold text-neutral-400">Nenhum resultado encontrado</p>
                      <p className="text-[11px] text-neutral-500">Tente buscar por outro termo ou limpe o filtro.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: CARTEIRINHA RENDER (7 COLS) */}
            <div className="lg:col-span-7 space-y-4">
              {selectedVisualizacaoPerson ? (
                <div className="bg-[#141414] p-5 sm:p-6 rounded-3xl border border-neutral-800 space-y-4 shadow-2xl sticky top-24">
                  <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-400 shrink-0">
                        <Eye className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-black text-white uppercase tracking-wider block">
                          {selectedVisualizacaoPerson.nome}
                        </span>
                        <span className="text-[10px] text-neutral-400 block font-medium">
                          {selectedVisualizacaoPerson.perfilLabel} {selectedVisualizacaoPerson.turmaNome !== '—' ? `• ${selectedVisualizacaoPerson.turmaNome}` : ''}
                        </span>
                      </div>
                    </div>

                    <span className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-md font-mono font-bold uppercase">
                      Carteirinha Oficial
                    </span>
                  </div>

                  {/* RENDER OFICIAL DA CARTEIRINHA INSTITUCIONAL (FRENTE E VERSO UNIFICADOS) */}
                  <div className="flex justify-center pt-2">
                    <CarteirinhaCard
                      user={selectedVisualizacaoPerson.user}
                      student={selectedVisualizacaoPerson.student}
                      config={config}
                      userCardData={getUserCarteirinhaData(selectedVisualizacaoPerson.user.id, selectedVisualizacaoPerson.user)}
                      showPrintButton={true}
                      isSimulatedAvatar={false}
                      turmas={turmas}
                      isGoldEdition={isCarteirinhaGoldActive(selectedVisualizacaoPerson.user, selectedVisualizacaoPerson.student)}
                      fixedSide="ambos"
                      customSideTitle="CARTEIRINHA INSTITUCIONAL"
                    />
                  </div>

                  <p className="text-[10px] text-neutral-500 text-center leading-relaxed pt-2 border-t border-neutral-900">
                    Visualização oficial da carteirinha institucional (frente e verso unificados). Use as ações no cartão para Imprimir ou Gerar PDF.
                  </p>
                </div>
              ) : (
                <div className="bg-[#141414] p-12 rounded-3xl border border-neutral-800 text-center space-y-3 shadow-xl">
                  <Users className="w-8 h-8 mx-auto text-neutral-600" />
                  <h4 className="text-sm font-extrabold text-white">Nenhum membro selecionado</h4>
                  <p className="text-xs text-neutral-400 max-w-sm mx-auto">
                    Selecione uma pessoa na lista de busca ao lado para visualizar a carteirinha oficial.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: CENTRAL DE PERSONALIZAÇÃO VISUAL (SEM CÓDIGO) */}
      {activeSubTab === 'personalizacao' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-in">
          {/* LEFT COLUMN: SETTINGS FORM */}
          <div className="lg:col-span-7 bg-[#141414] p-5 sm:p-6 rounded-3xl border border-neutral-800 space-y-6">
            <div className="flex flex-col border-b border-neutral-900 pb-3 gap-3">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Palette className="w-4 h-4 text-orange-500" />
                  <span>Personalização Visual da Carteirinha Virtual</span>
                </h3>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={isResettingVisuals}
                    onClick={handleResetVisualIdentity}
                    className="bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 text-neutral-300 hover:text-white font-bold px-3 py-1.5 rounded-xl text-[11px] transition cursor-pointer flex items-center gap-1.5 border border-neutral-700 active:scale-95"
                    title="Restaurar padrão oficial (#0F0F0F / #1A1A1A)"
                  >
                    {isResettingVisuals ? (
                      <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
                    )}
                    <span>Restaurar Padrão Visual</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSavingVisuals}
                    onClick={handleSaveVisuals}
                    className="bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-bold px-3 py-1.5 rounded-xl text-[11px] transition cursor-pointer flex items-center gap-1.5 shadow-md active:scale-95"
                  >
                    {isSavingVisuals ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>Salvar</span>
                  </button>
                </div>
              </div>

              {/* Centered Inline Feedback for Visual Actions */}
              {inlineFeedback?.slot === 'visual' && (
                <div key={inlineFeedback.id} className="w-full flex justify-center pt-2 pb-1 animate-fade-in">
                  <div className={`px-6 py-2 rounded-full text-xs font-black flex items-center justify-center gap-2.5 border shadow-lg transition-all ${
                    inlineFeedback.type === 'error'
                      ? 'bg-red-950/90 border-red-500/60 text-red-200 shadow-red-950/50'
                      : 'bg-[#042016] border border-emerald-500/80 text-emerald-300 shadow-emerald-950/50'
                  }`}>
                    {inlineFeedback.type === 'error' ? (
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <span>{inlineFeedback.text}</span>
                  </div>
                </div>
              )}
            </div>

            {/* COLOR SETTINGS */}
            <div className="space-y-3">
              <h4 className="text-xs font-black text-orange-400 uppercase tracking-wider">
                1. Cores e Fundo
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                    Cor Principal (Predominante)
                  </label>
                  <div className="flex items-center gap-2 bg-neutral-900 p-2 rounded-xl border border-neutral-800">
                    <input
                      type="color"
                      value={config.corPrincipal}
                      onChange={(e) => setConfig({ ...config, corPrincipal: e.target.value })}
                      className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={config.corPrincipal}
                      onChange={(e) => setConfig({ ...config, corPrincipal: e.target.value })}
                      className="bg-transparent text-white font-mono text-xs w-full outline-none font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                    Cor Secundária (Gradiente)
                  </label>
                  <div className="flex items-center gap-2 bg-neutral-900 p-2 rounded-xl border border-neutral-800">
                    <input
                      type="color"
                      value={config.corSecundaria}
                      onChange={(e) => setConfig({ ...config, corSecundaria: e.target.value })}
                      className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={config.corSecundaria}
                      onChange={(e) => setConfig({ ...config, corSecundaria: e.target.value })}
                      className="bg-transparent text-white font-mono text-xs w-full outline-none font-bold"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-neutral-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={config.usarGradient}
                  onChange={(e) => setConfig({ ...config, usarGradient: e.target.checked })}
                  className="rounded text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 w-4 h-4"
                />
                <span>Utilizar Efeito de Gradiente de Cores</span>
              </label>
            </div>

            {/* LOGO SETTINGS WITH IMAGE UPLOAD */}
            <div className="space-y-3 pt-3 border-t border-neutral-900">
              <h4 className="text-xs font-black text-orange-400 uppercase tracking-wider flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-orange-500" />
                <span>2. Logomarca e Identidade Visual</span>
              </h4>

              <div className="bg-neutral-900/80 p-4 rounded-2xl border border-neutral-800 space-y-3">
                <label className="text-[10px] text-neutral-300 font-extrabold uppercase block">
                  Enviar Imagem da Logomarca (PNG, JPG, JPEG, SVG)
                </label>

                {/* File Upload Controls */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                  <input
                    type="file"
                    ref={logoFileInputRef}
                    accept="image/png,image/jpeg,image/jpg,image/svg+xml"
                    onChange={handleLogoFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoFileInputRef.current?.click()}
                    className="bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 hover:border-orange-500 font-bold px-4 py-2.5 rounded-xl text-xs transition cursor-pointer flex items-center gap-2 active:scale-95"
                  >
                    <Upload className="w-4 h-4 text-orange-500" />
                    <span>Selecionar Arquivo</span>
                  </button>

                  {config.logoPrincipalUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 font-bold px-3 py-2.5 rounded-xl text-xs transition cursor-pointer flex items-center gap-1.5 active:scale-95"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-400" />
                      <span>Remover Logomarca</span>
                    </button>
                  )}
                </div>

                {/* Uploaded Thumbnail Preview */}
                {config.logoPrincipalUrl ? (
                  <div className="flex items-center gap-3 bg-neutral-950 p-3 rounded-xl border border-neutral-800">
                    <div className="w-16 h-12 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center p-1 overflow-hidden shrink-0">
                      <img
                        src={config.logoPrincipalUrl}
                        alt="Pré-visualização da Logomarca"
                        className={`max-h-full max-w-full object-contain ${
                          config.logoUsarBranca ? 'brightness-0 invert' : ''
                        }`}
                      />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Logomarca Personalizada Ativa
                      </span>
                      <span className="text-[10px] text-neutral-400 block mt-0.5">
                        Salva diretamente no sistema e refletida instantaneamente na pré-visualização ao vivo.
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-[10px] text-neutral-500 italic">
                    Nenhuma imagem enviada. Utilizando o escudo institucional padrão da Arena do Competidor.
                  </p>
                )}

                {/* URL Direct Link Alternative */}
                <div className="space-y-1.5 pt-2 border-t border-neutral-850">
                  <label className="text-[10px] text-neutral-400 font-bold uppercase block">
                    Ou insira uma URL externa da imagem (Opcional):
                  </label>
                  <input
                    type="text"
                    placeholder="https://exemplo.com/logo.png"
                    value={config.logoPrincipalUrl.startsWith('data:') ? '' : config.logoPrincipalUrl}
                    onChange={(e) => setConfig({ ...config, logoPrincipalUrl: e.target.value })}
                    className="w-full bg-neutral-950 border border-neutral-800 text-white text-xs px-3 py-2 rounded-xl outline-none focus:border-orange-500 font-mono transition"
                  />
                </div>

                <div className="pt-1">
                  <label className="flex items-center gap-2 text-xs font-bold text-neutral-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.logoUsarBranca}
                      onChange={(e) => setConfig({ ...config, logoUsarBranca: e.target.checked })}
                      className="rounded text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 w-4 h-4"
                    />
                    <span>Utilizar Versão Branca / Invertida (Alto Contraste)</span>
                  </label>
                </div>
              </div>
            </div>

            {/* WATERMARK SETTINGS */}
            <div className="space-y-4 pt-4 border-t border-neutral-900">
              <div className="flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-black text-orange-400 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                      <span>3. Marca-d'Água Institucional (Configuração Avançada)</span>
                    </h4>
                    <p className="text-[10px] text-neutral-400 mt-0.5">
                      Ajuste fonte, tamanho, opacidade, posição X/Y e rotação em graus com atualização automática.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isResettingWatermark}
                      onClick={handleResetWatermark}
                      className="bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 text-neutral-300 hover:text-white font-bold px-3 py-1.5 rounded-xl text-[11px] transition cursor-pointer flex items-center gap-1.5 border border-neutral-700 active:scale-95"
                      title="Restaurar padrão oficial da marca d'água"
                    >
                      {isResettingWatermark ? (
                        <Loader2 className="w-3.5 h-3.5 text-orange-400 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
                      )}
                      <span>Restaurar Padrão</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSavingWatermark}
                      onClick={handleSaveWatermark}
                      className="bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-bold px-3 py-1.5 rounded-xl text-[11px] transition cursor-pointer flex items-center gap-1.5 shadow-md active:scale-95"
                    >
                      {isSavingWatermark ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>Salvar</span>
                    </button>
                  </div>
                </div>

                {/* Centered Inline Feedback for Watermark Actions */}
                {inlineFeedback?.slot === 'watermark' && (
                  <div key={inlineFeedback.id} className="w-full flex justify-center pt-2 pb-1 animate-fade-in">
                    <div className={`px-6 py-2 rounded-full text-xs font-black flex items-center justify-center gap-2.5 border shadow-lg transition-all ${
                      inlineFeedback.type === 'error'
                        ? 'bg-red-950/90 border-red-500/60 text-red-200 shadow-red-950/50'
                        : 'bg-[#042016] border border-emerald-500/80 text-emerald-300 shadow-emerald-950/50'
                    }`}>
                      {inlineFeedback.type === 'error' ? (
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      <span>{inlineFeedback.text}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-neutral-900/90 p-4 rounded-2xl border border-neutral-800 space-y-4">
                {/* LINE 1: Texto & Fonte */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] text-neutral-300 font-extrabold uppercase block mb-1 flex items-center justify-between">
                      <span>Texto da Marca-d'Água</span>
                      <span className="text-[9px] text-neutral-500 font-normal">Ex: ACBJJ, CERTIFICADO</span>
                    </label>
                    <input
                      type="text"
                      value={config.textoMarcaDagua}
                      onChange={(e) => setConfig({ ...config, textoMarcaDagua: e.target.value })}
                      className="w-full bg-neutral-950 border border-neutral-800 text-white text-xs px-3 py-2.5 rounded-xl outline-none focus:border-orange-500 font-bold font-mono tracking-wider"
                      placeholder="ACBJJ"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] text-neutral-300 font-extrabold uppercase block mb-1 flex items-center justify-between">
                      <span>Fonte da Marca-d'Água</span>
                      <span className="text-[9px] font-mono text-orange-400">{config.fonteMarcaDagua || 'JetBrains Mono'}</span>
                    </label>
                    <select
                      value={config.fonteMarcaDagua || 'JetBrains Mono'}
                      onChange={(e) => setConfig({ ...config, fonteMarcaDagua: e.target.value })}
                      className="w-full bg-neutral-950 border border-neutral-800 text-white text-xs px-3 py-2.5 rounded-xl outline-none focus:border-orange-500 font-bold cursor-pointer"
                    >
                      <option value="JetBrains Mono">JetBrains Mono (Padrão Oficial)</option>
                      <option value="Inter">Inter (Sans-serif Moderno)</option>
                      <option value="Impact">Impact (Display Condensado / Forte)</option>
                      <option value="Arial">Arial (Padrão Limpo)</option>
                      <option value="Trebuchet MS">Trebuchet MS (Geométrico)</option>
                      <option value="Georgia">Georgia (Serif Clássico)</option>
                      <option value="Courier New">Courier New (Teletype / Rústico)</option>
                      <option value="Montserrat">Montserrat (Elegante)</option>
                      <option value="Cinzel">Cinzel (Titular / Nobre)</option>
                      <option value="Playfair Display">Playfair Display (Premium)</option>
                    </select>
                  </div>
                </div>

                {/* LINE 2: Tamanho da Fonte & Opacidade */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-850">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[10px] text-neutral-300 font-extrabold uppercase">
                        Tamanho da Fonte
                      </label>
                      <span className="text-xs font-mono font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                        {config.tamanhoFonteMarcaDagua ?? 120}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min="40"
                      max="220"
                      step="5"
                      value={config.tamanhoFonteMarcaDagua ?? 120}
                      onChange={(e) => setConfig({ ...config, tamanhoFonteMarcaDagua: parseInt(e.target.value) })}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-[9px] text-neutral-500 font-bold mt-0.5">
                      <span>40px (Pequeno)</span>
                      <span>120px (Oficial)</span>
                      <span>220px (Gigante)</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[10px] text-neutral-300 font-extrabold uppercase">
                        Transparência (Opacidade)
                      </label>
                      <span className="text-xs font-mono font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                        {Math.round((config.opacidadeMarcaDagua ?? 0.06) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.01"
                      max="0.50"
                      step="0.01"
                      value={config.opacidadeMarcaDagua ?? 0.06}
                      onChange={(e) => setConfig({ ...config, opacidadeMarcaDagua: parseFloat(e.target.value) })}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-[9px] text-neutral-500 font-bold mt-0.5">
                      <span>1% (Discreto)</span>
                      <span>6% (Oficial)</span>
                      <span>50% (Marcante)</span>
                    </div>
                  </div>
                </div>

                {/* LINE 3: Offset X, Offset Y & Rotação */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-neutral-850">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[10px] text-neutral-300 font-extrabold uppercase">
                        Posição Horizontal (X)
                      </label>
                      <span className="text-xs font-mono font-bold text-orange-400 bg-orange-500/10 px-1.5 py-0.5 rounded border border-orange-500/20">
                        {(config.offsetXMarcaDagua ?? 55) > 0 ? `+${config.offsetXMarcaDagua ?? 55}` : config.offsetXMarcaDagua ?? 55}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-150"
                      max="150"
                      step="5"
                      value={config.offsetXMarcaDagua ?? 55}
                      onChange={(e) => setConfig({ ...config, offsetXMarcaDagua: parseInt(e.target.value) })}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-[9px] text-neutral-500 font-bold mt-0.5">
                      <span>Esquerda (-150)</span>
                      <span>55px (Oficial)</span>
                      <span>Direita (+150)</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[10px] text-neutral-300 font-extrabold uppercase">
                        Posição Vertical (Y)
                      </label>
                      <span className="text-xs font-mono font-bold text-orange-400 bg-orange-500/10 px-1.5 py-0.5 rounded border border-orange-500/20">
                        {(config.offsetYMarcaDagua ?? 30) > 0 ? `+${config.offsetYMarcaDagua ?? 30}` : config.offsetYMarcaDagua ?? 30}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-150"
                      max="150"
                      step="5"
                      value={config.offsetYMarcaDagua ?? 30}
                      onChange={(e) => setConfig({ ...config, offsetYMarcaDagua: parseInt(e.target.value) })}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-[9px] text-neutral-500 font-bold mt-0.5">
                      <span>Cima (-150)</span>
                      <span>30px (Oficial)</span>
                      <span>Baixo (+150)</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[10px] text-neutral-300 font-extrabold uppercase">
                        Rotação (Ângulo)
                      </label>
                      <span className="text-xs font-mono font-bold text-orange-400 bg-orange-500/10 px-1.5 py-0.5 rounded border border-orange-500/20">
                        {config.rotacaoMarcaDagua ?? 0}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-180"
                      max="180"
                      step="5"
                      value={config.rotacaoMarcaDagua ?? 0}
                      onChange={(e) => setConfig({ ...config, rotacaoMarcaDagua: parseInt(e.target.value) })}
                      className="w-full accent-orange-500 cursor-pointer"
                    />
                    <div className="flex justify-between text-[9px] text-neutral-500 font-bold mt-0.5">
                      <span>Anti-horário (-180°)</span>
                      <span>0° (Sem Rotação)</span>
                      <span>Horário (+180°)</span>
                    </div>
                  </div>
                </div>

                {/* ATALHOS RÁPIDOS DE ALINHAMENTO */}
                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10px] text-neutral-400 border-t border-neutral-850">
                  <span className="font-extrabold uppercase">Atalhos rápidos de alinhamento:</span>
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setConfig({ ...config, offsetXMarcaDagua: 55, offsetYMarcaDagua: 30, rotacaoMarcaDagua: 0, opacidadeMarcaDagua: 0.06, tamanhoFonteMarcaDagua: 120, fonteMarcaDagua: 'JetBrains Mono' })}
                      className="bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 px-2.5 py-1.5 rounded-lg border border-orange-500/30 transition cursor-pointer font-bold text-center truncate"
                      title="Padrão Oficial (55px, 30px, 0°)"
                    >
                      Padrão (55px, 30px, 0°)
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfig({ ...config, offsetXMarcaDagua: 0, offsetYMarcaDagua: 0, rotacaoMarcaDagua: -12 })}
                      className="bg-neutral-950 hover:bg-neutral-800 text-neutral-300 px-2 py-1.5 rounded-lg border border-neutral-800 transition cursor-pointer font-bold text-center truncate"
                      title="Centro Diagonal (-12°)"
                    >
                      Centro Diag (-12°)
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfig({ ...config, offsetXMarcaDagua: 0, offsetYMarcaDagua: 0, rotacaoMarcaDagua: 0 })}
                      className="bg-neutral-950 hover:bg-neutral-800 text-neutral-300 px-2 py-1.5 rounded-lg border border-neutral-800 transition cursor-pointer font-bold text-center truncate"
                      title="Centro (0°)"
                    >
                      Centro (0°)
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfig({ ...config, offsetXMarcaDagua: 0, offsetYMarcaDagua: 0, rotacaoMarcaDagua: -45 })}
                      className="bg-neutral-950 hover:bg-neutral-800 text-neutral-300 px-2 py-1.5 rounded-lg border border-neutral-800 transition cursor-pointer font-bold text-center truncate"
                      title="Diagonal Acentuada (-45°)"
                    >
                      Diag Forte (-45°)
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* LOCATION & INSTITUTIONAL TEXTS */}
            <div className="space-y-3 pt-3 border-t border-neutral-900">
              <h4 className="text-xs font-black text-orange-400 uppercase tracking-wider">
                4. Localização e Textos Institucionais
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                    Nome da Entidade / Instituição
                  </label>
                  <input
                    type="text"
                    value={config.nomeInstituicao}
                    onChange={(e) => setConfig({ ...config, nomeInstituicao: e.target.value })}
                    className="w-full bg-neutral-900 border border-neutral-800 text-white text-xs px-3 py-2 rounded-xl outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                    Identificação Territorial
                  </label>
                  <input
                    type="text"
                    value={config.localizacaoTexto}
                    onChange={(e) => setConfig({ ...config, localizacaoTexto: e.target.value })}
                    className="w-full bg-neutral-900 border border-neutral-800 text-white text-xs px-3 py-2 rounded-xl outline-none font-bold"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-neutral-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={config.exibirBandeiraBrasil}
                  onChange={(e) => setConfig({ ...config, exibirBandeiraBrasil: e.target.checked })}
                  className="rounded text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 w-4 h-4"
                />
                <span>Exibir Bandeira do Brasil ao lado da localização</span>
              </label>
            </div>

            {/* FIELD VISIBILITY CHECKBOXES */}
            <div className="space-y-3 pt-3 border-t border-neutral-900">
              <h4 className="text-xs font-black text-orange-400 uppercase tracking-wider">
                5. Configuração Exibição dos Campos da Carteirinha
              </h4>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-neutral-900/60 p-3.5 rounded-2xl border border-neutral-800/60">
                {[
                  { key: 'exibirFoto', label: 'Foto de Perfil' },
                  { key: 'exibirNome', label: 'Nome do Atleta/Usuário' },
                  { key: 'exibirRegistro', label: 'Registro ACBJJ' },
                  { key: 'exibirProfessor', label: 'Professor' },
                  { key: 'exibirTurma', label: 'Turma' },
                  { key: 'exibirGraduacao', label: 'Faixa e Graduação' },
                  { key: 'exibirValidade', label: 'Validade' },
                  { key: 'exibirLocalizacao', label: 'Localização' },
                  { key: 'exibirMarcaDagua', label: "Marca-d'água" },
                  { key: 'exibirStatus', label: 'Badge de Status' },
                  { key: 'exibirNumeroAcademia', label: 'ID da Academia' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center gap-2 text-xs font-bold text-neutral-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={(config as any)[item.key]}
                      onChange={(e) => setConfig({ ...config, [item.key]: e.target.checked })}
                      className="rounded text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 w-3.5 h-3.5"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* VERSO CONFIGURATION SECTION */}
            <div className="space-y-4 pt-3 border-t border-neutral-900">
              <h4 className="text-xs font-black text-orange-400 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-orange-500" />
                <span>6. Personalização do Verso da Carteirinha</span>
              </h4>

              {/* Verso Colors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-neutral-900/60 p-3.5 rounded-2xl border border-neutral-800/60">
                <div>
                  <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                    Cor Principal do Verso
                  </label>
                  <div className="flex items-center gap-2 bg-neutral-950 p-2 rounded-xl border border-neutral-800">
                    <input
                      type="color"
                      value={config.versoCorPrincipal || '#0f0f0f'}
                      onChange={(e) => setConfig({ ...config, versoCorPrincipal: e.target.value })}
                      className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={config.versoCorPrincipal || '#0f0f0f'}
                      onChange={(e) => setConfig({ ...config, versoCorPrincipal: e.target.value })}
                      className="bg-transparent text-white font-mono text-xs w-full outline-none font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                    Cor Secundária do Verso (Gradiente)
                  </label>
                  <div className="flex items-center gap-2 bg-neutral-950 p-2 rounded-xl border border-neutral-800">
                    <input
                      type="color"
                      value={config.versoCorSecundaria || '#1c1c1c'}
                      onChange={(e) => setConfig({ ...config, versoCorSecundaria: e.target.value })}
                      className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={config.versoCorSecundaria || '#1c1c1c'}
                      onChange={(e) => setConfig({ ...config, versoCorSecundaria: e.target.value })}
                      className="bg-transparent text-white font-mono text-xs w-full outline-none font-bold"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-neutral-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.versoUsarGradient ?? true}
                      onChange={(e) => setConfig({ ...config, versoUsarGradient: e.target.checked })}
                      className="rounded text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 w-4 h-4"
                    />
                    <span>Utilizar Efeito de Gradiente de Cores no Verso</span>
                  </label>
                </div>
              </div>

              {/* Custom Texts for Verso */}
              <div className="space-y-3 bg-neutral-900/60 p-3.5 rounded-2xl border border-neutral-800/60">
                <div>
                  <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                    Texto de Marca-d'água do Verso
                  </label>
                  <input
                    type="text"
                    value={config.versoTextoMarcaDagua ?? 'ACBJJ AUTÊNTICO'}
                    onChange={(e) => setConfig({ ...config, versoTextoMarcaDagua: e.target.value })}
                    className="w-full bg-neutral-950 border border-neutral-800 text-white text-xs px-3 py-2 rounded-xl outline-none font-bold font-mono"
                    placeholder="ACBJJ AUTÊNTICO"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                    Texto do Regulamento / Termos de Uso do Verso
                  </label>
                  <textarea
                    rows={2}
                    value={config.versoTextoRegulamento ?? 'Documento de identificação atlética individual e intransferível. Válido em todo território nacional sob apresentação do documento original com foto.'}
                    onChange={(e) => setConfig({ ...config, versoTextoRegulamento: e.target.value })}
                    className="w-full bg-neutral-950 border border-neutral-800 text-white text-xs p-3 rounded-xl outline-none font-medium leading-relaxed resize-none"
                  />
                </div>
              </div>

              {/* Verso Element Toggles */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-neutral-900/60 p-3.5 rounded-2xl border border-neutral-800/60">
                {[
                  { key: 'versoExibirQrCode', label: 'Exibir QR Code' },
                  { key: 'versoExibirCodigoAuth', label: 'Exibir Código de Autenticação' },
                  { key: 'versoExibirAssinatura', label: 'Exibir Assinatura Digital' },
                  { key: 'versoExibirTermosUso', label: 'Exibir Regulamento' },
                  { key: 'versoExibirInformacoesContato', label: 'Exibir Contatos da Academia' },
                  { key: 'versoExibirTipagemSanguinea', label: 'Exibir Tipo Sangüíneo/Alergias' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center gap-2 text-xs font-bold text-neutral-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={(config as any)[item.key] ?? true}
                      onChange={(e) => setConfig({ ...config, [item.key]: e.target.checked })}
                      className="rounded text-orange-500 focus:ring-orange-500 cursor-pointer accent-orange-500 w-3.5 h-3.5"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={isSavingVisuals}
              onClick={handleSaveVisuals}
              className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-extrabold py-3.5 px-6 rounded-2xl shadow-lg transition cursor-pointer flex items-center justify-center gap-2 text-xs uppercase tracking-wider active:scale-95"
            >
              {isSavingVisuals ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Aplicando Alterações Visuais...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Salvar e Aplicar Alterações Visuais</span>
                </>
              )}
            </button>

            {/* Centered Inline Feedback for Bottom Action */}
            {inlineFeedback?.slot === 'bottom' && (
              <div className="w-full flex justify-center pt-2 animate-fade-in">
                <div className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 border shadow-lg ${
                  inlineFeedback.type === 'error'
                    ? 'bg-red-950/90 border-red-500/50 text-red-200 shadow-red-950/50'
                    : 'bg-emerald-950/90 border-emerald-500/60 text-emerald-300 shadow-emerald-950/50'
                }`}>
                  {inlineFeedback.type === 'error' ? (
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span>{inlineFeedback.text}</span>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: REAL-TIME LIVE PREVIEW CARD */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 space-y-4 sticky top-24 shadow-2xl">
              <div className="flex items-center justify-between border-b border-neutral-900 pb-3">
                <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Eye className="w-4 h-4 text-orange-500" />
                  <span>Pré-visualização em Tempo Real</span>
                </span>
                <span className="text-[9px] bg-orange-500/10 text-orange-400 border border-orange-500/20 px-2 py-0.5 rounded-full font-bold uppercase animate-pulse">
                  Ao vivo
                </span>
              </div>

              {/* Logged Administrator / Academy Account Indicator */}
              <div className="bg-neutral-900/80 p-2.5 rounded-xl border border-neutral-800 flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2 overflow-hidden">
                  <div className="w-6 h-6 rounded-full bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center text-white font-black text-xs shrink-0 shadow">
                    {referenceUser.nome.charAt(0)}
                  </div>
                  <div className="truncate">
                    <span className="text-white font-extrabold block truncate">{referenceUser.nome}</span>
                    <span className="text-[9px] text-neutral-400 font-bold uppercase block">
                      {getPerfilCarteirinhaLabel(referenceUser.tipo, referenceUser.perfilLabel)}
                    </span>
                  </div>
                </div>
                <span className="text-[9px] bg-orange-500/10 text-orange-400 border border-orange-500/20 px-2 py-0.5 rounded-md font-mono font-bold shrink-0">
                  Conta Logada
                </span>
              </div>

              {/* Master Gold Edition Toggle for Admin/Yuri Cruz */}
              {isReferenceAdmin && (
                <div className="bg-gradient-to-r from-amber-950/40 via-neutral-900 to-amber-950/30 p-3 rounded-2xl border border-amber-500/30 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-amber-300 uppercase tracking-wide">
                          Master Gold Edition
                        </span>
                        <span className="text-[8px] bg-amber-500/20 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded font-mono font-bold uppercase">
                          Exclusivo
                        </span>
                      </div>
                      <span className="text-[10px] text-neutral-400 block leading-tight">
                        Visual dourado com insígnia de liderança para o Professor Yuri Cruz
                      </span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={isGoldActive}
                      onChange={(e) => handleToggleGold(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>
              )}

              {/* Card Component Live Render (Simulated Avatar for Neutral Preview) */}
              <CarteirinhaCard
                user={referenceUser}
                student={referenceStudent}
                config={config}
                userCardData={referenceCardData}
                showPrintButton={true}
                isSimulatedAvatar={true}
                turmas={turmas}
                isGoldEdition={isGoldActive}
              />

              <p className="text-[10px] text-neutral-500 text-center leading-relaxed">
                Esta pré-visualização em tempo real utiliza como referência a identidade da conta administrativa/academia logada e representa exatamente como a carteirinha e os documentos serão gerados no sistema.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: ATLETAS E GERENCIAMENTO DE CARTEIRINHAS */}
      {activeSubTab === 'usuarios' && (
        <div className="space-y-6 animate-fade-in">
          {/* SEÇÃO 1: EMISSÃO E DOWNLOAD DE CARTEIRINHAS (NOVA ÁREA DE GESTÃO) */}
          <CarteirinhaBatchManager
            usuarios={validApprovedUsers}
            alunos={alunos}
            turmas={turmas}
            config={config}
            onUpdateAluno={onUpdateAluno}
            onUpdateUsuario={onUpdateUsuario}
          />

          {/* SEÇÃO 2: GESTÃO DE STATUS, VALIDADE E REEMISSÃO DE VIAS */}
          <div className="bg-[#141414] p-5 sm:p-6 rounded-3xl border border-neutral-800 space-y-5 shadow-xl">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-neutral-800/80 pb-3">
              <div>
                <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Shield className="w-4 h-4 text-orange-500" />
                  <span>Configuração e Gestão Individual de Status</span>
                </h4>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  Alteração de status (Ativo/Inativo/Cancelado), renovação de anuidade (+1 ano) e emissão de 2ª via.
                </p>
              </div>
            </div>

            {/* SEARCH AND FILTERS */}
            <div className="flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por nome, e-mail ou CPF..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-neutral-900 border border-neutral-800 text-white text-xs pl-10 pr-4 py-2.5 rounded-2xl outline-none focus:border-orange-500 transition"
              />
            </div>

            <div className="flex gap-2">
              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
                className="bg-neutral-900 border border-neutral-800 text-white text-xs px-3 py-2.5 rounded-2xl outline-none"
              >
                <option value="todos">Todos os Perfis</option>
                <option value="aluno">Atleta / Aluno</option>
                <option value="professor">Professor</option>
                <option value="instrutor">Instrutor</option>
                <option value="admin">Administrador</option>
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="bg-neutral-900 border border-neutral-800 text-white text-xs px-3 py-2.5 rounded-2xl outline-none"
              >
                <option value="todos">Todos os Status</option>
                <option value="ativo">Ativos</option>
                <option value="inativo">Inativos</option>
                <option value="cancelado">Cancelados</option>
              </select>
            </div>
          </div>

          {/* USERS TABLE */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-800 text-[10px] text-neutral-500 font-extrabold uppercase tracking-wider">
                  <th className="py-3 px-3">Usuário / Atleta</th>
                  <th className="py-3 px-3">Perfil</th>
                  <th className="py-3 px-3">Validade</th>
                  <th className="py-3 px-3">Via / Emissões</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Ações de Gerenciamento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-900 text-xs">
                {filteredUsers.length > 0 ? (
                  filteredUsers.map((u) => {
                    const cardData = getUserCarteirinhaData(u.id, u);
                    const isAtivo = cardData.status === 'ativo';

                    return (
                      <tr key={u.id} className="hover:bg-neutral-900/60 transition">
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center font-bold text-white text-xs overflow-hidden shrink-0">
                              {u.fotoPerfil ? (
                                <img src={u.fotoPerfil} alt={u.nome} className="w-full h-full object-cover" />
                              ) : (
                                u.nome.charAt(0)
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-white">{u.nome}</div>
                              <div className="text-[10px] text-neutral-500">{u.email}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <span className="text-[10px] bg-orange-500/10 text-orange-400 border border-orange-500/20 px-2 py-0.5 rounded-full font-bold uppercase">
                            {u.tipo || 'aluno'}
                          </span>
                        </td>

                        <td className="py-3 px-3 font-mono font-bold text-white">{cardData.validade}</td>

                        <td className="py-3 px-3 font-bold text-neutral-300">
                          {cardData.viasEmitidas || 1}ª Via
                        </td>

                        <td className="py-3 px-3">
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

                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {isAtivo ? (
                              <button
                                onClick={() => handleOpenInactivate(u)}
                                className="px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 border border-amber-500/20"
                                title="Inativar Carteirinha"
                              >
                                Inativar
                              </button>
                            ) : (
                              <button
                                onClick={() => handleOpenReactivate(u)}
                                className="px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20"
                                title="Reativar Carteirinha"
                              >
                                Reativar
                              </button>
                            )}

                            <button
                              onClick={() => setSelectedUserForRenewal(u)}
                              className="px-2.5 py-1 bg-orange-500/10 text-orange-400 hover:bg-orange-500/20 border border-orange-500/20 rounded-lg text-[10px] font-bold transition cursor-pointer"
                              title="Renovar Validade"
                            >
                              Renovar
                            </button>

                            <button
                              onClick={() => handleOpenNovaVia(u)}
                              className="px-2.5 py-1 bg-neutral-800 text-neutral-300 hover:text-white rounded-lg text-[10px] font-bold transition cursor-pointer"
                              title="Emitir Nova Via"
                            >
                              Nova Via
                            </button>

                            <button
                              onClick={() => setSelectedUserForHistory(u)}
                              className="p-1 text-neutral-400 hover:text-white transition cursor-pointer"
                              title="Ver Histórico de Emissões"
                            >
                              <History className="w-4 h-4" />
                            </button>

                            {cardData.status !== 'cancelado' && (
                              <button
                                onClick={() => handleOpenCancel(u)}
                                className="p-1 text-neutral-500 hover:text-amber-400 transition cursor-pointer"
                                title="Cancelar Carteirinha"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}

                            {onDeletarUsuario && !isAdminAccount(u) && (
                              <button
                                id={`btn-deletar-usuario-carteirinha-${u.id}`}
                                onClick={() => handleOpenDeleteUser(u)}
                                className="p-1 text-neutral-500 hover:text-red-400 transition cursor-pointer"
                                title="Excluir Cadastro Definitivamente"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="text-center py-10 opacity-50 text-neutral-400">
                      Nenhum usuário encontrado com os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}

      {/* SUB-TAB 4: VALIDATION BY QR CODE AND MANUAL CODE */}
      {activeSubTab === 'validacao' && (
        <div className="animate-fade-in">
          <CarteirinhaAuthenticator usuarios={usuarios} alunos={alunos} currentUser={currentUser} />
        </div>
      )}

      {/* MODAL: CUSTOM RENEWAL */}
      {selectedUserForRenewal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4">
            <button
              onClick={() => setSelectedUserForRenewal(null)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-orange-500">
              <RotateCw className="w-6 h-6 animate-spin-slow" />
              <div>
                <h3 className="text-base font-black text-white">Renovar Validade da Carteirinha</h3>
                <p className="text-xs text-neutral-400">{selectedUserForRenewal.nome}</p>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <label className="text-[10px] text-neutral-400 font-extrabold uppercase block">
                Selecione ou digite a nova validade:
              </label>
              <div className="grid grid-cols-2 gap-2">
                {['DEZ/2026', 'DEZ/2027', 'DEZ/2028', 'DEZ/2029'].map((v) => (
                  <button
                    key={v}
                    onClick={() => setCustomValidade(v)}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      customValidade === v
                        ? 'bg-orange-500 text-white border-orange-400'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:text-white'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={customValidade}
                onChange={(e) => {
                  setCustomValidade(e.target.value);
                  setRenewalError(null);
                }}
                disabled={isSubmittingAction}
                className="w-full bg-neutral-900 border border-neutral-800 text-white text-xs px-3 py-2.5 rounded-xl outline-none font-bold disabled:opacity-50"
                placeholder="Ex: DEZ/2027"
              />

              {renewalError && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-2.5 rounded-xl text-xs flex items-start gap-2 animate-fade-in">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span className="leading-snug">{renewalError}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={() => {
                  setSelectedUserForRenewal(null);
                  setRenewalError(null);
                }}
                className="flex-1 bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={() => handleRenewUser(selectedUserForRenewal, customValidade)}
                className="flex-1 bg-orange-500 hover:bg-orange-600 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer shadow-lg disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSubmittingAction ? (
                  <>
                    <RotateCw className="w-4 h-4 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <span>Confirmar Renovação</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EMISSION HISTORY */}
      {selectedUserForHistory && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4">
            <button
              onClick={() => setSelectedUserForHistory(null)}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-orange-500">
              <History className="w-6 h-6" />
              <div>
                <h3 className="text-base font-black text-white">Histórico de Emissões e Alterações</h3>
                <p className="text-xs text-neutral-400">{selectedUserForHistory.nome}</p>
              </div>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {getUserCarteirinhaData(selectedUserForHistory.id).historicoEmissoes.map((h) => (
                <div key={h.id} className="bg-neutral-900 p-3 rounded-xl border border-neutral-800 space-y-1">
                  <div className="flex justify-between items-center text-[10px] text-neutral-500 font-mono">
                    <span>📅 {h.data}</span>
                    <span className="text-orange-400 font-bold">ACBJJ</span>
                  </div>
                  <div className="text-xs font-bold text-white">{h.acao}</div>
                  {h.motivo && <div className="text-[10px] text-neutral-400 italic">{h.motivo}</div>}
                </div>
              ))}
            </div>

            <button
              onClick={() => setSelectedUserForHistory(null)}
              className="w-full bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer"
            >
              Fechar Histórico
            </button>
          </div>
        </div>
      )}

      {/* MODAL: CUSTOM CONFIRMATION (INATIVAR / REATIVAR / CANCEL / NOVA VIA) */}
      {confirmModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4">
            <button
              onClick={() => {
                setConfirmModal(null);
                setModalMotivo('');
              }}
              className="absolute right-4 top-4 text-neutral-500 hover:text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div
                className={`p-3 rounded-2xl flex items-center justify-center ${
                  confirmModal.type === 'cancel'
                    ? 'bg-red-500/10 border border-red-500/20 text-red-500'
                    : confirmModal.type === 'inativar'
                    ? 'bg-amber-500/10 border border-amber-500/20 text-amber-500'
                    : confirmModal.type === 'reativar'
                    ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-500'
                    : 'bg-orange-500/10 border border-orange-500/20 text-orange-500'
                }`}
              >
                {confirmModal.type === 'cancel' ? (
                  <XCircle className="w-7 h-7" />
                ) : confirmModal.type === 'inativar' ? (
                  <AlertTriangle className="w-7 h-7" />
                ) : confirmModal.type === 'reativar' ? (
                  <CheckCircle2 className="w-7 h-7" />
                ) : (
                  <Wallet className="w-7 h-7" />
                )}
              </div>
              <div>
                <h3 className="text-base font-black text-white uppercase tracking-wider">{confirmModal.title}</h3>
                <p className="text-xs text-neutral-400 font-semibold">{confirmModal.user.nome}</p>
              </div>
            </div>

            <div className="bg-neutral-900/90 p-4 rounded-2xl border border-neutral-800 space-y-3">
              <p className="text-xs text-neutral-200 leading-relaxed font-medium">
                {confirmModal.message}
              </p>

              <div>
                <label className="text-[10px] text-neutral-400 font-extrabold uppercase block mb-1">
                  Motivo da Operação {confirmModal.type === 'reativar' ? '(Obrigatório)' : '(Opcional)'}
                </label>
                <input
                  type="text"
                  value={modalMotivo}
                  onChange={(e) => setModalMotivo(e.target.value)}
                  placeholder={confirmModal.defaultMotivo || 'Descreva o motivo...'}
                  className="w-full bg-neutral-950 border border-neutral-750 text-white text-xs px-3 py-2.5 rounded-xl outline-none focus:border-orange-500 transition font-medium"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={() => {
                  setConfirmModal(null);
                  setModalMotivo('');
                }}
                className="flex-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white font-bold py-3 px-4 rounded-xl text-xs transition cursor-pointer disabled:opacity-50"
              >
                Não, Voltar
              </button>
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={handleConfirmAction}
                className={`flex-1 font-black py-3 px-4 rounded-xl text-xs transition cursor-pointer shadow-lg uppercase tracking-wider disabled:opacity-50 flex items-center justify-center gap-2 ${
                  confirmModal.type === 'cancel'
                    ? 'bg-red-600 hover:bg-red-500 text-white shadow-red-900/30'
                    : confirmModal.type === 'inativar'
                    ? 'bg-amber-500 hover:bg-amber-400 text-black shadow-amber-950/30'
                    : confirmModal.type === 'reativar'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/30'
                    : 'bg-orange-500 hover:bg-orange-400 text-black shadow-orange-950/30'
                }`}
              >
                {isSubmittingAction ? (
                  <>
                    <RotateCw className="w-4 h-4 animate-spin" />
                    <span>Processando...</span>
                  </>
                ) : (
                  confirmModal.type === 'inativar'
                    ? 'Confirmar Inativação'
                    : confirmModal.type === 'cancel'
                    ? 'Confirmar Cancelamento'
                    : confirmModal.type === 'reativar'
                    ? 'Confirmar Reativação'
                    : 'Confirmar Nova Via'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL 1: AUTENTICAÇÃO DE SEGURANÇA COM SENHA */}
      {userToAuthenticate && (
        <div
          id="modal-autenticacao-excluir-usuario-backdrop"
          className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleCancelAuth();
            }
          }}
        >
          <div
            id="modal-autenticacao-excluir-usuario-card"
            className="bg-[#141414] border border-amber-500/30 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl shadow-black/80 space-y-5 text-center relative overflow-hidden animate-scale-up"
          >
            {/* Brilho Superior Âmbar */}
            <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-32 bg-amber-500/10 rounded-full blur-2xl pointer-events-none" />

            <button
              id="btn-fechar-modal-autenticacao"
              type="button"
              onClick={handleCancelAuth}
              className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-850 transition cursor-pointer"
              title="Fechar"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-500 mx-auto flex items-center justify-center shadow-lg shadow-amber-500/10">
              <KeyRound className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>

            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                Autorização Requerida
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed max-w-xs mx-auto">
                Digite a senha de autenticação para liberar a exclusão de <strong className="text-white">{userToAuthenticate.nome}</strong>.
              </p>
            </div>

            {/* Informações do usuário */}
            <div className="bg-[#0f0f0f] border border-neutral-800/90 rounded-2xl p-3 text-left flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-white font-bold text-xs shrink-0">
                {userToAuthenticate.nome?.charAt(0) || 'U'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-white truncate">{userToAuthenticate.nome}</p>
                <p className="text-[10px] text-neutral-400 truncate">{userToAuthenticate.email || 'Sem e-mail'}</p>
              </div>
              <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
                {userToAuthenticate.tipo || 'aluno'}
              </span>
            </div>

            <form onSubmit={handleConfirmAuthPassword} className="space-y-4 text-left">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">
                  Senha de Autenticação
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-neutral-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="input-senha-autenticacao-exclusao"
                    type={showAuthPassword ? 'text' : 'password'}
                    value={authPasswordInput}
                    onChange={(e) => {
                      setAuthPasswordInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="Digite a senha..."
                    autoFocus
                    className="w-full pl-10 pr-10 py-3 bg-[#0a0a0a] border border-neutral-750 focus:border-amber-500 rounded-xl text-white text-sm tracking-wider placeholder:text-neutral-600 focus:outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthPassword(!showAuthPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-neutral-500 hover:text-neutral-300 transition cursor-pointer"
                    title={showAuthPassword ? 'Ocultar senha' : 'Exibir senha'}
                  >
                    {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-xl text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                  <span className="leading-snug font-medium">{authError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  id="btn-cancelar-autenticacao"
                  type="button"
                  onClick={handleCancelAuth}
                  className="py-3 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-750 text-neutral-300 hover:text-white rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  id="btn-confirmar-senha-autenticacao"
                  type="submit"
                  className="py-3 px-4 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 rounded-xl transition cursor-pointer shadow-lg shadow-amber-500/20 active:scale-95"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Avançar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: CONFIRMAÇÃO DE EXCLUSÃO DE USUÁRIO */}
      {userToDelete && (
        <div
          id="modal-excluir-usuario-carteirinha-backdrop"
          className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeletingUser) {
              setUserToDelete(null);
            }
          }}
        >
          <div
            id="modal-excluir-usuario-carteirinha-card"
            className="bg-[#141414] border border-red-500/30 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl shadow-black/80 space-y-5 text-center relative overflow-hidden animate-scale-up"
          >
            {/* Brilho Superior Suave */}
            <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-32 bg-red-500/10 rounded-full blur-2xl pointer-events-none" />

            <button
              id="btn-fechar-modal-excluir-usuario"
              type="button"
              disabled={isDeletingUser}
              onClick={() => setUserToDelete(null)}
              className="absolute top-4 right-4 p-2 text-neutral-400 hover:text-white rounded-xl hover:bg-neutral-850 transition disabled:opacity-50 cursor-pointer"
              title="Fechar"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-500 mx-auto flex items-center justify-center shadow-lg shadow-red-500/10">
              <Trash2 className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>

            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-wider">
                Excluir Cadastro Definitivamente?
              </h3>
              <p className="text-xs text-neutral-400 leading-relaxed max-w-xs mx-auto">
                Esta ação removerá permanentemente o usuário <strong className="text-white">{userToDelete.nome}</strong> e sua carteirinha virtual do sistema.
              </p>
            </div>

            {/* Informações do usuário selecionado */}
            <div className="bg-[#0f0f0f] border border-neutral-800/90 rounded-2xl p-3.5 text-left flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-white font-bold text-sm shrink-0">
                {userToDelete.nome?.charAt(0) || 'U'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-white truncate">{userToDelete.nome}</p>
                <p className="text-[10px] text-neutral-400 truncate">{userToDelete.email || 'Sem e-mail'}</p>
                <span className="inline-block mt-1 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-400 border border-orange-500/20">
                  {userToDelete.tipo || 'aluno'}
                </span>
              </div>
            </div>

            {deleteUserError && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-xl text-xs text-left flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                <span className="leading-snug">{deleteUserError}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                id="btn-cancelar-exclusao-usuario"
                type="button"
                disabled={isDeletingUser}
                onClick={() => setUserToDelete(null)}
                className="py-3 px-4 bg-neutral-900 hover:bg-neutral-800 border border-neutral-750 text-neutral-300 hover:text-white rounded-xl font-bold text-xs uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                id="btn-confirmar-exclusao-usuario"
                type="button"
                disabled={isDeletingUser}
                onClick={handleConfirmDeleteUser}
                className="py-3 px-4 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-red-600/25 active:scale-95 disabled:opacity-50"
              >
                {isDeletingUser ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Excluindo...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Excluir</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
