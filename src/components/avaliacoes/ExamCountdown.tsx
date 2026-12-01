import React, { useEffect, useRef } from 'react';
import { Clock, Flame, AlertTriangle, Lock, CalendarClock } from 'lucide-react';
import { useServerNow } from '../../hooks/useServerClock';
import { formatCountdownBreakdown } from '../../utils/examUtils';

interface ExamCountdownProps {
  deadlineMs: number | null;
  variant?: 'banner' | 'card';
  className?: string;
}

export const ExamCountdown: React.FC<ExamCountdownProps> = ({
  deadlineMs,
  variant = 'banner',
  className = '',
}) => {
  const now = useServerNow();

  // 1. Caso sem prazo definido
  if (deadlineMs === null) {
    if (variant === 'card') {
      return (
        <span className={`inline-flex items-center gap-1 text-[11px] text-neutral-400 font-medium ${className}`}>
          <Clock className="w-3.5 h-3.5 text-neutral-500" />
          <span>Sem prazo definido</span>
        </span>
      );
    }

    return (
      <div className={`p-2.5 sm:p-3 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-400 flex items-center gap-2 text-xs font-medium ${className}`}>
        <Clock className="w-4 h-4 text-neutral-500 shrink-0" />
        <span>Sem prazo definido</span>
      </div>
    );
  }

  const diff = deadlineMs - now;

  // 2. Prazo encerrado
  if (diff <= 0) {
    if (variant === 'card') {
      return (
        <span className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-red-500/20 text-red-400 py-0.5 px-2 rounded-md border border-red-500/40 ${className}`}>
          <Lock className="w-3 h-3" />
          <span>Prazo Encerrado</span>
        </span>
      );
    }

    return (
      <div className={`p-2.5 sm:p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-center justify-between gap-3 ${className}`}>
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-black uppercase tracking-wider">Prazo Encerrado</span>
        </div>
        <span className="text-[10px] font-bold text-neutral-400 font-mono">00:00:00</span>
      </div>
    );
  }

  // 3. Decomposição do tempo restante
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  const hasDays = days > 0;
  const timeFormatted = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;

  // Classificação de urgência:
  // - critical: menos de 1 hora (< 3600s)
  // - high: menos de 24 horas (< 86400s)
  // - normal: 24 horas ou mais
  const isCritical = totalSeconds < 3600;
  const isHigh = totalSeconds < 86400 && !isCritical;

  // Visual estilo Card (Aba Provas)
  if (variant === 'card') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-mono text-[11px] transition-all ${
          isCritical
            ? 'bg-red-500/20 border-red-500/40 text-red-400 shadow-sm animate-pulse'
            : isHigh
            ? 'bg-orange-500/20 border-orange-500/40 text-orange-400 animate-pulse'
            : 'bg-neutral-900 border-neutral-800 text-orange-400'
        } ${className}`}
      >
        {isCritical ? (
          <Flame className="w-3.5 h-3.5 text-red-400 animate-bounce shrink-0" />
        ) : isHigh ? (
          <Clock className="w-3.5 h-3.5 text-orange-400 animate-pulse shrink-0" />
        ) : (
          <Clock className="w-3.5 h-3.5 text-orange-400 shrink-0" />
        )}
        <span className="font-extrabold tracking-wide">
          {hasDays && <span className="mr-1">{days}d</span>}
          {timeFormatted}
        </span>
        <span className="text-[9px] text-neutral-400 font-sans uppercase tracking-wider font-bold">
          restantes
        </span>
      </div>
    );
  }

  // Visual estilo Banner (Destaque Topo do Dashboard / Aba Início)
  return (
    <div
      className={`p-2.5 sm:p-3 rounded-xl border flex items-center justify-between gap-3 min-w-[210px] transition-all ${
        isCritical
          ? 'bg-red-950/40 border-red-500/50 shadow-lg shadow-red-950/20'
          : isHigh
          ? 'bg-orange-950/30 border-orange-500/40 shadow-md shadow-orange-950/20'
          : 'bg-neutral-950 border-neutral-800'
      } ${className}`}
    >
      <div className="flex items-center gap-2">
        {isCritical ? (
          <div className="p-1 rounded-lg bg-red-500/20 text-red-400 animate-pulse">
            <Flame className="w-4 h-4" />
          </div>
        ) : isHigh ? (
          <div className="p-1 rounded-lg bg-orange-500/20 text-orange-400 animate-pulse">
            <AlertTriangle className="w-4 h-4" />
          </div>
        ) : (
          <div className="p-1 rounded-lg bg-neutral-900 text-orange-400">
            <Clock className="w-4 h-4" />
          </div>
        )}
        <div className="text-left">
          <span
            className={`text-[9px] font-black uppercase tracking-wider block ${
              isCritical
                ? 'text-red-400'
                : isHigh
                ? 'text-orange-400'
                : 'text-neutral-400'
            }`}
          >
            {isCritical ? 'Urgente (< 1h)' : isHigh ? 'Encerra Hoje' : 'Tempo Restante'}
          </span>
          <span className="text-[9px] text-neutral-400 font-mono tracking-wider">
            {hasDays ? 'DIAS · H:M:S' : 'HORAS · MIN · SEG'}
          </span>
        </div>
      </div>

      <div className="text-right font-mono">
        <div
          className={`text-sm sm:text-base font-black tracking-wider ${
            isCritical
              ? 'text-red-400'
              : isHigh
              ? 'text-orange-400 animate-pulse'
              : 'text-orange-400'
          }`}
        >
          {hasDays && <span className="mr-1 text-xs sm:text-sm text-neutral-300">{days}d</span>}
          <span>{timeFormatted}</span>
        </div>
      </div>
    </div>
  );
};

