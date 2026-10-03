import React, { useState, useMemo, useEffect } from 'react';
import {
  Calendar,
  Clock,
  User as UserIcon,
  Phone,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Search,
  Filter,
  Trash2,
  ExternalLink,
  MessageSquare,
  Shield,
  Layers,
  RefreshCw,
  Ban,
  Archive,
  CreditCard,
  Users,
  Check,
  AlertTriangle,
  RotateCcw,
  Unlock,
  Printer,
  CalendarDays,
  Info,
} from 'lucide-react';
import {
  User,
  ClassUnit,
  Professor,
  TrainingSchedule,
  AulaExperimental,
} from '../types';
import { getAuthHeaders } from '../utils/authHeaders';
import { maskCPF } from '../utils/cpfUtils';
import CarteirinhaCoringaCard, {
  CarteirinhaCoringaData,
  printCarteirinhaCoringaHtml,
} from './CarteirinhaCoringaCard';

interface Props {
  currentUser: User;
  turmas: ClassUnit[];
  trainingSchedules: TrainingSchedule[];
  professores: Professor[];
  aulasExperimentais: AulaExperimental[];
  onUpdateAulasExperimentais: (
    aulas: AulaExperimental[] | ((prev: AulaExperimental[]) => AulaExperimental[])
  ) => void;
  onExcluirAulaExperimental?: (id: string) => Promise<boolean | void> | void;
  onUpdateSchedules: (
    schedules: TrainingSchedule[] | ((prev: TrainingSchedule[]) => TrainingSchedule[])
  ) => void;
}

export interface CompetidorExperimental {
  cpf: string;
  nome: string;
  whatsapp?: string;
  email?: string;
  isMenor?: boolean;
  responsavelNome?: string;
  responsavelCpf?: string;
  responsavelTelefone?: string;
  totalPresencas: number;
  faltasConsecutivas: number;
  status: 'ativo' | 'banido' | 'arquivado';
  banidoEm?: string;
  motivoBanimento?: string;
  datasPresenca: string[];
}

