import React, { useState, useEffect } from 'react';
import {
  Shield,
  Users,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
  Unlock,
  Key,
  Edit,
  Eye,
  Trophy,
  Search,
  Filter,
  RefreshCw,
  Clock,
  Calendar,
  Phone,
  Mail,
  FileText,
  Layers,
  ChevronRight,
  X,
  Plus,
  ShieldCheck,
  AlertOctagon,
  Hash,
  Loader2,
  Wrench,
  LayoutGrid,
  List,
} from 'lucide-react';
import { getAuthHeaders } from '../utils/authHeaders';
import { formatCPF } from '../utils/cpfUtils';
import { formatWhatsApp } from '../utils/formatters';

export interface CampeonatoAdminItem {
  id: string;
  nome: string;
  cpf: string;
  email: string;
  telefone?: string | null;
  dataNascimento?: string | null;
  projetoNome?: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado' | 'bloqueado' | 'inativo';
  limiteCampeonatos: number;
  motivoRejeicao?: string | null;
  motivoBloqueio?: string | null;
  resetStatus?: string | null;
  resetSolicitadoEm?: string | null;
  temNovaSenhaPendente?: boolean;
  aprovadoPor?: string | null;
  aprovadoEm?: string | null;
  createdAt?: string | null;
  totalCampeonatos: number;
  totalInscricoes: number;
  totalInscricoesPagas: number;
}

export interface AdminLogItem {
  id: number;
  adminId?: string | null;
  adminNome?: string | null;
  acao: string;
  alvoTipo?: string | null;
  alvoId?: string | null;
  detalhe?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
}

export interface ConfrontoAdminOrganizadoresProps {
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  addAuditLog?: (action: string, details: string) => void;
}