interface ScheduledReleaseCountdownProps {
  releaseMs: number | null;
  variant?: 'dashboard' | 'compact';
  onReleaseReached?: () => void;
  className?: string;
}

export const ScheduledReleaseCountdown: React.FC<ScheduledReleaseCountdownProps> = ({
  releaseMs,
  variant = 'dashboard',
  onReleaseReached,
  className = '',
}) => {
  const now = useServerNow();
  const triggeredRef = useRef<number | null>(null);

  useEffect(() => {
    if (releaseMs !== null && now >= releaseMs && triggeredRef.current !== releaseMs) {
      triggeredRef.current = releaseMs;
      onReleaseReached?.();
    }
  }, [now, releaseMs, onReleaseReached]);

  if (releaseMs === null) return null;

  const diff = releaseMs - now;
  const breakdown = formatCountdownBreakdown(diff);

  if (variant === 'compact') {
    return (
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border bg-amber-500/10 border-amber-500/30 text-amber-300 font-mono text-[11px] ${className}`}
      >
        <CalendarClock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="font-bold">
          {diff <= 0
            ? 'Liberando...'
            : `${breakdown.padDays}d : ${breakdown.padHours}h : ${breakdown.padMinutes}m : ${breakdown.padSeconds}s`}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`p-3 rounded-xl border bg-amber-950/25 border-amber-500/35 space-y-2 ${className}`}
    >
      <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
        <CalendarClock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>Liberação em</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5 text-center font-mono">
        <div className="bg-neutral-950/80 border border-neutral-800 rounded-lg px-2 py-1.5">
          <div className="text-sm sm:text-base font-black text-amber-300 leading-none">{breakdown.padDays}</div>
          <div className="text-[9px] font-sans uppercase tracking-wider text-neutral-400 mt-1">dias</div>
        </div>
        <div className="bg-neutral-950/80 border border-neutral-800 rounded-lg px-2 py-1.5">
          <div className="text-sm sm:text-base font-black text-amber-300 leading-none">{breakdown.padHours}</div>
          <div className="text-[9px] font-sans uppercase tracking-wider text-neutral-400 mt-1">horas</div>
        </div>
        <div className="bg-neutral-950/80 border border-neutral-800 rounded-lg px-2 py-1.5">
          <div className="text-sm sm:text-base font-black text-amber-300 leading-none">{breakdown.padMinutes}</div>
          <div className="text-[9px] font-sans uppercase tracking-wider text-neutral-400 mt-1">minutos</div>
        </div>
        <div className="bg-neutral-950/80 border border-neutral-800 rounded-lg px-2 py-1.5">
          <div className="text-sm sm:text-base font-black text-amber-300 leading-none">{breakdown.padSeconds}</div>
          <div className="text-[9px] font-sans uppercase tracking-wider text-neutral-400 mt-1">segundos</div>
        </div>
      </div>
    </div>
  );
};
