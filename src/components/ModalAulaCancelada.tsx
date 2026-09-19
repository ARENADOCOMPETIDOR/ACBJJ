import React from 'react';
import {
  CalendarX,
  Clock,
  User,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  X,
  Calendar,
} from 'lucide-react';
import { StudentCancelledClassItem } from '../utils/aulasCanceladasUtils';

interface ModalAulaCanceladaProps {
  cancelledClasses: StudentCancelledClassItem[];
  onClose: () => void;
  alunoNome?: string;
  studentName?: string;
  isOpen?: boolean;
}

export default function ModalAulaCancelada({
  cancelledClasses,
  onClose,
  alunoNome,
  studentName,
  isOpen = true,
}: ModalAulaCanceladaProps) {
  if (!isOpen || !cancelledClasses || cancelledClasses.length === 0) return null;

  // Format date display (e.g. 08/09/2026)
  const firstDate = cancelledClasses[0]?.dateStr || '';
  const dateParts = firstDate.split('-');
  const formattedDate = dateParts.length === 3 ? `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}` : firstDate;

  return (
    <div
      id="modal-aula-cancelada-backdrop"
      className="fixed inset-0 bg-black/85 backdrop-blur-md z-[1200] flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="modal-aula-cancelada-container"
        className="bg-[#121212] border border-amber-500/30 rounded-3xl p-6 sm:p-7 max-w-lg w-full shadow-2xl relative overflow-hidden my-auto animate-scale-in"
      >
        {/* Top subtle highlight */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500/40 via-amber-400 to-amber-500/40" />

        {/* Close Button */}
        <button
          id="btn-fechar-modal-aula-cancelada-x"
          onClick={onClose}
          className="absolute right-4 top-4 p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-850 transition cursor-pointer"
          aria-label="Fechar modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Badge & Title */}
        <div className="flex flex-col items-center text-center space-y-3 mb-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-bold uppercase tracking-wider">
            <CalendarX className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Comunicado de Treino</span>
          </div>

          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Aula Cancelada Hoje
            </h2>
            <p className="text-xs sm:text-sm text-neutral-400 mt-1 max-w-md mx-auto">
              {alunoNome ? `Olá, ${alunoNome.split(' ')[0]}! ` : ''}
              A coordenação técnica informa que a ocorrência de treino programada para esta data foi suspensa.
            </p>
          </div>
        </div>

        {/* Cancelled Classes List */}
        <div className="space-y-3 mb-5 max-h-[260px] overflow-y-auto pr-1">
          {cancelledClasses.map((item, idx) => (
            <div
              key={idx}
              className="bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4 text-left space-y-2.5 relative overflow-hidden"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase font-bold tracking-wider text-amber-400/90 block">
                    Turma Afetada
                  </span>
                  <h3 className="text-sm sm:text-base font-black text-white">
                    {item.turmaNome}
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-bold shrink-0 border border-amber-500/30">
                  Cancelada
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-neutral-300 pt-1 border-t border-neutral-800/80">
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span>Data: <strong className="text-white">{formattedDate}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span>Horário: <strong className="text-white">{item.horario}</strong></span>
                </div>
                <div className="flex items-center gap-2 sm:col-span-2">
                  <User className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span>Docente: <strong className="text-white">{item.professorNome}</strong></span>
                </div>
              </div>

              {item.motivo && (
                <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-2.5 text-xs text-amber-200/90 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-amber-300 block text-[11px] uppercase tracking-wide">
                      Motivo do Cancelamento:
                    </span>
                    <span className="text-neutral-200">{item.motivo}</span>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Protection / Reassurance Card */}
        <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-2xl p-3.5 mb-5 space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Suas garantias e frequência estão preservadas</span>
          </div>
          <ul className="space-y-1.5 text-[11px] text-neutral-300 pl-1">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span><strong>Presença não exigida:</strong> Check-in desativado para esta turma hoje.</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span><strong>Zero faltas:</strong> Seu aproveitamento e frequência não serão reduzidos.</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span><strong>Sem justificativa:</strong> Nenhuma ação ou envio de atestado é necessária.</span>
            </li>
          </ul>
        </div>

        {/* Action Button */}
        <button
          id="btn-entendi-modal-aula-cancelada"
          onClick={onClose}
          className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black uppercase text-xs tracking-wider py-3 px-6 rounded-xl transition shadow-lg cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <span>Entendi, Fechar Comunicado</span>
        </button>
      </div>
    </div>
  );
}
