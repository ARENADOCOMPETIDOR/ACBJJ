import React, { useState, useMemo } from 'react';
import {
  Bell,
  Send,
  Search,
  Filter,
  Trash2,
  Archive,
  Edit2,
  Eye,
  CheckCircle2,
  AlertOctagon,
  Zap,
  Calendar,
  Clock,
  User,
  Users,
  Shield,
  Tag,
  ChevronDown,
  Layers,
  Sparkles,
  RefreshCw,
  X,
  RotateCcw,
  Infinity,
  Image as ImageIcon,
  Upload,
} from 'lucide-react';
import { Notification, Student, ClassUnit, User as UserType } from '../../types';
import { getSaoPauloDateInfo } from '../../utils/scheduleUtils';
import {
  isStrictAdmin,
  isNotificationOwnedByUser,
  canDeleteNotification,
  canEditNotification,
  getNotificationAuthorDisplay,
} from '../../utils/authorizationUtils';

interface NotificacoesTabProps {
  user: UserType;
  notificacoes?: Notification[];
  alunos?: Student[];
  turmas?: ClassUnit[];
  onEnviarNotificacao: (newNotif: Notification) => void;
  onRemoverNotificacao: (notifId: string) => void;
  onRemoverVariasNotificacoes: (notifIds: string[]) => void;
  onAtualizarNotificacao: (updatedNotif: Notification) => void;
}