export default function ConfrontoAdminOrganizadores({
  onNotify,
  addAuditLog,
}: ConfrontoAdminOrganizadoresProps) {
  const [admins, setAdmins] = useState<CampeonatoAdminItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [activeView, setActiveView] = useState<'lista' | 'logs'>('lista');
  const [displayMode, setDisplayMode] = useState<'cards' | 'tabela'>('cards');
  const [logs, setLogs] = useState<AdminLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [notification, setNotification] = useState<{
    msg: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  // Auto-dismiss notification banner
  useEffect(() => {
    if (!notification) return;
    const t = setTimeout(() => setNotification(null), 5000);
    return () => clearTimeout(t);
  }, [notification]);

  // Modais de Gestão
  const [selectedAdmin, setSelectedAdmin] = useState<CampeonatoAdminItem | null>(null);
  const [modalType, setModalType] = useState<
    'aprovar' | 'rejeitar' | 'bloquear' | 'desbloquear' | 'limite' | 'senha' | 'editar' | 'detalhes' | 'aprovar_reset' | 'recusar_reset' | null
  >(null);

  // Form states
  const [limiteForm, setLimiteForm] = useState<number>(1);
  const [motivoForm, setMotivoForm] = useState('');
  const [novaSenhaForm, setNovaSenhaForm] = useState('');
  const [editForm, setEditForm] = useState({
    nome: '',
    email: '',
    telefone: '',
    dataNascimento: '',
    projetoNome: '',
    limiteCampeonatos: 1,
  });

  // Detalhes 360
  const [detailsData, setDetailsData] = useState<{
    campeonatos: any[];
    inscricoes: any[];
    logs: any[];
  } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // [ACBJJ Oficial] Auditoria e Reparo Central de Isolamento
  const [isolationModalOpen, setIsolationModalOpen] = useState(false);
  const [isolationAuditLoading, setIsolationAuditLoading] = useState(false);
  const [isolationAuditResult, setIsolationAuditResult] = useState<any | null>(null);
  const [isolationAuditError, setIsolationAuditError] = useState<string | null>(null);
  const [isolationRepairLoading, setIsolationRepairLoading] = useState(false);
  const [isolationRepairResult, setIsolationRepairResult] = useState<any | null>(null);

  const handleOpenIsolationModal = async () => {
    setIsolationModalOpen(true);
    setIsolationAuditResult(null);
    setIsolationAuditError(null);
    setIsolationRepairResult(null);
    await runIsolationAudit();
  };

  const runIsolationAudit = async () => {
    setIsolationAuditLoading(true);
    setIsolationAuditError(null);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/isolation-audit', {
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Erro ao auditar isolamento (HTTP ${res.status})`);
      }
      const data = await res.json();
      if (data.success && data.audit) {
        setIsolationAuditResult(data.audit);
      } else {
        throw new Error(data.error || 'Falha ao processar resultado da auditoria.');
      }
    } catch (err: any) {
      console.error('[runIsolationAudit] Erro:', err);
      setIsolationAuditError(err?.message || 'Falha ao executar auditoria de isolamento.');
    } finally {
      setIsolationAuditLoading(false);
    }
  };

  const handleRunIsolationRepair = async () => {
    if (!window.confirm('Deseja executar a correção automática de inconsistências determinísticas? Nenhuma inferência arbitrária de proprietário será realizada.')) {
      return;
    }
    setIsolationRepairLoading(true);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/isolation-audit/repair', {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Erro ao reparar isolamento (HTTP ${res.status})`);
      }
      const data = await res.json();
      if (data.success && data.repair) {
        setIsolationRepairResult(data.repair);
        if (addAuditLog) {
          addAuditLog(
            'Reparo de Isolamento de Campeonatos',
            `Corrigidos: ${data.repair.totalCorrigidos}, Bloqueados por ambiguidade: ${data.repair.totalBloqueados}`
          );
        }
        await runIsolationAudit();
      } else {
        throw new Error(data.error || 'Falha ao processar reparo.');
      }
    } catch (err: any) {
      alert(`Erro ao reparar: ${err?.message || err}`);
    } finally {
      setIsolationRepairLoading(false);
    }
  };

  const fetchAdmins = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/list', {
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Falha ao carregar lista de administradores de campeonatos.');
      }
      const data = await res.json();
      if (data.success && Array.isArray(data.admins)) {
        setAdmins(data.admins);
      }
    } catch (err: any) {
      console.error('[ConfrontoAdminOrganizadores] Erro ao carregar:', err);
      setError(err?.message || 'Erro ao consultar administradores.');
    } finally {
      setLoading(false);
    }
  };

  const fetchLogs = async () => {
    setLogsLoading(true);
    try {
      const res = await fetch('/api/cloudsql/campeonato-admins/logs', {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.logs)) {
          setLogs(data.logs);
        }
      }
    } catch (err) {
      console.warn('[ConfrontoAdminOrganizadores] Erro ao carregar logs:', err);
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    fetchAdmins();
  }, []);

  const openModal = async (
    type: 'aprovar' | 'rejeitar' | 'bloquear' | 'desbloquear' | 'limite' | 'senha' | 'editar' | 'detalhes' | 'aprovar_reset' | 'recusar_reset',
    admin: CampeonatoAdminItem
  ) => {
    setSelectedAdmin(admin);
    setModalType(type);
    setMotivoForm('');
    setNovaSenhaForm('');

    if (type === 'aprovar' || type === 'limite') {
      setLimiteForm(admin.limiteCampeonatos || 1);
    } else if (type === 'editar') {
      setEditForm({
        nome: admin.nome || '',
        email: admin.email || '',
        telefone: formatWhatsApp(admin.telefone || ''),
        dataNascimento: admin.dataNascimento || '',
        projetoNome: admin.projetoNome || '',
        limiteCampeonatos: admin.limiteCampeonatos || 1,
      });
    } else if (type === 'detalhes') {
      setDetailsLoading(true);
      setDetailsData(null);
      try {
        const res = await fetch(`/api/cloudsql/campeonato-admins/${admin.id}/details`, {
          headers: getAuthHeaders(),
        });
        if (res.ok) {
          const data = await res.json();
          setDetailsData({
            campeonatos: data.campeonatos || [],
            inscricoes: data.inscricoes || [],
            logs: data.logs || [],
          });
        }
      } catch (err) {
        console.warn('Erro ao carregar detalhes:', err);
      } finally {
        setDetailsLoading(false);
      }
    }
  };

  const closeModal = () => {
    setSelectedAdmin(null);
    setModalType(null);
    setMotivoForm('');
    setNovaSenhaForm('');
    setDetailsData(null);
    setActionLoading(false);
  };

  // Executar Ação
  const handleExecuteAction = async () => {
    if (!selectedAdmin || !modalType) return;
    setActionLoading(true);

    try {
      let endpoint = '';
      let method = 'POST';
      let payload: any = {};

      switch (modalType) {
        case 'aprovar':
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/approve`;
          payload = { limiteCampeonatos: limiteForm };
          break;
        case 'rejeitar':
          if (!motivoForm.trim()) {
            setNotification({ msg: 'Por favor, informe a justificativa da rejeição.', type: 'error' });
            setActionLoading(false);
            return;
          }
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/reject`;
          payload = { motivo: motivoForm.trim() };
          break;
        case 'bloquear':
          if (!motivoForm.trim()) {
            setNotification({ msg: 'Por favor, informe o motivo do bloqueio da conta.', type: 'error' });
            setActionLoading(false);
            return;
          }
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/block`;
          payload = { motivo: motivoForm.trim() };
          break;
        case 'desbloquear':
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/unblock`;
          break;
        case 'limite':
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/update-limit`;
          payload = { limiteCampeonatos: limiteForm };
          break;
        case 'senha':
          if (!novaSenhaForm || novaSenhaForm.length < 6) {
            setNotification({ msg: 'A nova senha deve possuir no mínimo 6 caracteres.', type: 'error' });
            setActionLoading(false);
            return;
          }
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/admin-reset-password`;
          payload = { novaSenha: novaSenhaForm.trim() };
          break;
        case 'aprovar_reset':
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/approve-password-reset`;
          break;
        case 'recusar_reset':
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/reject-password-reset`;
          payload = { motivo: motivoForm.trim() || 'Recusado pelo Administrador Geral.' };
          break;
        case 'editar':
          endpoint = `/api/cloudsql/campeonato-admins/${selectedAdmin.id}/edit`;
          payload = {
            ...editForm,
            telefone: formatWhatsApp(editForm.telefone || ''),
          };
          break;
      }

      const res = await fetch(endpoint, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || 'Erro ao processar solicitação.');
      }

      const msg = data.message || 'Operação realizada com sucesso!';
      setNotification({ msg, type: 'success' });
      if (onNotify) onNotify(msg, 'success');

      if (addAuditLog) {
        addAuditLog(
          `Gestão Organizadores: ${modalType.toUpperCase()}`,
          `Organizador: ${selectedAdmin.nome} (CPF: ${selectedAdmin.cpf})`
        );
      }

      closeModal();
      fetchAdmins();
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      setNotification({ msg: `Erro: ${errMsg}`, type: 'error' });
      if (onNotify) onNotify(errMsg, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Filtragem
  const filteredAdmins = admins.filter((a) => {
    if (statusFilter === 'reset_pendente') {
      if (a.resetStatus !== 'aguardando_aprovacao' && !a.temNovaSenhaPendente) return false;
    } else if (statusFilter !== 'todos' && a.status !== statusFilter) {
      return false;
    }
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchNome = (a.nome || '').toLowerCase().includes(term);
      const matchCpf = (a.cpf || '').includes(term.replace(/\D/g, ''));
      const matchEmail = (a.email || '').toLowerCase().includes(term);
      const matchProjeto = (a.projetoNome || '').toLowerCase().includes(term);
      return matchNome || matchCpf || matchEmail || matchProjeto;
    }
    return true;
  });

  // Estatísticas
  const totalPendentes = admins.filter((a) => a.status === 'pendente').length;
  const totalResetsPendentes = admins.filter((a) => a.resetStatus === 'aguardando_aprovacao' || a.temNovaSenhaPendente).length;
  const totalAprovados = admins.filter((a) => a.status === 'aprovado').length;
  const totalBloqueados = admins.filter((a) => a.status === 'bloqueado').length;
  const totalChampsCriados = admins.reduce((acc, curr) => acc + (curr.totalCampeonatos || 0), 0);
  const totalInscricoesGerais = admins.reduce((acc, curr) => acc + (curr.totalInscricoes || 0), 0);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'aprovado':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <CheckCircle2 className="w-3 h-3" /> Aprovado
          </span>
        );
      case 'pendente':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20 animate-pulse">
            <Clock className="w-3 h-3" /> Pendente
          </span>
        );
      case 'rejeitado':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-500/10 text-red-400 border border-red-500/20">
            <XCircle className="w-3 h-3" /> Rejeitado
          </span>
        );
      case 'bloqueado':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-500/20 text-red-300 border border-red-500/40">
            <Lock className="w-3 h-3" /> Bloqueado
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-neutral-800 text-neutral-400">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* NOTIFICAÇÃO FEEDBACK EM TELA */}
      {notification && (
        <div
          className={`p-4 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 animate-fade-in shadow-lg ${
            notification.type === 'success'
              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
              : notification.type === 'error'
              ? 'bg-red-950/80 border-red-500/50 text-red-300'
              : 'bg-neutral-900 border-neutral-700 text-neutral-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
            )}
            <span>{notification.msg}</span>
          </div>
          <button
            onClick={() => setNotification(null)}
            className="text-neutral-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* HEADER & VIEW TOGGLES */}
      <div className="bg-[#141414] border border-neutral-850 p-6 rounded-3xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-orange-500/10 border border-orange-500/20 rounded-xl text-orange-500">
                <Users className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider">
                Gestão de Administradores de Campeonatos (Terceiros)
              </h3>
            </div>
            <p className="text-xs text-neutral-400 mt-1">
              Controle de acesso, homologação de cadastro, limite de eventos e auditoria de organizadores de eventos parceiros.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setActiveView('lista');
                fetchAdmins();
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer ${
                activeView === 'lista'
                  ? 'bg-neutral-850 text-white border border-neutral-700'
                  : 'bg-transparent text-neutral-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> Organizadores ({admins.length})
            </button>
            <button
              onClick={() => {
                setActiveView('logs');
                fetchLogs();
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer ${
                activeView === 'logs'
                  ? 'bg-neutral-850 text-white border border-neutral-700'
                  : 'bg-transparent text-neutral-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> Logs de Auditoria
            </button>
            <button
              onClick={handleOpenIsolationModal}
              className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer bg-gradient-to-r from-orange-500/20 to-red-500/20 hover:from-orange-500/30 hover:to-red-500/30 text-orange-400 hover:text-orange-300 border border-orange-500/40 shadow-sm active:scale-95"
              title="Executar auditoria central de isolamento e integridade de campeonatos"
            >
              <span>🛡️ Verificar Isolamento</span>
            </button>
            <button
              onClick={activeView === 'lista' ? fetchAdmins : fetchLogs}
              title="Atualizar dados"
              className="p-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl border border-neutral-750 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading || logsLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* CARDS DE MÉTRICAS */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="bg-[#0c0c0c] border border-neutral-850 p-3.5 rounded-2xl">
            <span className="text-[10px] font-black text-neutral-500 uppercase tracking-widest block">Total Organizadores</span>
            <span className="text-xl font-black text-white mt-1 block">{admins.length}</span>
          </div>

          <div className="bg-[#0c0c0c] border border-amber-500/20 p-3.5 rounded-2xl">
            <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest block">Pendentes de Análise</span>
            <span className="text-xl font-black text-amber-400 mt-1 block">{totalPendentes}</span>
          </div>

          <div className="bg-[#0c0c0c] border border-emerald-500/20 p-3.5 rounded-2xl">
            <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest block">Aprovados / Ativos</span>
            <span className="text-xl font-black text-emerald-400 mt-1 block">{totalAprovados}</span>
          </div>

          <div className="bg-[#0c0c0c] border border-neutral-850 p-3.5 rounded-2xl">
            <span className="text-[10px] font-black text-neutral-500 uppercase tracking-widest block">Eventos Criados</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-black text-white">{totalChampsCriados}</span>
              <span className="text-[10px] text-neutral-400">({totalInscricoesGerais} inscritos)</span>
            </div>
          </div>
        </div>
      </div>

      {/* VIEW: LISTA DE ORGANIZADORES */}
      {activeView === 'lista' && (
        <div className="bg-[#141414] border border-neutral-850 p-4 sm:p-6 rounded-3xl space-y-4">
          {/* BARRA DE FILTROS E BUSCA RESPONSIVA (SEM SCROLLBAR HORIZONTAL) */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nome, CPF, e-mail, projeto..."
                className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-orange-500 transition"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
              {/* Botões de Filtro com flex-wrap (sem overflow horizontal) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-neutral-500 shrink-0 mr-0.5" />
                {[
                  { id: 'todos', label: 'Todos' },
                  { id: 'pendente', label: `Pendentes (${totalPendentes})` },
                  { id: 'reset_pendente', label: `Senha Pendente (${totalResetsPendentes})` },
                  { id: 'aprovado', label: `Aprovados (${totalAprovados})` },
                  { id: 'bloqueado', label: `Bloqueados (${totalBloqueados})` },
                  { id: 'rejeitado', label: 'Rejeitados' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition whitespace-nowrap cursor-pointer ${
                      statusFilter === f.id
                        ? f.id === 'reset_pendente'
                          ? 'bg-amber-600 text-white border border-amber-500 shadow-md'
                          : 'bg-neutral-800 text-white border border-neutral-700'
                        : f.id === 'reset_pendente' && totalResetsPendentes > 0
                          ? 'bg-amber-950/40 text-amber-300 hover:text-white border border-amber-500/40 animate-pulse'
                          : 'bg-[#0c0c0c] text-neutral-400 hover:text-white border border-neutral-850'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Seletor de Modo: Cards ou Tabela */}
              <div className="flex items-center gap-1 bg-[#0c0c0c] p-1 rounded-xl border border-neutral-850 shrink-0">
                <button
                  type="button"
                  onClick={() => setDisplayMode('cards')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    displayMode === 'cards'
                      ? 'bg-neutral-800 text-white shadow-sm'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                  title="Visualização em Cards Detalhados (todas as informações visíveis sem corte)"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-orange-400" />
                  <span className="text-[10px] uppercase font-bold tracking-wider">Cards</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('tabela')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    displayMode === 'tabela'
                      ? 'bg-neutral-800 text-white shadow-sm'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                  title="Visualização em Tabela Compacta"
                >
                  <List className="w-3.5 h-3.5 text-orange-400" />
                  <span className="text-[10px] uppercase font-bold tracking-wider">Tabela</span>
                </button>
              </div>
            </div>
          </div>

          {/* BANNER DE ALERTA: REDEFINIÇÕES DE SENHA PENDENTES DE APROVAÇÃO */}
          {totalResetsPendentes > 0 && (
            <div className="p-4 bg-gradient-to-r from-amber-950/40 via-amber-900/20 to-neutral-900 border border-amber-500/40 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-fade-in shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Key className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h4 className="font-black text-amber-300 uppercase tracking-wider text-xs flex items-center gap-1.5">
                    <span>{totalResetsPendentes} Solicitação{totalResetsPendentes > 1 ? 'ões' : ''} de Redefinição de Senha Aguardando Sua Aprovação</span>
                  </h4>
                  <p className="text-[11px] text-neutral-300 mt-0.5">
                    Organizadores cadastraram nova proposta de senha. Por segurança da plataforma, a nova senha só passa a valer após sua autorização formal.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setStatusFilter(statusFilter === 'reset_pendente' ? 'todos' : 'reset_pendente')}
                className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-[11px] rounded-xl transition shadow cursor-pointer shrink-0 active:scale-95"
              >
                {statusFilter === 'reset_pendente' ? 'Ver Todos os Organizadores' : 'Exibir Apenas Pendentes de Senha'}
              </button>
            </div>
          )}

          {/* LISTA DE ORGANIZADORES */}
          {loading ? (
            <div className="py-16 text-center text-neutral-400 flex flex-col items-center justify-center gap-2">
              <RefreshCw className="w-6 h-6 animate-spin text-orange-500" />
              <span className="text-xs">Carregando ecossistema de organizadores...</span>
            </div>
          ) : error ? (
            <div className="py-12 text-center text-red-400 bg-red-500/10 border border-red-500/20 rounded-2xl p-4">
              <AlertTriangle className="w-6 h-6 mx-auto mb-2 text-red-500" />
              <p className="text-xs font-bold">{error}</p>
              <button
                onClick={fetchAdmins}
                className="mt-3 px-4 py-1.5 bg-neutral-850 hover:bg-neutral-800 text-white rounded-lg text-xs font-black uppercase transition cursor-pointer"
              >
                Tentar Novamente
              </button>
            </div>
          ) : filteredAdmins.length === 0 ? (
            <div className="py-16 text-center text-neutral-500 bg-[#0c0c0c] border border-neutral-850 rounded-2xl p-6">
              <Users className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p className="text-xs font-bold">Nenhum administrador de campeonato localizado com os filtros atuais.</p>
            </div>
          ) : displayMode === 'cards' ? (
            /* ========================================================================= */
            /* MODO 1: CARDS DETALHADOS (SEM BARRAS HORIZONTAIS, INFORMAÇÃO COMPLETA) */
            /* ========================================================================= */
            <div className="space-y-3.5">
              {filteredAdmins.map((admin) => (
                <div
                  key={admin.id}
                  className="bg-[#0c0c0c] border border-neutral-850 hover:border-neutral-750 rounded-2xl p-4 sm:p-5 transition shadow-sm hover:shadow-md space-y-3.5 text-left"
                >
                  {/* Linha Superior: Identificação do Organizador + Ações de Governança */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-neutral-850/60 pb-3.5">
                    {/* Identidade */}
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500/20 to-neutral-900 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0 font-black text-sm uppercase shadow-inner">
                        {admin.nome?.charAt(0) || 'O'}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-black text-white tracking-wide uppercase">
                            {admin.nome}
                          </h4>
                          {getStatusBadge(admin.status)}
                          {admin.temNovaSenhaPendente && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30 animate-pulse">
                              <Key className="w-3 h-3" /> Nova Senha Solicitada
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 text-xs text-neutral-400 flex-wrap">
                          <span className="font-mono text-[11px] text-neutral-300 bg-neutral-900 px-2 py-0.5 rounded-md border border-neutral-800">
                            CPF: {formatCPF(admin.cpf)}
                          </span>
                          {admin.projetoNome && (
                            <span className="font-bold text-orange-400 bg-orange-950/30 px-2 py-0.5 rounded-md border border-orange-500/30 text-[11px] flex items-center gap-1">
                              <span>🥋</span> {admin.projetoNome}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Barra de Ações de Governança Rápidas */}
                    <div className="flex items-center gap-1.5 flex-wrap self-start lg:self-center">
                      {/* SE PENDENTE: APROVAR OU REJEITAR */}
                      {admin.status === 'pendente' && (
                        <>
                          <button
                            onClick={() => openModal('aprovar', admin)}
                            className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1 transition cursor-pointer active:scale-95"
                            title="Aprovar Cadastro e Liberar Cota"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Aprovar
                          </button>
                          <button
                            onClick={() => openModal('rejeitar', admin)}
                            className="px-3 py-1.5 bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/40 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1 transition cursor-pointer active:scale-95"
                            title="Recusar Cadastro"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Rejeitar
                          </button>
                        </>
                      )}

                      {/* SE SENHA PENDENTE: APROVAR OU RECUSAR SENHA */}
                      {admin.temNovaSenhaPendente && (
                        <>
                          <button
                            onClick={() => openModal('aprovar_reset', admin)}
                            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1 transition cursor-pointer shadow-md active:scale-95"
                            title="Aprovar Nova Senha Solicitada"
                          >
                            <Key className="w-3.5 h-3.5" /> Aprovar Senha
                          </button>
                          <button
                            onClick={() => openModal('recusar_reset', admin)}
                            className="px-2.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded-xl text-xs font-bold transition cursor-pointer"
                            title="Recusar Solicitação de Troca de Senha"
                          >
                            Recusar
                          </button>
                        </>
                      )}

                      {/* SE APROVADO: BLOQUEAR */}
                      {admin.status === 'aprovado' && (
                        <button
                          onClick={() => openModal('bloquear', admin)}
                          className="px-2.5 py-1.5 bg-neutral-900 hover:bg-red-500/15 text-neutral-400 hover:text-red-300 border border-neutral-800 hover:border-red-500/30 rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                          title="Bloquear Acesso"
                        >
                          <Lock className="w-3.5 h-3.5" /> Bloquear
                        </button>
                      )}

                      {/* SE BLOQUEADO: DESBLOQUEAR */}
                      {admin.status === 'bloqueado' && (
                        <button
                          onClick={() => openModal('desbloquear', admin)}
                          className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 rounded-xl text-xs font-black uppercase flex items-center gap-1 transition cursor-pointer"
                          title="Desbloquear e Reativar Conta"
                        >
                          <Unlock className="w-3.5 h-3.5" /> Desbloquear
                        </button>
                      )}

                      {/* BOTÕES DE FERRAMENTAS */}
                      <button
                        onClick={() => openModal('limite', admin)}
                        className="px-2.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                        title="Ajustar Cota / Limite de Campeonatos"
                      >
                        <Trophy className="w-3.5 h-3.5 text-orange-400" />
                        <span className="hidden sm:inline">Cota</span>
                      </button>

                      <button
                        onClick={() => openModal('senha', admin)}
                        className="px-2.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                        title="Redefinir Senha do Organizador"
                      >
                        <Key className="w-3.5 h-3.5 text-amber-400" />
                        <span className="hidden sm:inline">Senha</span>
                      </button>

                      <button
                        onClick={() => openModal('editar', admin)}
                        className="px-2.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                        title="Editar Cadastro"
                      >
                        <Edit className="w-3.5 h-3.5 text-neutral-400" />
                        <span className="hidden sm:inline">Editar</span>
                      </button>

                      <button
                        onClick={() => openModal('detalhes', admin)}
                        className="px-2.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1"
                        title="Ver Detalhes 360 / Campeonatos e Inscrições"
                      >
                        <Eye className="w-3.5 h-3.5 text-cyan-400" />
                        <span className="hidden sm:inline">360°</span>
                      </button>
                    </div>
                  </div>

                  {/* Grid de Informações: Contatos e Métricas (Sem Scrollbar) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-0.5 text-xs">
                    {/* E-mail */}
                    <div className="flex items-center gap-2.5 p-3 rounded-xl bg-neutral-900/60 border border-neutral-850">
                      <Mail className="w-4 h-4 text-neutral-500 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-[10px] text-neutral-500 uppercase tracking-wider block font-bold">E-mail</span>
                        <span className="text-neutral-200 truncate block text-xs font-medium" title={admin.email}>{admin.email}</span>
                      </div>
                    </div>

                    {/* Telefone */}
                    <div className="flex items-center gap-2.5 p-3 rounded-xl bg-neutral-900/60 border border-neutral-850">
                      <Phone className="w-4 h-4 text-neutral-500 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-[10px] text-neutral-500 uppercase tracking-wider block font-bold">Telefone / WhatsApp</span>
                        <span className="text-neutral-200 truncate block text-xs font-medium">{admin.telefone || 'Não informado'}</span>
                      </div>
                    </div>

                    {/* Cota de Eventos */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-neutral-900/60 border border-neutral-850">
                      <div>
                        <span className="text-[10px] text-neutral-500 uppercase tracking-wider block font-bold flex items-center gap-1">
                          <Trophy className="w-3 h-3 text-orange-400" /> Cota de Eventos
                        </span>
                        <span className="text-xs font-mono font-bold text-white mt-0.5 block">
                          <strong className={admin.totalCampeonatos >= admin.limiteCampeonatos ? 'text-amber-400' : 'text-white'}>
                            {admin.totalCampeonatos}
                          </strong>
                          <span className="text-neutral-500"> / </span>
                          <span className="text-neutral-300">{admin.limiteCampeonatos} permitido{admin.limiteCampeonatos > 1 ? 's' : ''}</span>
                        </span>
                      </div>
                      <div className="text-[10px] text-neutral-400 font-bold px-2 py-0.5 rounded bg-neutral-800">
                        {admin.limiteCampeonatos - admin.totalCampeonatos > 0
                          ? `${admin.limiteCampeonatos - admin.totalCampeonatos} disp.`
                          : 'Esgotado'}
                      </div>
                    </div>

                    {/* Inscrições */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-neutral-900/60 border border-neutral-850">
                      <div>
                        <span className="text-[10px] text-neutral-500 uppercase tracking-wider block font-bold flex items-center gap-1">
                          <Users className="w-3 h-3 text-cyan-400" /> Total Inscrições
                        </span>
                        <span className="text-xs font-mono font-black text-white mt-0.5 block">
                          {admin.totalInscricoes} atletas
                        </span>
                      </div>
                      <span className="text-[10px] text-emerald-400 font-bold px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20">
                        {admin.totalInscricoesPagas} pagas
                      </span>
                    </div>
                  </div>

                  {/* Avisos de Rejeição ou Bloqueio se houver */}
                  {admin.motivoRejeicao && admin.status === 'rejeitado' && (
                    <div className="p-3 bg-red-950/30 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                      <span><strong>Motivo da Rejeição:</strong> {admin.motivoRejeicao}</span>
                    </div>
                  )}
                  {admin.motivoBloqueio && admin.status === 'bloqueado' && (
                    <div className="p-3 bg-red-950/30 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-red-400 shrink-0" />
                      <span><strong>Motivo do Bloqueio:</strong> {admin.motivoBloqueio}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            /* ========================================================================= */
            /* MODO 2: TABELA COMPACTA OTIMIZADA (SEM ESTOURAR A TELA / SEM SCROLLBAR) */
            /* ========================================================================= */
            <div className="border border-neutral-850 rounded-2xl bg-[#0c0c0c] overflow-hidden">
              <table className="w-full text-left text-xs text-neutral-300">
                <thead className="bg-[#141414] text-neutral-400 uppercase text-[10px] font-black tracking-wider border-b border-neutral-850">
                  <tr>
                    <th className="py-3 px-3 sm:px-4">Organizador & Projeto</th>
                    <th className="py-3 px-3 sm:px-4 hidden md:table-cell">Contato</th>
                    <th className="py-3 px-3 sm:px-4 text-center">Status</th>
                    <th className="py-3 px-3 sm:px-4 text-center">Cota / Insc.</th>
                    <th className="py-3 px-3 sm:px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-850/60">
                  {filteredAdmins.map((admin) => (
                    <tr key={admin.id} className="hover:bg-neutral-900/40 transition">
                      {/* Organizador e Projeto */}
                      <td className="py-3.5 px-3 sm:px-4">
                        <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                          <span>{admin.nome}</span>
                          {admin.temNovaSenhaPendente && (
                            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping inline-block" title="Nova senha solicitada" />
                          )}
                        </div>
                        <div className="text-[10px] text-neutral-400 font-mono mt-0.5">
                          CPF: {formatCPF(admin.cpf)}
                        </div>
                        {admin.projetoNome && (
                          <div className="text-[10px] text-orange-400 font-semibold mt-0.5">
                            🥋 {admin.projetoNome}
                          </div>
                        )}
                      </td>

                      {/* Contato (E-mail e Telefone) */}
                      <td className="py-3.5 px-3 sm:px-4 hidden md:table-cell">
                        <div className="text-[11px] text-neutral-300 flex items-center gap-1 truncate max-w-[220px]" title={admin.email}>
                          <Mail className="w-3 h-3 text-neutral-500 shrink-0" />
                          <span className="truncate">{admin.email}</span>
                        </div>
                        {admin.telefone && (
                          <div className="text-[10px] text-neutral-400 flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-neutral-500 shrink-0" />
                            <span>{admin.telefone}</span>
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3 sm:px-4 text-center">
                        {getStatusBadge(admin.status)}
                        {admin.temNovaSenhaPendente && (
                          <div className="text-[9px] text-amber-400 font-bold mt-1">
                            Senha Pendente
                          </div>
                        )}
                      </td>

                      {/* Cota e Inscrições */}
                      <td className="py-3.5 px-3 sm:px-4 text-center">
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-neutral-900 border border-neutral-800 text-[11px] font-mono font-bold">
                          <Trophy className="w-3 h-3 text-orange-400" />
                          <span className={admin.totalCampeonatos >= admin.limiteCampeonatos ? 'text-amber-400 font-black' : 'text-white'}>
                            {admin.totalCampeonatos}
                          </span>
                          <span className="text-neutral-500">/</span>
                          <span className="text-neutral-300">{admin.limiteCampeonatos}</span>
                        </div>
                        <div className="text-[10px] text-neutral-400 mt-1">
                          <strong className="text-white">{admin.totalInscricoes}</strong> insc. <span className="text-emerald-400">({admin.totalInscricoesPagas} pagas)</span>
                        </div>
                      </td>

                      {/* Ações de Governança */}
                      <td className="py-3.5 px-3 sm:px-4 text-right">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          {/* SE PENDENTE */}
                          {admin.status === 'pendente' && (
                            <>
                              <button
                                onClick={() => openModal('aprovar', admin)}
                                className="px-2 py-1 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 transition cursor-pointer"
                                title="Aprovar Cadastro"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Aprovar
                              </button>
                              <button
                                onClick={() => openModal('rejeitar', admin)}
                                className="px-2 py-1 bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 transition cursor-pointer"
                                title="Rejeitar Cadastro"
                              >
                                <XCircle className="w-3 h-3" /> Rejeitar
                              </button>
                            </>
                          )}

                          {/* SE SENHA PENDENTE */}
                          {admin.temNovaSenhaPendente && (
                            <>
                              <button
                                onClick={() => openModal('aprovar_reset', admin)}
                                className="px-2 py-1 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-[10px] font-black uppercase flex items-center gap-1 transition cursor-pointer shadow-sm active:scale-95"
                                title="Aprovar Nova Senha"
                              >
                                <Key className="w-3 h-3" /> Aprovar Senha
                              </button>
                              <button
                                onClick={() => openModal('recusar_reset', admin)}
                                className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded-lg text-[10px] font-bold transition cursor-pointer active:scale-95"
                                title="Recusar Solicitação de Troca de Senha"
                              >
                                Recusar
                              </button>
                            </>
                          )}

                          {/* SE APROVADO: BLOQUEAR */}
                          {admin.status === 'aprovado' && (
                            <button
                              onClick={() => openModal('bloquear', admin)}
                              className="p-1.5 bg-neutral-900 hover:bg-red-500/15 text-neutral-400 hover:text-red-300 border border-neutral-800 rounded-lg transition cursor-pointer"
                              title="Bloquear Acesso"
                            >
                              <Lock className="w-3 h-3" />
                            </button>
                          )}

                          {/* SE BLOQUEADO: DESBLOQUEAR */}
                          {admin.status === 'bloqueado' && (
                            <button
                              onClick={() => openModal('desbloquear', admin)}
                              className="px-2 py-1 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 transition cursor-pointer"
                              title="Desbloquear Acesso"
                            >
                              <Unlock className="w-3 h-3" />
                            </button>
                          )}

                          {/* FERRAMENTAS */}
                          <button
                            onClick={() => openModal('limite', admin)}
                            className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-lg transition cursor-pointer"
                            title="Ajustar Cota de Campeonatos"
                          >
                            <Trophy className="w-3 h-3 text-orange-400" />
                          </button>

                          <button
                            onClick={() => openModal('senha', admin)}
                            className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-lg transition cursor-pointer"
                            title="Redefinir Senha do Organizador"
                          >
                            <Key className="w-3 h-3 text-amber-400" />
                          </button>

                          <button
                            onClick={() => openModal('editar', admin)}
                            className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-lg transition cursor-pointer"
                            title="Editar Cadastro"
                          >
                            <Edit className="w-3 h-3 text-neutral-400" />
                          </button>

                          <button
                            onClick={() => openModal('detalhes', admin)}
                            className="p-1.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-lg transition cursor-pointer"
                            title="Ver Detalhes 360"
                          >
                            <Eye className="w-3 h-3 text-cyan-400" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* VIEW: LOGS DE AUDITORIA */}
      {activeView === 'logs' && (
        <div className="bg-[#141414] border border-neutral-850 p-6 rounded-3xl space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-900 pb-3">
            <div>
              <span className="text-xs font-black text-white uppercase tracking-wider block">
                Histórico & Auditoria de Ações do Ecossistema
              </span>
              <p className="text-[10px] text-neutral-400 mt-0.5">
                Rastreabilidade de aprovações, recusas, bloqueios, alterações de cota, cupons e logins.
              </p>
            </div>
            <button
              onClick={fetchLogs}
              className="px-3 py-1.5 bg-neutral-850 hover:bg-neutral-800 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${logsLoading ? 'animate-spin' : ''}`} /> Atualizar Logs
            </button>
          </div>

          {logsLoading ? (
            <div className="py-12 text-center text-neutral-400">
              <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-orange-500" />
              Carregando registros de auditoria...
            </div>
          ) : logs.length === 0 ? (
            <div className="py-12 text-center text-neutral-500 bg-[#0c0c0c] border border-neutral-850 rounded-2xl">
              Nenhum registro de auditoria disponível no momento.
            </div>
          ) : (
            <>
              {/* Visualização Mobile em Cards (sem rolagem horizontal) */}
              <div className="space-y-2.5 sm:hidden">
                {logs.map((log) => (
                  <div key={log.id} className="bg-[#0c0c0c] border border-neutral-850 rounded-xl p-3 text-xs space-y-1.5 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-neutral-850 text-neutral-200 border border-neutral-750 font-bold text-[10px]">
                        {log.acao}
                      </span>
                      <span className="text-[10px] text-neutral-500 font-mono">
                        {log.createdAt ? new Date(log.createdAt).toLocaleString('pt-BR') : '—'}
                      </span>
                    </div>
                    <div className="text-white font-bold text-xs">
                      {log.adminNome || log.adminId || 'Sistema'}
                    </div>
                    {log.detalhe && (
                      <p className="text-neutral-300 text-[11px] leading-relaxed">
                        {log.detalhe}
                      </p>
                    )}
                    {log.ip && (
                      <div className="text-[10px] text-neutral-500 font-mono">
                        Origem: {log.ip}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Visualização Desktop em Tabela Estruturada (sem overflow desnecessário) */}
              <div className="hidden sm:block border border-neutral-850 rounded-2xl bg-[#0c0c0c] overflow-hidden">
                <table className="w-full text-left text-xs text-neutral-300">
                  <thead className="bg-[#141414] text-neutral-400 uppercase text-[10px] font-black tracking-wider border-b border-neutral-850">
                    <tr>
                      <th className="py-3 px-4">Data / Hora</th>
                      <th className="py-3 px-4">Ação</th>
                      <th className="py-3 px-4">Responsável</th>
                      <th className="py-3 px-4">Detalhes</th>
                      <th className="py-3 px-4">Origem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-850/60 font-mono text-[11px]">
                    {logs.map((log) => (
                      <tr key={log.id} className="hover:bg-neutral-900/40">
                        <td className="py-3 px-4 text-neutral-400 whitespace-nowrap">
                          {log.createdAt ? new Date(log.createdAt).toLocaleString('pt-BR') : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-neutral-850 text-neutral-200 border border-neutral-750 font-bold">
                            {log.acao}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-white font-sans font-bold">
                          {log.adminNome || log.adminId || 'Sistema'}
                        </td>
                        <td className="py-3 px-4 font-sans text-neutral-300">
                          {log.detalhe || '—'}
                        </td>
                        <td className="py-3 px-4 text-neutral-500 text-[10px]">
                          {log.ip || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE APROVAÇÃO */}
      {/* ========================================================================= */}
      {modalType === 'aprovar' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Aprovar Organizador</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              Você está prestes a aprovar o cadastro de <strong className="text-white">{selectedAdmin.nome}</strong> (CPF:{' '}
              {formatCPF(selectedAdmin.cpf)}). Após a aprovação, ele poderá realizar login e publicar eventos na plataforma.
            </p>

            <div className="bg-[#0c0c0c] border border-neutral-850 p-4 rounded-2xl space-y-2">
              <label className="text-[11px] font-black text-neutral-300 uppercase tracking-wider block">
                Cota Inicial de Campeonatos Permitidos:
              </label>
              <input
                type="number"
                min="1"
                max="50"
                value={limiteForm}
                onChange={(e) => setLimiteForm(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-full bg-[#141414] border border-neutral-800 rounded-xl px-3 py-2 text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[10px] text-neutral-500">
                Padrão: 1 campeonato. Você poderá aumentar este limite posteriormente na gestão.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                onClick={closeModal}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteAction}
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer"
              >
                Confirmar Aprovação
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL DE REJEIÇÃO */}
      {/* ========================================================================= */}
      {modalType === 'rejeitar' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-red-400">
                <XCircle className="w-5 h-5" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Rejeitar Cadastro</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              Informe a justificativa da recusa de <strong className="text-white">{selectedAdmin.nome}</strong>. Esta mensagem será exibida caso o solicitante tente efetuar login.
            </p>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-neutral-300 uppercase tracking-wider block">
                Motivo da Rejeição: <span className="text-red-400">*</span>
              </label>
              <textarea
                rows={3}
                value={motivoForm}
                onChange={(e) => setMotivoForm(e.target.value)}
                placeholder="Ex: Documentação incompleta, projeto esportivo não homologado, dados divergentes..."
                className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl p-3 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                onClick={closeModal}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteAction}
                className="px-5 py-2 bg-red-500 hover:bg-red-400 text-white font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer"
              >
                Confirmar Rejeição
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE BLOQUEIO */}
      {/* ========================================================================= */}
      {modalType === 'bloquear' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-red-400">
                <Lock className="w-5 h-5" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Bloquear Organizador</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              O bloqueio suspenderá imediatamente o acesso de <strong className="text-white">{selectedAdmin.nome}</strong> ao painel administrativo de campeonatos.
            </p>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-neutral-300 uppercase tracking-wider block">
                Motivo do Bloqueio: <span className="text-red-400">*</span>
              </label>
              <textarea
                rows={3}
                value={motivoForm}
                onChange={(e) => setMotivoForm(e.target.value)}
                placeholder="Ex: Irregularidade na condução de inscrições, descumprimento de prazos, conduta antidesportiva..."
                className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl p-3 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                onClick={closeModal}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteAction}
                className="px-5 py-2 bg-red-600 hover:bg-red-500 text-white font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer"
              >
                Confirmar Bloqueio
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE DESBLOQUEIO */}
      {/* ========================================================================= */}
      {modalType === 'desbloquear' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <Unlock className="w-5 h-5" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Desbloquear Organizador</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              Deseja reativar a conta de <strong className="text-white">{selectedAdmin.nome}</strong>? Ele voltará a ter acesso total à gestão dos seus campeonatos.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                onClick={closeModal}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteAction}
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer"
              >
                Confirmar Desbloqueio
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE AJUSTE DE COTA / LIMITE */}
      {/* ========================================================================= */}
      {modalType === 'limite' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-orange-400">
                <Trophy className="w-5 h-5" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Ajustar Cota de Eventos</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              Defina a quantidade máxima de campeonatos que <strong className="text-white">{selectedAdmin.nome}</strong> pode criar na plataforma.
            </p>

            <div className="bg-[#0c0c0c] border border-neutral-850 p-4 rounded-2xl space-y-2">
              <div className="flex items-center justify-between text-xs text-neutral-400 mb-1">
                <span>Eventos criados atualmente:</span>
                <span className="font-mono font-bold text-white">{selectedAdmin.totalCampeonatos}</span>
              </div>
              <label className="text-[11px] font-black text-neutral-300 uppercase tracking-wider block">
                Novo Limite Concedido:
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={limiteForm}
                onChange={(e) => setLimiteForm(Math.max(0, parseInt(e.target.value) || 0))}
                className="w-full bg-[#141414] border border-neutral-800 rounded-xl px-3 py-2 text-white font-mono font-bold focus:outline-none focus:border-orange-500"
              />
              <p className="text-[10px] text-neutral-500">
                Nota: Reduzir a cota não exclui os eventos já existentes do organizador.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                onClick={closeModal}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteAction}
                className="px-5 py-2 bg-orange-500 hover:bg-orange-400 text-white font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer"
              >
                Salvar Limite
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE REDEFINIÇÃO DE SENHA */}
      {/* ========================================================================= */}
      {modalType === 'senha' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-amber-400">
                <Key className="w-5 h-5" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Redefinir Senha</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              Defina uma nova senha de acesso para o organizador <strong className="text-white">{selectedAdmin.nome}</strong>.
            </p>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-neutral-300 uppercase tracking-wider block">
                Nova Senha (mínimo 6 dígitos): <span className="text-amber-400">*</span>
              </label>
              <input
                type="text"
                value={novaSenhaForm}
                onChange={(e) => setNovaSenhaForm(e.target.value)}
                placeholder="Digite a nova senha temporária..."
                className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                onClick={closeModal}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteAction}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer"
              >
                Definir Nova Senha
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE APROVAÇÃO DE NOVA SENHA */}
      {/* ========================================================================= */}
      {modalType === 'aprovar_reset' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-amber-500/40 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-amber-400">
                <Key className="w-5 h-5 animate-pulse" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Aprovar Nova Senha</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg transition cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-1.5 text-xs">
              <span className="font-black text-amber-300 uppercase tracking-wider block text-[11px]">
                Solicitação de Redefinição de Senha
              </span>
              <p className="text-neutral-300 leading-relaxed">
                O organizador <strong className="text-white">{selectedAdmin.nome}</strong> (CPF:{' '}
                {formatCPF(selectedAdmin.cpf)}) cadastrou uma nova proposta de senha.
              </p>
              {selectedAdmin.resetSolicitadoEm && (
                <p className="text-[10px] text-neutral-400 font-mono">
                  Solicitado em: {new Date(selectedAdmin.resetSolicitadoEm).toLocaleString('pt-BR')}
                </p>
              )}
            </div>

            <div className="space-y-1 text-xs text-neutral-300 leading-relaxed">
              <p className="font-bold text-neutral-200">Ao confirmar a aprovação:</p>
              <ul className="space-y-1 list-disc list-inside text-[11px] text-neutral-300">
                <li>A nova senha cadastrada pelo organizador se tornará a senha oficial.</li>
                <li>Todas as sessões anteriores ativas serão invalidadas por segurança.</li>
                <li>O organizador poderá efetuar login imediatamente com sua nova credencial.</li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={closeModal}
                disabled={actionLoading}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExecuteAction}
                disabled={actionLoading}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50 active:scale-95"
              >
                {actionLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Aprovando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Aprovar Solicitação</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE RECUSA DE NOVA SENHA */}
      {/* ========================================================================= */}
      {modalType === 'recusar_reset' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-red-500/40 rounded-3xl max-w-md w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-red-400">
                <XCircle className="w-5 h-5" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Recusar Solicitação de Senha</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg transition cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              Você está prestes a recusar o pedido de redefinição de senha de <strong className="text-white">{selectedAdmin.nome}</strong>.
            </p>

            <ul className="text-xs text-neutral-300 space-y-1 list-disc list-inside">
              <li>A senha pendente será <strong className="text-red-300">descartada</strong>.</li>
              <li>A senha anterior continuará <strong className="text-emerald-300">ativa e inalterada</strong>.</li>
            </ul>

            <div className="space-y-1.5">
              <label className="text-[11px] font-black text-neutral-300 uppercase tracking-wider block">
                Motivo da Recusa (opcional):
              </label>
              <textarea
                rows={2}
                value={motivoForm}
                onChange={(e) => setMotivoForm(e.target.value)}
                placeholder="Ex: Solicitação não confirmada pelo titular, divergência de contato..."
                className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl p-3 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                type="button"
                onClick={closeModal}
                disabled={actionLoading}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleExecuteAction}
                disabled={actionLoading}
                className="px-5 py-2 bg-red-600 hover:bg-red-500 text-white font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50 active:scale-95"
              >
                {actionLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Recusando...</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Recusar Solicitação</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE EDIÇÃO CADASTRAL */}
      {/* ========================================================================= */}
      {modalType === 'editar' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-lg w-full p-6 space-y-5 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3">
              <div className="flex items-center gap-2 text-white">
                <Edit className="w-5 h-5 text-orange-500" />
                <h4 className="text-base font-black text-white uppercase tracking-wider">Editar Cadastro do Organizador</h4>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block mb-1">
                  Nome Completo:
                </label>
                <input
                  type="text"
                  value={editForm.nome}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      nome: e.target.value
                        .replace(/[^a-zA-ZáàâãéèêíïóôõöúçñÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ\s]/g, '')
                        .toUpperCase(),
                    })
                  }
                  className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500 uppercase font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block mb-1">
                    E-mail:
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block mb-1">
                    Telefone / WhatsApp:
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: (98) 9 7014-9967"
                    value={editForm.telefone}
                    onChange={(e) => setEditForm({ ...editForm, telefone: formatWhatsApp(e.target.value) })}
                    maxLength={16}
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block mb-1">
                    Projeto / Equipe:
                  </label>
                  <input
                    type="text"
                    value={editForm.projetoNome}
                    onChange={(e) => setEditForm({ ...editForm, projetoNome: e.target.value })}
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block mb-1">
                    Data de Nascimento:
                  </label>
                  <input
                    type="date"
                    value={editForm.dataNascimento}
                    onChange={(e) => setEditForm({ ...editForm, dataNascimento: e.target.value })}
                    className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-neutral-400 uppercase tracking-wider block mb-1">
                  Limite de Campeonatos:
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={editForm.limiteCampeonatos}
                  onChange={(e) => setEditForm({ ...editForm, limiteCampeonatos: parseInt(e.target.value) || 0 })}
                  className="w-full bg-[#0c0c0c] border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-850">
              <button
                onClick={closeModal}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteAction}
                className="px-5 py-2 bg-orange-500 hover:bg-orange-400 text-white font-black uppercase text-xs rounded-xl shadow-lg transition cursor-pointer"
              >
                Salvar Alterações
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DETALHES 360 */}
      {/* ========================================================================= */}
      {modalType === 'detalhes' && selectedAdmin && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col p-6 space-y-4 text-left shadow-2xl animate-scale-in">
            <div className="flex items-center justify-between border-b border-neutral-850 pb-3 shrink-0">
              <div>
                <h4 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                  <Eye className="w-5 h-5 text-cyan-400" />
                  Dossiê 360: {selectedAdmin.nome}
                </h4>
                <p className="text-[10px] text-neutral-400 mt-0.5 font-mono">
                  ID: {selectedAdmin.id} | CPF: {formatCPF(selectedAdmin.cpf)}
                </p>
              </div>
              <button onClick={closeModal} className="text-neutral-400 hover:text-white p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 pr-1">
              {/* SOLICITAÇÃO DE SENHA PENDENTE DE APROVAÇÃO */}
              {selectedAdmin.temNovaSenhaPendente && (
                <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <Key className="w-5 h-5 text-amber-400 animate-pulse shrink-0" />
                      <div>
                        <h5 className="text-xs font-black text-amber-300 uppercase tracking-wider">
                          Solicitação de Redefinição de Senha Aguardando Aprovação
                        </h5>
                        <p className="text-[11px] text-neutral-300 mt-0.5 leading-relaxed">
                          O organizador já cadastrou uma nova senha. Sua ação é apenas autorizar ou recusar a alteração.
                        </p>
                        {selectedAdmin.resetSolicitadoEm && (
                          <p className="text-[10px] text-neutral-400 font-mono mt-1">
                            Solicitado em: {new Date(selectedAdmin.resetSolicitadoEm).toLocaleString('pt-BR')}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openModal('aprovar_reset', selectedAdmin)}
                        className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-xs rounded-xl shadow-md transition cursor-pointer flex items-center gap-1.5 active:scale-95"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aprovar Solicitação
                      </button>
                      <button
                        type="button"
                        onClick={() => openModal('recusar_reset', selectedAdmin)}
                        className="px-3.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-red-400 border border-neutral-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 active:scale-95"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Recusar Solicitação
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* STATUS & IDENTIFICAÇÃO */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-[#0c0c0c] border border-neutral-850 p-4 rounded-2xl">
                <div>
                  <span className="text-[10px] font-black text-neutral-500 uppercase block">Status</span>
                  <div className="mt-1">{getStatusBadge(selectedAdmin.status)}</div>
                </div>
                <div>
                  <span className="text-[10px] font-black text-neutral-500 uppercase block">Cota de Eventos</span>
                  <span className="text-sm font-black text-white mt-1 block">
                    {selectedAdmin.totalCampeonatos} / {selectedAdmin.limiteCampeonatos}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-black text-neutral-500 uppercase block">E-mail</span>
                  <span className="text-neutral-300 mt-1 block truncate" title={selectedAdmin.email}>
                    {selectedAdmin.email}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-black text-neutral-500 uppercase block">Telefone</span>
                  <span className="text-neutral-300 mt-1 block">{selectedAdmin.telefone || '—'}</span>
                </div>
              </div>

              {/* EVENTOS DESTE ORGANIZADOR */}
              <div className="space-y-2">
                <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-orange-400" /> Campeonatos Vinculados (
                  {detailsData?.campeonatos?.length ?? selectedAdmin.totalCampeonatos})
                </span>

                {detailsLoading ? (
                  <div className="py-6 text-center text-neutral-500">Carregando eventos...</div>
                ) : !detailsData?.campeonatos || detailsData.campeonatos.length === 0 ? (
                  <div className="p-4 bg-[#0c0c0c] border border-neutral-850 rounded-2xl text-xs text-neutral-500 text-center">
                    Nenhum campeonato criado por este organizador até o momento.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {detailsData.campeonatos.map((champ: any) => (
                      <div
                        key={champ.id}
                        className="bg-[#0c0c0c] border border-neutral-850 p-3 rounded-2xl flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-white">{champ.nome || champ.title || champ.titulo}</div>
                          <div className="text-[10px] text-neutral-400 mt-0.5">
                            Data: {champ.data || champ.date || '—'} | Local: {champ.local || champ.location || '—'}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-neutral-850 text-neutral-300 border border-neutral-750">
                          {champ.status || 'aberto'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* INSCRIÇÕES VINCULADAS */}
              <div className="space-y-2">
                <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-cyan-400" /> Atletas Inscritos nos Eventos (
                  {detailsData?.inscricoes?.length ?? selectedAdmin.totalInscricoes})
                </span>

                {detailsLoading ? (
                  <div className="py-6 text-center text-neutral-500">Carregando inscrições...</div>
                ) : !detailsData?.inscricoes || detailsData.inscricoes.length === 0 ? (
                  <div className="p-4 bg-[#0c0c0c] border border-neutral-850 rounded-2xl text-xs text-neutral-500 text-center">
                    Nenhuma inscrição registrada nos campeonatos deste organizador.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 border border-neutral-850 rounded-2xl bg-[#0c0c0c] p-2">
                    {detailsData.inscricoes.map((ins: any) => (
                      <div
                        key={ins.id}
                        className="p-2 hover:bg-neutral-900 rounded-xl flex items-center justify-between text-[11px]"
                      >
                        <div>
                          <span className="font-bold text-white">{ins.atletaNome || ins.nome}</span>
                          <span className="text-neutral-500 text-[10px] ml-2 font-mono">
                            {ins.categoria || 'Geral'}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                            String(ins.statusPagamento || ins.status).toLowerCase() === 'pago'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                          }`}
                        >
                          {ins.statusPagamento || ins.status || 'pendente'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end pt-3 border-t border-neutral-850 shrink-0">
              <button
                onClick={closeModal}
                className="px-5 py-2 bg-neutral-850 hover:bg-neutral-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE AUDITORIA E REPARO DE ISOLAMENTO */}
      {isolationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#141414] border border-neutral-800 rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-neutral-850 flex items-center justify-between gap-3 bg-neutral-900/50">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-orange-500/10 border border-orange-500/30 rounded-2xl text-orange-400">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                    Auditoria Central de Isolamento e Governança
                  </h3>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    Verificação e validação estrita de escopo por organizador (Shield Fail-Closed).
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsolationModalOpen(false)}
                className="p-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {isolationAuditLoading ? (
                <div className="py-16 text-center space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-orange-500 mx-auto" />
                  <p className="text-xs text-neutral-400 font-bold uppercase tracking-wider">
                    Analisando banco de dados, escopo e vínculos canônicos...
                  </p>
                </div>
              ) : isolationAuditError ? (
                <div className="p-4 bg-red-950/40 border border-red-800/60 rounded-2xl text-red-300 text-xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>{isolationAuditError}</span>
                  </div>
                  <button
                    onClick={runIsolationAudit}
                    className="px-3 py-1 bg-red-850 hover:bg-red-800 text-white rounded-lg font-bold text-[11px] transition cursor-pointer"
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : isolationAuditResult ? (
                <>
                  {/* Status Geral Banner */}
                  <div
                    className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${
                      isolationAuditResult.statusGeral === 'INTEGRO'
                        ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                        : 'bg-amber-950/30 border-amber-500/30 text-amber-300'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {isolationAuditResult.statusGeral === 'INTEGRO' ? (
                        <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0" />
                      )}
                      <div>
                        <span className="text-xs font-black uppercase tracking-wider block">
                          Status Geral: {isolationAuditResult.statusGeral === 'INTEGRO' ? '✅ ÍNTEGRO' : '⚠️ INCONSISTÊNCIAS'}
                        </span>
                        <p className="text-[11px] opacity-90 mt-0.5">
                          {isolationAuditResult.resumo}
                        </p>
                      </div>
                    </div>
                    {isolationAuditResult.statusGeral !== 'INTEGRO' && (
                      <button
                        onClick={handleRunIsolationRepair}
                        disabled={isolationRepairLoading}
                        className="px-3.5 py-2 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 shrink-0 shadow-md disabled:opacity-50"
                      >
                        <Wrench className={`w-3.5 h-3.5 ${isolationRepairLoading ? 'animate-spin' : ''}`} />
                        <span>{isolationRepairLoading ? 'Corrigindo...' : '🔧 Corrigir Inconsistências'}</span>
                      </button>
                    )}
                  </div>

                  {/* Grid de Métricas */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-[#0c0c0c] border border-neutral-850 p-3.5 rounded-2xl">
                      <span className="text-[10px] font-black text-neutral-500 uppercase tracking-widest block">Total Organizadores</span>
                      <span className="text-xl font-black text-white mt-1 block">{isolationAuditResult.totalOrganizadores}</span>
                    </div>
                    <div className="bg-[#0c0c0c] border border-neutral-850 p-3.5 rounded-2xl">
                      <span className="text-[10px] font-black text-neutral-500 uppercase tracking-widest block">Total Campeonatos</span>
                      <span className="text-xl font-black text-white mt-1 block">{isolationAuditResult.totalCampeonatos}</span>
                    </div>
                    <div className="bg-[#0c0c0c] border border-emerald-500/20 p-3.5 rounded-2xl">
                      <span className="text-[10px] font-black text-emerald-400 uppercase tracking-widest block">Vinculados a Terceiros</span>
                      <span className="text-xl font-black text-emerald-300 mt-1 block">{isolationAuditResult.campeonatosCorretamenteVinculados}</span>
                    </div>
                    <div className="bg-[#0c0c0c] border border-cyan-500/20 p-3.5 rounded-2xl">
                      <span className="text-[10px] font-black text-cyan-400 uppercase tracking-widest block">Administração Geral</span>
                      <span className="text-xl font-black text-cyan-300 mt-1 block">{isolationAuditResult.campeonatosAdminGeral}</span>
                    </div>
                  </div>

                  {/* Relatório de Reparo Recente */}
                  {isolationRepairResult && (
                    <div className="p-4 bg-neutral-900 border border-neutral-750 rounded-2xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase text-white flex items-center gap-1.5">
                          <Wrench className="w-4 h-4 text-orange-400" /> Resultado do Reparo Determinístico
                        </span>
                        <span className="text-[11px] text-neutral-400">
                          {isolationRepairResult.totalCorrigidos} corrigido(s) • {isolationRepairResult.totalBloqueados} bloqueado(s) por ambiguidade
                        </span>
                      </div>
                      {isolationRepairResult.correcoes.length > 0 && (
                        <div className="space-y-1">
                          {isolationRepairResult.correcoes.map((c: any, idx: number) => (
                            <div key={idx} className="p-2 bg-neutral-950 rounded-xl text-[11px] text-emerald-400 flex items-center justify-between">
                              <span>{c.descricao}</span>
                              <span className="text-neutral-500 font-mono text-[10px]">ID: {c.champId}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {isolationRepairResult.bloqueados.length > 0 && (
                        <div className="space-y-1">
                          {isolationRepairResult.bloqueados.map((b: any, idx: number) => (
                            <div key={idx} className="p-2 bg-red-950/30 border border-red-800/40 rounded-xl text-[11px] text-red-300">
                              <span className="font-bold">Bloqueado por ambiguidade (ID: {b.champId}):</span> {b.motivo}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Lista de Inconsistências Encontradas */}
                  {isolationAuditResult.inconsistencias.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-400" /> Inconsistências Detectadas ({isolationAuditResult.inconsistencias.length})
                        </span>
                        <span className="text-[10px] text-neutral-400">
                          Regra de correção: estritamente determinística (sem suposições).
                        </span>
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-1.5 border border-neutral-850 rounded-2xl bg-[#0c0c0c] p-2.5">
                        {isolationAuditResult.inconsistencias.map((item: any, idx: number) => (
                          <div
                            key={idx}
                            className="p-3 bg-neutral-900/60 border border-neutral-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono">
                                  {item.tipo}
                                </span>
                                <span className="text-neutral-500 font-mono text-[10px]">Alvo: {item.id}</span>
                              </div>
                              <p className="text-neutral-300 text-[11px]">{item.descricao}</p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[9px] font-black uppercase self-start sm:self-auto shrink-0 ${
                                item.corrigivel
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : 'bg-red-500/10 text-red-400 border border-red-500/20'
                              }`}
                            >
                              {item.corrigivel ? '🔧 Corrigível Auto' : '⚠️ Requer Manual'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-neutral-850 flex items-center justify-between bg-neutral-900/40">
              <button
                onClick={runIsolationAudit}
                disabled={isolationAuditLoading}
                className="px-4 py-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isolationAuditLoading ? 'animate-spin' : ''}`} />
                <span>Re-verificar Auditoria</span>
              </button>
              <div className="flex items-center gap-2">
                {isolationAuditResult && isolationAuditResult.statusGeral !== 'INTEGRO' && (
                  <button
                    onClick={handleRunIsolationRepair}
                    disabled={isolationRepairLoading || isolationAuditLoading}
                    className="px-4 py-2 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 shadow-md disabled:opacity-50"
                  >
                    <Wrench className={`w-3.5 h-3.5 ${isolationRepairLoading ? 'animate-spin' : ''}`} />
                    <span>{isolationRepairLoading ? 'Corrigindo...' : '🔧 Corrigir Inconsistências'}</span>
                  </button>
                )}
                <button
                  onClick={() => setIsolationModalOpen(false)}
                  className="px-5 py-2 bg-neutral-850 hover:bg-neutral-800 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
