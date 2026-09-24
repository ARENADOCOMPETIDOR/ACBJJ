import React, { useState, useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Clock,
  Flame,
  CheckCircle,
  XCircle,
  ShieldAlert,
  ChevronRight,
  Info,
  Calendar,
  User,
  Users,
  LogOut,
} from 'lucide-react';
import {
  AbsenceDeadlineInfo,
  getAbsenceDeadlineInfo,
  MOTIVO_FALTA_OFICIALIZADA_AUTOMATICA,
  MOTIVO_FALTA_IGNORADA_ALUNO,
} from '../utils/scheduleUtils';
import { formatProfessorDisplayName } from '../utils/professorUtils';

const formatProfName = (pName?: string) => {
  if (!pName || pName.trim() === '') return '';
  return formatProfessorDisplayName(pName.trim(), '').toUpperCase();
};

export interface PendingAbsenceItem {
  dateStr: string;
  turma: string;
  horario: string;
  professorNome: string;
  deadlineInfo: AbsenceDeadlineInfo;
}

export interface ModalJustificativaPendenteProps {
  pendingAbsenceDates: PendingAbsenceItem[];
  studentId: number | string;
  studentNome: string;
  onAddJustificativa?: (
    alunoId: any,
    alunoNome: string,
    data: string,
    motivo: string,
    turma?: string,
    horario?: string,
    professorNome?: string,
    status?: 'pendente' | 'aprovada' | 'rejeitada'
  ) => Promise<boolean | void> | boolean | void;
  onOfficializeExpired?: (item: PendingAbsenceItem) => Promise<void> | void;
  onLogout?: () => void;
}

