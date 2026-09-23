import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { User } from '../types';
import { getAuthHeaders } from '../utils/authHeaders';
import {
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  X,
  Layers,
  Users,
  Calendar,
  Check,
  ArrowRight,
  Database,
  Info,
} from 'lucide-react';

export interface TurmaDuplicateItem {
  id: string;
  nome: string;
  pontuacao: number;
  vinculosEncontrados: { tabela: string; quantidade: number }[];
  dadosCompletos: any;
}

export interface TurmaDuplicateGroup {
  assinatura: string;
  turmaCanonicaId: string;
  turmaCanonicaNome: string;
  pontuacaoCanonica: number;
  empateManual?: boolean;
  duplicatas: TurmaDuplicateItem[];
}

export interface TurmasDedupReport {
  timestamp: string;
  mode: 'DRY_RUN' | 'EXECUTE';
  totalTurmasAnalisadas: number;
  totalGruposDuplicados: number;
  totalDuplicatasEncontradas: number;
  empateManualDetectado: boolean;
  gruposDuplicados: TurmaDuplicateGroup[];
  alteracoesExecutadas?: {
    turmasRemovidas: number;
    vinculosMigrados: Record<string, number>;
  };
}

interface ModalAuditoriaTurmasProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  onSuccessRefresh?: () => void;
}

async function parseJsonSafe(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    if (res.status === 504 || res.status === 408) {
      throw new Error('O servidor demorou demais para responder (tempo limite esgotado). Tente novamente.');
    }
    const clean = text.replace(/<[^>]*>/g, '').trim();
    if (clean && clean.length > 0 && clean.length < 150) {
      throw new Error(`Erro do servidor (${res.status}): ${clean}`);
    }
    throw new Error(
      res.status >= 500
        ? `Erro interno no servidor (${res.status}). Verifique os logs do sistema.`
        : `Resposta inesperada do servidor (status ${res.status}).`
    );
  }
}

