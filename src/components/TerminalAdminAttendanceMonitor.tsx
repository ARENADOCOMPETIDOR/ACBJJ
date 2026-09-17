import React from 'react';
import {
  Shield,
  Clock,
  CheckCircle2,
  XCircle,
  RotateCw,
  Users,
  AlertTriangle,
  KeyRound,
  X,
  GraduationCap,
  UserCheck,
} from 'lucide-react';
import { PresencaRecord } from '../types';

export interface TerminalAdminAttendanceMonitorProps {
  presencas: PresencaRecord[];
  isLoading: boolean;
  error: string | null;
  lastUpdated: Date | null;
  notice: string | null;
  businessDateFormatted: string;
  onRefresh: () => void;
  onClose: () => void;
}

export const TerminalAdminAttendanceMonitor: React.FC<TerminalAdminAttendanceMonitorProps> = ({
  presencas,
  isLoading,
  error,
  lastUpdated,
  notice,
  businessDateFormatted,
  onRefresh,
  onClose,
}) => {
  // Calculate summary counts directly from the loaded physical records
  const totalRegistrado = presencas.length;
  const totalPendentes = presencas.filter(
    (p) => String(p.status || '').toLowerCase() === 'pendente'
  ).length;
  const totalConfirmados = presencas.filter((p) => {
    const s = String(p.status || '').toLowerCase();
    return s === 'confirmada' || s === 'confirmado';
  }).length;
  const totalRejeitados = presencas.filter((p) => {
    const s = String(p.status || '').toLowerCase();
    return s === 'rejeitada' || s === 'rejeitado' || s === 'falta' || s === 'cancelada' || s === 'recusada';
  }).length;

  return (
    <div
      id="terminal-admin-monitor-container"
      className="w-full h-full flex flex-col justify-between bg-[#0a0a0a] text-white p-4 sm:p-6 lg:p-8 animate-in fade-in duration-200 select-none overflow-hidden"
    >
      {/* 1. TOP HEADER & BADGE */}
      <div className="border-b border-neutral-800 pb-5 space-y-4 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-orange-500/10 border border-orange-500/40 text-orange-400 flex items-center justify-center shadow-lg shadow-orange-500/10 shrink-0">
              <Shield className="w-6 h-6 text-orange-500" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.25em] text-orange-400 bg-orange-500/10 px-2.5 py-0.5 rounded-full border border-orange-500/30">
                  MODO ADMINISTRADOR
                </span>
                <span className="text-[10px] font-bold text-neutral-400 font-mono tracking-wider">
                  CANÔNICO — YURI CRUZ
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black uppercase tracking-wider text-white mt-0.5">
                MONITORAMENTO DE PRESENÇAS
              </h1>
              <p className="text-xs sm:text-sm text-neutral-400 font-bold uppercase tracking-widest mt-0.5">
                REGISTROS DE PRESENÇA — HOJE • <span className="text-orange-400">{businessDateFormatted}</span>
              </p>
            </div>
          </div>

          {/* Quick Status & Sync Info */}
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-neutral-300">
                {isLoading ? (
                  <span className="text-amber-400 animate-pulse font-mono font-bold flex items-center gap-1.5 justify-end">
                    <RotateCw className="w-3.5 h-3.5 animate-spin" />
                    CARREGANDO REGISTROS DE PRESENÇA...
                  </span>
                ) : (
                  <span className="text-emerald-400 font-bold font-mono">
                    {totalRegistrado} {totalRegistrado === 1 ? 'REGISTRO ENCONTRADO' : 'REGISTROS ENCONTRADOS'}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-neutral-500 font-mono mt-0.5">
                {lastUpdated
                  ? `Atualizado às ${lastUpdated.toLocaleTimeString('pt-BR')}`
                  : 'Sincronização Cloud SQL ativa'}
              </div>
            </div>

            <button
              onClick={onRefresh}
              disabled={isLoading}
              className={`p-2.5 rounded-xl border transition cursor-pointer flex items-center gap-1.5 text-xs font-bold uppercase ${
                isLoading
                  ? 'bg-orange-500/20 border-orange-500/40 text-orange-300'
                  : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:text-white hover:bg-neutral-800'
              }`}
              title="Atualizar lista de presenças agora"
            >
              <RotateCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-orange-400' : 'text-neutral-400'}`} />
              <span className="hidden md:inline">ATUALIZAR</span>
            </button>

            {/* Emergency fallback close button */}
            <button
              onClick={onClose}
              className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
              title="Sair do Modo de Monitoramento (Retornar ao Terminal)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2. REAL-TIME SUMMARY STATS CARDS */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Card: Total */}
          <div className="bg-[#141414] border border-neutral-800/80 rounded-2xl p-3.5 shadow-lg flex flex-col justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400">
              TOTAL REGISTRADO
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-2xl sm:text-3xl font-black font-mono text-white">
                {totalRegistrado}
              </span>
              <Users className="w-5 h-5 text-neutral-500" />
            </div>
            <span className="text-[10px] text-neutral-500 mt-1">Entradas físicas hoje</span>
          </div>

          {/* Card: Pendentes */}
          <div className="bg-[#1c160c] border border-amber-500/30 rounded-2xl p-3.5 shadow-lg flex flex-col justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
              PENDENTES
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-2xl sm:text-3xl font-black font-mono text-amber-400">
                {totalPendentes}
              </span>
              <Clock className="w-5 h-5 text-amber-500/70" />
            </div>
            <span className="text-[10px] text-amber-500/80 mt-1">Aguardando homologação</span>
          </div>

          {/* Card: Confirmados */}
          <div className="bg-[#0b1c12] border border-emerald-500/30 rounded-2xl p-3.5 shadow-lg flex flex-col justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
              CONFIRMADOS
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-2xl sm:text-3xl font-black font-mono text-emerald-400">
                {totalConfirmados}
              </span>
              <CheckCircle2 className="w-5 h-5 text-emerald-500/70" />
            </div>
            <span className="text-[10px] text-emerald-500/80 mt-1">Presenças confirmadas</span>
          </div>

          {/* Card: Rejeitados / Faltas */}
          <div className="bg-[#1c0e0e] border border-rose-500/30 rounded-2xl p-3.5 shadow-lg flex flex-col justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-rose-400">
              REJEITADOS / FALTAS
            </span>
            <div className="flex items-baseline justify-between mt-1">
              <span className="text-2xl sm:text-3xl font-black font-mono text-rose-400">
                {totalRejeitados}
              </span>
              <XCircle className="w-5 h-5 text-rose-500/70" />
            </div>
            <span className="text-[10px] text-rose-500/80 mt-1">Bloqueios ou faltas</span>
          </div>
        </div>

        {/* 3. DISCREET NOTICE & ERROR BANNERS */}
        {notice && (
          <div className="bg-amber-500/15 border-2 border-amber-500/50 rounded-xl p-3 text-amber-200 flex items-center justify-between gap-3 text-xs font-black uppercase tracking-wider animate-in fade-in shadow-xl">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-400 shrink-0 animate-pulse" />
              <span>{notice}</span>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-rose-500/15 border border-rose-500/40 rounded-xl p-3 text-rose-200 flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error} — Tentando novamente na próxima sincronização...</span>
          </div>
        )}
      </div>

      {/* 4. MAIN ATTENDANCE TABLE / SCROLLABLE LIST */}
      <div className="flex-1 my-3 overflow-hidden flex flex-col bg-[#111111] border border-neutral-800 rounded-2xl shadow-2xl">
        <div className="bg-[#181818] border-b border-neutral-800 px-4 py-3 grid grid-cols-12 gap-2 text-[10px] font-black uppercase tracking-wider text-neutral-400 shrink-0">
          <div className="col-span-2 sm:col-span-1">Horário</div>
          <div className="col-span-4 sm:col-span-4">Atleta / Docente</div>
          <div className="col-span-2 sm:col-span-2">Tipo / Cargo</div>
          <div className="hidden sm:block sm:col-span-2">Turma</div>
          <div className="hidden lg:block lg:col-span-1">Responsável</div>
          <div className="col-span-4 sm:col-span-3 lg:col-span-2 text-right">Status</div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-neutral-850/60 font-sans">
          {presencas.length === 0 ? (
            <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center p-8 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-600">
                <Clock className="w-7 h-7" />
              </div>
              <h3 className="text-base font-black uppercase tracking-wider text-neutral-300">
                {isLoading ? 'CARREGANDO REGISTROS DE PRESENÇA...' : 'NENHUMA PRESENÇA REGISTRADA HOJE'}
              </h3>
              <p className="text-xs text-neutral-500 max-w-md">
                {isLoading
                  ? 'Consultando banco de dados Cloud SQL...'
                  : 'Os registros físicos efetuados na portaria aparecerão aqui automaticamente em tempo real.'}
              </p>
            </div>
          ) : (
            presencas.map((rec) => {
              const statusLower = String(rec.status || '').toLowerCase();
              const isPendente = statusLower === 'pendente';
              const isConfirmada = statusLower === 'confirmada' || statusLower === 'confirmado';
              const isRejeitada =
                statusLower === 'rejeitada' ||
                statusLower === 'rejeitado' ||
                statusLower === 'falta' ||
                statusLower === 'cancelada';

              const tipoLower = String(rec.tipo || '').toLowerCase();
              const isProfessor = tipoLower === 'professor';
              const isInstrutor = tipoLower === 'instrutor';

              return (
                <div
                  key={rec.id || `${rec.carteirinhaCode || rec.nome}-${rec.horario}`}
                  className="px-4 py-3 grid grid-cols-12 gap-2 items-center hover:bg-neutral-850/40 transition text-xs"
                >
                  {/* Horário */}
                  <div className="col-span-2 sm:col-span-1 font-mono font-bold text-white tracking-wider">
                    {rec.horario ? rec.horario.substring(0, 5) : '—'}
                  </div>

                  {/* Nome */}
                  <div className="col-span-4 sm:col-span-4 truncate font-bold text-white flex items-center gap-2">
                    <span className="truncate">{rec.nome || 'Atleta Arena'}</span>
                  </div>

                  {/* Tipo / Cargo */}
                  <div className="col-span-2 sm:col-span-2">
                    {isProfessor ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/40 text-blue-300 text-[10px] font-black uppercase tracking-wider">
                        <GraduationCap className="w-3 h-3 text-blue-400" />
                        <span>PROFESSOR</span>
                      </span>
                    ) : isInstrutor ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/40 text-purple-300 text-[10px] font-black uppercase tracking-wider">
                        <UserCheck className="w-3 h-3 text-purple-400" />
                        <span>INSTRUTOR</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-800 border border-neutral-700 text-neutral-300 text-[10px] font-black uppercase tracking-wider">
                        <span>ALUNO</span>
                      </span>
                    )}
                  </div>

                  {/* Turma */}
                  <div className="hidden sm:block sm:col-span-2 text-neutral-300 truncate text-[11px]">
                    {rec.turma || '—'}
                  </div>

                  {/* Responsável */}
                  <div className="hidden lg:block lg:col-span-1 text-neutral-400 truncate text-[11px]">
                    {rec.professorResponsavel || '—'}
                  </div>

                  {/* Status */}
                  <div className="col-span-4 sm:col-span-3 lg:col-span-2 flex justify-end">
                    {isConfirmada ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        <span>CONFIRMADA</span>
                      </span>
                    ) : isPendente ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-black uppercase tracking-wider">
                        <Clock className="w-3 h-3 text-amber-400" />
                        <span>PENDENTE</span>
                      </span>
                    ) : isRejeitada ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px] font-black uppercase tracking-wider">
                        <XCircle className="w-3 h-3 text-rose-400" />
                        <span>REJEITADA / FALTA</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 text-[10px] font-bold uppercase">
                        {rec.status || 'REGISTRADO'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 5. FOOTER: PHYSICAL ACCESS KEY NOTICE */}
      <div className="border-t border-neutral-800 pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0">
            <KeyRound className="w-4 h-4 text-orange-400" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-black text-orange-400 uppercase tracking-wider">
              CARTEIRINHA DO ADMINISTRADOR = CHAVE DE ACESSO
            </p>
            <p className="text-[11px] text-neutral-400 font-bold uppercase tracking-wider">
              APROXIME NOVAMENTE A CARTEIRINHA DO PROFESSOR YURI CRUZ PARA RETORNAR AO REGISTRO
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest hidden md:inline">
            POLING ATIVO A CADA 12S
          </span>
          <button
            onClick={onClose}
            className="text-[10px] text-neutral-400 hover:text-white uppercase font-bold px-3 py-1.5 rounded-lg border border-neutral-800 hover:border-neutral-700 bg-neutral-900 transition"
          >
            VOLTAR AO TERMINAL
          </button>
        </div>
      </div>
    </div>
  );
};
export default TerminalAdminAttendanceMonitor;
