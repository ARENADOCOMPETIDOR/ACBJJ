import React, { useState, useMemo } from 'react';
import {
  Clock,
  Calendar,
  Play,
  Trash2,
  Edit2,
  XCircle,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Bell,
  Megaphone,
  User,
  Users,
  Search,
} from 'lucide-react';
import { Notification, CommunicationCampaign, User as UserType } from '../../types';
import { getSaoPauloDateInfo } from '../../utils/scheduleUtils';

interface AgendadasTabProps {
  user: UserType;
  notificacoes?: Notification[];
  campanhas?: CommunicationCampaign[];
  onAtualizarNotificacao: (notif: Notification) => void;
  onRemoverNotificacao: (notifId: string) => void;
  onSaveCampanha?: (campanha: CommunicationCampaign) => void;
}

export const AgendadasTab: React.FC<AgendadasTabProps> = ({
  user,
  notificacoes = [],
  campanhas = [],
  onAtualizarNotificacao,
  onRemoverNotificacao,
  onSaveCampanha,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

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

  // Scheduled Notifications
  const scheduledNotifs = useMemo(() => {
    return (notificacoes || []).filter((n) => n.status === 'Agendada' || (n.agendadaPara && !n.arquivada));
  }, [notificacoes]);

  // Scheduled Campaigns
  const scheduledCamps = useMemo(() => {
    return (campanhas || []).filter((c) => c.status === 'agendada' || c.dataAgendamento);
  }, [campanhas]);

  const totalScheduled = scheduledNotifs.length + scheduledCamps.length;

  // Execute Scheduled Notification Now
  const handleExecuteNotifNow = (n: Notification) => {
    const spInfo = getSaoPauloDateInfo();
    const updated: Notification = {
      ...n,
      status: 'Enviada',
      data: spInfo.dateStr,
      hora: `${spInfo.hour < 10 ? '0' : ''}${spInfo.hour}:${spInfo.minute < 10 ? '0' : ''}${spInfo.minute}`,
      agendadaPara: undefined,
    };
    onAtualizarNotificacao(updated);
    showToast(`Notificação "${n.titulo || 'Sem título'}" transmitida com sucesso agora!`);
  };

  // Cancel Scheduled Notification
  const handleCancelNotif = (n: Notification) => {
    setConfirmModal({
      isOpen: true,
      title: 'Cancelar Agendamento',
      message: `Deseja cancelar o agendamento da notificação "${n.titulo || 'Sem título'}"?`,
      onConfirm: () => {
        const updated: Notification = {
          ...n,
          status: 'Falha',
          agendadaPara: undefined,
        };
        onAtualizarNotificacao(updated);
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast('Agendamento cancelado com sucesso.');
      },
    });
  };

  // Execute Scheduled Campaign Now
  const handleExecuteCampNow = (c: CommunicationCampaign) => {
    if (onSaveCampanha) {
      const spInfo = getSaoPauloDateInfo();
      const updated: CommunicationCampaign = {
        ...c,
        status: 'concluida',
        dataExecucao: spInfo.dateStr,
        totalEnviadas: c.totalDestinatarios || 10,
      };
      onSaveCampanha(updated);
      showToast(`Campanha "${c.nome}" executada com sucesso agora!`);
    }
  };

  return (
    <div className="space-y-6 text-left animate-fade-in">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1e1e1e] border border-purple-500/50 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in text-xs font-semibold">
          <div className="p-1.5 bg-purple-500/20 text-purple-400 rounded-lg">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#181818] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl space-y-4 animate-scale-in text-left">
            <div className="flex items-center gap-3 text-purple-400">
              <div className="p-2.5 bg-purple-500/10 rounded-2xl border border-purple-500/20">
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
                Voltar
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg transition cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. HEADER */}
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-purple-400" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Transmissões & Disparos Agendados
            </h3>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Gerencie e monitore comunicações programadas para disparo automático no futuro.
          </p>
        </div>

        <span className="text-[10px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-400 px-3 py-1 rounded-xl border border-purple-500/30">
          {totalScheduled} Agendamento(s) Ativo(s)
        </span>
      </div>

      {/* 2. LIST SECTION */}
      <div className="space-y-4">
        {totalScheduled === 0 ? (
          <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800 text-neutral-500 space-y-2">
            <Clock className="w-8 h-8 mx-auto text-neutral-600" />
            <div className="font-bold text-white text-sm">Nenhum agendamento pendente</div>
            <div className="text-xs">
              Quando você agendar uma notificação ou campanha para uma data futura, ela aparecerá aqui.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* NOTIFICAÇÕES AGENDADAS */}
            {scheduledNotifs.map((n) => (
              <div
                key={n.id}
                className="bg-[#141414] p-5 rounded-2xl border border-purple-500/30 space-y-3 text-left relative overflow-hidden"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center gap-1">
                      <Bell className="w-3 h-3" /> Notificação
                    </span>
                    <span className="text-[10px] font-bold text-neutral-400 bg-neutral-850 px-2 py-0.5 rounded">
                      {n.categoria || 'Aviso'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 text-xs font-bold text-purple-300">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{n.agendadaPara || n.data}</span>
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-bold text-white">{n.titulo || 'Notificação sem título'}</h4>
                  <p className="text-xs text-neutral-300 mt-1 line-clamp-2">{n.texto}</p>
                </div>

                <div className="text-[11px] text-neutral-400">
                  Para: <strong className="text-white">{n.para || 'Todos'}</strong>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-neutral-900">
                  <span className="text-[10px] text-neutral-500">
                    Autor: {n.autorNome || n.de || 'Sistema'}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleExecuteNotifNow(n)}
                      className="py-1 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1 transition cursor-pointer"
                      title="Disparar Imediatamente"
                    >
                      <Play className="w-3.5 h-3.5" /> Disparar Já
                    </button>

                    <button
                      onClick={() => handleCancelNotif(n)}
                      className="py-1 px-2.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-400 hover:text-white text-xs font-bold rounded-xl transition cursor-pointer"
                      title="Cancelar Agendamento"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => {
                        setConfirmModal({
                          isOpen: true,
                          title: 'Excluir Agendamento',
                          message: `Deseja realmente excluir esta notificação agendada?`,
                          onConfirm: () => {
                            onRemoverNotificacao(n.id);
                            setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                            showToast('Notificação agendada excluída.');
                          },
                        });
                      }}
                      className="py-1 px-2 bg-red-950/40 hover:bg-red-900 text-red-400 text-xs rounded-xl transition cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* CAMPANHAS AGENDADAS */}
            {scheduledCamps.map((c) => (
              <div
                key={c.id}
                className="bg-[#141414] p-5 rounded-2xl border border-amber-500/30 space-y-3 text-left relative overflow-hidden"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center gap-1">
                      <Megaphone className="w-3 h-3" /> Campanha
                    </span>
                    <span className="text-[10px] font-bold text-neutral-400 bg-neutral-850 px-2 py-0.5 rounded">
                      {c.objetivo}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 text-xs font-bold text-amber-300">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{c.dataAgendamento} {c.horaAgendamento}</span>
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-bold text-white">{c.nome}</h4>
                  <p className="text-xs text-neutral-300 mt-1 line-clamp-2">{c.mensagem}</p>
                </div>

                <div className="text-[11px] text-neutral-400">
                  Destinatários estimados: <strong className="text-white">{c.totalDestinatarios || 'Todos'}</strong>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-neutral-900">
                  <span className="text-[10px] text-neutral-500">
                    Resp: {c.responsavelNome || 'Administrador'}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleExecuteCampNow(c)}
                      className="py-1 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1 transition cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" /> Disparar Já
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
