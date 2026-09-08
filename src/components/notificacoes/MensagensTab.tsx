import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  MessageSquare,
  Send,
  Users,
  User,
  Filter,
  Layers,
  Sparkles,
  PhoneCall,
  Bell,
  Clock,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Eye,
  RefreshCw,
  Tag,
  Sparkle,
  Shield,
  CheckCircle,
  HelpCircle,
  Pause,
  Play,
  Trash2,
  Archive,
  Info,
  CalendarClock,
  UserCheck,
  UserPlus,
  Infinity,
  Image as ImageIcon,
  Upload,
} from 'lucide-react';
import {
  Student,
  ClassUnit,
  User as UserType,
  Notification,
  CommunicationTemplate,
  FiltroSegmentacao,
  CanalComunicacao,
  CommunicationKind,
  PersistentDisplayRule,
  PersistentAudienceType,
  RetentionRiskStudent,
  RenewalRecord,
  RegistroRetencao,
} from '../../types';
import { getSaoPauloDateInfo } from '../../utils/scheduleUtils';
import {
  calculateRetentionRisks,
  calculateRenewals,
  filterStudentsBySegment,
  replaceTemplatePlaceholders,
  DEFAULT_COMMUNICATION_TEMPLATES,
} from '../../utils/retentionUtils';
import { formatProfessorDisplayName } from '../../utils/professorUtils';
import {
  isCommunicationActive,
  isCommunicationExpired,
  togglePersistentActive,
  recordNotificationReceipt,
} from '../../utils/notificationUtils';

interface MensagensTabProps {
  user: UserType;
  alunos?: Student[];
  turmas?: ClassUnit[];
  usuarios?: UserType[];
  templates?: CommunicationTemplate[];
  registrosRenovacao?: RenewalRecord[];
  registrosRetencao?: RegistroRetencao[];
  notificacoes?: Notification[];
  onEnviarNotificacao: (notif: Notification) => void;
  onAtualizarNotificacao?: (notif: Notification) => void;
  onRemoverNotificacao?: (id: string) => void;
  initialStudentId?: number;
  onNavigateTab?: (tabId: string) => void;
}