export const ModalAuditoriaTurmas: React.FC<ModalAuditoriaTurmasProps> = ({
  isOpen,
  onClose,
  currentUser,
  onSuccessRefresh,
}) => {
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<TurmasDedupReport | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [executedReport, setExecutedReport] = useState<TurmasDedupReport | null>(null);

  if (!isOpen) return null;

  const fetchHeaders = (): Record<string, string> => {
    return getAuthHeaders({ 'Content-Type': 'application/json' });
  };

  const handleRunDryRun = async () => {
    setLoading(true);
    setError(null);
    setExecutedReport(null);
    try {
      const res = await fetch('/api/cloudsql/audit/turmas-dedup-dry-run', {
        method: 'GET',
        headers: fetchHeaders(),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Falha ao executar auditoria das turmas');
      }
      setReport(data.report);
    } catch (err: any) {
      setError(err?.message || 'Erro inesperado ao consultar turmas');
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteDedup = async () => {
    setExecuting(true);
    setError(null);
    try {
      const res = await fetch('/api/cloudsql/audit/turmas-dedup-execute', {
        method: 'POST',
        headers: fetchHeaders(),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Falha ao executar reconciliação de turmas');
      }
      setExecutedReport(data.report);
      setReport(null);
      setShowConfirmModal(false);
      if (onSuccessRefresh) {
        onSuccessRefresh();
      }
    } catch (err: any) {
      setError(err?.message || 'Erro ao consolidar turmas duplicadas');
    } finally {
      setExecuting(false);
    }
  };

  const modalContent = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-4xl max-h-[90vh] bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-amber-500/10 text-amber-500 rounded-lg border border-amber-500/20">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Auditoria e Reconciliação de Turmas
                <span className="text-xs px-2 py-0.5 rounded-full font-mono bg-neutral-800 text-neutral-300 border border-neutral-700">
                  DEDUP
                </span>
              </h2>
              <p className="text-xs text-neutral-400">
                Detecção de duplicidades, preservação canônica e migração segura de vínculos
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-4 rounded-xl bg-red-950/50 border border-red-800/80 text-red-200 text-sm flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Erro durante a operação</p>
                <p className="text-xs text-red-300 mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {/* Initial State: Prompt to run scan */}
          {!report && !executedReport && !loading && (
            <div className="text-center py-12 px-4 space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-neutral-800 flex items-center justify-center text-neutral-400 border border-neutral-700">
                <Layers className="w-8 h-8 text-amber-400" />
              </div>
              <div className="max-w-md mx-auto">
                <h3 className="text-base font-semibold text-white">Iniciar Diagnóstico Seguro (Dry-Run)</h3>
                <p className="text-xs text-neutral-400 mt-1">
                  A auditoria analiza todas as turmas cadastradas, agrupa por assinatura de negócio (nome + dias + horário)
                  e pontua cada uma para determinar qual é a canônica. Nenhum dado é alterado nesta fase.
                </p>
              </div>
              <button
                onClick={handleRunDryRun}
                disabled={loading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-sm transition-colors shadow-lg shadow-amber-500/20"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                Auditar Turmas Duplicadas
              </button>
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="text-center py-16 space-y-3">
              <RefreshCw className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
              <p className="text-sm text-neutral-300 font-medium">Analisando assinaturas e vínculos no banco de dados...</p>
            </div>
          )}

          {/* Post-execution Report */}
          {executedReport && (
            <div className="space-y-6 animate-fade-in">
              <div className="p-5 rounded-2xl bg-emerald-950/40 border border-emerald-700/60 text-emerald-200">
                <div className="flex items-center gap-3 mb-2">
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                  <h3 className="text-base font-bold text-emerald-100">Reconciliação Executada com Sucesso!</h3>
                </div>
                <p className="text-xs text-emerald-300/90">
                  Todas as turmas redundantes foram consolidadas nas turmas canônicas correspondentes. Todos os
                  vínculos foram migrados e a integridade relacional foi preservada.
                </p>
              </div>

              {executedReport.alteracoesExecutadas && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-center">
                    <p className="text-2xl font-bold text-red-400">
                      {executedReport.alteracoesExecutadas.turmasRemovidas}
                    </p>
                    <p className="text-xs text-neutral-400 mt-1">Turmas Redundantes Removidas</p>
                  </div>
                  <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-center">
                    <p className="text-2xl font-bold text-emerald-400">
                      {executedReport.alteracoesExecutadas.vinculosMigrados?.usuario_turmas || 0}
                    </p>
                    <p className="text-xs text-neutral-400 mt-1">Matrículas de Alunos Migradas</p>
                  </div>
                  <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-center">
                    <p className="text-2xl font-bold text-sky-400">
                      {executedReport.alteracoesExecutadas.vinculosMigrados?.turma_professores || 0}
                    </p>
                    <p className="text-xs text-neutral-400 mt-1">Vínculos de Professores</p>
                  </div>
                  <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 text-center">
                    <p className="text-2xl font-bold text-amber-400">
                      {executedReport.alteracoesExecutadas.vinculosMigrados?.checkins || 0}
                    </p>
                    <p className="text-xs text-neutral-400 mt-1">Check-ins Atualizados</p>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-neutral-800">
                <button
                  onClick={handleRunDryRun}
                  className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold"
                >
                  Nova Verificação
                </button>
                <button
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  Concluir e Fechar
                </button>
              </div>
            </div>
          )}

          {/* Dry Run Report Result */}
          {report && !loading && (
            <div className="space-y-6 animate-fade-in">
              {/* Summary Stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <p className="text-xs text-neutral-400 font-medium">Turmas Analisadas</p>
                  <p className="text-xl font-bold text-white mt-1">{report.totalTurmasAnalisadas}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <p className="text-xs text-neutral-400 font-medium">Grupos Duplicados</p>
                  <p className={`text-xl font-bold mt-1 ${report.totalGruposDuplicados > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                    {report.totalGruposDuplicados}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <p className="text-xs text-neutral-400 font-medium">Duplicatas Redundantes</p>
                  <p className={`text-xl font-bold mt-1 ${report.totalDuplicatasEncontradas > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                    {report.totalDuplicatasEncontradas}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <p className="text-xs text-neutral-400 font-medium">Status do Banco</p>
                  <p className="text-xs font-bold mt-2 text-emerald-400 flex items-center gap-1.5">
                    {report.totalGruposDuplicados === 0 ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> 100% Consistente
                      </>
                    ) : (
                      <span className="text-amber-400">Reconciliação Pronta</span>
                    )}
                  </p>
                </div>
              </div>

              {/* Zero Duplicates Case */}
              {report.totalGruposDuplicados === 0 && (
                <div className="p-6 rounded-2xl bg-emerald-950/20 border border-emerald-800/40 text-center space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                  <h4 className="text-sm font-bold text-emerald-200">Zero Duplicidades Encontradas</h4>
                  <p className="text-xs text-neutral-400 max-w-lg mx-auto">
                    Todas as {report.totalTurmasAnalisadas} turmas cadastradas possuem assinaturas únicas de dias e horários.
                    Nenhuma ação de limpeza é necessária no momento.
                  </p>
                </div>
              )}

              {/* Duplicate Groups List */}
              {report.totalGruposDuplicados > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                      Grupos de Duplicidade Confirmada ({report.gruposDuplicados.length})
                    </h3>
                    {report.empateManualDetectado && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Empate resolvido por ID lexicográfico
                      </span>
                    )}
                  </div>

                  <div className="space-y-3">
                    {report.gruposDuplicados.map((grupo, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 transition-colors space-y-3"
                      >
                        <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-amber-400 font-mono bg-amber-950/40 px-2 py-0.5 rounded border border-amber-900/50">
                              Grupo #{idx + 1}
                            </span>
                            <span className="text-xs text-neutral-400 font-mono truncate max-w-md">
                              {grupo.assinatura}
                            </span>
                          </div>
                          <span className="text-xs text-neutral-400">
                            {grupo.duplicatas.length} redundante(s)
                          </span>
                        </div>

                        {/* Canonical row */}
                        <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-800/40 flex items-start justify-between">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] uppercase font-bold tracking-wide px-1.5 py-0.5 rounded bg-emerald-500 text-neutral-950">
                                Canônica (Manter)
                              </span>
                              <span className="text-xs font-bold text-white">{grupo.turmaCanonicaNome}</span>
                            </div>
                            <p className="text-[11px] text-neutral-400 font-mono">
                              ID: {grupo.turmaCanonicaId}
                            </p>
                          </div>
                          <div className="text-right">
                            <span className="text-xs font-mono font-bold text-emerald-400">
                              {grupo.pontuacaoCanonica} pts
                            </span>
                            <p className="text-[10px] text-neutral-500">Pontuação de Vínculos</p>
                          </div>
                        </div>

                        {/* Duplicates to remove */}
                        <div className="space-y-2">
                          {grupo.duplicatas.map((dup) => (
                            <div
                              key={dup.id}
                              className="p-3 rounded-lg bg-red-950/20 border border-red-900/30 flex items-start justify-between text-xs"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] uppercase font-bold tracking-wide px-1.5 py-0.5 rounded bg-red-900/60 text-red-300 border border-red-800">
                                    Redundante (Remover)
                                  </span>
                                  <span className="text-neutral-300 font-medium">{dup.nome}</span>
                                </div>
                                <p className="text-[11px] text-neutral-500 font-mono">
                                  ID: {dup.id}
                                </p>
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                  {dup.vinculosEncontrados
                                    .filter((v) => v.quantidade > 0)
                                    .map((v, i) => (
                                      <span
                                        key={i}
                                        className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-300 border border-neutral-800"
                                      >
                                        {v.tabela}: <b>{v.quantidade}</b>
                                      </span>
                                    ))}
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="text-xs font-mono font-bold text-neutral-400">
                                  {dup.pontuacao} pts
                                </span>
                                <p className="text-[10px] text-neutral-600">Pontuação</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-neutral-800 bg-neutral-950/80 flex items-center justify-between">
          <button
            onClick={handleRunDryRun}
            disabled={loading || executing}
            className="flex items-center gap-2 px-3 py-1.5 text-xs text-neutral-300 hover:text-white bg-neutral-900 hover:bg-neutral-800 rounded-lg border border-neutral-700 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Reanalisar (Dry-Run)
          </button>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              disabled={executing}
              className="px-4 py-2 text-xs font-medium text-neutral-400 hover:text-white transition-colors"
            >
              Fechar
            </button>
            {report && report.totalGruposDuplicados > 0 && (
              <button
                onClick={() => setShowConfirmModal(true)}
                disabled={executing}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-lg shadow-red-600/20 transition-all"
              >
                <ArrowRight className="w-4 h-4" />
                Confirmar e Reconciliar ({report.totalDuplicatasEncontradas})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && report && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
          <div className="w-full max-w-md bg-neutral-900 border border-red-800/80 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <div className="p-2.5 rounded-full bg-red-950/80 border border-red-800/80">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Confirmação de Reconciliação</h3>
                <p className="text-xs text-red-300">Operação irreversível com migração total de vínculos</p>
              </div>
            </div>

            <div className="text-xs text-neutral-300 space-y-2 bg-neutral-950 p-4 rounded-xl border border-neutral-800">
              <p>
                Você está prestes a consolidar <b>{report.totalGruposDuplicados} grupo(s)</b> de turmas:
              </p>
              <ul className="list-disc pl-4 space-y-1 text-neutral-400">
                <li>
                  <b className="text-red-300">{report.totalDuplicatasEncontradas} turmas redundantes</b> serão removidas do banco de dados.
                </li>
                <li>
                  Todos os alunos matriculados, professores, agendas, check-ins e cancelamentos serão migrados para as respectivas turmas canônicas.
                </li>
                <li>Nenhum histórico de frequência ou vínculo será perdido.</li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setShowConfirmModal(false)}
                disabled={executing}
                className="px-4 py-2 text-xs font-semibold text-neutral-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                onClick={handleExecuteDedup}
                disabled={executing}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-lg shadow-red-600/30 transition-colors"
              >
                {executing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Reconciliando...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Sim, Executar Reconciliação
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(modalContent, document.body);
};
