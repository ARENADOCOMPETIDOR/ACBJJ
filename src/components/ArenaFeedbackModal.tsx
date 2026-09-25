import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Info,
  HelpCircle,
  Trash2,
  X,
  ArrowRight,
} from 'lucide-react';
import { FeedbackItem, FeedbackType } from '../types/feedback';

interface ArenaFeedbackModalProps {
  item: FeedbackItem | null;
  onConfirm?: () => void;
  onCancel?: () => void;
  onClose?: () => void;
}

export default function ArenaFeedbackModal({
  item,
  onConfirm,
  onCancel,
  onClose,
}: ArenaFeedbackModalProps) {
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!item) return;

    // Foco automático no botão de ação principal
    const timer = setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 60);

    // Fechamento ou cancelamento por teclado
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (item.type === 'confirmation' || item.type === 'destructive') {
          (onCancel || item.onCancel || onClose || item.onClose)?.();
        } else {
          (onConfirm || item.onConfirm || onClose || item.onClose)?.();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [item, onConfirm, onCancel, onClose]);

  if (!item) return null;

  const isConfirmation = item.type === 'confirmation' || item.type === 'destructive';
  const isDestructive = item.destructive || item.type === 'destructive';

  const handleConfirm = () => {
    if (onConfirm) onConfirm();
    if (item.onConfirm) item.onConfirm();
    if (onClose) onClose();
  };

  const handleCancel = () => {
    if (onCancel) onCancel();
    if (item.onCancel) item.onCancel();
    if (onClose) onClose();
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    // Se for confirmação ou destrutivo, não fechar acidentalmente ao clicar no backdrop
    if (e.target === e.currentTarget && !isConfirmation) {
      handleConfirm();
    }
  };

  // ---------------------------------------------------------------------------
  // CONFIGURAÇÃO VISUAL POR TIPO (ESTADOS DO SISTEMA ARENA ACBJJ)
  // ---------------------------------------------------------------------------
  const getVisualConfig = (type: FeedbackType) => {
    switch (type) {
      case 'success':
        return {
          icon: <CheckCircle2 className="w-6 h-6 text-emerald-400" />,
          iconBox: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.2)]',
          borderColor: 'border-emerald-500/30',
          shadowColor: 'shadow-[0_25px_60px_rgba(16,185,129,0.12)]',
          glowBg: 'bg-emerald-500/10',
          categoryColor: 'text-emerald-400',
          confirmBtn:
            'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-950/60 border border-emerald-400/30',
          defaultCategory: 'OPERAÇÃO CONCLUÍDA',
        };
      case 'error':
        return {
          icon: <XCircle className="w-6 h-6 text-red-400" />,
          iconBox: 'bg-red-500/10 border-red-500/25 text-red-400 shadow-[0_0_20px_rgba(239,68,68,0.2)]',
          borderColor: 'border-red-500/35',
          shadowColor: 'shadow-[0_25px_60px_rgba(239,68,68,0.16)]',
          glowBg: 'bg-red-600/10',
          categoryColor: 'text-red-400',
          confirmBtn:
            'bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white shadow-lg shadow-red-950/60 border border-red-400/30',
          defaultCategory: 'NÃO FOI POSSÍVEL CONCLUIR',
        };
      case 'warning':
        return {
          icon: <AlertTriangle className="w-6 h-6 text-amber-400" />,
          iconBox: 'bg-amber-500/10 border-amber-500/25 text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.2)]',
          borderColor: 'border-amber-500/30',
          shadowColor: 'shadow-[0_25px_60px_rgba(245,158,11,0.14)]',
          glowBg: 'bg-amber-500/10',
          categoryColor: 'text-amber-400',
          confirmBtn:
            'bg-gradient-to-r from-amber-600 via-orange-600 to-orange-700 hover:from-amber-500 hover:to-orange-600 text-white shadow-lg shadow-orange-950/60 border border-amber-400/30',
          defaultCategory: 'ATENÇÃO',
        };
      case 'confirmation':
        return {
          icon: <HelpCircle className="w-6 h-6 text-orange-400" />,
          iconBox: 'bg-orange-500/10 border-orange-500/25 text-orange-400 shadow-[0_0_20px_rgba(249,115,22,0.2)]',
          borderColor: 'border-orange-500/35',
          shadowColor: 'shadow-[0_25px_60px_rgba(249,115,22,0.16)]',
          glowBg: 'bg-orange-500/10',
          categoryColor: 'text-orange-400',
          confirmBtn:
            'bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white shadow-lg shadow-orange-950/60 border border-orange-400/30',
          defaultCategory: 'CONFIRMAÇÃO',
        };
      case 'destructive':
        return {
          icon: <Trash2 className="w-6 h-6 text-red-400" />,
          iconBox: 'bg-red-500/15 border-red-500/30 text-red-400 shadow-[0_0_25px_rgba(239,68,68,0.25)]',
          borderColor: 'border-red-500/45',
          shadowColor: 'shadow-[0_25px_60px_rgba(239,68,68,0.22)]',
          glowBg: 'bg-red-600/15',
          categoryColor: 'text-red-400',
          confirmBtn:
            'bg-gradient-to-r from-red-600 via-rose-700 to-red-800 hover:from-red-500 hover:to-red-700 text-white shadow-lg shadow-red-950/80 border border-red-400/40',
          defaultCategory: 'AÇÃO IRREVERSÍVEL',
        };
      case 'info':
      default:
        return {
          icon: <Info className="w-6 h-6 text-sky-400" />,
          iconBox: 'bg-sky-500/10 border-sky-500/25 text-sky-400 shadow-[0_0_20px_rgba(14,165,233,0.2)]',
          borderColor: 'border-sky-500/30',
          shadowColor: 'shadow-[0_25px_60px_rgba(14,165,233,0.12)]',
          glowBg: 'bg-sky-500/10',
          categoryColor: 'text-sky-400',
          confirmBtn:
            'bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white shadow-lg shadow-blue-950/60 border border-sky-400/30',
          defaultCategory: 'INFORMAÇÃO DO SISTEMA',
        };
    }
  };

  const visual = getVisualConfig(item.type);
  const categoryText = item.category || visual.defaultCategory;

  // Formatação do corpo da mensagem com suporte a listas e parágrafos
  const renderFormattedMessage = (msg: string) => {
    if (!msg) return null;

    const lines = msg.split('\n');
    const isList = lines.some((l) => l.trim().startsWith('- ') || l.trim().startsWith('• '));

    if (!isList) {
      return (
        <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed whitespace-pre-wrap">
          {msg}
        </p>
      );
    }

    const elements: React.ReactNode[] = [];
    let currentBulletItems: string[] = [];

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
        currentBulletItems.push(trimmed.replace(/^[-•]\s*/, ''));
      } else {
        if (currentBulletItems.length > 0) {
          elements.push(
            <ul key={`list-${idx}`} className="space-y-1.5 my-2 pl-2">
              {currentBulletItems.map((item, i) => (
                <li key={i} className="flex items-start gap-2 text-xs sm:text-sm text-neutral-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 shrink-0 mt-1.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          );
          currentBulletItems = [];
        }
        if (trimmed) {
          elements.push(
            <p key={`p-${idx}`} className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
              {trimmed}
            </p>
          );
        }
      }
    });

    if (currentBulletItems.length > 0) {
      elements.push(
        <ul key="final-list" className="space-y-1.5 my-2 pl-2">
          {currentBulletItems.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-xs sm:text-sm text-neutral-300">
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 shrink-0 mt-1.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );
    }

    return <div className="space-y-2">{elements}</div>;
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="arena-feedback-title"
      aria-describedby="arena-feedback-message"
      onClick={handleBackdropClick}
      className="fixed inset-0 z-[9999999] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fade-in select-none"
    >
      <div
        className={`bg-[#141414] border ${visual.borderColor} ${visual.shadowColor} rounded-3xl max-w-md w-full p-6 sm:p-7 relative text-left animate-scale-in space-y-5`}
      >
        {/* Efeito Glow Ambiente no Topo */}
        <div
          className={`absolute -top-12 left-1/2 -translate-x-1/2 w-48 h-20 ${visual.glowBg} blur-3xl pointer-events-none rounded-full`}
        />

        {/* Cabeçalho do Modal */}
        <div className="flex items-start justify-between gap-3 relative z-10">
          <div className="flex items-center gap-3.5 flex-1 min-w-0">
            {/* Box do Ícone de Estado */}
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${visual.iconBox}`}
            >
              {visual.icon}
            </div>

            <div className="min-w-0 flex-1">
              <span
                className={`text-[10px] font-black uppercase tracking-widest block font-mono mb-0.5 truncate ${visual.categoryColor}`}
              >
                {categoryText}
              </span>
              <h2
                id="arena-feedback-title"
                className="text-base sm:text-lg font-black text-white uppercase tracking-tight leading-snug line-clamp-2"
              >
                {item.title}
              </h2>
            </div>
          </div>

          {/* Botão Fechar discreto */}
          <button
            type="button"
            onClick={isConfirmation ? handleCancel : handleConfirm}
            aria-label="Fechar"
            className="w-8 h-8 rounded-xl bg-neutral-900/80 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0 ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo da Mensagem */}
        <div
          id="arena-feedback-message"
          className="bg-[#181818]/95 border border-neutral-850 rounded-2xl p-4 sm:p-4.5 max-h-[50vh] overflow-y-auto custom-scrollbar relative z-10"
        >
          {renderFormattedMessage(item.message)}

          {item.details && (
            <div className="mt-3 pt-3 border-t border-neutral-800/80 text-[11px] font-mono text-neutral-400 break-words">
              {item.details}
            </div>
          )}
        </div>

        {/* Rodapé / Botões de Ação */}
        <div className="flex items-center justify-end gap-3 pt-1 relative z-10">
          {isConfirmation && (
            <button
              type="button"
              onClick={handleCancel}
              className="px-5 py-2.5 sm:py-3 rounded-xl border border-neutral-750 bg-neutral-900/90 text-neutral-300 font-bold text-xs uppercase tracking-wider hover:bg-neutral-800 hover:text-white transition cursor-pointer active:scale-[0.98]"
            >
              {item.cancelLabel || 'Cancelar'}
            </button>
          )}

          <button
            ref={confirmBtnRef}
            type="button"
            onClick={handleConfirm}
            className={`${visual.confirmBtn} ${
              isConfirmation ? 'px-5 sm:px-6' : 'w-full'
            } py-2.5 sm:py-3 rounded-xl font-black text-xs uppercase tracking-wider transition cursor-pointer active:scale-[0.98] flex items-center justify-center gap-2`}
          >
            <span>{item.confirmLabel || (isDestructive ? 'Excluir' : isConfirmation ? 'Confirmar' : 'Entendi')}</span>
            {!isConfirmation && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