export const MensagensTab: React.FC<MensagensTabProps> = ({
  user,
  alunos = [],
  turmas = [],
  usuarios = [],
  templates = [],
  registrosRenovacao = [],
  registrosRetencao = [],
  notificacoes = [],
  onEnviarNotificacao,
  onAtualizarNotificacao,
  onRemoverNotificacao,
  initialStudentId,
  onNavigateTab,
}) => {
  const todayStr = getSaoPauloDateInfo().dateStr;

  // Toast State
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Combine custom and default templates
  const allTemplates = useMemo(() => {
    const customIds = new Set((templates || []).map((t) => t.id));
    const defaults = DEFAULT_COMMUNICATION_TEMPLATES.filter((t) => !customIds.has(t.id));
    return [...(templates || []), ...defaults];
  }, [templates]);

  // Dynamic retention risks and renewals
  const retentionRisks = useMemo(() => {
    return calculateRetentionRisks(alunos || []);
  }, [alunos]);

  const renewalsList = useMemo(() => {
    return calculateRenewals(alunos || [], usuarios || [], [], registrosRenovacao || []);
  }, [alunos, usuarios, registrosRenovacao]);

  // Communication Kind / Mode Selection
  const [tipoComunicacao, setTipoComunicacao] = useState<CommunicationKind>('imediata');

  // Segmentation & Form State
  const [commTargetType, setCommTargetType] = useState<FiltroSegmentacao['publicoAlvo']>('todos');
  const [selectedStudentId, setSelectedStudentId] = useState<number>(initialStudentId || alunos[0]?.id || 0);
  const [filterTurma, setFilterTurma] = useState<string>('Todas');
  const [filterFaixa, setFilterFaixa] = useState<string>('Todas');
  const [filterRiskLevel, setFilterRiskLevel] = useState<'todos' | 'alto' | 'medio' | 'baixo'>('todos');
  const [filterMinDaysWithoutTraining, setFilterMinDaysWithoutTraining] = useState<number>(0);
  const [filterRenewalDays, setFilterRenewalDays] = useState<number>(30);

  const [commChannel, setCommChannel] = useState<CanalComunicacao>('notificacao_app');
  const [commTitle, setCommTitle] = useState<string>('');
  const [commMessage, setCommMessage] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [commPriority, setCommPriority] = useState<'Normal' | 'Importante' | 'Urgente'>('Normal');
  const [commCategory, setCommCategory] = useState<string>('Aviso');

  // Scheduling State
  const [scheduleDate, setScheduleDate] = useState<string>('');
  const [scheduleTime, setScheduleTime] = useState<string>('10:00');

  // Persistent Communication Settings
  const [dataInicio, setDataInicio] = useState<string>(todayStr);
  const [dataFim, setDataFim] = useState<string>('');
  const [semExpiracao, setSemExpiracao] = useState<boolean>(true); // Default true: nunca expira automaticamente
  const [imagemUrl, setImagemUrl] = useState<string>('');
  const [regraExibicao, setRegraExibicao] = useState<PersistentDisplayRule>('uma_vez');

  // Active persistent receipts modal
  const [selectedPersistentReceipts, setSelectedPersistentReceipts] = useState<Notification | null>(null);

  // Delete confirmation modal state
  const [notifToDelete, setNotifToDelete] = useState<Notification | null>(null);
  const [isDeletingNotif, setIsDeletingNotif] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // User name resolution map for audit receipts & persistence (zero N+1 requests)
  const userLookupMap = useMemo(() => {
    const map = new Map<string, { nome: string; email?: string; perfil?: string }>();

    // 1. Map from usuarios
    (usuarios || []).forEach((u) => {
      const data = { nome: u.nome, email: u.email, perfil: u.tipo || u.perfilLabel };
      if (u.id !== undefined && u.id !== null) {
        map.set(String(u.id), data);
      }
      if (u.uid) {
        map.set(String(u.uid), data);
      }
      if (u.email) {
        map.set(String(u.email).toLowerCase(), data);
      }
      if (u.cpf) {
        const cpfDigits = u.cpf.replace(/\D/g, '');
        if (cpfDigits) map.set(cpfDigits, data);
        map.set(u.cpf, data);
      }
    });

    // 2. Supplement / fallback from alunos
    (alunos || []).forEach((a) => {
      const data = { nome: a.nome, email: a.email, perfil: 'Aluno' };
      if (a.id !== undefined && a.id !== null && !map.has(String(a.id))) {
        map.set(String(a.id), data);
      }
      if (a.userId && !map.has(String(a.userId))) {
        map.set(String(a.userId), data);
      }
      if (a.usuarioId && !map.has(String(a.usuarioId))) {
        map.set(String(a.usuarioId), data);
      }
      if (a.uid && !map.has(String(a.uid))) {
        map.set(String(a.uid), data);
      }
      if (a.email && !map.has(String(a.email).toLowerCase())) {
        map.set(String(a.email).toLowerCase(), data);
      }
      if (a.cpf) {
        const cpfDigits = a.cpf.replace(/\D/g, '');
        if (cpfDigits && !map.has(cpfDigits)) map.set(cpfDigits, data);
      }
    });

    // 3. Fallback for admin / self
    if (user) {
      const selfData = { nome: user.nome || 'Administrador', email: user.email, perfil: user.tipo || 'Admin' };
      map.set('admin', selfData);
      if (user.id !== undefined && user.id !== null) map.set(String(user.id), selfData);
      if (user.uid) map.set(String(user.uid), selfData);
      if (user.email) map.set(String(user.email).toLowerCase(), selfData);
    }

    return map;
  }, [usuarios, alunos, user]);

  const resolveUserInfo = (userKey: string | number) => {
    const keyStr = String(userKey).trim();
    if (!keyStr) return { nome: 'Usuário', email: undefined, perfil: undefined };

    const found = userLookupMap.get(keyStr) || userLookupMap.get(keyStr.toLowerCase());
    if (found && found.nome) {
      return found;
    }

    // Try matching if keyStr is a number as number id
    const numId = parseInt(keyStr, 10);
    if (!isNaN(numId)) {
      const u = (usuarios || []).find((usr) => usr.id === numId);
      if (u && u.nome) return { nome: u.nome, email: u.email, perfil: u.tipo || u.perfilLabel };
      const al = (alunos || []).find((st) => st.usuarioId === numId || (typeof st.id === 'number' && st.id === numId) || String(st.id) === keyStr);
      if (al && al.nome) return { nome: al.nome, email: al.email, perfil: 'Aluno' };
    }

    if (keyStr.toLowerCase() === 'admin' || keyStr.toLowerCase() === 'admin@admin.com') {
      return { nome: user?.nome || 'Administrador Geral ACBJJ', email: user?.email || 'admin@admin.com', perfil: 'Admin' };
    }

    // Fallback if not mapped
    return {
      nome: isNaN(numId) ? keyStr : `Usuário #${keyStr}`,
      email: undefined,
      perfil: undefined,
    };
  };

  // Keyboard escape listener for modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (notifToDelete && !isDeletingNotif) {
          setNotifToDelete(null);
          setDeleteError(null);
        }
        if (selectedPersistentReceipts) {
          setSelectedPersistentReceipts(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notifToDelete, isDeletingNotif, selectedPersistentReceipts]);

  // Handler for confirmed persistent communication deletion
  const handleConfirmDeleteNotif = async () => {
    if (!notifToDelete || !onRemoverNotificacao || isDeletingNotif) return;
    setIsDeletingNotif(true);
    setDeleteError(null);
    try {
      await Promise.resolve(onRemoverNotificacao(notifToDelete.id));
      showToast('Comunicação excluída com sucesso.');
      setNotifToDelete(null);
    } catch (err: any) {
      console.error('Erro ao excluir comunicação persistente:', err);
      setDeleteError('Não foi possível excluir a comunicação. Tente novamente.');
    } finally {
      setIsDeletingNotif(false);
    }
  };

  // Simulated Preview Student
  const [previewStudentId, setPreviewStudentId] = useState<number>(alunos[0]?.id || 0);

  // Sync mode changes to appropriate segmentation defaults
  const handleSelectTipoComunicacao = (tipo: CommunicationKind) => {
    setTipoComunicacao(tipo);
    if (tipo === 'boas_vindas') {
      setCommTargetType('novos_usuarios_primeiro_login');
      setCommCategory('Boas-vindas');
      setCommTitle('Seja bem-vindo(a) à Família ACBJJ!');
      setCommPriority('Importante');
      setRegraExibicao('uma_vez');
      setSemExpiracao(true);
      setDataFim('');
      if (!commMessage) {
        setCommMessage(
          'Seja muito bem-vindo(a) à ACBJJ, {{nome}}! Seu acesso na turma {{turma}} está liberado. Acesse sua Carteirinha Digital, confira os horários de treino e venha pronto para evoluir no Jiu-Jitsu com o(a) {{professor}}. OSS!'
        );
      }
    } else if (tipo === 'institucional_persistente') {
      setCommTargetType('institucional_persistente');
      setCommCategory('Institucional');
      setCommPriority('Importante');
      setRegraExibicao('nao_lida');
      setSemExpiracao(true);
      setDataFim('');
    } else if (tipo === 'agendada') {
      if (commTargetType === 'novos_usuarios_primeiro_login' || commTargetType === 'institucional_persistente') {
        setCommTargetType('todos');
      }
    } else {
      if (commTargetType === 'novos_usuarios_primeiro_login' || commTargetType === 'institucional_persistente') {
        setCommTargetType('todos');
      }
    }
  };

  // Sync target changes to type if needed
  const handleSelectTargetType = (target: FiltroSegmentacao['publicoAlvo']) => {
    setCommTargetType(target);
    if (target === 'novos_usuarios_primeiro_login') {
      setTipoComunicacao('boas_vindas');
      setCommCategory('Boas-vindas');
    } else if (target === 'institucional_persistente' || target === 'todos_inclusive_futuros') {
      setTipoComunicacao('institucional_persistente');
      setCommCategory('Institucional');
    }
  };

  // Handle Initial Student ID
  useEffect(() => {
    if (initialStudentId) {
      setSelectedStudentId(initialStudentId);
      setCommTargetType('individual');
      setTipoComunicacao('imediata');
    }
  }, [initialStudentId]);

  // Construct Segmentation Filter Object
  const currentSegmentationFilter: FiltroSegmentacao = useMemo(() => {
    return {
      publicoAlvo: commTargetType,
      turma: filterTurma !== 'Todas' ? filterTurma : undefined,
      faixa: filterFaixa !== 'Todas' ? filterFaixa : undefined,
      nivelRisco: filterRiskLevel !== 'todos' ? filterRiskLevel : undefined,
      diasSemTreinoMin: filterMinDaysWithoutTraining > 0 ? filterMinDaysWithoutTraining : undefined,
      faixaVencimentoDias: filterRenewalDays,
      apenasAtivos: commTargetType !== 'inativos',
    };
  }, [commTargetType, filterTurma, filterFaixa, filterRiskLevel, filterMinDaysWithoutTraining, filterRenewalDays]);

  // Evaluated Target Recipients
  const evaluatedRecipients = useMemo(() => {
    if (commTargetType === 'individual') {
      const single = alunos.find((a) => a.id === selectedStudentId);
      return single ? [single] : [];
    }
    if (
      commTargetType === 'novos_usuarios_primeiro_login' ||
      commTargetType === 'institucional_persistente' ||
      commTargetType === 'todos_inclusive_futuros'
    ) {
      // Dynamic audience: current base plus all future incoming users
      return alunos;
    }
    return filterStudentsBySegment(alunos, currentSegmentationFilter, retentionRisks, renewalsList);
  }, [alunos, commTargetType, selectedStudentId, currentSegmentationFilter, retentionRisks, renewalsList]);

  // Apply Template
  const handleApplyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    if (!tplId) return;
    const tpl = allTemplates.find((t) => t.id === tplId);
    if (tpl) {
      setCommTitle(tpl.assunto || tpl.titulo);
      setCommMessage(tpl.conteudo);
      if (tpl.canalSugerido) {
        setCommChannel(tpl.canalSugerido);
      }
      if (tpl.categoria === 'boas_vindas') {
        setTipoComunicacao('boas_vindas');
        setCommTargetType('novos_usuarios_primeiro_login');
        setCommCategory('Boas-vindas');
      }
    }
  };

  // Simulated preview target student
  const previewStudent = useMemo(() => {
    return (
      alunos.find((a) => a.id === previewStudentId) ||
      evaluatedRecipients[0] ||
      alunos[0] || {
        id: 1,
        nome: 'Gabriel Henrique Santos',
        turma: 'Manhã - 07:00 (Adulto)',
        faixa: 'Azul',
        diasSemTreino: 0,
        professor: 'Professor Yuri Cruz',
      }
    );
  }, [previewStudentId, evaluatedRecipients, alunos]);

  // Preview Message
  const previewMessage = useMemo(() => {
    if (!commMessage) return '';
    const risk = retentionRisks.find((r) => r.alunoId === previewStudent.id);
    const ren = renewalsList.find((r) => r.alunoId === previewStudent.id);

    return replaceTemplatePlaceholders(commMessage, {
      nome: previewStudent.nome,
      turma: previewStudent.turma,
      faixa: previewStudent.faixa,
      diasSemTreino: risk ? risk.diasSemTreino : (previewStudent as any).diasSemTreino || 0,
      vencimento: ren ? ren.dataVencimento : '30/12/2026',
      professor: formatProfessorDisplayName(
        (previewStudent as any).professor || (previewStudent as any).professorResponsavelNome,
        'Professor Yuri Cruz'
      ),
      academia: 'Arena ACBJJ',
      horario: '19:00',
    });
  }, [commMessage, previewStudent, retentionRisks, renewalsList]);

  // Filter Active Persistent Communications
  const persistentCommunicationsList = useMemo(() => {
    return notificacoes.filter((n) => {
      return (
        n.tipoComunicacao === 'boas_vindas' ||
        n.tipoComunicacao === 'institucional_persistente' ||
        n.tipoPersistencia === 'boas_vindas' ||
        n.tipoPersistencia === 'institucional_persistente' ||
        n.tipoPersistencia === 'todos_inclusive_futuros' ||
        n.audienceType === 'todos_inclusive_futuros' ||
        n.audienceType === 'novos_usuarios_primeiro_login' ||
        n.audienceType === 'institucional_persistente' ||
        n.semExpiracao === true ||
        n.categoria === 'Boas-vindas' ||
        n.categoria === 'Institucional'
      );
    });
  }, [notificacoes]);

  // Dispatch Handlers
  const handleSendMessages = () => {
    if (!commMessage.trim()) {
      showToast('Por favor, informe o conteúdo da mensagem a ser transmitida.');
      return;
    }

    const spInfo = getSaoPauloDateInfo();
    const dataStr = spInfo.dateStr;
    const horaStr = `${spInfo.hour < 10 ? '0' : ''}${spInfo.hour}:${spInfo.minute < 10 ? '0' : ''}${spInfo.minute}`;
    const agendadaStr =
      tipoComunicacao === 'agendada' && scheduleDate ? `${scheduleDate}T${scheduleTime || '08:00'}:00` : undefined;

    const isPersistentMode =
      tipoComunicacao === 'boas_vindas' ||
      tipoComunicacao === 'institucional_persistente' ||
      commTargetType === 'novos_usuarios_primeiro_login' ||
      commTargetType === 'institucional_persistente' ||
      commTargetType === 'todos_inclusive_futuros';

    let targetSummary = 'Todos os atletas ativos';
    if (commTargetType === 'novos_usuarios_primeiro_login' || tipoComunicacao === 'boas_vindas') {
      targetSummary = '👋 Novos Usuários (Primeiro Login)';
    } else if (commTargetType === 'institucional_persistente' || tipoComunicacao === 'institucional_persistente') {
      targetSummary = '📌 Comunicado Institucional Persistente';
    } else if (commTargetType === 'todos_inclusive_futuros') {
      targetSummary = '📢 Todos os Usuários (Inclusive Futuros)';
    } else if (commTargetType === 'individual') {
      targetSummary = evaluatedRecipients[0]?.nome || 'Atleta Individual';
    } else if (commTargetType === 'turma') {
      targetSummary = `Turma ${filterTurma}`;
    } else if (commTargetType === 'faixa') {
      targetSummary = `Faixa ${filterFaixa}`;
    } else if (commTargetType === 'em_risco') {
      targetSummary = `Alunos Ausentes / Retenção (${evaluatedRecipients.length})`;
    } else if (commTargetType === 'inativos') {
      targetSummary = `Inativos / Desistentes (${evaluatedRecipients.length})`;
    } else if (commTargetType === ('campeonato' as any)) {
      targetSummary = `Competidores / Campeonatos (${evaluatedRecipients.length})`;
    } else if (commTargetType === ('graduacao' as any)) {
      targetSummary = `Graduação & Exame (${evaluatedRecipients.length})`;
    }

    // Build unified Notification object
    const newNotif: Notification = {
      id: `notif-msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      titulo: commTitle.trim() || `Mensagem: ${commCategory}`,
      texto: commMessage.trim(),
      data: dataStr,
      hora: horaStr,
      para: targetSummary,
      de: user.nome || 'Administração',
      autorId: String(user.id || user.uid || ''),
      autorNome: user.nome || 'Administração',
      autorEmail: user.email || '',
      autorTipo: user.tipo || 'admin',
      categoria: commCategory,
      prioridade: commPriority,
      status: tipoComunicacao === 'agendada' ? 'Agendada' : 'Ativa',
      visualizacoes: 0,
      lidaPor: [],
      arquivada: false,
      agendadaPara: agendadaStr,
      tipo: commChannel === 'whatsapp' ? 'whatsapp' : 'enviada',

      // Persistent communication fields
      tipoComunicacao,
      tipoPersistencia: isPersistentMode
        ? tipoComunicacao === 'boas_vindas'
          ? 'boas_vindas'
          : 'institucional_persistente'
        : 'nenhuma',
      audienceType: commTargetType as PersistentAudienceType,
      dataInicio: dataInicio || dataStr,
      dataFim: isPersistentMode && semExpiracao ? undefined : (dataFim.trim() || undefined),
      semExpiracao: isPersistentMode ? semExpiracao : !dataFim.trim(),
      imagemUrl: imagemUrl.trim() || undefined,
      regraExibicao: isPersistentMode ? regraExibicao : 'uma_vez',
      ativo: true,
      canal: commChannel,
      publicoAlvo: targetSummary,
      novosUsuariosAlcancados: 0,
      recibos: [],
    };

    onEnviarNotificacao(newNotif);

    // WhatsApp Dispatch for Individual
    if ((commChannel === 'whatsapp' || commChannel === 'todos') && commTargetType === 'individual') {
      const recipient = evaluatedRecipients[0];
      const phone = ((recipient as any)?.telefone || (recipient as any)?.whatsapp || '').replace(/\D/g, '');
      if (phone) {
        const fullPhone = phone.startsWith('55') ? phone : `55${phone}`;
        const encoded = encodeURIComponent(previewMessage);
        window.open(`https://wa.me/${fullPhone}?text=${encoded}`, '_blank');
      } else {
        showToast('O atleta selecionado não possui telefone com WhatsApp cadastrado.');
      }
    }

    if (tipoComunicacao === 'boas_vindas') {
      showToast('Mensagem de Boas-Vindas ativada com sucesso! Novos usuários a receberão no primeiro acesso.');
    } else if (tipoComunicacao === 'institucional_persistente') {
      showToast('Comunicado Institucional persistente ativado com sucesso para usuários atuais e futuros!');
    } else if (tipoComunicacao === 'agendada') {
      showToast(`Mensagem agendada com sucesso para ${scheduleDate} às ${scheduleTime}!`);
    } else {
      showToast(`Mensagem transmitida com sucesso para ${evaluatedRecipients.length} atleta(s)!`);
    }

    // Reset Form
    setCommMessage('');
    setCommTitle('');
    setSelectedTemplateId('');
    if (tipoComunicacao === 'agendada') setTipoComunicacao('imediata');
  };

  // Toggle active/paused status on a persistent message
  const handleTogglePersistentActive = (notif: Notification) => {
    const updated = {
      ...notif,
      ativo: notif.ativo === false ? true : false,
      status: notif.ativo === false ? ('Ativa' as const) : ('Desativada' as const),
    };
    if (onAtualizarNotificacao) {
      onAtualizarNotificacao(updated);
      showToast(updated.ativo ? 'Comunicação reativada com sucesso!' : 'Comunicação pausada com sucesso.');
    }
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1e1e1e] border border-amber-500/50 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in text-xs font-semibold">
          <div className="p-1.5 bg-amber-500/20 text-amber-400 rounded-lg">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. TOP HEADER & MODE SELECTOR */}
      <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <MessageSquare className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white uppercase tracking-wider">
                Central de Disparo & Mensagens Persistentes
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Crie comunicados imediatos, boas-vindas para novos usuários e avisos institucionais dinâmicos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider bg-orange-500/10 text-orange-400 px-3 py-1.5 rounded-xl border border-orange-500/20">
              {commTargetType === 'novos_usuarios_primeiro_login'
                ? '👋 Público Dinâmico (Novos Usuários)'
                : commTargetType === 'institucional_persistente' || commTargetType === 'todos_inclusive_futuros'
                ? '📌 Público Dinâmico (Todos + Futuros)'
                : `${evaluatedRecipients.length} Destinatário(s) no Segmento`}
            </span>
          </div>
        </div>

        {/* COMMUNICATION KIND SELECTOR CARDS */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => handleSelectTipoComunicacao('imediata')}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-2 ${
              tipoComunicacao === 'imediata'
                ? 'bg-gradient-to-br from-orange-500/20 to-amber-500/20 border-orange-500 text-white shadow-lg'
                : 'bg-[#0c0c0c] border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-750'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="p-1.5 rounded-xl bg-orange-500/10 text-orange-400">
                <Send className="w-4 h-4" />
              </div>
              {tipoComunicacao === 'imediata' && <CheckCircle className="w-3.5 h-3.5 text-orange-400" />}
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-white">⚡ Disparo Imediato</div>
              <div className="text-[10px] text-neutral-400 mt-0.5">Envio instantâneo para base atual</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTipoComunicacao('agendada')}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-2 ${
              tipoComunicacao === 'agendada'
                ? 'bg-gradient-to-br from-purple-500/20 to-pink-500/20 border-purple-500 text-white shadow-lg'
                : 'bg-[#0c0c0c] border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-750'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="p-1.5 rounded-xl bg-purple-500/10 text-purple-400">
                <Clock className="w-4 h-4" />
              </div>
              {tipoComunicacao === 'agendada' && <CheckCircle className="w-3.5 h-3.5 text-purple-400" />}
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-white">⏰ Agendada</div>
              <div className="text-[10px] text-neutral-400 mt-0.5">Programar data e hora futura</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTipoComunicacao('boas_vindas')}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-2 ${
              tipoComunicacao === 'boas_vindas'
                ? 'bg-gradient-to-br from-emerald-500/20 to-teal-500/20 border-emerald-500 text-white shadow-lg'
                : 'bg-[#0c0c0c] border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-750'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="p-1.5 rounded-xl bg-emerald-500/10 text-emerald-400">
                <UserPlus className="w-4 h-4" />
              </div>
              {tipoComunicacao === 'boas_vindas' && <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />}
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-white">👋 Boas-Vindas</div>
              <div className="text-[10px] text-neutral-400 mt-0.5">Novos usuários no 1º login</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTipoComunicacao('institucional_persistente')}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-2 ${
              tipoComunicacao === 'institucional_persistente'
                ? 'bg-gradient-to-br from-blue-500/20 to-indigo-500/20 border-blue-500 text-white shadow-lg'
                : 'bg-[#0c0c0c] border-neutral-800 text-neutral-400 hover:text-white hover:border-neutral-750'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="p-1.5 rounded-xl bg-blue-500/10 text-blue-400">
                <CalendarClock className="w-4 h-4" />
              </div>
              {tipoComunicacao === 'institucional_persistente' && <CheckCircle className="w-3.5 h-3.5 text-blue-400" />}
            </div>
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-white">📌 Institucional</div>
              <div className="text-[10px] text-neutral-400 mt-0.5">Aviso ativo por vigência</div>
            </div>
          </button>
        </div>
      </div>

      {/* 2. MAIN WORKSPACE GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT COLUMN: SEGMENTATION & CONFIGURATION */}
        <div className="space-y-4">
          {/* SEGMENTATION SELECTOR */}
          <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-4">
            <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
              <Filter className="w-4 h-4 text-orange-500" /> 1. Segmentação do Público
            </h4>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                  Público Alvo
                </label>
                <select
                  value={commTargetType}
                  onChange={(e) => handleSelectTargetType(e.target.value as any)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none font-medium"
                >
                  <optgroup label="✨ Públicos Dinâmicos & Futuros (Recomendado)">
                    <option value="novos_usuarios_primeiro_login">👋 Novos Usuários / Primeiro Login</option>
                    <option value="institucional_persistente">📌 Comunicado Institucional Persistente</option>
                    <option value="todos_inclusive_futuros">📢 Todos os Usuários — Inclusive Futuros</option>
                  </optgroup>
                  <optgroup label="👥 Segmentos da Base Atual">
                    <option value="todos">📢 Todos os Atletas Ativos</option>
                    <option value="individual">👤 Atleta Específico (Individual)</option>
                    <option value="turma">🥋 Por Turma / Horário</option>
                    <option value="faixa">🥋 Por Faixa</option>
                    <option value="em_risco">⚠️ Atletas Ausentes (+7 dias sem treino)</option>
                    <option value="campeonato">🏆 Convocação para Campeonatos</option>
                    <option value="graduacao">🥋 Alunos Próximos de Graduação</option>
                    <option value="inativos">💤 Atletas Inativos / Desistentes</option>
                  </optgroup>
                </select>
              </div>

              {/* Notice for Dynamic / Future Delivery */}
              {(commTargetType === 'novos_usuarios_primeiro_login' ||
                commTargetType === 'institucional_persistente' ||
                commTargetType === 'todos_inclusive_futuros' ||
                tipoComunicacao === 'boas_vindas' ||
                tipoComunicacao === 'institucional_persistente') && (
                <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-white">
                    <Info className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>Resolução Dinâmica de Público:</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-neutral-300">
                    Esta mensagem não utiliza lista estática de IDs. Qualquer novo aluno cadastrado hoje ou no futuro
                    receberá a mensagem com seus dados personalizados (nome, turma, etc.) assim que entrar no sistema.
                  </p>
                </div>
              )}

              {/* Individual Student Picker */}
              {commTargetType === 'individual' && (
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                    Selecionar Atleta
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(Number(e.target.value))}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                  >
                    {alunos.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} • {a.faixa} ({a.turma})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Class Filter */}
              {commTargetType === 'turma' && (
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                    Turma
                  </label>
                  <select
                    value={filterTurma}
                    onChange={(e) => setFilterTurma(e.target.value)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                  >
                    <option value="Todas">Todas as Turmas</option>
                    {turmas.map((t) => (
                      <option key={t.id} value={t.nome}>
                        {t.nome} ({t.horario})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Belt Filter */}
              {commTargetType === 'faixa' && (
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                    Faixa
                  </label>
                  <select
                    value={filterFaixa}
                    onChange={(e) => setFilterFaixa(e.target.value)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                  >
                    <option value="Todas">Todas as Faixas</option>
                    {['Branca', 'Cinza', 'Amarela', 'Laranja', 'Verde', 'Azul', 'Roxa', 'Marrom', 'Preta'].map((f) => (
                      <option key={f} value={f}>
                        Faixa {f}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Risk Level Filter */}
              {commTargetType === 'em_risco' && (
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                    Nível de Ausência
                  </label>
                  <select
                    value={filterRiskLevel}
                    onChange={(e) => setFilterRiskLevel(e.target.value as any)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                  >
                    <option value="todos">Todos os Ausentes (Alto, Médio e Baixo)</option>
                    <option value="alto">🔴 Ausente há mais de 14 dias</option>
                    <option value="medio">🟡 Ausente de 7 a 13 dias</option>
                    <option value="baixo">🟢 Ausente de 4 a 6 dias</option>
                  </select>
                </div>
              )}
            </div>

            {/* AUDIENCE LIST PREVIEW */}
            <div className="pt-2 border-t border-neutral-900">
              <div className="flex items-center justify-between text-[11px] mb-2">
                <span className="font-bold text-neutral-400">Atletas na Base Atual:</span>
                <span className="font-extrabold text-orange-400">{evaluatedRecipients.length} encontrados</span>
              </div>

              <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1 text-xs">
                {evaluatedRecipients.slice(0, 6).map((st) => (
                  <div key={st.id} className="p-2 rounded-lg bg-[#0c0c0c] border border-neutral-850 flex items-center justify-between">
                    <span className="font-medium text-white truncate max-w-[150px]">{st.nome}</span>
                    <span className="text-[10px] text-neutral-400 bg-neutral-800 px-1.5 py-0.5 rounded">
                      {st.faixa} • {st.turma}
                    </span>
                  </div>
                ))}
                {evaluatedRecipients.length > 6 && (
                  <div className="text-[10px] text-neutral-500 text-center py-1">
                    + {evaluatedRecipients.length - 6} outros atletas na academia
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* PERSISTENT RULES & DISPATCH PARAMS */}
          <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-3">
            <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-500" /> 2. Configurações de Envio & Vigência
            </h4>

            {/* Channel selection */}
            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                Canal de Transmissão
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setCommChannel('notificacao_app')}
                  className={`p-2.5 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1 ${
                    commChannel === 'notificacao_app'
                      ? 'bg-orange-500/20 border-orange-500 text-orange-400 font-bold'
                      : 'bg-[#0c0c0c] border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  <Bell className="w-4 h-4" />
                  <span className="text-[9px] uppercase font-black">App / Feed</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommChannel('whatsapp')}
                  className={`p-2.5 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1 ${
                    commChannel === 'whatsapp'
                      ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400 font-bold'
                      : 'bg-[#0c0c0c] border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  <PhoneCall className="w-4 h-4" />
                  <span className="text-[9px] uppercase font-black">WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCommChannel('todos')}
                  className={`p-2.5 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1 ${
                    commChannel === 'todos'
                      ? 'bg-amber-500/20 border-amber-500 text-amber-400 font-bold'
                      : 'bg-[#0c0c0c] border-neutral-800 text-neutral-400 hover:text-white'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  <span className="text-[9px] uppercase font-black">Ambos</span>
                </button>
              </div>
            </div>

            {/* Persistent Display Rules, Validity & Banner Options */}
            {(tipoComunicacao === 'boas_vindas' ||
              tipoComunicacao === 'institucional_persistente' ||
              commTargetType === 'novos_usuarios_primeiro_login' ||
              commTargetType === 'institucional_persistente' ||
              commTargetType === 'todos_inclusive_futuros') && (
              <div className="pt-2 border-t border-neutral-900 space-y-3">
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                    Regra de Exibição ao Usuário
                  </label>
                  <select
                    value={regraExibicao}
                    onChange={(e) => setRegraExibicao(e.target.value as PersistentDisplayRule)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-2.5 focus:border-orange-500 outline-none"
                  >
                    <option value="uma_vez">Uma vez por usuário (não reaparece após leitura)</option>
                    <option value="nao_lida">Enquanto não marcar como lida (mantém destaque)</option>
                    <option value="sempre_ativa">Sempre enquanto estiver ativa (fixada no feed)</option>
                  </select>
                </div>

                {/* Vigência / Prazo de Expiração */}
                <div className="p-3 bg-neutral-950/80 rounded-2xl border border-neutral-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Infinity className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-xs font-bold text-white">Vigência Permanente (Sem Expiração)</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={semExpiracao}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSemExpiracao(checked);
                          if (checked) setDataFim('');
                        }}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500" />
                    </label>
                  </div>

                  {semExpiracao ? (
                    <div className="flex items-start gap-2 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-xl leading-relaxed">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Vigência Indeterminada Ativa:</strong> Esta mensagem permanecerá no ar e nunca sairá sozinha. Você pode pausá-la ou excluí-la manualmente a qualquer momento.
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                          Data Início
                        </label>
                        <input
                          type="date"
                          value={dataInicio}
                          onChange={(e) => setDataInicio(e.target.value)}
                          className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-2.5 focus:border-orange-500 outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                          Data Término (Expiração)
                        </label>
                        <input
                          type="date"
                          value={dataFim}
                          onChange={(e) => setDataFim(e.target.value)}
                          className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-2.5 focus:border-orange-500 outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Imagem ou Banner Opcional */}
                <div className="p-3 bg-neutral-950/80 rounded-2xl border border-neutral-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-white flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-orange-400" />
                      <span>Imagem / Banner da Mensagem (Opcional)</span>
                    </label>
                    {imagemUrl && (
                      <button
                        type="button"
                        onClick={() => setImagemUrl('')}
                        className="text-[10px] font-bold text-red-400 hover:text-red-300 flex items-center gap-1 transition cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remover</span>
                      </button>
                    )}
                  </div>

                  {imagemUrl ? (
                    <div className="relative rounded-xl overflow-hidden border border-neutral-700 max-h-36 bg-black/60 flex items-center justify-center">
                      <img
                        src={imagemUrl}
                        alt="Banner Preview"
                        className="w-full h-full object-cover max-h-36"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="w-full py-2.5 px-3 bg-neutral-900 hover:bg-neutral-850 border border-dashed border-neutral-750 hover:border-orange-500/50 rounded-xl cursor-pointer text-center transition flex items-center justify-center gap-2 text-xs text-neutral-300">
                        <Upload className="w-3.5 h-3.5 text-orange-400" />
                        <span>Carregar Foto ou Banner do Dispositivo</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              if (file.size > 5 * 1024 * 1024) {
                                alert('A imagem deve ter no máximo 5MB.');
                                return;
                              }
                              const reader = new FileReader();
                              reader.onload = (ev) => {
                                const result = ev.target?.result;
                                if (typeof result === 'string') {
                                  setImagemUrl(result);
                                }
                              };
                              reader.readAsDataURL(file);
                            }
                          }}
                        />
                      </label>
                      <input
                        type="url"
                        placeholder="Ou cole a URL direta da imagem (https://...)"
                        value={imagemUrl}
                        onChange={(e) => setImagemUrl(e.target.value)}
                        className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-2.5 focus:border-orange-500 outline-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Scheduled dates */}
            {tipoComunicacao === 'agendada' && (
              <div className="pt-2 border-t border-neutral-900 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-neutral-400 block mb-1">Data do Disparo</label>
                    <input
                      type="date"
                      value={scheduleDate}
                      onChange={(e) => setScheduleDate(e.target.value)}
                      className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-2.5 focus:border-purple-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-neutral-400 block mb-1">Horário</label>
                    <input
                      type="time"
                      value={scheduleTime}
                      onChange={(e) => setScheduleTime(e.target.value)}
                      className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-2.5 focus:border-purple-500 outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Category & Priority */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                  Categoria
                </label>
                <select
                  value={commCategory}
                  onChange={(e) => setCommCategory(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-2.5 focus:border-orange-500 outline-none"
                >
                  <option value="Boas-vindas">👋 Boas-vindas</option>
                  <option value="Institucional">🏛️ Institucional</option>
                  <option value="Aviso">📢 Aviso</option>
                  <option value="Aula">🥋 Aulas / Treinos</option>
                  <option value="Evento">🎉 Eventos</option>
                  <option value="Campeonato">🏆 Campeonatos</option>
                  <option value="Graduação">🥋 Graduação & Exame</option>
                  <option value="Retenção">⚠️ Retenção & Presença</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                  Prioridade
                </label>
                <select
                  value={commPriority}
                  onChange={(e) => setCommPriority(e.target.value as any)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-2.5 focus:border-orange-500 outline-none"
                >
                  <option value="Normal">🟢 Normal</option>
                  <option value="Importante">🟡 Importante</option>
                  <option value="Urgente">🔴 Urgente</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT 2 COLUMNS: MESSAGE EDITOR & LIVE PREVIEW */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-900">
              <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-amber-500" /> 3. Redação & Variáveis Dinâmicas
              </h4>

              {/* Template quick loader */}
              <div className="flex items-center gap-2">
                <select
                  value={selectedTemplateId}
                  onChange={(e) => handleApplyTemplate(e.target.value)}
                  className="bg-neutral-900 text-orange-400 text-xs border border-neutral-800 rounded-xl py-1.5 px-3 focus:border-orange-500 outline-none font-bold"
                >
                  <option value="">⚡ Carregar Modelo de Mensagem...</option>
                  {allTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.titulo} ({t.categoria})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Title field */}
            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                Título / Assunto da Mensagem
              </label>
              <input
                type="text"
                placeholder="Ex: Boas-vindas à Arena ACBJJ / Comunicado Oficial"
                value={commTitle}
                onChange={(e) => setCommTitle(e.target.value)}
                className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-amber-500 outline-none font-semibold"
              />
            </div>

            {/* Message Body */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                  Conteúdo da Mensagem *
                </label>
                <span className="text-[10px] text-neutral-500">
                  Substituição dinâmica ao vivo por atleta
                </span>
              </div>
              <textarea
                rows={5}
                placeholder="Digite a mensagem. Ex: Olá {{nome}}, seja muito bem-vindo à turma {{turma}} da ACBJJ sob orientação do professor {{professor}}..."
                value={commMessage}
                onChange={(e) => setCommMessage(e.target.value)}
                className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-amber-500 outline-none font-sans leading-relaxed"
              />
            </div>

            {/* Dynamic Placeholders Chips */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-bold text-neutral-500 uppercase mr-1">Inserir Tag:</span>
              {[
                { label: '{{nome}}', desc: 'Nome completo do aluno' },
                { label: '{{turma}}', desc: 'Nome da turma inscrita' },
                { label: '{{faixa}}', desc: 'Graduação / Faixa atual' },
                { label: '{{professor}}', desc: 'Professor responsável' },
                { label: '{{academia}}', desc: 'Nome da academia' },
                { label: '{{diasSemTreino}}', desc: 'Dias ausente' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setCommMessage((prev) => `${prev} ${chip.label}`)}
                  className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-amber-400 hover:text-amber-300 text-[10px] font-mono rounded-lg transition cursor-pointer font-bold"
                  title={chip.desc}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* SIMULATED LIVE PREVIEW BOX WITH STUDENT SWITCHER */}
            <div className="bg-[#0c0c0c] p-4 rounded-2xl border border-neutral-850 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-orange-400" /> Prévia ao Vivo Renderizada:
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-neutral-400">Simular como:</span>
                  <select
                    value={previewStudentId}
                    onChange={(e) => setPreviewStudentId(Number(e.target.value))}
                    className="bg-neutral-900 text-white text-[10px] border border-neutral-800 rounded-lg py-1 px-2 focus:border-orange-500 outline-none"
                  >
                    {alunos.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome} ({a.faixa})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="text-xs text-neutral-200 bg-neutral-950/80 p-3.5 rounded-xl border border-neutral-900 leading-relaxed whitespace-pre-line space-y-2">
                {imagemUrl && (
                  <div className="w-full max-h-40 rounded-lg overflow-hidden border border-neutral-800 bg-black/40">
                    <img
                      src={imagemUrl}
                      alt="Banner Preview"
                      className="w-full h-full object-cover max-h-40"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}
                {previewMessage ? (
                  <div>
                    {commTitle && <div className="font-bold text-amber-400 mb-1">{replaceTemplatePlaceholders(commTitle, { nome: previewStudent.nome })}</div>}
                    <div>{previewMessage}</div>
                  </div>
                ) : (
                  <span className="text-neutral-600 italic">Digite o conteúdo acima para ver a prévia preenchida...</span>
                )}
              </div>
            </div>

            {/* SEND BUTTON */}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={handleSendMessages}
                className="w-full sm:w-auto py-3 px-8 bg-gradient-to-r from-amber-600 via-orange-600 to-red-600 hover:from-amber-500 hover:to-red-500 text-white font-black text-xs uppercase tracking-widest rounded-xl shadow-xl transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>
                  {tipoComunicacao === 'boas_vindas'
                    ? 'Ativar Mensagem de Boas-Vindas'
                    : tipoComunicacao === 'institucional_persistente'
                    ? 'Publicar Comunicado Persistente'
                    : tipoComunicacao === 'agendada'
                    ? 'Agendar Mensagem'
                    : `Disparar para ${evaluatedRecipients.length} Atleta(s)`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. ACTIVE PERSISTENT & WELCOME COMMUNICATIONS MANAGEMENT SUB-SECTION */}
      <div className="bg-[#141414] p-5 rounded-3xl border border-neutral-800 space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-neutral-900">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-5 h-5 text-blue-400" />
            <div>
              <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">
                Comunicações Persistentes & Boas-Vindas Ativas
              </h4>
              <p className="text-xs text-neutral-400">
                Gerencie avisos institucionais e mensagens automáticas de boas-vindas sem lista estática de destinatários.
              </p>
            </div>
          </div>
          <span className="text-[10px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-400 px-2.5 py-1 rounded-lg border border-blue-500/20">
            {persistentCommunicationsList.length} Registradas
          </span>
        </div>

        {persistentCommunicationsList.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {persistentCommunicationsList.map((notif) => {
              const isExpired = isCommunicationExpired(notif, todayStr);
              const isActive = isCommunicationActive(notif, todayStr);
              const isWelcome =
                notif.tipoComunicacao === 'boas_vindas' ||
                notif.tipoPersistencia === 'boas_vindas' ||
                notif.categoria === 'Boas-vindas';
              const readCount = (notif.lidaPor || []).length;
              const receiptCount = (notif.recibos || []).length;

              return (
                <div
                  key={notif.id}
                  className="bg-[#0c0c0c] p-4 rounded-2xl border border-neutral-800 hover:border-neutral-750 transition space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full border ${
                            isWelcome
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                              : 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                          }`}
                        >
                          {isWelcome ? '👋 Boas-Vindas' : '📌 Institucional'}
                        </span>

                        <span
                          className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                            isActive
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              : isExpired
                              ? 'bg-neutral-800 text-neutral-400 border-neutral-700'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {isActive ? '● Ativa' : isExpired ? 'Expirada' : 'Pausada'}
                        </span>
                      </div>

                      <span className="text-[10px] text-neutral-500 font-mono">
                        {notif.dataInicio ? `Início: ${notif.dataInicio}` : notif.data}
                      </span>
                    </div>

                    {notif.imagemUrl && (
                      <div className="w-full h-28 rounded-xl overflow-hidden border border-neutral-800 bg-black/40">
                        <img
                          src={notif.imagemUrl}
                          alt={notif.titulo || 'Banner'}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    )}

                    <h5 className="text-xs font-bold text-white leading-tight">
                      {notif.titulo || 'Comunicado Persistente'}
                    </h5>
                    <p className="text-[11px] text-neutral-300 line-clamp-3 leading-relaxed">
                      {notif.texto}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-neutral-900 space-y-2.5">
                    <div className="flex items-center justify-between text-[10px] text-neutral-400">
                      <span>
                        Regra: <strong className="text-neutral-200">{notif.regraExibicao || 'Uma vez por usuário'}</strong>
                      </span>
                      <span>
                        Alcançados: <strong className="text-orange-400">{Math.max(readCount, receiptCount)} usuários</strong>
                      </span>
                    </div>

                    {notif.semExpiracao || !notif.dataFim ? (
                      <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-semibold bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
                        <Infinity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Vigência: <strong>Permanente (Sem Expiração)</strong></span>
                      </div>
                    ) : (
                      <div className="text-[10px] text-neutral-400 bg-neutral-900 px-2.5 py-1 rounded-lg border border-neutral-800 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                        <span>Vigência até: <strong className="text-white font-mono">{notif.dataFim}</strong></span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:flex sm:flex-row items-center justify-end gap-2 pt-1 w-full sm:w-auto">
                      {/* View receipts audit modal */}
                      <button
                        type="button"
                        onClick={() => setSelectedPersistentReceipts(notif)}
                        className="w-full sm:w-auto justify-center py-1.5 px-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-xl text-[10px] font-bold transition flex items-center gap-1 cursor-pointer border border-neutral-800 text-center"
                        title="Ver histórico de usuários alcançados"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span className="truncate">Recibos ({Math.max(readCount, receiptCount)})</span>
                      </button>

                      {/* Pause / Resume */}
                      <button
                        type="button"
                        onClick={() => handleTogglePersistentActive(notif)}
                        className={`w-full sm:w-auto justify-center py-1.5 px-2.5 rounded-xl text-[10px] font-bold transition flex items-center gap-1 cursor-pointer border text-center ${
                          notif.ativo !== false
                            ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {notif.ativo !== false ? (
                          <>
                            <Pause className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Pausar</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">Ativar</span>
                          </>
                        )}
                      </button>

                      {/* Delete */}
                      {onRemoverNotificacao && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setNotifToDelete(notif);
                          }}
                          className="col-span-2 sm:col-span-1 w-full sm:w-auto justify-center p-1.5 text-neutral-500 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition cursor-pointer flex items-center gap-1 text-center"
                          title="Excluir comunicação"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="sm:hidden text-[10px] font-bold">Excluir</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-8 text-neutral-500 text-xs border border-dashed border-neutral-850 rounded-2xl">
            Nenhuma mensagem persistente ou de boas-vindas cadastrada. Use o formulário acima para ativar uma!
          </div>
        )}
      </div>

      {/* 4. AUDIT RECEIPTS MODAL */}
      {selectedPersistentReceipts && createPortal(
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-recibos-title"
        >
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl animate-fade-in text-left">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-blue-400" />
                <h4 id="modal-recibos-title" className="text-sm font-extrabold text-white uppercase tracking-wider">
                  Recibos de Entrega & Leitura
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPersistentReceipts(null)}
                className="text-neutral-500 hover:text-white text-xs font-bold px-2 py-1 bg-neutral-900 rounded-lg cursor-pointer transition"
              >
                ✕ Fechar
              </button>
            </div>

            <div className="space-y-2">
              <h5 className="text-xs font-bold text-white">{selectedPersistentReceipts.titulo}</h5>
              <p className="text-[11px] text-neutral-400">{selectedPersistentReceipts.texto}</p>
            </div>

            <div className="space-y-2 pt-2 border-t border-neutral-900">
              <div className="text-[11px] font-bold text-neutral-300">
                Usuários que já visualizaram / confirmaram leitura:
              </div>

              <div className="max-h-64 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {selectedPersistentReceipts.recibos && selectedPersistentReceipts.recibos.length > 0 ? (
                  selectedPersistentReceipts.recibos.map((r, idx) => {
                    const resolved = resolveUserInfo(r.userId);
                    const displayName = r.userNome || resolved.nome;
                    const displayEmail = r.userEmail || resolved.email;
                    const initialLetter = displayName ? displayName.charAt(0).toUpperCase() : 'U';

                    return (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-[#0c0c0c] border border-neutral-850 flex items-center justify-between text-xs gap-3 hover:border-neutral-750 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center text-[10px] font-extrabold text-neutral-200 shrink-0 uppercase">
                            {initialLetter}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{displayName}</div>
                            {displayEmail && (
                              <div className="text-[10px] text-neutral-500 truncate">{displayEmail}</div>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                            {r.status === 'dispensado' ? 'Dispensado' : r.status === 'lido' ? 'Lido' : 'Visualizado'}
                          </span>
                          {r.readAt && (
                            <div className="text-[9px] text-neutral-500 mt-0.5 font-mono">
                              {new Date(r.readAt).toLocaleString('pt-BR')}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (selectedPersistentReceipts.lidaPor || []).length > 0 ? (
                  selectedPersistentReceipts.lidaPor?.map((uKey, idx) => {
                    const resolved = resolveUserInfo(uKey);
                    const initialLetter = resolved.nome ? resolved.nome.charAt(0).toUpperCase() : 'U';

                    return (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-[#0c0c0c] border border-neutral-850 flex items-center justify-between text-xs gap-3 hover:border-neutral-750 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-full bg-neutral-800 border border-neutral-700 flex items-center justify-center text-[10px] font-extrabold text-neutral-200 shrink-0 uppercase">
                            {initialLetter}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{resolved.nome}</div>
                            {resolved.email && (
                              <div className="text-[10px] text-neutral-500 truncate">{resolved.email}</div>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-bold px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                            Lido
                          </span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-center py-6 text-xs text-neutral-500">
                    Nenhum usuário visualizou ou marcou como lida ainda.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 5. CUSTOM MODAL: EXCLUSÃO DE COMUNICAÇÃO PERSISTENTE */}
      {notifToDelete && createPortal(
        <div
          className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-delete-comm-title"
        >
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl p-6 max-w-md w-full shadow-2xl relative animate-scale-in text-left space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500 shrink-0">
                <Trash2 className="w-5 h-5 text-red-500" />
              </div>
              <div className="space-y-1">
                <h3 id="modal-delete-comm-title" className="text-base font-extrabold text-white">
                  Excluir comunicação?
                </h3>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  Tem certeza de que deseja excluir esta comunicação persistente?
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-[#0a0a0a] border border-neutral-850 rounded-2xl space-y-1">
              <div className="text-xs font-bold text-white line-clamp-1">
                {notifToDelete.titulo || 'Comunicado Persistente'}
              </div>
              <div className="text-[11px] text-neutral-400 line-clamp-2 leading-relaxed">
                {notifToDelete.texto}
              </div>
            </div>

            <p className="text-[11px] text-neutral-500 leading-relaxed">
              Esta ação removerá a comunicação da lista de comunicações ativas.
            </p>

            {deleteError && (
              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-900">
              <button
                type="button"
                disabled={isDeletingNotif}
                onClick={() => {
                  setNotifToDelete(null);
                  setDeleteError(null);
                }}
                className="bg-[#1a1a1a] hover:bg-neutral-800 text-neutral-300 font-semibold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer border border-neutral-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingNotif}
                onClick={handleConfirmDeleteNotif}
                className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs py-2.5 px-5 rounded-xl shadow-lg shadow-red-600/20 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isDeletingNotif ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Excluindo...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir comunicação</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
