import React, { useState, useMemo } from 'react';
import {
  Megaphone,
  Plus,
  Play,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Edit2,
  Trash2,
  Eye,
  Users,
  Calendar,
  Send,
  Sparkles,
  Layers,
  X,
  PhoneCall,
  Bell,
  Search,
} from 'lucide-react';
import {
  CommunicationCampaign,
  CommunicationTemplate,
  Student,
  ClassUnit,
  User as UserType,
  CanalComunicacao,
  StatusCampanha,
  ObjetivoCampanha,
  PublicoAlvoCampanha,
  Notification,
} from '../../types';
import { getSaoPauloDateInfo } from '../../utils/scheduleUtils';
import { DEFAULT_COMMUNICATION_TEMPLATES } from '../../utils/retentionUtils';

interface CampanhasTabProps {
  user: UserType;
  campanhas?: CommunicationCampaign[];
  templates?: CommunicationTemplate[];
  alunos?: Student[];
  turmas?: ClassUnit[];
  onSaveCampanha?: (campanha: CommunicationCampaign) => void;
  onExcluirCampanha?: (campanhaId: string) => void;
  onEnviarNotificacao: (notif: Notification) => void;
}

export const CampanhasTab: React.FC<CampanhasTabProps> = ({
  user,
  campanhas = [],
  templates = [],
  alunos = [],
  turmas = [],
  onSaveCampanha,
  onExcluirCampanha,
  onEnviarNotificacao,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [showModal, setShowModal] = useState(false);
  const [editingCampanha, setEditingCampanha] = useState<CommunicationCampaign | null>(null);
  const [viewingCampanha, setViewingCampanha] = useState<CommunicationCampaign | null>(null);

  // Custom Modal & Toast States
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Form State for Campaign Modal
  const [formNome, setFormNome] = useState('');
  const [formObjetivo, setFormObjetivo] = useState<ObjetivoCampanha>('engajamento');
  const [formPublicoAlvo, setFormPublicoAlvo] = useState<PublicoAlvoCampanha>('todos');
  const [formCanal, setFormCanal] = useState<CanalComunicacao>('notificacao_app');
  const [formTitulo, setFormTitulo] = useState('');
  const [formMensagem, setFormMensagem] = useState('');
  const [formDataAgendamento, setFormDataAgendamento] = useState('');
  const [formHoraAgendamento, setFormHoraAgendamento] = useState('10:00');
  const [formStatus, setFormStatus] = useState<StatusCampanha>('rascunho');

  // Combined templates
  const allTemplates = useMemo(() => {
    const customIds = new Set((templates || []).map((t) => t.id));
    const defaults = DEFAULT_COMMUNICATION_TEMPLATES.filter((t) => !customIds.has(t.id));
    return [...(templates || []), ...defaults];
  }, [templates]);

  // Filtered campaigns
  const filteredCampanhas = useMemo(() => {
    return campanhas.filter((c) => {
      if (statusFilter !== 'todos' && c.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const nomeMatch = (c.nome || '').toLowerCase().includes(q);
        const objMatch = (c.objetivo || '').toLowerCase().includes(q);
        const msgMatch = (c.mensagem || '').toLowerCase().includes(q);
        if (!nomeMatch && !objMatch && !msgMatch) return false;
      }
      return true;
    });
  }, [campanhas, statusFilter, searchQuery]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingCampanha(null);
    setFormNome('');
    setFormObjetivo('engajamento');
    setFormPublicoAlvo('todos');
    setFormCanal('notificacao_app');
    setFormTitulo('');
    setFormMensagem('');
    setFormDataAgendamento('');
    setFormHoraAgendamento('10:00');
    setFormStatus('rascunho');
    setShowModal(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (c: CommunicationCampaign) => {
    setEditingCampanha(c);
    setFormNome(c.nome);
    setFormObjetivo(c.objetivo);
    setFormPublicoAlvo(c.publicoAlvo);
    setFormCanal(c.canal);
    setFormTitulo(c.titulo || '');
    setFormMensagem(c.mensagem);
    setFormDataAgendamento(c.dataAgendamento || '');
    setFormHoraAgendamento(c.horaAgendamento || '10:00');
    setFormStatus(c.status);
    setShowModal(true);
  };

  // Handle Save Campaign
  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNome.trim() || !formMensagem.trim()) {
      showToast('Informe o nome da campanha e o texto da mensagem.');
      return;
    }

    const spInfo = getSaoPauloDateInfo();
    const dataStr = spInfo.dateStr;

    // Estimate audience count
    let estimatedCount = alunos.length;
    if (formPublicoAlvo === 'em_risco') {
      estimatedCount = Math.max(1, Math.round(alunos.length * 0.2));
    } else if (formPublicoAlvo === 'renovacao_proxima') {
      estimatedCount = Math.max(1, Math.round(alunos.length * 0.25));
    }

    const campaignId = editingCampanha ? editingCampanha.id : `camp-${Date.now()}`;
    const newCamp: CommunicationCampaign = {
      id: campaignId,
      nome: formNome.trim(),
      objetivo: formObjetivo,
      publicoAlvo: formPublicoAlvo,
      canal: formCanal,
      titulo: formTitulo.trim(),
      mensagem: formMensagem.trim(),
      status: formDataAgendamento ? 'agendada' : formStatus,
      dataAgendamento: formDataAgendamento || undefined,
      horaAgendamento: formHoraAgendamento || undefined,
      dataExecucao: formStatus === 'concluida' ? dataStr : undefined,
      responsavelNome: user.nome || 'Administrador',
      responsavelId: user.id || user.uid,
      totalDestinatarios: estimatedCount,
      totalEnviadas: formStatus === 'concluida' ? estimatedCount : 0,
      totalLidas: 0,
      createdAt: editingCampanha ? editingCampanha.createdAt : dataStr,
      updatedAt: dataStr,
    };

    if (onSaveCampanha) {
      onSaveCampanha(newCamp);
    }
    setShowModal(false);
    showToast('Campanha salva com sucesso!');
  };

  // Execute Campaign Now
  const handleExecuteNow = (c: CommunicationCampaign) => {
    setConfirmModal({
      isOpen: true,
      title: 'Disparar Campanha',
      message: `Deseja disparar agora a campanha "${c.nome}" para ${c.totalDestinatarios || alunos.length} atletas?`,
      onConfirm: () => {
        const spInfo = getSaoPauloDateInfo();
        const dataStr = spInfo.dateStr;
        const horaStr = `${spInfo.hour < 10 ? '0' : ''}${spInfo.hour}:${spInfo.minute < 10 ? '0' : ''}${spInfo.minute}`;

        const updated: CommunicationCampaign = {
          ...c,
          status: 'concluida',
          dataExecucao: dataStr,
          totalEnviadas: c.totalDestinatarios || alunos.length,
          updatedAt: dataStr,
        };

        if (onSaveCampanha) {
          onSaveCampanha(updated);
        }

        // Emit notification event
        const newNotif: Notification = {
          id: `notif-camp-${Date.now()}`,
          titulo: `Campanha: ${c.nome}`,
          texto: c.mensagem,
          data: dataStr,
          hora: horaStr,
          para: `Campanha (${c.publicoAlvo})`,
          de: user.nome || 'Administrador',
          categoria: 'Aviso',
          prioridade: 'Normal',
          status: 'Enviada',
          visualizacoes: 0,
          lidaPor: [],
          tipo: 'sistema',
        };
        onEnviarNotificacao(newNotif);
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast(`Campanha "${c.nome}" disparada com sucesso!`);
      },
    });
  };

  const getStatusBadge = (st: StatusCampanha) => {
    switch (st) {
      case 'agendada':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center gap-1">
            <Clock className="w-3 h-3" /> Agendada
          </span>
        );
      case 'em_andamento':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center gap-1">
            <Sparkles className="w-3 h-3 animate-spin" /> Em Andamento
          </span>
        );
      case 'concluida':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Concluída
          </span>
        );
      case 'cancelada':
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30 flex items-center gap-1">
            <XCircle className="w-3 h-3" /> Cancelada
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-neutral-800 text-neutral-400 border border-neutral-700">
            Rascunho
          </span>
        );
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

      {/* Custom Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#181818] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl space-y-4 animate-scale-in text-left">
            <div className="flex items-center gap-3 text-amber-400">
              <div className="p-2.5 bg-amber-500/10 rounded-2xl border border-amber-500/20">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">{confirmModal.title}</h4>
                <p className="text-xs text-neutral-400 mt-0.5">Confirmação de ação</p>
              </div>
            </div>
            <p className="text-xs text-neutral-300 leading-relaxed bg-[#101010] p-3.5 rounded-xl border border-neutral-850">
              {confirmModal.message}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                className="py-2.5 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-750 text-neutral-300 font-bold text-xs transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black text-xs uppercase tracking-wider shadow-lg transition cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. TOP HEADER & NEW CAMPAIGN BUTTON */}
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-amber-500" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Gestão de Campanhas de Comunicação
            </h3>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Crie, agende e monitore campanhas multicanais para engajamento, ausência, campeonatos e comunicados.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="py-2.5 px-5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition cursor-pointer flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Nova Campanha
        </button>
      </div>

      {/* 2. FILTERS BAR */}
      <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Buscar campanha por nome ou objetivo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 pl-9 pr-3 focus:border-amber-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-amber-500 outline-none"
          >
            <option value="todos">Todos os Status</option>
            <option value="rascunho">Rascunho</option>
            <option value="agendada">Agendada</option>
            <option value="em_andamento">Em Andamento</option>
            <option value="concluida">Concluída</option>
            <option value="cancelada">Cancelada</option>
          </select>
        </div>
      </div>

      {/* 3. CAMPAIGNS LIST */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredCampanhas.length === 0 ? (
          <div className="col-span-2 p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800 text-neutral-500 space-y-2">
            <Megaphone className="w-8 h-8 mx-auto text-neutral-600" />
            <div className="font-bold text-white text-sm">Nenhuma campanha cadastrada</div>
            <div className="text-xs">Clique em "+ Nova Campanha" para criar seu primeiro disparo programado.</div>
          </div>
        ) : (
          filteredCampanhas.map((c) => (
            <div
              key={c.id}
              className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 hover:border-neutral-750 transition space-y-4 text-left"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    {getStatusBadge(c.status)}
                    <span className="text-[10px] font-bold uppercase text-neutral-400 bg-neutral-850 px-2 py-0.5 rounded border border-neutral-800">
                      {c.objetivo}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-white">{c.nome}</h4>
                </div>

                <div className="text-right text-[11px] text-neutral-500">
                  {c.dataAgendamento && (
                    <div className="flex items-center gap-1 text-purple-400">
                      <Clock className="w-3 h-3" />
                      <span>{c.dataAgendamento} {c.horaAgendamento}</span>
                    </div>
                  )}
                  {c.dataExecucao && (
                    <div className="flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{c.dataExecucao}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-[#0c0c0c] p-3 rounded-xl border border-neutral-850 text-xs text-neutral-300 leading-relaxed line-clamp-2">
                {c.mensagem}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs py-1 border-y border-neutral-900">
                <div>
                  <div className="font-bold text-white">{c.totalDestinatarios || alunos.length}</div>
                  <div className="text-[10px] text-neutral-500">Destinatários</div>
                </div>
                <div>
                  <div className="font-bold text-amber-400">{c.totalEnviadas || 0}</div>
                  <div className="text-[10px] text-neutral-500">Enviadas</div>
                </div>
                <div>
                  <div className="font-bold text-emerald-400">
                    {c.totalEnviadas && c.totalDestinatarios
                      ? `${Math.round((c.totalEnviadas / c.totalDestinatarios) * 100)}%`
                      : '0%'}
                  </div>
                  <div className="text-[10px] text-neutral-500">Taxa Entrega</div>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                  <Users className="w-3.5 h-3.5" />
                  <span>{c.publicoAlvo}</span>
                </div>

                <div className="flex items-center gap-1.5">
                  {c.status !== 'concluida' && (
                    <button
                      onClick={() => handleExecuteNow(c)}
                      className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1 transition cursor-pointer"
                      title="Disparar Agora"
                    >
                      <Play className="w-3.5 h-3.5" /> Disparar
                    </button>
                  )}

                  <button
                    onClick={() => handleOpenEdit(c)}
                    className="p-1.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-300 rounded-xl transition cursor-pointer"
                    title="Editar"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>

                  {onExcluirCampanha && (
                    <button
                      onClick={() => {
                        setConfirmModal({
                          isOpen: true,
                          title: 'Excluir Campanha',
                          message: `Deseja realmente excluir permanentemente a campanha "${c.nome}"?`,
                          onConfirm: () => {
                            onExcluirCampanha(c.id);
                            setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                            showToast(`Campanha "${c.nome}" excluída.`);
                          },
                        });
                      }}
                      className="p-1.5 bg-red-950/40 hover:bg-red-900 text-red-400 rounded-xl transition cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* 4. MODAL CRIAR / EDITAR CAMPANHA */}
      {showModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1100] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSubmit}
            className="bg-[#141414] rounded-3xl p-6 max-w-xl w-full border border-neutral-800 shadow-2xl relative animate-scale-in text-left space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900">
              <div className="flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-amber-500" />
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">
                  {editingCampanha ? 'Editar Campanha' : 'Nova Campanha de Comunicação'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-neutral-500 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                  Nome da Campanha *
                </label>
                <input
                  type="text"
                  placeholder="Ex: Convocação para Seminário Técnico"
                  value={formNome}
                  onChange={(e) => setFormNome(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-amber-500 outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Objetivo</label>
                  <select
                    value={formObjetivo}
                    onChange={(e) => setFormObjetivo(e.target.value as any)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-amber-500 outline-none"
                  >
                    <option value="engajamento">Engajamento & Presença</option>
                    <option value="ausencia">Retenção / Ausência</option>
                    <option value="evento">Evento & Seminário</option>
                    <option value="campeonato">Campeonato & Confronto</option>
                    <option value="graduacao">Graduação & Avaliação</option>
                    <option value="aviso_geral">Aviso Geral</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Público Alvo</label>
                  <select
                    value={formPublicoAlvo}
                    onChange={(e) => setFormPublicoAlvo(e.target.value as any)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-amber-500 outline-none"
                  >
                    <option value="todos">Todos os Alunos</option>
                    <option value="em_risco">Em Risco de Evasão / Ausentes</option>
                    <option value="graduacao">Elegíveis para Graduação</option>
                    <option value="inativos">Inativos</option>
                    <option value="turma">Por Turma</option>
                    <option value="faixa">Por Faixa</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Canal</label>
                  <select
                    value={formCanal}
                    onChange={(e) => setFormCanal(e.target.value as any)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-amber-500 outline-none"
                  >
                    <option value="notificacao_app">Notificação no App</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="todos">Ambos (App + WhatsApp)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                  Título / Assunto (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Treino Especial de Preparação"
                  value={formTitulo}
                  onChange={(e) => setFormTitulo(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                  Mensagem da Campanha *
                </label>
                <textarea
                  rows={4}
                  placeholder="Olá {{nome}}, convidamos você para a preparação técnica da ACBJJ..."
                  value={formMensagem}
                  onChange={(e) => setFormMensagem(e.target.value)}
                  className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-amber-500 outline-none"
                  required
                />
              </div>

              {/* Agendamento */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-[#0c0c0c] rounded-xl border border-neutral-850">
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
                    Agendar Data (Opcional)
                  </label>
                  <input
                    type="date"
                    value={formDataAgendamento}
                    onChange={(e) => setFormDataAgendamento(e.target.value)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-amber-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">Horário</label>
                  <input
                    type="time"
                    value={formHoraAgendamento}
                    onChange={(e) => setFormHoraAgendamento(e.target.value)}
                    className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-amber-500 outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="py-2 px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="py-2 px-6 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-lg transition cursor-pointer"
              >
                Salvar Campanha
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
