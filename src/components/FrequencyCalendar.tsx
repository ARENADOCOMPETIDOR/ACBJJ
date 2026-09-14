import React from 'react';
import { Student, JustificativaFalta } from '../types';
import { getSaoPauloDateInfo } from '../utils/scheduleUtils';
import { Calendar as CalendarIcon, CheckCircle2 } from 'lucide-react';

export interface FrequencyCalendarProps {
  student?: Student | null;
  /** Set or Array of confirmed date strings 'YYYY-MM-DD' */
  confirmedDates: Set<string> | string[];
  justificativasFaltas?: JustificativaFalta[];
  selectedMonth: number; // 0-indexed (0 = Jan, 11 = Dec)
  onMonthChange?: (monthIndex: number) => void;
  year?: number;
  onDateClick?: (dateStr: string, state: 'presente' | 'justificada' | 'pendente' | 'falta' | 'normal') => void;
  showMonthSelector?: boolean;
  showLegend?: boolean;
  showSummary?: boolean;
  customSummaryText?: React.ReactNode;
  className?: string;
  title?: string;
}

export const MONTH_NAMES_PTBR = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const WEEKDAYS_PTBR = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const FrequencyCalendar: React.FC<FrequencyCalendarProps> = ({
  student,
  confirmedDates,
  justificativasFaltas = [],
  selectedMonth,
  onMonthChange,
  year,
  onDateClick,
  showMonthSelector = false,
  showLegend = true,
  showSummary = true,
  customSummaryText,
  className = '',
  title = 'Grade de Frequência',
}) => {
  const spToday = getSaoPauloDateInfo();
  const currentYear = year || parseInt(spToday.dateStr.split('-')[0], 10);

  // Normalize confirmed dates into a Set for O(1) lookup
  const confirmedSet = React.useMemo(() => {
    if (confirmedDates instanceof Set) return confirmedDates;
    return new Set(Array.isArray(confirmedDates) ? confirmedDates : []);
  }, [confirmedDates]);

  // Determine total days in selected month and the weekday of Day 1 in America/Sao_Paulo
  const diasNoMes = new Date(currentYear, selectedMonth + 1, 0).getDate();
  const firstDayDate = new Date(currentYear, selectedMonth, 1, 12, 0, 0);
  const spFirstDayInfo = getSaoPauloDateInfo(firstDayDate);
  const firstDayWeekday = spFirstDayInfo.dayOfWeek; // 0 = Dom, 1 = Seg, 2 = Ter, 3 = Qua, 4 = Qui, 5 = Sex, 6 = Sáb

  const getDayState = (dataStr: string): 'presente' | 'justificada' | 'pendente' | 'falta' | 'normal' => {
    // 1. Confirmed presence
    if (confirmedSet.has(dataStr)) {
      return 'presente';
    }

    // 2. Justifications
    if (student && justificativasFaltas.length > 0) {
      const studentIdStr = String(student.id);
      const studentIdNum = Number(student.id);
      const studentUserIdStr = student.userId ? String(student.userId) : null;
      const studentUsuarioIdStr = student.usuarioId ? String(student.usuarioId) : null;

      const just = justificativasFaltas.find((j) => {
        const match =
          String(j.alunoId) === studentIdStr ||
          Number(j.alunoId) === studentIdNum ||
          (j.userId && (String(j.userId) === studentUserIdStr || (studentUsuarioIdStr && String(j.userId) === studentUsuarioIdStr)));
        return match && j.data === dataStr;
      });
      if (just) {
        if (just.status === 'aprovada') return 'justificada';
        if (just.status === 'pendente') return 'pendente';
        if (just.status === 'rejeitada') return 'falta';
      }
    }

    return 'normal';
  };

  // Build grid items: offset blank cells + day cells
  const gridElements = [];

  // Offset blank cells
  for (let blank = 0; blank < firstDayWeekday; blank++) {
    gridElements.push(
      <div key={`blank-${blank}`} className="w-9 h-9 opacity-0 pointer-events-none select-none" />
    );
  }

  // Days 1 to diasNoMes
  for (let d = 1; d <= diasNoMes; d++) {
    const dataStr = `${currentYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const state = getDayState(dataStr);

    let classNames = '';
    let tooltipText = `Dia ${d}`;
    const isInteractive = Boolean(onDateClick);

    switch (state) {
      case 'presente':
        classNames = 'bg-emerald-500 text-white shadow-md shadow-emerald-500/20';
        tooltipText = `Dia ${d}: Presença Confirmada`;
        break;
      case 'justificada':
        classNames = 'bg-orange-500 text-white shadow-md shadow-orange-500/20';
        tooltipText = `Dia ${d}: Presença Justificada`;
        break;
      case 'pendente':
        classNames = 'bg-amber-400 text-black shadow-md shadow-amber-400/20 animate-pulse font-extrabold';
        tooltipText = `Dia ${d}: Justificativa em Análise`;
        break;
      case 'falta':
        classNames = 'bg-red-600 text-white shadow-md shadow-red-600/20 border border-red-500/30';
        tooltipText = `Dia ${d}: Ausência Registrada`;
        break;
      default:
        classNames = 'bg-neutral-850/60 text-neutral-500';
        break;
    }

    gridElements.push(
      <button
        key={d}
        type="button"
        onClick={() => onDateClick && onDateClick(dataStr, state)}
        disabled={!isInteractive}
        className={`w-7 h-7 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-[11px] sm:text-xs font-bold transition-all duration-300 relative ${classNames} ${
          isInteractive ? 'cursor-pointer' : 'cursor-default'
        }`}
        title={tooltipText}
      >
        {d}
      </button>
    );
  }

  // Monthly stats
  const selMonthPrefix = `${currentYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
  let treinosNoMesSel = 0;
  confirmedSet.forEach((d) => {
    if (d.startsWith(selMonthPrefix)) treinosNoMesSel++;
  });

  const justificadasNoMes = student
    ? justificativasFaltas.filter(
        (j) => {
          const match =
            String(j.alunoId) === String(student.id) ||
            Number(j.alunoId) === Number(student.id) ||
            (j.userId && (String(j.userId) === String(student.userId) || (student.usuarioId && String(j.userId) === String(student.usuarioId))));
          return match && j.data.startsWith(selMonthPrefix) && j.status === 'aprovada';
        }
      ).length
    : 0;

  const monthName = MONTH_NAMES_PTBR[selectedMonth] || '';

  return (
    <div className={`space-y-4 ${className}`}>
      {/* HEADER WITH TITLE & MONTH SELECTOR (IF REQUESTED) */}
      {showMonthSelector && (
        <div className="flex justify-between items-center mb-2 border-b border-neutral-900 pb-3">
          <div className="flex items-center gap-2 text-orange-500">
            <CalendarIcon className="w-5 h-5" />
            <h3 className="text-sm font-bold text-white uppercase tracking-wider">{title}</h3>
          </div>
          <select
            value={selectedMonth}
            onChange={(e) => onMonthChange && onMonthChange(parseInt(e.target.value, 10))}
            className="bg-[#1a1a1a] text-xs text-white border border-neutral-800 rounded-lg py-1.5 px-3 focus:border-orange-500 outline-none cursor-pointer"
          >
            {MONTH_NAMES_PTBR.map((m, i) => (
              <option key={i} value={i}>
                {m} / {currentYear}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* LEGEND */}
      {showLegend && (
        <div className="flex flex-wrap gap-3 justify-center text-[10px] uppercase font-bold text-neutral-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-emerald-500 shrink-0"></span>
            <span>Presença</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-orange-500 shrink-0"></span>
            <span>Justificado</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded bg-red-600 shrink-0"></span>
            <span>Falta</span>
          </div>
        </div>
      )}

      {/* CANONICAL WEEKDAY HEADER: DOM | SEG | TER | QUA | QUI | SEX | SÁB */}
      <div className="grid grid-cols-7 gap-1 sm:gap-2 max-w-sm mx-auto text-center text-[9px] sm:text-[10px] font-black text-neutral-400 uppercase pb-1 border-b border-neutral-900">
        {WEEKDAYS_PTBR.map((w) => (
          <span key={w} className="truncate">{w}</span>
        ))}
      </div>

      {/* CALENDAR DAYS GRID */}
      <div className="grid grid-cols-7 gap-1 sm:gap-2 max-w-sm mx-auto justify-items-center">
        {gridElements}
      </div>

      {/* FOOTER SUMMARY */}
      {showSummary && (
        <div className="flex flex-col sm:flex-row justify-between gap-2 text-neutral-400 text-xs mt-3 border-t border-neutral-900 pt-3">
          {customSummaryText ? (
            customSummaryText
          ) : (
            <>
              <p>
                📊 Frequência em{' '}
                <span className="text-orange-500 font-bold uppercase">{monthName}</span>:{' '}
                <strong className="text-white text-sm">{treinosNoMesSel} treinos</strong>
              </p>
              {justificadasNoMes > 0 && (
                <p className="text-orange-400 font-semibold">
                  ✓ {justificadasNoMes} falta(s) abonada(s)
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default FrequencyCalendar;
