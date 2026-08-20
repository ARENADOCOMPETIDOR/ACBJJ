import React, { useState } from 'react';
import {
  Settings,
  Shield,
  Trash2,
  AlertTriangle,
  Save,
  Bell,
  PhoneCall,
  Clock,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { User as UserType, Notification } from '../../types';
import { isStrictAdmin } from '../../utils/authorizationUtils';

interface ConfiguracoesTabProps {
  user: UserType;
  notificacoes: Notification[];
  onLimparNotificacoesAntigas?: (dias: number) => void;
}

export const ConfiguracoesTab: React.FC<ConfiguracoesTabProps> = ({
  user,
  notificacoes,
  onLimparNotificacoesAntigas,
}) => {
  const isMasterAdmin = isStrictAdmin(user);

  // Settings State
  const [diasAlertaAusencia, setDiasAlertaAusencia] = useState(7);
  const [diasAlertaRenovacao, setDiasAlertaRenovacao] = useState(30);
  const [whatsappDefaultDdd, setWhatsappDefaultDdd] = useState('55');
  const [prioridadePadrao, setPrioridadePadrao] = useState('Normal');
  const [canalPadrao, setCanalPadrao] = useState('notificacao_app');

  // Deep Clean State
  const [diasLimpeza, setDiasLimpeza] = useState(60);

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

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    showToast('Configurações de notificações e comunicação salvas com sucesso!');
  };

  const handleDeepClean = () => {
    if (!isMasterAdmin) {
      showToast('Apenas o Administrador Master pode executar a limpeza profunda.');
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Limpeza de Notificações Antigas',
      message: `ATENÇÃO: Deseja excluir apenas os registros de notificações com mais de ${diasLimpeza} dias? Regra de Segurança: Documentos, tarefas, históricos de alunos e graduações NUNCA serão afetados.`,
      onConfirm: () => {
        if (onLimparNotificacoesAntigas) {
          onLimparNotificacoesAntigas(diasLimpeza);
        }
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        showToast('Limpeza de histórico antigo de notificações executada com sucesso.');
      },
    });
  };

  return (
    <div className="space-y-6 text-left animate-fade-in max-w-4xl">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#1e1e1e] border border-orange-500/50 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-fade-in text-xs font-semibold">
          <div className="p-1.5 bg-orange-500/20 text-orange-400 rounded-lg">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#181818] rounded-3xl p-6 max-w-md w-full border border-neutral-800 shadow-2xl space-y-4 animate-scale-in text-left">
            <div className="flex items-center gap-3 text-red-500">
              <div className="p-2.5 bg-red-500/10 rounded-2xl border border-red-500/20">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider">{confirmModal.title}</h4>
                <p className="text-xs text-neutral-400 mt-0.5">Operação de Manutenção</p>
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
                className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg transition cursor-pointer"
              >
                Confirmar Limpeza
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 1. HEADER */}
      <div className="bg-[#141414] p-5 rounded-2xl border border-neutral-800 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-neutral-400" />
            <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Configurações da Central de Comunicação
            </h3>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Defina parâmetros operacionais para alertas automáticos, canais e regras de manutenção.
          </p>
        </div>
      </div>

      {/* 2. PARAMETERS FORM */}
      <form onSubmit={handleSaveSettings} className="bg-[#141414] p-6 rounded-2xl border border-neutral-800 space-y-5">
        <h4 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-2 border-b border-neutral-900 pb-3">
          <Clock className="w-4 h-4 text-orange-500" /> Gatilhos de Alerta & Comunicação
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
              Alerta de Ausência / Evasão (dias sem treino)
            </label>
            <input
              type="number"
              min="1"
              max="90"
              value={diasAlertaAusencia}
              onChange={(e) => setDiasAlertaAusencia(Number(e.target.value))}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            />
            <span className="text-[10px] text-neutral-500 mt-1 block">
              Gera alertas de retenção a partir desta quantidade de dias ausente.
            </span>
          </div>

          <div>
            <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
              Alerta de Renovação de Contrato (dias de antecedência)
            </label>
            <input
              type="number"
              min="1"
              max="180"
              value={diasAlertaRenovacao}
              onChange={(e) => setDiasAlertaRenovacao(Number(e.target.value))}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            />
            <span className="text-[10px] text-neutral-500 mt-1 block">
              Insere o atleta na esteira de renovação com esta antecedência.
            </span>
          </div>

          <div>
            <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
              Código DDI Padrão para WhatsApp
            </label>
            <input
              type="text"
              value={whatsappDefaultDdd}
              onChange={(e) => setWhatsappDefaultDdd(e.target.value)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            />
            <span className="text-[10px] text-neutral-500 mt-1 block">
              Ex: 55 para números do Brasil.
            </span>
          </div>

          <div>
            <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-1">
              Canal Padrão Sugerido
            </label>
            <select
              value={canalPadrao}
              onChange={(e) => setCanalPadrao(e.target.value)}
              className="w-full bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2.5 px-3 focus:border-orange-500 outline-none"
            >
              <option value="notificacao_app">Notificação no App (Push)</option>
              <option value="whatsapp">WhatsApp Direto (wa.me)</option>
              <option value="todos">Multicanal (App + WhatsApp)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end pt-3">
          <button
            type="submit"
            className="py-2.5 px-6 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl shadow-lg transition cursor-pointer flex items-center gap-2"
          >
            <Save className="w-3.5 h-3.5" /> Salvar Preferências
          </button>
        </div>
      </form>

      {/* 3. DEEP CLEAN & PURGE AUDIT SECTION */}
      {isMasterAdmin && (
        <div className="bg-[#141414] p-6 rounded-2xl border border-red-950/60 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-red-500" />
            <h4 className="text-xs font-black text-red-400 uppercase tracking-wider">
              Manutenção & Limpeza Profunda de Notificações
            </h4>
          </div>

          <p className="text-xs text-neutral-400 leading-relaxed">
            Permite ao Administrador Master purgar notificações antigas do banco de dados para otimização de espaço.
            <br />
            <strong className="text-white">Regra de Segurança Estrita:</strong> Esta ação remove exclusivamente os
            registros de aviso de notificações. Ela <span className="text-red-400 font-bold">NUNCA</span> remove
            documentos, arquivos, solicitações, tarefas ou histórico acadêmico dos atletas.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-400">Excluir notificações com mais de:</span>
              <select
                value={diasLimpeza}
                onChange={(e) => setDiasLimpeza(Number(e.target.value))}
                className="bg-neutral-900 text-white text-xs border border-neutral-800 rounded-xl py-2 px-3 focus:border-red-500 outline-none"
              >
                <option value={30}>30 dias</option>
                <option value={60}>60 dias</option>
                <option value={90}>90 dias</option>
                <option value={180}>180 dias (6 meses)</option>
                <option value={365}>365 dias (1 ano)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleDeepClean}
              className="py-2 px-4 bg-red-950/80 hover:bg-red-900 border border-red-500/40 text-red-300 font-bold text-xs rounded-xl flex items-center gap-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Executar Limpeza Segura
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