export default function AgendaAulasExperimentaisPane({
  currentUser,
  turmas,
  trainingSchedules,
  professores,
  aulasExperimentais,
  onUpdateAulasExperimentais,
  onExcluirAulaExperimental,
  onUpdateSchedules,
}: Props) {
  const [activeSubTab, setActiveSubTab] = useState<
    'confirmacao' | 'confirmados' | 'cancelados' | 'banidos' | 'arquivados' | 'coringas' | 'inscritos'
  >('confirmacao');

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDateFilter, setSelectedDateFilter] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Carteirinhas Coringa e Competidores carregados da API
  const [carteirinhasCoringa, setCarteirinhasCoringa] = useState<CarteirinhaCoringaData[]>([]);
  const [competidores, setCompetidores] = useState<CompetidorExperimental[]>([]);

  // Modal: Aprovar e Vincular Coringa
  const [selectedAulaForAprovacao, setSelectedAulaForAprovacao] = useState<any | null>(null);
  const [selectedCoringaId, setSelectedCoringaId] = useState<string>('');
  const [isSubmittingAprovacao, setIsSubmittingAprovacao] = useState(false);

  // Modal: Reverter Cancelamento Manual
  const [selectedAulaForReversao, setSelectedAulaForReversao] = useState<any | null>(null);
  const [reversaoMotivo, setReversaoMotivo] = useState('');
  const [isSubmittingReversao, setIsSubmittingReversao] = useState(false);

  // Modal: Desbanir Competidor
  const [selectedCompetidorForDesbanir, setSelectedCompetidorForDesbanir] = useState<CompetidorExperimental | null>(null);
  const [isSubmittingDesbanir, setIsSubmittingDesbanir] = useState(false);

  // Modal: Histórico de Presenças do Competidor
  const [viewingHistoricoCompetidor, setViewingHistoricoCompetidor] = useState<CompetidorExperimental | null>(null);

  // Identifica se usuário é Yuri Cruz / Admin Geral
  const isMasterAdmin = useMemo(() => {
    if (!currentUser) return false;
    if (currentUser.tipo === 'admin') return true;
    const email = String(currentUser.email || '').toLowerCase().trim();
    if (email === 'admin@admin.com' || email === 'acbjj@acbjj.com.br' || email.includes('yuri')) return true;
    if (String(currentUser.id) === '349' || String(currentUser.uid) === '1' || currentUser.uid === 'usr-admin') return true;
    return false;
  }, [currentUser]);

  // Carrega estado fresco do módulo via API
  const fetchModuleData = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/cloudsql/aulas-experimentais', {
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (data.success) {
        if (Array.isArray(data.aulasExperimentais)) {
          onUpdateAulasExperimentais(data.aulasExperimentais);
        }
        if (Array.isArray(data.carteirinhasCoringa)) {
          setCarteirinhasCoringa(data.carteirinhasCoringa);
        }
        if (Array.isArray(data.competidores)) {
          setCompetidores(data.competidores);
        }
      }
    } catch (err) {
      console.warn('Erro ao carregar aulas experimentais:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchModuleData();
  }, []);

  // Lista local mesclada com aulasExperimentais
  const allAulas = useMemo(() => {
    return aulasExperimentais || [];
  }, [aulasExperimentais]);

  // Agrupamentos por Sub-Áreas
  const aulasPendentes = useMemo(() => {
    return allAulas.filter((a) => (a.status || 'pendente').toLowerCase() === 'pendente');
  }, [allAulas]);

  const aulasConfirmadas = useMemo(() => {
    return allAulas.filter((a) => {
      const s = (a.status || '').toLowerCase();
      return s === 'confirmado' || s === 'concluido';
    });
  }, [allAulas]);

  const aulasCanceladas = useMemo(() => {
    return allAulas.filter((a) => (a.status || '').toLowerCase() === 'cancelado');
  }, [allAulas]);

  const competidoresBanidos = useMemo(() => {
    return competidores.filter((c) => c.status === 'banido');
  }, [competidores]);

  const aulasArquivadas = useMemo(() => {
    return allAulas.filter((a) => (a.status || '').toLowerCase() === 'arquivado');
  }, [allAulas]);

  // Filtro de busca na aba ativa
  const filteredItems = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();

    const matchesSearch = (item: any) => {
      if (!term) return true;
      const matchNome = (item.nome || '').toLowerCase().includes(term);
      const matchCpf = (item.cpf || '').toLowerCase().includes(term);
      const matchTurma = (item.turma || item.turmaNome || '').toLowerCase().includes(term);
      const matchPhone = (item.whatsapp || item.telefone || '').toLowerCase().includes(term);
      return matchNome || matchCpf || matchTurma || matchPhone;
    };

    const matchesDate = (item: any) => {
      if (!selectedDateFilter) return true;
      return (item.dataAula || item.data || '').includes(selectedDateFilter);
    };

    if (activeSubTab === 'confirmacao') {
      return aulasPendentes.filter((a) => matchesSearch(a) && matchesDate(a));
    }
    if (activeSubTab === 'confirmados') {
      return aulasConfirmadas.filter((a) => matchesSearch(a) && matchesDate(a));
    }
    if (activeSubTab === 'cancelados') {
      return aulasCanceladas.filter((a) => matchesSearch(a) && matchesDate(a));
    }
    if (activeSubTab === 'banidos') {
      return competidoresBanidos.filter((c) => {
        if (!term) return true;
        return (c.nome || '').toLowerCase().includes(term) || (c.cpf || '').toLowerCase().includes(term);
      });
    }
    if (activeSubTab === 'arquivados') {
      return aulasArquivadas.filter((a) => matchesSearch(a) && matchesDate(a));
    }
    if (activeSubTab === 'inscritos') {
      return competidores.filter((c) => {
        if (!term) return true;
        return (
          (c.nome || '').toLowerCase().includes(term) ||
          (c.cpf || '').toLowerCase().includes(term) ||
          (c.whatsapp || '').toLowerCase().includes(term)
        );
      });
    }
    return [];
  }, [
    activeSubTab,
    searchTerm,
    selectedDateFilter,
    aulasPendentes,
    aulasConfirmadas,
    aulasCanceladas,
    competidoresBanidos,
    aulasArquivadas,
    competidores,
  ]);

  // Carteirinhas disponíveis para vincular
  const coringasDisponiveis = useMemo(() => {
    return carteirinhasCoringa.filter((c) => c.status === 'disponivel');
  }, [carteirinhasCoringa]);

  // APROVAR E VINCULAR CORINGA
  const handleAprovarEVincular = async () => {
    if (!selectedAulaForAprovacao || !selectedCoringaId || isSubmittingAprovacao) return;
    setIsSubmittingAprovacao(true);

    try {
      const res = await fetch(`/api/cloudsql/aulas-experimentais/${encodeURIComponent(selectedAulaForAprovacao.id)}/aprovar`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ coringaId: selectedCoringaId }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao aprovar aula experimental.');
      }

      alert(`✅ ${data.message || 'Aula experimental aprovada e vinculada com sucesso!'}`);
      setSelectedAulaForAprovacao(null);
      setSelectedCoringaId('');
      await fetchModuleData();
    } catch (err: any) {
      alert(`⚠️ ${err.message || 'Erro ao vincular carteirinha coringa.'}`);
    } finally {
      setIsSubmittingAprovacao(false);
    }
  };

  // REVERTER CANCELAMENTO MANUAL
  const handleReverterCancelamento = async () => {
    if (!selectedAulaForReversao || isSubmittingReversao) return;
    setIsSubmittingReversao(true);

    try {
      const res = await fetch(`/api/cloudsql/aulas-experimentais/${encodeURIComponent(selectedAulaForReversao.id)}/reverter`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ motivo: reversaoMotivo }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao reverter cancelamento.');
      }

      alert(`✅ ${data.message || 'Presença revertida e confirmada com sucesso!'}`);
      setSelectedAulaForReversao(null);
      setReversaoMotivo('');
      await fetchModuleData();
    } catch (err: any) {
      alert(`⚠️ ${err.message || 'Erro ao reverter cancelamento.'}`);
    } finally {
      setIsSubmittingReversao(false);
    }
  };

  // DESBANIR COMPETIDOR (ADMIN GERAL)
  const handleDesbanir = async () => {
    if (!selectedCompetidorForDesbanir || isSubmittingDesbanir) return;
    setIsSubmittingDesbanir(true);

    try {
      const res = await fetch('/api/cloudsql/aulas-experimentais/desbanir', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ cpf: selectedCompetidorForDesbanir.cpf }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao desbanir competidor.');
      }

      alert(`✅ ${data.message || 'Competidor desbanido com sucesso!'}`);
      setSelectedCompetidorForDesbanir(null);
      await fetchModuleData();
    } catch (err: any) {
      alert(`⚠️ ${err.message || 'Erro ao desbanir competidor.'}`);
    } finally {
      setIsSubmittingDesbanir(false);
    }
  };

  // ARQUIVAR AGENDAMENTO
  const handleArquivar = async (aulaId: string) => {
    if (!confirm('Deseja mover este agendamento para o arquivo histórico definitivo?')) return;
    try {
      const res = await fetch(`/api/cloudsql/aulas-experimentais/${encodeURIComponent(aulaId)}/arquivar`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao arquivar.');
      await fetchModuleData();
    } catch (err: any) {
      alert(`⚠️ ${err.message || 'Erro ao arquivar agendamento.'}`);
    }
  };

  const formatWhatsAppLink = (phone: string, nome: string, dataAula: string, horario: string) => {
    const cleanPhone = phone.replace(/\D/g, '');
    const fullPhone = cleanPhone.length <= 11 ? `55${cleanPhone}` : cleanPhone;
    const msg = encodeURIComponent(
      `Olá ${nome}! Confirmamos sua Aula Experimental na Arena do Competidor para o dia ${dataAula} às ${horario}. Estamos te esperando no tatame!`
    );
    return `https://wa.me/${fullPhone}?text=${msg}`;
  };

  return (
    <div className="space-y-6" id="agenda-aulas-experimentais-pane">
      {/* HEADER PRINCIPAL */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#141414] p-5 rounded-2xl border border-neutral-800 shadow-xl">
        <div>
          <h2 className="text-xl font-black text-white uppercase tracking-wider flex items-center gap-2">
            <Calendar className="w-6 h-6 text-orange-500" />
            Módulo de Aulas Experimentais
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Gestão completa de agendamentos, vínculo de Carteirinhas Coringa, controle de faltas e banimento.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchModuleData}
            disabled={isLoading}
            className="p-2.5 bg-neutral-850 hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-xl border border-neutral-750 transition flex items-center gap-2 text-xs font-bold cursor-pointer"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-orange-500' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* NAVEGAÇÃO DE SUB-ÁREAS (TABS OFICIAIS) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-neutral-800 pb-3">
        <button
          onClick={() => setActiveSubTab('confirmacao')}
          className={`py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'confirmacao'
              ? 'bg-orange-500 text-white shadow-lg'
              : 'bg-[#181818] text-neutral-400 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Confirmação</span>
          {aulasPendentes.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white text-orange-600">
              {aulasPendentes.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveSubTab('confirmados')}
          className={`py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'confirmados'
              ? 'bg-emerald-600 text-white shadow-lg'
              : 'bg-[#181818] text-neutral-400 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Confirmados</span>
          {aulasConfirmadas.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white text-emerald-700">
              {aulasConfirmadas.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveSubTab('cancelados')}
          className={`py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'cancelados'
              ? 'bg-red-600 text-white shadow-lg'
              : 'bg-[#181818] text-neutral-400 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <XCircle className="w-4 h-4" />
          <span>Cancelados</span>
          {aulasCanceladas.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white text-red-600">
              {aulasCanceladas.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveSubTab('banidos')}
          className={`py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'banidos'
              ? 'bg-purple-600 text-white shadow-lg'
              : 'bg-[#181818] text-neutral-400 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <Ban className="w-4 h-4" />
          <span>Banidos</span>
          {competidoresBanidos.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white text-purple-700">
              {competidoresBanidos.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveSubTab('arquivados')}
          className={`py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'arquivados'
              ? 'bg-neutral-700 text-white shadow-lg'
              : 'bg-[#181818] text-neutral-400 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <Archive className="w-4 h-4" />
          <span>Arquivados</span>
        </button>

        <button
          onClick={() => setActiveSubTab('coringas')}
          className={`py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'coringas'
              ? 'bg-amber-600 text-white shadow-lg'
              : 'bg-[#181818] text-neutral-400 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Carteirinhas Coringa (5)</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-black">
            {coringasDisponiveis.length} livres
          </span>
        </button>

        <button
          onClick={() => setActiveSubTab('inscritos')}
          className={`py-2 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'inscritos'
              ? 'bg-blue-600 text-white shadow-lg'
              : 'bg-[#181818] text-neutral-400 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Listagem Geral</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-neutral-800 text-neutral-300">
            {competidores.length}
          </span>
        </button>
      </div>

      {/* BARRA DE FILTROS & BUSCA */}
      {activeSubTab !== 'coringas' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
            <input
              type="text"
              placeholder="Buscar por nome, CPF, WhatsApp ou turma..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[#141414] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-xs focus:border-orange-500 outline-none"
            />
          </div>

          <div className="relative">
            <CalendarDays className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
            <input
              type="date"
              value={selectedDateFilter}
              onChange={(e) => setSelectedDateFilter(e.target.value)}
              className="w-full bg-[#141414] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-3 text-xs focus:border-orange-500 outline-none"
            />
            {selectedDateFilter && (
              <button
                onClick={() => setSelectedDateFilter('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white text-[10px] uppercase font-bold"
              >
                Limpar
              </button>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. ABA CONFIRMAÇÃO (PENDENTES)                                           */}
      {/* ========================================================================= */}
      {activeSubTab === 'confirmacao' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-neutral-400 px-1">
            <span>Fila de solicitações aguardando aprovação e vínculo de carteirinha coringa:</span>
            <span className="font-bold text-white">{filteredItems.length} agendamento(s)</span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800">
              <CheckCircle2 className="w-12 h-12 text-emerald-500/40 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white">Nenhum agendamento pendente no momento</h3>
              <p className="text-xs text-neutral-500 mt-1">
                Todas as solicitações de aula experimental foram homologadas.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredItems.map((aula: any) => (
                <div
                  key={aula.id}
                  className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-4 relative overflow-hidden"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30">
                          Aguardando Vínculo
                        </span>
                        {aula.isMenor && (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-400 border border-purple-500/30">
                            Menor
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-black text-white mt-1.5 uppercase">{aula.nome}</h3>
                      <p className="text-xs text-neutral-400 font-mono">CPF: {maskCPF(aula.cpf)}</p>
                    </div>

                    {aula.whatsapp && (
                      <a
                        href={formatWhatsAppLink(aula.whatsapp, aula.nome, aula.dataAula || aula.data, aula.horario || '')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white rounded-xl border border-emerald-500/30 transition cursor-pointer"
                        title="Abrir WhatsApp"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </a>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-neutral-900/60 p-3 rounded-xl border border-neutral-850">
                    <div>
                      <span className="text-[10px] text-neutral-500 uppercase block font-semibold">Turma / Horário</span>
                      <span className="text-white font-bold">{aula.turma || aula.turmaNome || 'Regular'}</span>
                      <span className="text-orange-400 block font-mono text-[11px]">{aula.horario || '---'}</span>
                    </div>

                    <div>
                      <span className="text-[10px] text-neutral-500 uppercase block font-semibold">Data Agendada</span>
                      <span className="text-white font-bold">{aula.dataAula || aula.data || '---'}</span>
                      <span className="text-neutral-400 block text-[11px]">{aula.whatsapp || aula.telefone}</span>
                    </div>
                  </div>

                  {aula.isMenor && (aula.responsavelNome || aula.responsavelCpf) && (
                    <div className="text-[11px] bg-purple-950/20 border border-purple-500/20 p-2.5 rounded-xl text-neutral-300">
                      <span className="font-bold text-purple-400 uppercase text-[9px] block">Responsável Legal:</span>
                      <span>{aula.responsavelNome} (CPF: {maskCPF(aula.responsavelCpf)})</span>
                      {aula.responsavelTelefone && <span className="block text-neutral-400">Tel: {aula.responsavelTelefone}</span>}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-2 border-t border-neutral-850">
                    <button
                      onClick={() => {
                        setSelectedAulaForAprovacao(aula);
                        setSelectedCoringaId(coringasDisponiveis[0]?.id || '');
                      }}
                      className="flex-1 py-2 px-3 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      Aprovar e Vincular Coringa
                    </button>

                    {onExcluirAulaExperimental && (
                      <button
                        onClick={() => onExcluirAulaExperimental(aula.id)}
                        className="p-2 bg-neutral-850 hover:bg-red-500/20 text-neutral-400 hover:text-red-400 rounded-xl transition cursor-pointer"
                        title="Excluir agendamento"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. ABA CONFIRMADOS (AGUARDANDO CHECK-IN NO TERMINAL)                      */}
      {/* ========================================================================= */}
      {activeSubTab === 'confirmados' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-neutral-400 px-1">
            <span>Agendamentos confirmados aguardando leitura da carteirinha coringa no terminal até 23:59:59:</span>
            <span className="font-bold text-white">{filteredItems.length} atleta(s)</span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800">
              <Calendar className="w-12 h-12 text-neutral-600 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white">Nenhum agendamento confirmado ativo no momento</h3>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredItems.map((aula: any) => {
                const isConcluido = aula.status === 'concluido' || aula.compareceu;
                return (
                  <div
                    key={aula.id}
                    className={`bg-[#141414] p-5 rounded-2xl border space-y-4 relative ${
                      isConcluido ? 'border-emerald-500/40 bg-emerald-950/10' : 'border-neutral-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                              isConcluido
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                                : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                            }`}
                          >
                            {isConcluido ? '✓ Check-in Realizado' : 'Aguardando Terminal'}
                          </span>

                          {aula.carteirinhaCoringaCodigo && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30 font-mono">
                              {aula.carteirinhaCoringaCodigo}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-black text-white mt-1.5 uppercase">{aula.nome}</h3>
                        <p className="text-xs text-neutral-400 font-mono">CPF: {maskCPF(aula.cpf)}</p>
                      </div>

                      {aula.whatsapp && (
                        <a
                          href={formatWhatsAppLink(aula.whatsapp, aula.nome, aula.dataAula || aula.data, aula.horario || '')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white rounded-xl border border-emerald-500/30 transition cursor-pointer"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </a>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-neutral-900/60 p-3 rounded-xl border border-neutral-850">
                      <div>
                        <span className="text-[10px] text-neutral-500 uppercase block font-semibold">Turma / Horário</span>
                        <span className="text-white font-bold">{aula.turma || aula.turmaNome || 'Regular'}</span>
                        <span className="text-orange-400 block font-mono text-[11px]">{aula.horario || '---'}</span>
                      </div>

                      <div>
                        <span className="text-[10px] text-neutral-500 uppercase block font-semibold">Data da Aula</span>
                        <span className="text-white font-bold">{aula.dataAula || aula.data || '---'}</span>
                        <span className="text-neutral-500 text-[10px] block">Expira às 23:59:59</span>
                      </div>
                    </div>

                    {isConcluido ? (
                      <div className="flex items-center justify-between text-xs text-emerald-400 pt-2 border-t border-neutral-800">
                        <span className="flex items-center gap-1 font-bold">
                          <CheckCircle2 className="w-4 h-4" /> Comparecimento Registrado
                        </span>
                        <button
                          onClick={() => handleArquivar(aula.id)}
                          className="text-[11px] text-neutral-400 hover:text-white flex items-center gap-1 font-semibold cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" /> Arquivar
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-400/90 pt-2 border-t border-neutral-850 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 animate-pulse" />
                        <span>Aguardando o atleta passar a carteirinha coringa no terminal físico.</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. ABA CANCELADOS (COM OPÇÃO DE REVERSÃO MANUAL)                          */}
      {/* ========================================================================= */}
      {activeSubTab === 'cancelados' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-neutral-400 px-1">
            <span>Agendamentos cancelados por não comparecimento até 23:59:59 ou cancelamento:</span>
            <span className="font-bold text-white">{filteredItems.length} registro(s)</span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800">
              <CheckCircle2 className="w-12 h-12 text-emerald-500/40 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white">Nenhum agendamento cancelado</h3>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredItems.map((aula: any) => (
                <div
                  key={aula.id}
                  className="bg-[#141414] p-5 rounded-2xl border border-red-500/20 bg-red-950/5 space-y-4 relative"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30">
                        Cancelado / Não Compareceu
                      </span>
                      <h3 className="text-base font-black text-white mt-1.5 uppercase">{aula.nome}</h3>
                      <p className="text-xs text-neutral-400 font-mono">CPF: {maskCPF(aula.cpf)}</p>
                    </div>

                    <button
                      onClick={() => handleArquivar(aula.id)}
                      className="p-2 bg-neutral-850 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-xl transition cursor-pointer"
                      title="Mover para Arquivados"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="text-xs bg-neutral-900/60 p-3 rounded-xl border border-neutral-850 space-y-1">
                    <div className="flex justify-between">
                      <span className="text-neutral-400">Data Agendada:</span>
                      <span className="text-white font-bold">{aula.dataAula || aula.data || '---'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-400">Turma:</span>
                      <span className="text-neutral-200">{aula.turma || aula.turmaNome || 'Regular'}</span>
                    </div>
                    {aula.motivoCancelamento && (
                      <p className="text-[11px] text-red-400/90 pt-1 border-t border-neutral-800 mt-1">
                        Motivo: {aula.motivoCancelamento}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-neutral-850">
                    <button
                      onClick={() => {
                        setSelectedAulaForReversao(aula);
                        setReversaoMotivo('Atleta compareceu no tatame mas esqueceu de passar a carteirinha coringa.');
                      }}
                      className="flex-1 py-2 px-3 bg-neutral-800 hover:bg-emerald-600/30 text-emerald-400 hover:text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reverter Presença Manualmente
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. ABA BANIDOS (BLOQUEADOS POR 3 FALTAS CONSECUTIVAS)                     */}
      {/* ========================================================================= */}
      {activeSubTab === 'banidos' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-neutral-400 px-1">
            <span>Competidores bloqueados automaticamente por 3 faltas consecutivas sem comparecimento:</span>
            <span className="font-bold text-white">{filteredItems.length} banido(s)</span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800">
              <CheckCircle2 className="w-12 h-12 text-emerald-500/40 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white">Nenhum competidor banido no momento</h3>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredItems.map((comp: any) => (
                <div
                  key={comp.cpf}
                  className="bg-[#141414] p-5 rounded-2xl border border-purple-500/30 bg-purple-950/10 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-400 border border-purple-500/40 flex items-center gap-1 w-fit">
                        <Ban className="w-3 h-3" /> Bloqueado por 3 Faltas
                      </span>
                      <h3 className="text-base font-black text-white mt-2 uppercase">{comp.nome}</h3>
                      <p className="text-xs text-neutral-400 font-mono">CPF: {maskCPF(comp.cpf)}</p>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] text-neutral-500 uppercase block font-semibold">Faltas Consecutivas</span>
                      <span className="text-xl font-black text-red-500 font-mono">{comp.faltasConsecutivas || 3}</span>
                    </div>
                  </div>

                  <div className="p-3 bg-neutral-900/80 rounded-xl text-xs text-neutral-300 space-y-1 border border-neutral-800">
                    <p className="text-[11px] text-purple-300 font-semibold">
                      Motivo: {comp.motivoBanimento || '3 faltas consecutivas sem comparecimento.'}
                    </p>
                    {comp.whatsapp && (
                      <p className="text-neutral-400 text-[11px]">Contato: {comp.whatsapp}</p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-neutral-850">
                    {isMasterAdmin ? (
                      <button
                        onClick={() => setSelectedCompetidorForDesbanir(comp)}
                        className="w-full py-2.5 px-4 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md"
                      >
                        <Unlock className="w-4 h-4" />
                        Desbanir Competidor (Admin Geral)
                      </button>
                    ) : (
                      <div className="p-2.5 bg-neutral-900/60 rounded-xl border border-neutral-800 text-center text-xs text-neutral-400 flex items-center justify-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-amber-500" />
                        <span>Apenas o Administrador Geral (Yuri Cruz) pode autorizar o desbanimento.</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. ABA ARQUIVADOS                                                         */}
      {/* ========================================================================= */}
      {activeSubTab === 'arquivados' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-neutral-400 px-1">
            <span>Histórico permanente de agendamentos arquivados:</span>
            <span className="font-bold text-white">{filteredItems.length} registro(s)</span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800">
              <Archive className="w-12 h-12 text-neutral-600 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white">Nenhum registro arquivado</h3>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredItems.map((aula: any) => (
                <div
                  key={aula.id}
                  className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 space-y-3 opacity-80 hover:opacity-100 transition"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-neutral-800 text-neutral-400 border border-neutral-700">
                        Arquivado
                      </span>
                      <h3 className="text-base font-bold text-white mt-1 uppercase">{aula.nome}</h3>
                      <p className="text-xs text-neutral-400 font-mono">CPF: {maskCPF(aula.cpf)}</p>
                    </div>

                    <div className="text-right text-xs">
                      <span className="text-neutral-500 block text-[10px]">Data</span>
                      <span className="text-neutral-300 font-bold">{aula.dataAula || aula.data}</span>
                    </div>
                  </div>

                  <div className="text-xs bg-neutral-900/60 p-2.5 rounded-xl border border-neutral-850">
                    <span className="text-neutral-400">Turma: </span>
                    <span className="text-white font-medium">{aula.turma || aula.turmaNome || 'Regular'}</span>
                    {aula.horario && <span className="text-orange-400 ml-2">({aula.horario})</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. ABA CARTEIRINHAS CORINGA (AS 5 FIXAS 01 A 05)                           */}
      {/* ========================================================================= */}
      {activeSubTab === 'coringas' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#141414] p-4 rounded-2xl border border-neutral-800">
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-orange-500" />
                Painel das 5 Carteirinhas Coringa
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                Credenciais fixas temporárias (01 a 05) utilizadas exclusivamente para recepção física de Aulas Experimentais.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 px-3 py-1 rounded-xl font-bold">
                {coringasDisponiveis.length} Disponíveis
              </span>
              <span className="text-xs bg-amber-500/20 text-amber-400 border border-amber-500/40 px-3 py-1 rounded-xl font-bold">
                {carteirinhasCoringa.length - coringasDisponiveis.length} Em Uso
              </span>
            </div>
          </div>

          {carteirinhasCoringa.length === 0 ? (
            <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800">
              <div className="w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-xs text-neutral-400">Carregando carteirinhas coringa...</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 justify-items-center">
              {carteirinhasCoringa.map((coringa) => (
                <CarteirinhaCoringaCard
                  key={coringa.id}
                  coringa={coringa}
                  onRefresh={fetchModuleData}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. ABA LISTAGEM GERAL DE INSCRITOS                                        */}
      {/* ========================================================================= */}
      {activeSubTab === 'inscritos' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-neutral-400 px-1">
            <span>Todos os atletas registrados que já passaram por aula experimental:</span>
            <span className="font-bold text-white">{filteredItems.length} competidor(es)</span>
          </div>

          <div className="bg-[#141414] rounded-2xl border border-neutral-800 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-800 bg-neutral-900/60 text-neutral-400 uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4">Nome do Competidor</th>
                    <th className="py-3 px-4">CPF / Provisório</th>
                    <th className="py-3 px-4">WhatsApp</th>
                    <th className="py-3 px-4 text-center">Treinos Realizados</th>
                    <th className="py-3 px-4 text-center">Faltas Seguidas</th>
                    <th className="py-3 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-850">
                  {filteredItems.map((comp: any) => (
                    <tr key={comp.cpf} className="hover:bg-neutral-850/50 transition">
                      <td className="py-3 px-4">
                        <div className="font-bold text-white uppercase">{comp.nome}</div>
                        {comp.isMenor && (
                          <span className="text-[9px] text-purple-400 font-semibold block">Menor de Idade</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-neutral-300">
                        {maskCPF(comp.cpf)}
                      </td>
                      <td className="py-3 px-4 font-mono text-neutral-400">
                        {comp.whatsapp || '---'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => setViewingHistoricoCompetidor(comp)}
                          className="px-2.5 py-1 bg-orange-600/20 hover:bg-orange-600 text-orange-400 hover:text-white border border-orange-500/30 rounded-xl font-bold font-mono text-xs transition cursor-pointer inline-flex items-center gap-1"
                          title="Clique para ver as datas dos treinos"
                        >
                          <Calendar className="w-3 h-3" />
                          <span>{comp.totalPresencas || 0} treino(s)</span>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        <span className={comp.faltasConsecutivas > 0 ? 'text-red-400 font-bold' : 'text-neutral-500'}>
                          {comp.faltasConsecutivas || 0}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                            comp.status === 'banido'
                              ? 'bg-purple-500/20 text-purple-400 border border-purple-500/40'
                              : comp.status === 'arquivado'
                              ? 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                              : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          }`}
                        >
                          {comp.status || 'ativo'}
                        </span>
                      </td>
                    </tr>
                  ))}

                  {filteredItems.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-neutral-500">
                        Nenhum competidor encontrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: APROVAR E VINCULAR CARTEIRINHA CORINGA                             */}
      {/* ========================================================================= */}
      {selectedAulaForAprovacao && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-lg w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-orange-500" />
              Aprovar e Vincular Carteirinha Coringa
            </h3>

            <p className="text-xs text-neutral-400 mt-1">
              Selecione uma das Carteirinhas Coringa disponíveis para vincular ao atleta{' '}
              <strong className="text-white">{selectedAulaForAprovacao.nome}</strong>.
            </p>

            <div className="my-4 p-3 bg-neutral-900/60 rounded-xl border border-neutral-850 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-neutral-400">Atleta:</span>
                <span className="text-white font-bold">{selectedAulaForAprovacao.nome}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">CPF:</span>
                <span className="font-mono text-neutral-200">{maskCPF(selectedAulaForAprovacao.cpf)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Turma / Horário:</span>
                <span className="text-orange-400 font-bold">
                  {selectedAulaForAprovacao.turma || selectedAulaForAprovacao.turmaNome} às {selectedAulaForAprovacao.horario}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Data Agendada:</span>
                <span className="text-white font-bold">{selectedAulaForAprovacao.dataAula || selectedAulaForAprovacao.data}</span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs text-neutral-400 font-bold uppercase tracking-wider block">
                Carteirinhas Coringa (Apenas Disponíveis são Selecionáveis):
              </label>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {carteirinhasCoringa.map((c) => {
                  const isAvailable = c.status === 'disponivel';
                  const isSelected = selectedCoringaId === c.id;

                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        if (isAvailable) setSelectedCoringaId(c.id);
                      }}
                      className={`p-3 rounded-xl border transition flex items-center justify-between ${
                        isAvailable
                          ? isSelected
                            ? 'border-orange-500 bg-orange-500/10 cursor-pointer shadow-md'
                            : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700 cursor-pointer'
                          : 'border-neutral-850 bg-neutral-950/60 opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                            isSelected
                              ? 'border-orange-500 bg-orange-500'
                              : 'border-neutral-700'
                          }`}
                        >
                          {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>

                        <div>
                          <div className="font-bold text-white text-xs flex items-center gap-2">
                            <span>{c.codigo}</span>
                            <span className="font-mono text-[10px] text-neutral-500">({c.credentialId})</span>
                          </div>
                          {!isAvailable && (
                            <span className="text-[10px] text-amber-400 font-semibold block">
                              Em uso por: {c.currentNome || 'Outro competidor'}
                            </span>
                          )}
                        </div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                          isAvailable
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                        }`}
                      >
                        {isAvailable ? 'Disponível' : 'Em Uso'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-3 pt-4 border-t border-neutral-850 mt-4">
              <button
                type="button"
                onClick={() => setSelectedAulaForAprovacao(null)}
                className="flex-1 border border-neutral-800 text-neutral-400 py-2.5 rounded-xl hover:text-white transition font-semibold text-xs cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleAprovarEVincular}
                disabled={!selectedCoringaId || isSubmittingAprovacao}
                className="flex-1 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold py-2.5 rounded-xl text-xs transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 shadow-md"
              >
                {isSubmittingAprovacao ? 'Vinculando...' : 'Confirmar Vínculo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: REVERTER CANCELAMENTO MANUAL (PRESENÇA NO TATAME)                   */}
      {/* ========================================================================= */}
      {selectedAulaForReversao && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-emerald-500" />
              Reverter Falta Manualmente
            </h3>

            <p className="text-xs text-neutral-300 mt-2 leading-relaxed">
              Você está confirmando que o competidor <strong className="text-white">{selectedAulaForReversao.nome}</strong>{' '}
              compareceu à aula, mas esqueceu de passar o cartão no terminal.
            </p>

            <div className="my-3 p-3 bg-emerald-950/20 border border-emerald-500/20 rounded-xl text-xs text-emerald-300">
              ✓ Esta ação move o registro para Concluído, computa +1 treino no histórico e <strong>zera a sequência de faltas</strong> daquele CPF.
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-neutral-400 font-bold uppercase block">
                Justificativa / Observação do Professor:
              </label>
              <textarea
                rows={2}
                value={reversaoMotivo}
                onChange={(e) => setReversaoMotivo(e.target.value)}
                className="w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl p-2.5 text-xs outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex gap-3 pt-4 border-t border-neutral-850 mt-4">
              <button
                type="button"
                onClick={() => setSelectedAulaForReversao(null)}
                className="flex-1 border border-neutral-800 text-neutral-400 py-2.5 rounded-xl hover:text-white transition font-semibold text-xs cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleReverterCancelamento}
                disabled={isSubmittingReversao}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs transition cursor-pointer shadow-md"
              >
                {isSubmittingReversao ? 'Salvando...' : 'Confirmar Presença'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: DESBANIR COMPETIDOR (YURI CRUZ)                                    */}
      {/* ========================================================================= */}
      {selectedCompetidorForDesbanir && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
              <Unlock className="w-5 h-5 text-purple-500" />
              Desbanir Competidor
            </h3>

            <p className="text-xs text-neutral-300 mt-2 leading-relaxed">
              Confirmar desbloqueio de <strong className="text-white">{selectedCompetidorForDesbanir.nome}</strong> (CPF:{' '}
              {maskCPF(selectedCompetidorForDesbanir.cpf)})?
            </p>

            <div className="my-3 p-3 bg-purple-950/20 border border-purple-500/20 rounded-xl text-xs text-purple-300 space-y-1">
              <p>• O status do competidor retornará para <strong>Ativo</strong>.</p>
              <p>• A contagem de faltas consecutivas será resetada para zero.</p>
              <p>• O agendamento voltará para a fila de Confirmação aguardando nova análise.</p>
            </div>

            <div className="flex gap-3 pt-4 border-t border-neutral-850 mt-4">
              <button
                type="button"
                onClick={() => setSelectedCompetidorForDesbanir(null)}
                className="flex-1 border border-neutral-800 text-neutral-400 py-2.5 rounded-xl hover:text-white transition font-semibold text-xs cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleDesbanir}
                disabled={isSubmittingDesbanir}
                className="flex-1 bg-purple-600 hover:bg-purple-700 text-white font-bold py-2.5 rounded-xl text-xs transition cursor-pointer shadow-md"
              >
                {isSubmittingDesbanir ? 'Desbanindo...' : 'Autorizar Desbloqueio'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: HISTÓRICO DE COMPARECIMENTOS DO COMPETIDOR                         */}
      {/* ========================================================================= */}
      {viewingHistoricoCompetidor && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <div className="bg-[#141414] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left">
            <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
              <Calendar className="w-5 h-5 text-orange-500" />
              Histórico de Aulas Experimentais
            </h3>

            <div className="mt-2 pb-3 border-b border-neutral-850">
              <h4 className="text-sm font-bold text-white uppercase">{viewingHistoricoCompetidor.nome}</h4>
              <p className="text-xs text-neutral-400 font-mono">CPF: {maskCPF(viewingHistoricoCompetidor.cpf)}</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs font-black text-orange-400">
                  Total: {viewingHistoricoCompetidor.totalPresencas || 0} treino(s) realizado(s)
                </span>
              </div>
            </div>

            <div className="my-4 space-y-2">
              <label className="text-[10px] text-neutral-400 font-bold uppercase tracking-wider block">
                Datas Específicas de Presença:
              </label>

              {(!viewingHistoricoCompetidor.datasPresenca || viewingHistoricoCompetidor.datasPresenca.length === 0) ? (
                <p className="text-xs text-neutral-500 italic p-3 bg-neutral-900 rounded-xl text-center">
                  Nenhuma presença confirmada no registro ainda.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {viewingHistoricoCompetidor.datasPresenca.map((data, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 bg-neutral-900 rounded-xl border border-neutral-800 flex items-center justify-between text-xs"
                    >
                      <span className="text-white font-mono font-bold flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        {data}
                      </span>
                      <span className="text-[10px] text-neutral-500 uppercase font-semibold">
                        {idx + 1}º Treino
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-neutral-850">
              <button
                type="button"
                onClick={() => setViewingHistoricoCompetidor(null)}
                className="py-2 px-5 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