export const NotificacoesTab: React.FC<NotificacoesTabProps> = ({
  user,
  notificacoes = [],
  alunos = [],
  turmas = [],
  onEnviarNotificacao,
  onRemoverNotificacao,
  onRemoverVariasNotificacoes,
  onAtualizarNotificacao,
}) => {
  const isMasterAdmin = isStrictAdmin(user);
  const adminKey = String(user?.id || user?.email || 'admin');

  // Form State for Quick Notification
  const [titulo, setTitulo] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [categoria, setCategoria] = useState<string>('Aviso');
  const [prioridade, setPrioridade] = useState<'Normal' | 'Importante' | 'Urgente'>('Normal');
  const [targetType, setTargetType] = useState<'todos' | 'individual' | 'turma' | 'faixa' | 'administradores' | 'professores'>('todos');
  const [selectedStudentId, setSelectedStudentId] = useState<number>(alunos[0]?.id || 0);
  const [selectedTurma, setSelectedTurma] = useState<string>(turmas[0]?.nome || '');
  const [selectedFaixa, setSelectedFaixa] = useState<string>('Branca');
  const [isAgendada, setIsAgendada] = useState(false);
  const [dataAgendamento, setDataAgendamento] = useState('');
  const [horaAgendamento, setHoraAgendamento] = useState('08:00');
  const [showNewForm, setShowNewForm] = useState(false);

  // Filters State
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('Todas');
  const [filterPriority, setFilterPriority] = useState<string>('Todas');
  const [filterPeriod, setFilterPeriod] = useState<'todos' | 'hoje' | 'semana' | 'mes'>('todos');
  const [authorScope, setAuthorScope] = useState<'todas' | 'minhas' | 'sistema' | 'professores'>('todas');

  // Batch Selection
  const [selectedNotifIds, setSelectedNotifIds] = useState<string[]>([]);

  // Modals
  const [selectedNotifDetail, setSelectedNotifDetail] = useState<Notification | null>(null);
  const [editingNotif, setEditingNotif] = useState<Notification | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    isDestructive?: boolean;
    onConfirm: () => void;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filtered Notifications List (Active / Non-Archived)
  const filteredList = useMemo(() => {
    return notificacoes.filter((n) => {
      if (n.arquivada) return false;

      // Author Scope Filter
      if (authorScope === 'minhas') {
        if (!isNotificationOwnedByUser(n, user)) return false;
      } else if (authorScope === 'sistema') {
        const author = (n.autorNome || n.de || '').toLowerCase();
        const isSys =
          author.includes('admin') ||
          author.includes('sistema') ||
          author.includes('yuri cruz') ||
          author.includes('uri cruz');
        if (!isSys) return false;
      } else if (authorScope === 'professores') {
        const author = (n.autorNome || n.de || '').toLowerCase();
        const isSys =
          author.includes('admin') ||
          author.includes('sistema') ||
          author.includes('yuri cruz') ||
          author.includes('uri cruz');
        if (isSys) return false;
      }

      // Category filter
      if (filterCategory !== 'Todas' && (n.categoria || 'Aviso') !== filterCategory) {
        return false;
      }

      // Priority filter
      if (filterPriority !== 'Todas' && (n.prioridade || 'Normal') !== filterPriority) {
        return false;
      }

      // Period filter
      if (filterPeriod !== 'todos') {
        const itemDateStr = n.data;
        if (itemDateStr) {
          const itemDate = new Date(itemDateStr);
          const now = new Date();
          if (filterPeriod === 'hoje') {
            if (itemDateStr !== getSaoPauloDateInfo().dateStr) return false;
          } else if (filterPeriod === 'semana') {
            const diffDays = (now.getTime() - itemDate.getTime()) / (1000 * 3600 * 24);
            if (diffDays > 7) return false;
          } else if (filterPeriod === 'mes') {
            const diffDays = (now.getTime() - itemDate.getTime()) / (1000 * 3600 * 24);
            if (diffDays > 30) return false;
          }
        }
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const textMatch = (n.texto || '').toLowerCase().includes(q);
        const titleMatch = (n.titulo || '').toLowerCase().includes(q);
        const deMatch = (n.de || '').toLowerCase().includes(q);
        const authorMatch = (n.autorNome || '').toLowerCase().includes(q);
        const paraMatch = (n.para || '').toLowerCase().includes(q);
        if (!textMatch && !titleMatch && !deMatch && !authorMatch && !paraMatch) return false;
      }

      return true;
    });
  }, [notificacoes, authorScope, user, filterCategory, filterPriority, filterPeriod, searchQuery]);

  // Selectable IDs for batch actions
  const selectableIds = useMemo(() => {
    return filteredList.filter((n) => canDeleteNotification(n, user)).map((n) => n.id);
  }, [filteredList, user]);

  // Handle Quick Notification Submit
  const handleSendSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mensagem.trim()) {
      setToastMessage('Por favor, digite o conteúdo da notificação.');
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    let targetName = 'Todos os alunos';
    if (targetType === 'individual') {
      const student = alunos.find((a) => a.id === selectedStudentId);
      if (!student) {
        setToastMessage('Selecione um atleta válido.');
        setTimeout(() => setToastMessage(null), 3000);
        return;
      }
      targetName = student.nome;
    } else if (targetType === 'turma') {
      targetName = `Turma: ${selectedTurma || 'Geral'}`;
    } else if (targetType === 'faixa') {
      targetName = `Atletas: ${selectedFaixa}`;
    } else if (targetType === 'administradores') {
      targetName = 'Administradores';
    } else if (targetType === 'professores') {
      targetName = 'Professores e Instrutores';
    }

    const spInfo = getSaoPauloDateInfo();
    const dataStr = spInfo.dateStr;
    const horaStr = `${spInfo.hour < 10 ? '0' : ''}${spInfo.hour}:${spInfo.minute < 10 ? '0' : ''}${spInfo.minute}`;

    let agendadaParaStr: string | undefined = undefined;
    if (isAgendada && dataAgendamento) {
      agendadaParaStr = `${dataAgendamento}T${horaAgendamento || '08:00'}:00`;
    }

    const userUid = String(user.uid || user.id || '').trim();
    const userName = String(user.nome || (isMasterAdmin ? 'Administrador' : 'Professor')).trim();
    const userEmail = String(user.email || '').trim().toLowerCase();
    const userTipo = String(user.tipo || (isMasterAdmin ? 'admin' : 'professor')).trim();

    const newNotif: Notification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      titulo: titulo.trim() || `Notificação de ${categoria}`,
      texto: mensagem.trim(),
      data: dataStr,
      hora: horaStr,
      para: targetName,
      de: userName,
      createdById: userUid,
      autorId: userUid,
      autorNome: userName,
      autorEmail: userEmail,
      autorTipo: userTipo,
      categoria,
      prioridade,
      status: agendadaParaStr ? 'Agendada' : 'Enviada',
      visualizacoes: 0,
      lidaPor: [],
      arquivada: false,
      agendadaPara: agendadaParaStr,
      turma: targetType === 'turma' ? selectedTurma : '',
      faixaTarget: targetType === 'faixa' ? selectedFaixa : '',
      tipo: 'enviada',
    };

    onEnviarNotificacao(newNotif);

    setToastMessage(
      agendadaParaStr
        ? `Notificação agendada com sucesso para ${dataAgendamento} às ${horaAgendamento}!`
        : 'Notificação transmitida e enviada com sucesso!'
    );
    setTimeout(() => setToastMessage(null), 4000);

    // Reset Form
    setTitulo('');
    setMensagem('');
    setIsAgendada(false);
    setDataAgendamento('');
    setHoraAgendamento('08:00');
    setShowNewForm(false);
  };

  // Toggle selection
  const handleToggleSelectAll = () => {
    if (selectedNotifIds.length === selectableIds.length && selectableIds.length > 0) {
      setSelectedNotifIds([]);
    } else {
      setSelectedNotifIds(selectableIds);
    }
  };

  const handleToggleSelectNotif = (id: string, canSelect: boolean) => {
    if (!canSelect) {
      setToastMessage('Você só pode selecionar notificações criadas por você.');
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }
    if (selectedNotifIds.includes(id)) {
      setSelectedNotifIds(selectedNotifIds.filter((i) => i !== id));
    } else {
      setSelectedNotifIds([...selectedNotifIds, id]);
    }
  };

  const handleBatchDelete = () => {
    if (selectedNotifIds.length === 0) return;
    const count = selectedNotifIds.length;
    setConfirmModal({
      isOpen: true,
      title: 'Excluir Notificações Selecionadas',
      message: `Tem certeza que deseja excluir permanentemente as ${count} notificações selecionadas? Esta ação é definitiva e removerá os avisos para todos os usuários.`,
      confirmLabel: 'Sim, Excluir Todas',
      cancelLabel: 'Cancelar',
      isDestructive: true,
      onConfirm: () => {
        onRemoverVariasNotificacoes(selectedNotifIds);
        setSelectedNotifIds([]);
        setConfirmModal(null);
        setToastMessage(`${count} notificações excluídas definitivamente.`);
        setTimeout(() => setToastMessage(null), 3500);
      },
    });
  };

  const getPriorityBadge = (p?: string) => {
    switch (p) {
      case 'Urgente':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30 flex items-center gap-1">
            <AlertOctagon className="w-3 h-3 text-red-400 animate-pulse" /> Urgente
          </span>
        );
      case 'Importante':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center gap-1">
            <Zap className="w-3 h-3 text-amber-400" /> Importante
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider bg-neutral-800 text-neutral-300 border border-neutral-700">
            Normal
          </span>
        );
    }
  };

  const getCategoryBadge = (c?: string) => {
    const cat = c || 'Aviso';
    let color = 'bg-orange-500/10 text-orange-400 border-orange-500/20';
    if (cat === 'Aula') color = 'bg-blue-500/10 text-blue-400 border-blue-500/20';
    if (cat === 'Evento') color = 'bg-purple-500/10 text-purple-400 border-purple-500/20';
    if (cat === 'Campeonato') color = 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20';
    if (cat === 'Financeiro') color = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    if (cat === 'IA' || cat === 'Suporte' || cat === 'Sistema') color = 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';

    return (
      <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border ${color}`}>
        {cat}
      </span>
    );
  };

  const getAuthorBadge = (n: Notification) => {
    const isOwner = isNotificationOwnedByUser(n, user);
    const authorName = getNotificationAuthorDisplay(n);
    const isSysAdmin =
      n.autorTipo === 'admin' ||
      authorName.toLowerCase().includes('yuri cruz') ||
      authorName.toLowerCase().includes('uri cruz') ||
      authorName.toLowerCase().includes('administrador') ||
      authorName.toLowerCase().includes('sistema');

    if (isOwner) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30 flex items-center gap-1">
          <User className="w-3 h-3" /> Minha
        </span>
      );
    }
    if (isSysAdmin) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30 flex items-center gap-1">
          <Shield className="w-3 h-3" /> Sistema / Admin
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center gap-1">
        <Users className="w-3 h-3" /> {authorName}
      </span>
    );
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* 1. TOP CONTROLS & NEW BROADCAST TOGGLE */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#141414] p-4 rounded-2xl border border-neutral-800">
        <div>
          <h3 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center gap-2">
            <Bell className="w-4 h-4 text-orange-500" /> Feed de Notificações Ativas
          </h3>
          <p className="text-xs text-neutral-400 mt-0.5">
            Exibindo {filteredList.length} de {notificacoes.filter((n) => !n.arquivada).length} notificações disponíveis
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {selectedNotifIds.length > 0 && (
            <button
              onClick={handleBatchDelete}
              className="py-2 px-3 bg-red-950/80 hover:bg-red-900 border border-red-500/40 text-red-300 font-bold text-xs rounded-xl flex items-center gap-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Excluir ({selectedNotifIds.length})
            </button>
          )}

          <button
            onClick={() => setShowNewForm(!showNewForm)}
            className={`py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition cursor-pointer ${
              showNewForm
                ? 'bg-neutral-800 text-neutral-300 border border-neutral-700'
                : 'bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white shadow-lg shadow-orange-500/20'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{showNewForm ? 'Ocultar Transmissor' : '+ Nova Notificação'}</span>
          </button>
        </div>
      </div>

      {/* 2. EXPANDABLE FAST NOTIFICATION FORM */}
      {showNewForm && (
        <form onSubmit={handleSendSubmit} className="bg-[#141414] p-6 rounded-2xl border border-orange-500/40 shadow-xl space-y-4 animate-scale-in">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-900">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-orange-500" />
              <h4 className="text-xs font-black text-white uppercase tracking-wider">Nova Transmissão de Notificação</h4>
            </div>
            <button type="button" onClick={() => setShowNewForm(false)} className="text-neutral-500 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Destinatário / Público</label>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as any)}
                className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
              >
                <option value="todos">📢 Todos os Alunos</option>
                <option value="individual">👤 Atleta Específico</option>
                <option value="turma">🥋 Por Turma</option>
                <option value="faixa">🥋 Por Faixa</option>
                <option value="professores">🥋 Professores & Instrutores</option>
                <option value="administradores">🛡️ Administradores</option>
              </select>
            </div>

            {targetType === 'individual' && (
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Selecione o Atleta</label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(Number(e.target.value))}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                >
                  {alunos.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nome} ({a.faixa})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetType === 'turma' && (
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Selecione a Turma</label>
                <select
                  value={selectedTurma}
                  onChange={(e) => setSelectedTurma(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                >
                  {turmas.map((t) => (
                    <option key={t.id} value={t.nome}>
                      {t.nome} ({t.horario})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetType === 'faixa' && (
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Selecione a Faixa</label>
                <select
                  value={selectedFaixa}
                  onChange={(e) => setSelectedFaixa(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
                >
                  {['Branca', 'Cinza', 'Amarela', 'Laranja', 'Verde', 'Azul', 'Roxa', 'Marrom', 'Preta'].map((f) => (
                    <option key={f} value={f}>
                      Faixa {f}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Categoria</label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
              >
                <option value="Aviso">📢 Aviso Geral</option>
                <option value="Aula">🥋 Treinos e Aulas</option>
                <option value="Evento">🎉 Eventos e Seminários</option>
                <option value="Campeonato">🏆 Campeonatos e Confrontos</option>
                <option value="Graduação">🎖️ Graduação & Avaliação</option>
                <option value="Sistema">⚙️ Sistema & Suporte</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Prioridade</label>
              <select
                value={prioridade}
                onChange={(e) => setPrioridade(e.target.value as any)}
                className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
              >
                <option value="Normal">🟢 Normal</option>
                <option value="Importante">🟡 Importante</option>
                <option value="Urgente">🔴 Urgente</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Título da Notificação</label>
            <input
              type="text"
              placeholder="Ex: Treino Especial de Sábado / Atenção Atletas"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">Mensagem *</label>
            <textarea
              rows={3}
              placeholder="Digite o texto detalhado da notificação..."
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            />
          </div>

          {/* Agendamento Toggle */}
          <div className="p-3 bg-[#0c0c0c] rounded-xl border border-neutral-850 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isAgendada}
                onChange={(e) => setIsAgendada(e.target.checked)}
                className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
              />
              <span className="text-xs font-bold text-white">Agendar disparo para data e horário futuros</span>
            </label>

            {isAgendada && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="text-[10px] text-neutral-400 block mb-1">Data do Disparo</label>
                  <input
                    type="date"
                    value={dataAgendamento}
                    onChange={(e) => setDataAgendamento(e.target.value)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-orange-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-neutral-400 block mb-1">Horário</label>
                  <input
                    type="time"
                    value={horaAgendamento}
                    onChange={(e) => setHoraAgendamento(e.target.value)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-orange-500 outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="py-2.5 px-6 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-lg transition cursor-pointer flex items-center gap-2"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isAgendada ? 'Salvar Agendamento' : 'Enviar Notificação Agora'}</span>
            </button>
          </div>
        </form>
      )}

      {/* 3. SEARCH & FILTERS BAR */}
      <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search Box */}
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Buscar por texto, título, autor ou destinatário..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 pl-9 pr-3 focus:border-orange-500 outline-none"
            />
          </div>

          {/* Category Filter */}
          <div>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            >
              <option value="Todas">Todas as Categorias</option>
              <option value="Aviso">📢 Aviso</option>
              <option value="Aula">🥋 Treinos / Aulas</option>
              <option value="Evento">🎉 Eventos</option>
              <option value="Campeonato">🏆 Campeonatos</option>
              <option value="Graduação">🎖️ Graduação</option>
              <option value="Sistema">⚙️ Sistema & Suporte</option>
            </select>
          </div>

          {/* Priority Filter */}
          <div>
            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            >
              <option value="Todas">Todas as Prioridades</option>
              <option value="Normal">🟢 Normal</option>
              <option value="Importante">🟡 Importante</option>
              <option value="Urgente">🔴 Urgente</option>
            </select>
          </div>

          {/* Author Scope */}
          <div>
            <select
              value={authorScope}
              onChange={(e) => setAuthorScope(e.target.value as any)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            >
              <option value="todas">Todos os Autores</option>
              <option value="minhas">Apenas Minhas</option>
              <option value="sistema">Sistema / Admin</option>
              <option value="professores">Professores</option>
            </select>
          </div>
        </div>

        {/* Batch selection indicator */}
        <div className="flex items-center justify-between pt-2 border-t border-neutral-900 text-xs">
          <label className="flex items-center gap-2 text-neutral-400 cursor-pointer">
            <input
              type="checkbox"
              checked={selectedNotifIds.length === selectableIds.length && selectableIds.length > 0}
              onChange={handleToggleSelectAll}
              className="w-3.5 h-3.5 accent-orange-500 rounded cursor-pointer"
            />
            <span className="text-[11px] font-bold">
              Selecionar todas ({selectableIds.length} permitidas para seu perfil)
            </span>
          </label>

          <span className="text-[11px] text-neutral-500">
            {filteredList.length} {filteredList.length === 1 ? 'resultado' : 'resultados'}
          </span>
        </div>
      </div>

      {/* 4. FEED LIST */}
      <div className="space-y-3">
        {filteredList.length === 0 ? (
          <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800 text-neutral-500 space-y-2">
            <Bell className="w-8 h-8 mx-auto text-neutral-600" />
            <div className="font-bold text-white text-sm">Nenhuma notificação encontrada</div>
            <div className="text-xs">Tente ajustar seus filtros de busca ou crie uma nova transmissão.</div>
          </div>
        ) : (
          filteredList.map((n) => {
            const canDelete = canDeleteNotification(n, user);
            const canEdit = canEditNotification(n, user);
            const isSelected = selectedNotifIds.includes(n.id);

            return (
              <div
                key={n.id}
                className={`p-4 rounded-2xl border transition-all bg-[#141414] space-y-3 text-left ${
                  isSelected
                    ? 'border-orange-500/80 bg-orange-950/10 shadow-lg shadow-orange-500/10'
                    : 'border-neutral-800 hover:border-neutral-750'
                }`}
              >
                {/* Header row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={!canDelete}
                      onChange={() => handleToggleSelectNotif(n.id, canDelete)}
                      className="w-4 h-4 accent-orange-500 rounded cursor-pointer disabled:opacity-30"
                    />

                    {getPriorityBadge(n.prioridade)}
                    {getCategoryBadge(n.categoria)}
                    {getAuthorBadge(n)}

                    {n.status === 'Agendada' && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Agendada ({n.agendadaPara})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-neutral-500 text-[11px]">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      <span>{n.data}</span>
                    </div>
                    {n.hora && (
                      <div className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{n.hora}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Body row */}
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    {n.titulo || 'Notificação sem título'}
                  </h4>
                  <p className="text-xs text-neutral-300 leading-relaxed mt-1 whitespace-pre-line">{n.texto}</p>
                </div>

                {/* Footer Info & Action buttons */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-neutral-900">
                  <div className="text-[11px] text-neutral-400 flex items-center gap-2 min-w-0">
                    <span className="truncate">
                      Para: <strong className="text-white font-semibold">{n.para || 'Todos'}</strong>
                    </span>
                    {n.visualizacoes !== undefined && (
                      <span className="text-neutral-500 shrink-0">• {n.visualizacoes} visualizações</span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-row gap-1.5 w-full sm:w-auto">
                    {/* View details */}
                    <button
                      onClick={() => setSelectedNotifDetail(n)}
                      className="w-full sm:w-auto justify-center py-1.5 px-2.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-300 text-[11px] font-bold rounded-lg transition cursor-pointer flex items-center gap-1 text-center"
                      title="Ver detalhes"
                    >
                      <Eye className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span className="truncate">Detalhes</span>
                    </button>

                    {/* Archive toggle */}
                    <button
                      onClick={() =>
                        onAtualizarNotificacao({
                          ...n,
                          arquivada: true,
                          status: 'Arquivada',
                        })
                      }
                      className="w-full sm:w-auto justify-center py-1.5 px-2.5 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 text-[11px] font-bold rounded-lg transition cursor-pointer flex items-center gap-1 text-center"
                      title="Arquivar notificação"
                    >
                      <Archive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">Arquivar</span>
                    </button>

                    {/* Edit if author/admin */}
                    {canEdit && (
                      <button
                        onClick={() => setEditingNotif(n)}
                        className="w-full sm:w-auto justify-center py-1.5 px-2.5 bg-blue-950/40 hover:bg-blue-900/60 text-blue-300 text-[11px] font-bold rounded-lg transition cursor-pointer flex items-center gap-1 text-center"
                        title="Editar notificação"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span className="truncate">Editar</span>
                      </button>
                    )}

                    {/* Delete if authorized */}
                    {canDelete && (
                      <button
                        onClick={() => {
                          setConfirmModal({
                            isOpen: true,
                            title: 'Excluir Notificação',
                            message: `Deseja realmente excluir permanentemente a notificação "${n.titulo || 'Sem título'}"? Ela será removida para todos os atletas e destinatários.`,
                            confirmLabel: 'Excluir Notificação',
                            cancelLabel: 'Cancelar',
                            isDestructive: true,
                            onConfirm: () => {
                              onRemoverNotificacao(n.id);
                              setConfirmModal(null);
                              setToastMessage('Notificação excluída com sucesso.');
                              setTimeout(() => setToastMessage(null), 3000);
                            },
                          });
                        }}
                        className={`w-full sm:w-auto justify-center py-1.5 px-2.5 bg-red-950/40 hover:bg-red-900/60 text-red-300 text-[11px] font-bold rounded-lg transition cursor-pointer flex items-center gap-1 text-center ${
                          !canEdit ? 'col-span-2 sm:col-span-1' : ''
                        }`}
                        title="Excluir notificação"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span className="truncate">Excluir</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 5. MODAL DETALHES DA NOTIFICAÇÃO */}
      {selectedNotifDetail && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-orange-500" />
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">
                  Detalhes da Notificação
                </h4>
              </div>
              <button
                onClick={() => setSelectedNotifDetail(null)}
                className="text-neutral-500 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-2 items-center">
                {getPriorityBadge(selectedNotifDetail.prioridade)}
                {getCategoryBadge(selectedNotifDetail.categoria)}
                {getAuthorBadge(selectedNotifDetail)}
                {selectedNotifDetail.semExpiracao || !selectedNotifDetail.dataFim ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    <Infinity className="w-3 h-3" /> Permanente
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 border border-neutral-700">
                    <Clock className="w-3 h-3" /> Até {selectedNotifDetail.dataFim}
                  </span>
                )}
              </div>

              {selectedNotifDetail.imagemUrl && (
                <div className="w-full max-h-48 rounded-xl overflow-hidden border border-neutral-800 bg-black/50">
                  <img
                    src={selectedNotifDetail.imagemUrl}
                    alt={selectedNotifDetail.titulo || 'Banner'}
                    className="w-full h-full object-cover max-h-48"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              <div>
                <span className="text-[10px] text-neutral-500 font-bold uppercase block">Título</span>
                <h3 className="text-base font-bold text-white">{selectedNotifDetail.titulo || 'Sem título'}</h3>
              </div>

              <div className="bg-[#0c0c0c] p-4 rounded-xl border border-neutral-850">
                <span className="text-[10px] text-neutral-500 font-bold uppercase block mb-1">Mensagem</span>
                <p className="text-xs text-neutral-200 leading-relaxed whitespace-pre-line">
                  {selectedNotifDetail.texto}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-[#0c0c0c] p-3 rounded-xl border border-neutral-850">
                <div>
                  <span className="text-[10px] text-neutral-500 font-bold uppercase">Destinatário</span>
                  <div className="font-bold text-white">{selectedNotifDetail.para}</div>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 font-bold uppercase">Autor</span>
                  <div className="font-bold text-white">
                    {selectedNotifDetail.autorNome || selectedNotifDetail.de || 'Sistema'}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 font-bold uppercase">Data de Envio</span>
                  <div className="font-bold text-neutral-300">
                    {selectedNotifDetail.data} {selectedNotifDetail.hora && `às ${selectedNotifDetail.hora}`}
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-neutral-500 font-bold uppercase">Status</span>
                  <div className="font-bold text-emerald-400">{selectedNotifDetail.status || 'Enviada'}</div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSelectedNotifDetail(null)}
                className="py-2 px-5 bg-neutral-800 hover:bg-neutral-700 text-white font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. MODAL EDITAR NOTIFICAÇÃO */}
      {editingNotif && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900">
              <div className="flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-blue-500" />
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">Editar Notificação</h4>
              </div>
              <button
                onClick={() => setEditingNotif(null)}
                className="text-neutral-500 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Título</label>
                <input
                  type="text"
                  value={editingNotif.titulo || ''}
                  onChange={(e) => setEditingNotif({ ...editingNotif, titulo: e.target.value })}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-blue-500 outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Mensagem</label>
                <textarea
                  rows={4}
                  value={editingNotif.texto}
                  onChange={(e) => setEditingNotif({ ...editingNotif, texto: e.target.value })}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-blue-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Categoria</label>
                  <select
                    value={editingNotif.categoria || 'Aviso'}
                    onChange={(e) => setEditingNotif({ ...editingNotif, categoria: e.target.value })}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-blue-500 outline-none"
                  >
                    <option value="Aviso">📢 Aviso Geral</option>
                    <option value="Aula">🥋 Treinos e Aulas</option>
                    <option value="Evento">🎉 Eventos e Seminários</option>
                    <option value="Campeonato">🏆 Campeonatos e Confrontos</option>
                    <option value="Graduação">🎖️ Graduação & Avaliação</option>
                    <option value="Sistema">⚙️ Sistema & Suporte</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Prioridade</label>
                  <select
                    value={editingNotif.prioridade || 'Normal'}
                    onChange={(e) => setEditingNotif({ ...editingNotif, prioridade: e.target.value as any })}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-blue-500 outline-none"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Importante">Importante</option>
                    <option value="Urgente">Urgente</option>
                  </select>
                </div>
              </div>

              {/* Vigência / Sem Expiração */}
              <div className="p-3 bg-neutral-950/80 rounded-2xl border border-neutral-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Infinity className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs font-bold text-white">Vigência Permanente (Sem Expiração)</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingNotif.semExpiracao ?? (!editingNotif.dataFim)}
                      onChange={(e) => {
                        const isPerm = e.target.checked;
                        setEditingNotif({
                          ...editingNotif,
                          semExpiracao: isPerm,
                          dataFim: isPerm ? undefined : (editingNotif.dataFim || getSaoPauloDateInfo().dateStr),
                        });
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500" />
                  </label>
                </div>

                {!(editingNotif.semExpiracao ?? (!editingNotif.dataFim)) && (
                  <div className="pt-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                      Data de Expiração (Término)
                    </label>
                    <input
                      type="date"
                      value={editingNotif.dataFim || ''}
                      onChange={(e) => setEditingNotif({ ...editingNotif, dataFim: e.target.value })}
                      className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-blue-500 outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Imagem / Banner da Mensagem */}
              <div className="p-3 bg-neutral-950/80 rounded-2xl border border-neutral-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-white flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-orange-400" />
                    <span>Imagem / Banner da Mensagem</span>
                  </label>
                  {editingNotif.imagemUrl && (
                    <button
                      type="button"
                      onClick={() => setEditingNotif({ ...editingNotif, imagemUrl: undefined })}
                      className="text-[10px] font-bold text-red-400 hover:text-red-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remover</span>
                    </button>
                  )}
                </div>

                {editingNotif.imagemUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-neutral-750 max-h-36 bg-black/60 flex items-center justify-center">
                    <img
                      src={editingNotif.imagemUrl}
                      alt="Banner"
                      className="w-full h-full object-cover max-h-36"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="w-full py-2 px-3 bg-neutral-900 hover:bg-neutral-850 border border-dashed border-neutral-750 hover:border-blue-500/50 rounded-xl cursor-pointer text-center transition flex items-center justify-center gap-2 text-xs text-neutral-300">
                      <Upload className="w-3.5 h-3.5 text-blue-400" />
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
                                setEditingNotif({ ...editingNotif, imagemUrl: result });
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
                      value={editingNotif.imagemUrl || ''}
                      onChange={(e) => setEditingNotif({ ...editingNotif, imagemUrl: e.target.value })}
                      className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-blue-500 outline-none"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEditingNotif(null)}
                className="py-2 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  onAtualizarNotificacao(editingNotif);
                  setEditingNotif(null);
                  setToastMessage('Notificação atualizada com sucesso!');
                  setTimeout(() => setToastMessage(null), 3000);
                }}
                className="py-2 px-5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer"
              >
                Salvar Alterações
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. CUSTOM CONFIRM MODAL */}
      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4">
            <div className="flex items-center gap-3 pb-2 border-b border-neutral-900">
              <div className="p-2.5 rounded-xl bg-red-500/10 text-red-500 border border-red-500/20">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">{confirmModal.title}</h4>
                <p className="text-[11px] text-neutral-400">Confirmação de operação irreversível</p>
              </div>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed bg-[#0c0c0c] p-3.5 rounded-xl border border-neutral-850">
              {confirmModal.message}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                {confirmModal.cancelLabel || 'Cancelar'}
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="py-2.5 px-5 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-red-900/30 transition cursor-pointer"
              >
                {confirmModal.confirmLabel || 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. TOAST NOTIFICATION BANNER */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-[1300] bg-neutral-900 text-white border border-orange-500/40 rounded-2xl shadow-2xl py-3 px-5 flex items-center gap-3 animate-fade-in">
          <div className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
          <p className="text-xs font-bold text-neutral-100">{toastMessage}</p>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-neutral-400 hover:text-white ml-2 text-sm font-bold"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};