export const ModalJustificativaPendente: React.FC<ModalJustificativaPendenteProps> = ({
  pendingAbsenceDates,
  studentId,
  studentNome,
  onAddJustificativa,
  onOfficializeExpired,
  onLogout,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [blockingJustificationText, setBlockingJustificationText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAutoExpiring, setIsAutoExpiring] = useState(false);

  // Garante que o selectedIndex seja válido mesmo se a lista encolher
  const safeIndex = selectedIndex >= pendingAbsenceDates.length ? 0 : selectedIndex;
  const currentItem = pendingAbsenceDates[safeIndex];

  // Estado local do timer para re-renderizar SOMENTE este componente a cada segundo
  const [deadlineInfo, setDeadlineInfo] = useState<AbsenceDeadlineInfo | null>(() => {
    return currentItem ? getAbsenceDeadlineInfo(currentItem.dateStr) : null;
  });

  const hasExpiredTriggeredRef = useRef<{ [dateStr: string]: boolean }>({});

  // Reset text quando troca o item selecionado
  useEffect(() => {
    setBlockingJustificationText('');
  }, [currentItem?.dateStr]);

  // Contador regressivo alimentado diretamente pela API do AI Studio (Node.js Express SSE / Snapshot)
  // Sem chamadas ao banco Neon e com garantia de autoridade temporal do servidor
  useEffect(() => {
    if (!currentItem) return;

    let eventSource: EventSource | null = null;
    let fallbackInterval: any = null;
    let serverOffsetMs = 0;

    // Inicialização com a autoridade de relógio do servidor AI Studio
    const setupSync = async () => {
      try {
        const res = await fetch(`/api/absence/deadline-status?dates=${encodeURIComponent(currentItem.dateStr)}`);
        if (res.ok) {
          const data = await res.json();
          if (data?.serverTimeMs) {
            serverOffsetMs = data.serverTimeMs - Date.now();
          }
          if (Array.isArray(data?.items) && data.items.length > 0) {
            const serverItem = data.items[0];
            setDeadlineInfo(serverItem);
            if (serverItem.isExpired && !hasExpiredTriggeredRef.current[currentItem.dateStr]) {
              hasExpiredTriggeredRef.current[currentItem.dateStr] = true;
              handleAutoExpire(currentItem);
            }
          }
        }
      } catch (e) {
        // Fallback se rede instável
      }

      // Conexão streaming em tempo real via Server-Sent Events (SSE) gerenciada pelo AI Studio
      if (typeof window !== 'undefined' && 'EventSource' in window) {
        try {
          eventSource = new EventSource(`/api/absence/countdown-stream?dates=${encodeURIComponent(currentItem.dateStr)}`);

          eventSource.onmessage = (event) => {
            try {
              const streamData = JSON.parse(event.data);
              if (Array.isArray(streamData?.items) && streamData.items.length > 0) {
                const streamItem = streamData.items[0];
                setDeadlineInfo(streamItem);

                if (streamItem.isExpired && !hasExpiredTriggeredRef.current[currentItem.dateStr]) {
                  hasExpiredTriggeredRef.current[currentItem.dateStr] = true;
                  handleAutoExpire(currentItem);
                }
              }
            } catch (err) {
              console.warn('[SSE Parse Notice]', err);
            }
          };

          eventSource.onerror = () => {
            // Em caso de fechamento ou erro no SSE, transiciona para o timer sincronizado
            if (eventSource) {
              eventSource.close();
              eventSource = null;
            }
            if (!fallbackInterval) {
              fallbackInterval = setInterval(() => {
                const now = Date.now() + serverOffsetMs;
                const info = getAbsenceDeadlineInfo(currentItem.dateStr, now);
                setDeadlineInfo(info);
                if (info.isExpired && !hasExpiredTriggeredRef.current[currentItem.dateStr]) {
                  hasExpiredTriggeredRef.current[currentItem.dateStr] = true;
                  handleAutoExpire(currentItem);
                }
              }, 1000);
            }
          };
        } catch (err) {
          console.warn('[SSE Init Notice]', err);
        }
      } else {
        // Fallback para navegadores legados sem EventSource
        fallbackInterval = setInterval(() => {
          const now = Date.now() + serverOffsetMs;
          const info = getAbsenceDeadlineInfo(currentItem.dateStr, now);
          setDeadlineInfo(info);
          if (info.isExpired && !hasExpiredTriggeredRef.current[currentItem.dateStr]) {
            hasExpiredTriggeredRef.current[currentItem.dateStr] = true;
            handleAutoExpire(currentItem);
          }
        }, 1000);
      }
    };

    setupSync();

    return () => {
      if (eventSource) {
        eventSource.close();
      }
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
      }
    };
  }, [currentItem?.dateStr]);

  if (!currentItem || !deadlineInfo) {
    return null;
  }

  // Handler de oficialização automática ao esgotar o prazo
  const handleAutoExpire = async (item: PendingAbsenceItem) => {
    if (!onAddJustificativa || isAutoExpiring) return;
    setIsAutoExpiring(true);
    try {
      await onAddJustificativa(
        studentId,
        studentNome,
        item.dateStr,
        MOTIVO_FALTA_OFICIALIZADA_AUTOMATICA,
        item.turma,
        item.horario,
        formatProfName(item.professorNome),
        'rejeitada'
      );
      if (onOfficializeExpired) {
        await onOfficializeExpired(item);
      }
    } catch (err) {
      console.error('Falha na oficialização automática do prazo expirado:', err);
    } finally {
      setIsAutoExpiring(false);
    }
  };

  // Handler de envio manual de justificativa pelo aluno (status 'pendente')
  const handleSubmitJustificativa = async () => {
    if (!onAddJustificativa || !blockingJustificationText.trim() || isSubmitting || deadlineInfo.isExpired) {
      return;
    }
    setIsSubmitting(true);
    try {
      const ok = await onAddJustificativa(
        studentId,
        studentNome,
        currentItem.dateStr,
        blockingJustificationText.trim(),
        currentItem.turma,
        currentItem.horario,
        formatProfName(currentItem.professorNome),
        'pendente'
      );
      if (ok !== false) {
        setBlockingJustificationText('');
      }
    } catch (err) {
      console.error('Erro ao enviar justificativa:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handler do botão Ignorar (status 'rejeitada', oficialização manual por escolha do aluno)
  const handleIgnorar = async () => {
    if (!onAddJustificativa || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const ok = await onAddJustificativa(
        studentId,
        studentNome,
        currentItem.dateStr,
        MOTIVO_FALTA_IGNORADA_ALUNO,
        currentItem.turma,
        currentItem.horario,
        formatProfName(currentItem.professorNome),
        'rejeitada'
      );
      if (ok !== false) {
        setBlockingJustificationText('');
      }
    } catch (err) {
      console.error('Erro ao ignorar e registrar falta:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Configuração visual dos 4 patamares de urgência
  const urgency = deadlineInfo.urgencyLevel;

  // Estilos de container e bordas
  const getContainerStyle = () => {
    switch (urgency) {
      case 'critical':
        return {
          cardBorder: 'border-2 border-red-500 shadow-[0_0_50px_rgba(239,68,68,0.5)] ring-2 ring-red-500/40',
          topGradient: 'bg-gradient-to-r from-red-600 via-rose-500 to-red-600 h-2 animate-pulse shadow-[0_0_20px_rgba(239,68,68,0.8)]',
          badgeBg: 'bg-red-950/70 border border-red-500/80 text-red-300',
          countdownBox: 'bg-gradient-to-b from-red-950/80 to-[#120808] border-2 border-red-500 shadow-[0_0_30px_rgba(239,68,68,0.45)]',
          timerColor: 'text-red-400 drop-shadow-[0_0_12px_rgba(239,68,68,0.9)] animate-pulse',
          label: 'URGENTE • PRAZO QUASE ESGOTADO',
          subLabel: 'Menos de 1 hora restante! Ao zerar, a falta será oficializada automaticamente.',
          pulseIcon: true,
        };
      case 'high':
        return {
          cardBorder: 'border-2 border-orange-500 shadow-[0_0_35px_rgba(249,115,22,0.35)]',
          topGradient: 'bg-gradient-to-r from-red-600 via-orange-500 to-red-600 h-2',
          badgeBg: 'bg-orange-950/60 border border-orange-500/70 text-orange-300',
          countdownBox: 'bg-gradient-to-b from-orange-950/60 to-[#140e08] border-2 border-orange-500/90 shadow-[0_0_20px_rgba(249,115,22,0.25)]',
          timerColor: 'text-orange-400 drop-shadow-[0_0_8px_rgba(249,115,22,0.6)]',
          label: 'ÚLTIMAS HORAS • PRAZO SE ESGOTANDO',
          subLabel: 'Restam menos de 5 horas. Justifique agora para evitar o registro automático da falta.',
          pulseIcon: false,
        };
      case 'medium':
        return {
          cardBorder: 'border-2 border-amber-500 shadow-[0_0_25px_rgba(245,158,11,0.25)]',
          topGradient: 'bg-gradient-to-r from-amber-500 via-orange-500 to-red-500 h-1.5',
          badgeBg: 'bg-amber-950/50 border border-amber-500/60 text-amber-300',
          countdownBox: 'bg-gradient-to-b from-amber-950/40 to-[#14120c] border border-amber-500/70 shadow-[0_0_15px_rgba(245,158,11,0.15)]',
          timerColor: 'text-amber-400',
          label: 'ATENÇÃO AO PRAZO • RESTAM MENOS DE 10 HORAS',
          subLabel: 'Envie sua justificativa hoje para análise do professor responsável.',
          pulseIcon: false,
        };
      case 'expired':
        return {
          cardBorder: 'border-2 border-neutral-700 shadow-xl',
          topGradient: 'bg-neutral-700 h-1.5',
          badgeBg: 'bg-neutral-800 border border-neutral-700 text-neutral-400',
          countdownBox: 'bg-neutral-900 border border-neutral-800',
          timerColor: 'text-neutral-500',
          label: 'PRAZO EXPIRADO',
          subLabel: 'O prazo de 1 dia encerrou. Oficializando falta automaticamente...',
          pulseIcon: false,
        };
      default: // 'normal'
        return {
          cardBorder: 'border-2 border-orange-500/50 shadow-2xl shadow-orange-950/20',
          topGradient: 'bg-gradient-to-r from-orange-500 via-red-500 to-amber-500 h-1.5',
          badgeBg: 'bg-orange-950/30 border border-orange-500/40 text-orange-400',
          countdownBox: 'bg-gradient-to-b from-neutral-900 to-[#141414] border border-neutral-800',
          timerColor: 'text-orange-400',
          label: 'PRAZO OFICIAL DE 1 DIA PARA JUSTIFICAR',
          subLabel: `Prazo encerra em ${deadlineInfo.deadlineDayFormatted} às 23:59:59 (Horário de Brasília).`,
          pulseIcon: false,
        };
    }
  };

  const style = getContainerStyle();

  return (
    <div className="fixed inset-0 z-[99999] bg-black/95 backdrop-blur-md flex items-start justify-center pt-4 sm:pt-10 p-4 overflow-y-auto animate-fade-in select-none">
      <div
        className={`bg-[#141414] rounded-3xl p-6 sm:p-8 max-w-lg w-full text-left space-y-6 relative overflow-hidden my-auto sm:my-0 transition-all duration-300 ${style.cardBorder}`}
      >
        {/* Top Glow Bar */}
        <div className={`absolute top-0 left-0 right-0 ${style.topGradient}`} />

        {/* Modal Header */}
        <div className="flex items-center gap-3 border-b border-neutral-800 pb-4">
          <div
            className={`p-3 rounded-2xl shrink-0 ${
              urgency === 'critical'
                ? 'bg-red-500/20 border border-red-500/50 text-red-500 animate-pulse'
                : urgency === 'high'
                ? 'bg-orange-500/20 border border-orange-500/40 text-orange-500 animate-pulse'
                : 'bg-red-500/10 border border-red-500/30 text-red-500'
            }`}
          >
            {urgency === 'critical' || urgency === 'high' ? (
              <Flame className="w-7 h-7" />
            ) : (
              <AlertTriangle className="w-7 h-7" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-orange-500 block">
                Pendente de Presença ({pendingAbsenceDates.length}{' '}
                {pendingAbsenceDates.length === 1 ? 'aula' : 'aulas'})
              </span>
              {pendingAbsenceDates.length > 1 && (
                <span className="text-[10px] font-bold text-neutral-400 bg-neutral-850 px-2 py-0.5 rounded-full border border-neutral-750">
                  {safeIndex + 1} de {pendingAbsenceDates.length}
                </span>
              )}
            </div>
            <h3 className="text-lg font-black text-white uppercase tracking-wider mt-0.5">
              Aula Não Confirmada
            </h3>
          </div>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="shrink-0 flex items-center gap-1.5 py-2 px-3 bg-neutral-900 hover:bg-neutral-800 border border-neutral-750 text-neutral-300 hover:text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition cursor-pointer"
              title="Sair sem justificar agora"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          )}
        </div>

        {/* Tabs de Seleção se houver mais de uma falta pendente */}
        {pendingAbsenceDates.length > 1 && (
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
              Selecione a aula para justificar:
            </span>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
              {pendingAbsenceDates.map((item, idx) => {
                const itemInfo = getAbsenceDeadlineInfo(item.dateStr);
                const isSelected = idx === safeIndex;
                const formattedDate = item.dateStr.split('-').reverse().slice(0, 2).join('/');
                return (
                  <button
                    key={item.dateStr}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500 text-black shadow-lg shadow-orange-500/30 font-black'
                        : 'bg-neutral-850 border border-neutral-750 text-neutral-300 hover:text-white hover:bg-neutral-800'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Aula {formattedDate}</span>
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.2 rounded-md ${
                        isSelected
                          ? 'bg-black/25 text-black font-black'
                          : 'bg-neutral-900 text-neutral-400'
                      }`}
                    >
                      {itemInfo.formattedRemaining}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* CONTADOR REGRESSIVO AO VIVO COM DESTAQUE VISUAL CRESCENTE */}
        <div className={`rounded-2xl p-4 transition-all duration-300 space-y-2 ${style.countdownBox}`}>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg ${style.badgeBg}`}
            >
              {urgency === 'critical' ? (
                <AlertTriangle className="w-3.5 h-3.5 animate-bounce" />
              ) : urgency === 'high' ? (
                <Flame className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              {style.label}
            </span>

            <span className="text-[10px] font-bold text-neutral-400">
              Até {deadlineInfo.deadlineDayFormatted} às 23:59
            </span>
          </div>

          <div className="flex items-baseline justify-between pt-1">
            <div className="space-y-0.5">
              <span className="text-[11px] font-bold text-neutral-300 block">
                Tempo restante para justificar:
              </span>
              <span className="text-[10px] text-neutral-400 block leading-tight">
                {style.subLabel}
              </span>
            </div>

            <div className="text-right shrink-0">
              <div
                className={`font-mono font-black text-2xl sm:text-3xl tracking-widest ${style.timerColor}`}
              >
                {deadlineInfo.formattedRemaining}
              </div>
              <span className="text-[9px] font-bold text-neutral-500 uppercase tracking-widest block">
                Horas : Min : Seg
              </span>
            </div>
          </div>
        </div>

        <p className="text-xs text-neutral-300 leading-relaxed font-medium">
          Para prosseguir e liberar o acesso à sua área do aluno, envie uma justificativa para a falta abaixo
          dentro do prazo oficial.
        </p>

        {/* DETALHES DA AULA */}
        <div className="bg-[#1a1a1a] border border-neutral-800 rounded-2xl p-4 space-y-2 text-xs">
          <div className="flex justify-between items-center text-neutral-400">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-neutral-500" />
              Data da Aula:
            </span>
            <strong className="text-white text-sm font-bold">
              {currentItem.dateStr.split('-').reverse().join('/')}
            </strong>
          </div>
          <div className="flex justify-between items-center text-neutral-400">
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-neutral-500" />
              Turma:
            </span>
            <strong className="text-orange-400 font-bold">{currentItem.turma}</strong>
          </div>
          <div className="flex justify-between items-center text-neutral-400">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-neutral-500" />
              Horário Oficial:
            </span>
            <strong className="text-neutral-200 font-semibold">{currentItem.horario}</strong>
          </div>
          <div className="flex justify-between items-center text-neutral-400">
            <span className="flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-neutral-500" />
              Professor Responsável:
            </span>
            <strong className="text-neutral-200 font-black uppercase">
              {formatProfName(currentItem.professorNome)}
            </strong>
          </div>
        </div>

        {/* FORMULÁRIO DE JUSTIFICATIVA */}
        <div className="space-y-2">
          <label className="block text-xs font-black uppercase tracking-wider text-neutral-300">
            Motivo da Ausência:
          </label>
          <textarea
            value={blockingJustificationText}
            onChange={(e) => setBlockingJustificationText(e.target.value)}
            placeholder="Ex.: Imprevisto no trabalho, consulta médica, viagem..."
            rows={3}
            disabled={isSubmitting || isAutoExpiring || deadlineInfo.isExpired}
            className="w-full bg-[#1c1c1c] border border-neutral-750 focus:border-orange-500 rounded-xl p-3 text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-1 focus:ring-orange-500 transition resize-none disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>

        {/* AÇÕES: JUSTIFICAR OU IGNORAR */}
        <div className="grid grid-cols-2 gap-3 pt-2">
          {/* Botão Justificar (Status 'pendente' para análise do professor) */}
          <button
            type="button"
            onClick={handleSubmitJustificativa}
            disabled={
              !blockingJustificationText.trim() ||
              isSubmitting ||
              isAutoExpiring ||
              deadlineInfo.isExpired
            }
            className={`py-3 px-4 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer active:scale-95 ${
              blockingJustificationText.trim() &&
              !isSubmitting &&
              !isAutoExpiring &&
              !deadlineInfo.isExpired
                ? 'bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white shadow-lg shadow-orange-500/25'
                : 'bg-neutral-800 text-neutral-500 border border-neutral-750 cursor-not-allowed opacity-50'
            }`}
          >
            <CheckCircle className="w-4 h-4" />
            <span>
              {isSubmitting
                ? 'Enviando...'
                : deadlineInfo.isExpired
                ? 'Prazo Expirado'
                : 'Justificar'}
            </span>
          </button>

          {/* Botão Ignorar (Oficialização manual imediata por escolha do aluno) */}
          <button
            type="button"
            onClick={handleIgnorar}
            disabled={isSubmitting || isAutoExpiring}
            className={`py-3 px-4 bg-red-600 hover:bg-red-700 border border-red-500 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer active:scale-95 shadow-lg shadow-red-600/30 ${
              isSubmitting || isAutoExpiring
                ? 'opacity-50 cursor-not-allowed'
                : 'hover:brightness-105'
            }`}
          >
            <XCircle className="w-4 h-4" />
            <span>{isSubmitting ? 'Processando...' : 'Ignorar'}</span>
          </button>
        </div>

        {/* Nota explicativa inferior da regra de 1 dia */}
        <div className="flex items-start gap-2 pt-2 border-t border-neutral-850 text-[10px] text-neutral-400">
          <Info className="w-3.5 h-3.5 text-neutral-500 shrink-0 mt-0.5" />
          <p className="leading-normal">
            <strong>Regra Oficial:</strong> O aluno possui até o encerramento do dia seguinte à aula
            (23:59:59) para justificar a ausência. Faltas não justificadas dentro do prazo são
            oficializadas automaticamente.
          </p>
        </div>
      </div>
    </div>
  );
};
