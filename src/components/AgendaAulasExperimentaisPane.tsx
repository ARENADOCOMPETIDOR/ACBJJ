import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Clock,
  User as UserIcon,
  Phone,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Plus,
  Search,
  Filter,
  Trash2,
  ExternalLink,
  MessageSquare,
  Shield,
  Layers,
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
  onUpdateSchedules,
}: Props) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  // Form state
  const [formData, setFormData] = useState<{
    nome: string;
    whatsapp: string;
    email: string;
    turma: string;
    horario: string;
    dataAula: string;
    observacoes: string;
  }>({
    nome: '',
    whatsapp: '',
    email: '',
    turma: turmas[0]?.nome || '',
    horario: '19:00',
    dataAula: new Date().toISOString().split('T')[0],
    observacoes: '',
  });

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

  const handleCreateAula = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nome.trim()) return;

    const newAula: AulaExperimental = {
      id: `aula-exp-${Date.now()}`,
      nome: formData.nome.trim(),
      whatsapp: formData.whatsapp.trim(),
      email: formData.email.trim() || undefined,
      turma: formData.turma,
      horario: formData.horario,
      dataAula: formData.dataAula,
      status: 'Pendente',
      observacoes: formData.observacoes.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    onUpdateAulasExperimentais((prev) => [newAula, ...(prev || [])]);
    setIsNewModalOpen(false);
    setFormData({
      nome: '',
      whatsapp: '',
      email: '',
      turma: turmas[0]?.nome || '',
      horario: '19:00',
      dataAula: new Date().toISOString().split('T')[0],
      observacoes: '',
    });
  };

  const handleUpdateStatus = (id: string, newStatus: AulaExperimental['status']) => {
    onUpdateAulasExperimentais((prev) =>
      (prev || []).map((a) => (a.id === id ? { ...a, status: newStatus } : a))
    );
  };

  const handleDeleteAula = (id: string) => {
    if (window.confirm('Tem certeza que deseja remover este agendamento?')) {
      onUpdateAulasExperimentais((prev) => (prev || []).filter((a) => a.id !== id));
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

        <button
          type="button"
          onClick={() => setIsNewModalOpen(true)}
          className="flex items-center justify-center gap-2 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold py-2.5 px-4 rounded-xl text-xs uppercase tracking-wider transition shadow-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Novo Agendamento
        </button>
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
            Não foram encontrados agendamentos com os filtros aplicados. Clique no botão "Novo Agendamento" para cadastrar um novo visitante.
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
                    onClick={() => handleDeleteAula(aula.id)}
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

      {/* Modal Novo Agendamento */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141414] border border-neutral-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-fade-in">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2">
                <Plus className="w-5 h-5 text-orange-500" />
                Agendar Aula Experimental
              </h3>
              <button
                type="button"
                onClick={() => setIsNewModalOpen(false)}
                className="text-neutral-500 hover:text-white transition"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateAula} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">
                  Nome Completo do Aluno / Visitante *
                </label>
                <input
                  type="text"
                  required
                  value={formData.nome}
                  onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                  placeholder="Ex: Carlos Silva"
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">
                    WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.whatsapp}
                    onChange={(e) => setFormData({ ...formData, whatsapp: e.target.value })}
                    placeholder="(11) 99999-9999"
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">
                    E-mail (opcional)
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="email@exemplo.com"
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">
                    Turma / Modalidade
                  </label>
                  <select
                    value={formData.turma}
                    onChange={(e) => setFormData({ ...formData, turma: e.target.value })}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500 cursor-pointer"
                  >
                    {turmas.map((t) => (
                      <option key={t.id} value={t.nome} className="bg-neutral-900">
                        {t.nome}
                      </option>
                    ))}
                    {turmas.length === 0 && (
                      <option value="Geral" className="bg-neutral-900">
                        Geral
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">
                    Data da Aula *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.dataAula}
                    onChange={(e) => setFormData({ ...formData, dataAula: e.target.value })}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">
                    Horário *
                  </label>
                  <input
                    type="time"
                    required
                    value={formData.horario}
                    onChange={(e) => setFormData({ ...formData, horario: e.target.value })}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-neutral-400 uppercase tracking-wider mb-1">
                  Observações / Experiência Prévia
                </label>
                <textarea
                  rows={3}
                  value={formData.observacoes}
                  onChange={(e) => setFormData({ ...formData, observacoes: e.target.value })}
                  placeholder="Ex: Já treinou Judô, quer conhecer o Jiu-Jitsu..."
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-orange-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="bg-neutral-900 hover:bg-neutral-800 text-neutral-400 font-bold py-2.5 px-4 rounded-xl text-xs uppercase tracking-wider transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-bold py-2.5 px-5 rounded-xl text-xs uppercase tracking-wider transition shadow-lg cursor-pointer"
                >
                  Salvar Agendamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
