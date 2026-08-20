import React, { useState, useMemo } from 'react';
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
} from 'lucide-react';
import {
  User,
  ClassUnit,
  Professor,
  TrainingSchedule,
  AulaExperimental,
} from '../types';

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
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [deletingAulaConfirmItem, setDeletingAulaConfirmItem] = useState<AulaExperimental | null>(null);
  const [isDeletingAula, setIsDeletingAula] = useState(false);

  const filteredAulas = useMemo(() => {
    return (aulasExperimentais || []).filter((item) => {
      const matchSearch =
        item.nome?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.whatsapp?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.turma?.toLowerCase().includes(searchTerm.toLowerCase());

      const matchStatus =
        statusFilter === 'todos' ? true : item.status?.toLowerCase() === statusFilter.toLowerCase();

      return matchSearch && matchStatus;
    });
  }, [aulasExperimentais, searchTerm, statusFilter]);

  const handleUpdateStatus = (id: string, newStatus: AulaExperimental['status']) => {
    onUpdateAulasExperimentais((prev) =>
      (prev || []).map((a) => (a.id === id ? { ...a, status: newStatus } : a))
    );
  };

  const handleConfirmDeleteAula = async () => {
    if (!deletingAulaConfirmItem || isDeletingAula) return;
    const targetItem = deletingAulaConfirmItem;
    setIsDeletingAula(true);

    try {
      const updatedList = (aulasExperimentais || []).filter((a) => String(a.id) !== String(targetItem.id));

      // 1. Update localStorage immediately
      try {
        localStorage.setItem('arena_aulas_experimentais', JSON.stringify(updatedList));
      } catch (err) {
        console.warn('Erro ao atualizar arena_aulas_experimentais no localStorage:', err);
      }

      // 2. Call server DELETE endpoint
      try {
        const token = localStorage.getItem('arena_user_token') || localStorage.getItem('token');
        await fetch(`/api/cloudsql/aulas-experimentais/${encodeURIComponent(String(targetItem.id))}`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
      } catch (err) {
        console.warn('Erro ao deletar aula experimental via API:', err);
      }

      // 3. Trigger state update and sync
      if (onExcluirAulaExperimental) {
        await onExcluirAulaExperimental(String(targetItem.id));
      } else if (onUpdateAulasExperimentais) {
        onUpdateAulasExperimentais(updatedList);
      }

      setDeletingAulaConfirmItem(null);
    } catch (err) {
      console.error('Erro ao excluir agendamento:', err);
      alert('⚠️ Ocorreu um erro ao excluir o agendamento. Tente novamente.');
    } finally {
      setIsDeletingAula(false);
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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#141414] p-5 rounded-2xl border border-neutral-800">
        <div>
          <h2 className="text-xl font-black text-white uppercase tracking-wider flex items-center gap-2">
            <Calendar className="w-6 h-6 text-orange-500" />
            Agenda de Aulas Experimentais
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Gerencie os agendamentos, recepção de novos alunos e acompanhamento de aulas experimentais.
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome, WhatsApp ou turma..."
            className="w-full bg-[#141414] border border-neutral-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-orange-500"
          />
        </div>

        <div className="flex items-center gap-2 bg-[#141414] border border-neutral-800 rounded-xl px-3 py-1">
          <Filter className="w-4 h-4 text-neutral-500 shrink-0" />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full bg-transparent text-sm text-white focus:outline-none py-1.5 cursor-pointer"
          >
            <option value="todos" className="bg-neutral-900">Todos os Status</option>
            <option value="pendente" className="bg-neutral-900">Pendente</option>
            <option value="confirmado" className="bg-neutral-900">Confirmado</option>
            <option value="concluído" className="bg-neutral-900">Concluído</option>
            <option value="cancelado" className="bg-neutral-900">Cancelado</option>
            <option value="ausente" className="bg-neutral-900">Ausente</option>
          </select>
        </div>
      </div>

      {/* Cards List */}
      {filteredAulas.length === 0 ? (
        <div className="bg-[#141414] border border-neutral-800 rounded-2xl p-12 text-center">
          <Calendar className="w-12 h-12 text-neutral-600 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white uppercase tracking-wider mb-1">
            Nenhuma aula experimental encontrada
          </h3>
          <p className="text-xs text-neutral-400 max-w-md mx-auto">
            Não foram encontrados agendamentos com os filtros aplicados. Os agendamentos são realizados pelos próprios visitantes na tela inicial / recepção.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAulas.map((aula) => {
            const isConfirmed = aula.status === 'Confirmado';
            const isConcluded = aula.status === 'Concluído';
            const isPending = aula.status === 'Pendente';
            const isCancelled = aula.status === 'Cancelado';

            return (
              <div
                key={aula.id}
                className="bg-[#141414] border border-neutral-800 rounded-2xl p-5 flex flex-col justify-between hover:border-neutral-700 transition space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-base font-black text-white uppercase tracking-tight">
                        {aula.nome}
                      </h4>
                      <p className="text-xs text-neutral-400 flex items-center gap-1 mt-0.5">
                        <Layers className="w-3 h-3 text-orange-500" />
                        {aula.turma || 'Turma Geral'}
                      </p>
                    </div>

                    <span
                      className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border ${
                        isConfirmed
                          ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                          : isConcluded
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : isPending
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                          : 'bg-red-500/10 text-red-400 border-red-500/20'
                      }`}
                    >
                      {aula.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-neutral-300 bg-black/40 p-3 rounded-xl border border-neutral-800/60">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      <span>{aula.dataAula || 'Data não def.'}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      <span>{aula.horario || 'Horário não def.'}</span>
                    </div>
                    {aula.whatsapp && (
                      <div className="col-span-2 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <span className="truncate">{aula.whatsapp}</span>
                      </div>
                    )}
                  </div>

                  {aula.observacoes && (
                    <p className="text-xs text-neutral-400 bg-neutral-900/50 p-2.5 rounded-lg border border-neutral-800/40 italic">
                      "{aula.observacoes}"
                    </p>
                  )}
                </div>

                <div className="pt-2 border-t border-neutral-800/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {aula.whatsapp && (
                      <a
                        href={formatWhatsAppLink(aula.whatsapp, aula.nome, aula.dataAula, aula.horario)}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-lg border border-emerald-500/20 transition"
                        title="Enviar WhatsApp"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </a>
                    )}

                    <select
                      value={aula.status}
                      onChange={(e) => handleUpdateStatus(aula.id, e.target.value as any)}
                      className="bg-neutral-900 border border-neutral-800 text-[11px] font-bold text-white rounded-lg px-2 py-1.5 focus:outline-none cursor-pointer"
                    >
                      <option value="Pendente">Pendente</option>
                      <option value="Confirmado">Confirmado</option>
                      <option value="Concluído">Concluído</option>
                      <option value="Cancelado">Cancelado</option>
                      <option value="Ausente">Ausente</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeletingAulaConfirmItem(aula)}
                    className="p-2 text-neutral-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition cursor-pointer"
                    title="Excluir"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Confirmação de Exclusão de Agendamento */}
      {deletingAulaConfirmItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141414] border border-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-fade-in">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-wider">
                    Excluir Agendamento
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    Confirmação de exclusão definitiva
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingAula}
                onClick={() => setDeletingAulaConfirmItem(null)}
                className="text-neutral-500 hover:text-white transition disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs text-neutral-300">
              <p className="text-neutral-300">
                Tem certeza que deseja remover este agendamento de aula experimental?
              </p>

              <div className="bg-neutral-900/90 border border-neutral-800 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-400 text-[11px]">Aluno / Visitante:</span>
                  <span className="font-bold text-white uppercase truncate max-w-[200px]">
                    {deletingAulaConfirmItem.nome}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-400 text-[11px]">Turma:</span>
                  <span className="text-orange-400 font-semibold truncate max-w-[200px]">
                    {deletingAulaConfirmItem.turma || 'Turma Geral'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-400 text-[11px]">Data e Horário:</span>
                  <span className="text-neutral-200">
                    {deletingAulaConfirmItem.dataAula || 'Data não def.'} às {deletingAulaConfirmItem.horario || '—'}
                  </span>
                </div>
                {deletingAulaConfirmItem.whatsapp && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-400 text-[11px]">WhatsApp:</span>
                    <span className="text-neutral-300">{deletingAulaConfirmItem.whatsapp}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-neutral-400 text-[11px]">Status:</span>
                  <span className="font-bold text-amber-400">{deletingAulaConfirmItem.status}</span>
                </div>
              </div>

              <p className="text-[11px] text-red-400/90 bg-red-500/10 border border-red-500/20 p-2.5 rounded-xl">
                ⚠️ Esta ação removerá o agendamento do banco de dados e do calendário da academia de forma permanente.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDeletingAula}
                onClick={() => setDeletingAulaConfirmItem(null)}
                className="bg-neutral-800 hover:bg-neutral-750 disabled:opacity-50 text-neutral-300 font-extrabold text-xs py-2.5 px-4 rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingAula}
                onClick={handleConfirmDeleteAula}
                className="bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-extrabold text-xs py-2.5 px-5 rounded-xl transition shadow-lg shadow-red-600/30 cursor-pointer flex items-center gap-2"
              >
                {isDeletingAula ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Excluindo...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    Sim, Excluir Agendamento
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
