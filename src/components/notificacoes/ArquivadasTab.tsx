import React, { useState, useMemo } from 'react';
import {
  Archive,
  RotateCcw,
  Trash2,
  Search,
  Calendar,
  Clock,
  User,
  Users,
  Shield,
  Tag,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Zap,
} from 'lucide-react';
import { Notification, User as UserType } from '../../types';
import {
  canDeleteNotification,
  isNotificationOwnedByUser,
  getNotificationAuthorDisplay,
} from '../../utils/authorizationUtils';

interface ArquivadasTabProps {
  user: UserType;
  notificacoes?: Notification[];
  onAtualizarNotificacao: (notif: Notification) => void;
  onRemoverNotificacao: (notifId: string) => void;
  onRemoverVariasNotificacoes?: (notifIds: string[]) => void;
}

export const ArquivadasTab: React.FC<ArquivadasTabProps> = ({
  user,
  notificacoes = [],
  onAtualizarNotificacao,
  onRemoverNotificacao,
  onRemoverVariasNotificacoes,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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

  // Archived notifications
  const archivedList = useMemo(() => {
    return (notificacoes || []).filter((n) => {
      if (!n.arquivada && n.status !== 'Arquivada') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const tMatch = (n.titulo || '').toLowerCase().includes(q);
        const txtMatch = (n.texto || '').toLowerCase().includes(q);
        const pMatch = (n.para || '').toLowerCase().includes(q);
        const aMatch = (n.autorNome || n.de || '').toLowerCase().includes(q);
        if (!tMatch && !txtMatch && !pMatch && !aMatch) return false;
      }
      return true;
    });
  }, [notificacoes, searchQuery]);

  // Unarchive / Restore notification
  const handleUnarchive = (n: Notification) => {
    const restored: Notification = {
      ...n,
      arquivada: false,
      status: 'Enviada',
    };
    onAtualizarNotificacao(restored);
    showToast(`Notificação "${n.titulo || 'Notificação'}" restaurada para o feed ativo!`);
  };

  // Toggle selection
  const handleToggleSelect = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((i) => i !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  // Batch restore
  const handleBatchUnarchive = () => {
    if (selectedIds.length === 0) return;
    selectedIds.forEach((id) => {
      const n = notificacoes.find((item) => item.id === id);
      if (n) {
        onAtualizarNotificacao({
          ...n,
          arquivada: false,
          status: 'Enviada',
        });
      }
    });
    const count = selectedIds.length;
    setSelectedIds([]);
    showToast(`${count} notificações restauradas para o feed ativo!`);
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
            <div className="flex items-center gap-3 text-amber-500">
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
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Archive className="w-5 h-5 text-amber-500" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Notificações Arquivadas
            </h3>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Comunicações arquivadas que não aparecem mais no feed principal de alunos e professores.
          </p>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              onClick={handleBatchUnarchive}
              className="py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restaurar ({selectedIds.length})
            </button>
          </div>
        )}
      </div>

      {/* 2. SEARCH */}
      <div className="bg-[#141414] p-4 rounded-2xl border border-neutral-800">
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Buscar entre as mensagens arquivadas..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 pl-9 pr-3 focus:border-amber-500 outline-none"
          />
        </div>
      </div>

      {/* 3. LIST */}
      <div className="space-y-3">
        {archivedList.length === 0 ? (
          <div className="p-12 text-center bg-[#141414] rounded-2xl border border-neutral-800 text-neutral-500 space-y-2">
            <Archive className="w-8 h-8 mx-auto text-neutral-600" />
            <div className="font-bold text-white text-sm">Nenhuma notificação arquivada</div>
            <div className="text-xs">Quando você arquivar notificações do feed principal, elas ficarão guardadas aqui.</div>
          </div>
        ) : (
          archivedList.map((n) => {
            const canDelete = canDeleteNotification(n, user);
            const isSelected = selectedIds.includes(n.id);

            return (
              <div
                key={n.id}
                className={`bg-[#141414] p-4 rounded-2xl border transition-all text-left space-y-2 ${
                  isSelected ? 'border-amber-500/80 bg-amber-950/10' : 'border-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleSelect(n.id)}
                      className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                    />
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-neutral-800 text-neutral-400 border border-neutral-700">
                      {n.categoria || 'Aviso'}
                    </span>
                    <h4 className="text-xs font-bold text-white">{n.titulo || 'Notificação sem título'}</h4>
                  </div>

                  <span className="text-[11px] text-neutral-500 font-mono">{n.data}</span>
                </div>

                <p className="text-xs text-neutral-400 line-clamp-2 pl-6">{n.texto}</p>

                <div className="flex items-center justify-between pt-2 border-t border-neutral-900 pl-6">
                  <span className="text-[11px] text-neutral-500">
                    Destinatário: <strong className="text-neutral-300">{n.para || 'Todos'}</strong>
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleUnarchive(n)}
                      className="py-1 px-2.5 bg-neutral-800 hover:bg-neutral-750 text-emerald-400 font-bold text-xs rounded-lg transition cursor-pointer flex items-center gap-1"
                      title="Desarquivar"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restaurar
                    </button>

                    {canDelete && (
                      <button
                        onClick={() => {
                          setConfirmModal({
                            isOpen: true,
                            title: 'Excluir Definitivamente',
                            message: `Deseja realmente excluir permanentemente a notificação "${n.titulo || 'Sem título'}"?`,
                            onConfirm: () => {
                              onRemoverNotificacao(n.id);
                              setConfirmModal((prev) => ({ ...prev, isOpen: false }));
                              showToast('Notificação excluída permanentemente.');
                            },
                          });
                        }}
                        className="py-1 px-2.5 bg-red-950/40 hover:bg-red-900 text-red-400 font-bold text-xs rounded-lg transition cursor-pointer flex items-center gap-1"
                        title="Excluir Definitivamente"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Excluir
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
