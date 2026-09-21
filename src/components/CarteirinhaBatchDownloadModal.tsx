/**
 * MODAL DE DOWNLOAD EM LOTE DE CARTEIRINHAS
 * Arena do Competidor (ACBJJ)
 *
 * Permite exportar carteirinhas em PDF nos formatos Separado (ZIP) ou Agrupado (Folha A4)
 * com dimensões oficiais ISO/IEC 7810 ID-1 (85,60 mm × 53,98 mm).
 */

import React, { useState } from 'react';
import {
  Download,
  FileDown,
  Layers,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  CreditCard,
  Printer,
  Sparkles,
} from 'lucide-react';
import { User, Student, CarteirinhaConfig, ClassUnit } from '../types';
import {
  BatchExportFormat,
  BatchExportFace,
  BatchExportProgress,
  exportCarteirinhasBatch,
} from '../utils/carteirinhaBatchExport';
import { CARTEIRINHA_LARGURA_MM, CARTEIRINHA_ALTURA_MM } from '../utils/carteirinhaUtils';

interface CarteirinhaBatchDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedUsers: User[];
  allActiveUsers: User[];
  alunos: Student[];
  turmas: ClassUnit[];
  config: CarteirinhaConfig;
  onSuccessNotification: (message: string) => void;
  onErrorNotification: (message: string) => void;
}

export default function CarteirinhaBatchDownloadModal({
  isOpen,
  onClose,
  selectedUsers,
  allActiveUsers,
  alunos,
  turmas,
  config,
  onSuccessNotification,
  onErrorNotification,
}: CarteirinhaBatchDownloadModalProps) {
  const [scope, setScope] = useState<'selected' | 'all'>(() =>
    selectedUsers.length > 0 ? 'selected' : 'all'
  );
  const [format, setFormat] = useState<BatchExportFormat>('sheet');
  const [face, setFace] = useState<BatchExportFace>('ambos');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progress, setProgress] = useState<BatchExportProgress | null>(null);

  if (!isOpen) return null;

  const targetUsers = scope === 'selected' ? selectedUsers : allActiveUsers;
  const isSelectedScopeDisabled = selectedUsers.length === 0;

  const handleStartExport = async () => {
    if (targetUsers.length === 0) {
      onErrorNotification('Nenhuma carteirinha disponível para download no escopo selecionado.');
      return;
    }

    setIsProcessing(true);
    setProgress({
      current: 0,
      total: targetUsers.length,
      currentUserName: 'Iniciando processo...',
      phase: 'preparando',
      percent: 2,
    });

    try {
      const scopeLabel = scope === 'selected' ? 'Selecionadas' : 'Todas_Ativas';
      const result = await exportCarteirinhasBatch({
        users: targetUsers,
        alunos,
        turmas,
        config,
        format,
        face,
        scopeName: scopeLabel,
        onProgress: (p) => setProgress(p),
      });

      if (result.success) {
        let msg = `Download concluído com sucesso: ${result.totalExported} carteirinhas geradas em "${result.filename}"!`;
        if (result.failedUsers.length > 0) {
          msg += ` (${result.failedUsers.length} não puderam ser geradas)`;
        }
        onSuccessNotification(msg);
        onClose();
      } else {
        onErrorNotification(
          `Não foi possível gerar os arquivos de carteirinha.${
            result.failedUsers.length > 0 ? ` Falha em: ${result.failedUsers.map((f) => f.user.nome).join(', ')}` : ''
          }`
        );
      }
    } catch (err: any) {
      console.error('Erro na exportação em lote:', err);
      onErrorNotification(`Erro ao exportar carteirinhas: ${err?.message || 'Falha inesperada'}`);
    } finally {
      setIsProcessing(false);
      setProgress(null);
    }
  };

  return (
    <div
      id="modal-carteirinha-batch-download"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
    >
      <div
        className="bg-neutral-900 border border-neutral-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* CABEÇALHO */}
        <div className="p-6 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-400">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white tracking-wide flex items-center gap-2">
                <span>Download em Lote de Carteirinhas</span>
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-400 font-bold border border-orange-500/30 uppercase">
                  PDF
                </span>
              </h2>
              <p className="text-xs text-neutral-400">
                Padrão oficial ISO/IEC 7810 ID-1 ({CARTEIRINHA_LARGURA_MM} × {CARTEIRINHA_ALTURA_MM} mm)
              </p>
            </div>
          </div>
          <button
            id="btn-close-batch-modal"
            onClick={onClose}
            disabled={isProcessing}
            className="text-neutral-400 hover:text-white p-2 rounded-xl hover:bg-neutral-800 transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO DE OPÇÕES */}
        <div className="p-6 space-y-6 overflow-y-auto max-h-[70vh]">
          {/* 1. ESCOPO */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider block">
              1. Escopo de Exportação
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Opção Selecionadas */}
              <button
                type="button"
                id="btn-scope-selected"
                disabled={isSelectedScopeDisabled || isProcessing}
                onClick={() => setScope('selected')}
                className={`p-3.5 rounded-2xl border text-left transition flex flex-col justify-between gap-1 cursor-pointer ${
                  scope === 'selected' && !isSelectedScopeDisabled
                    ? 'bg-orange-500/10 border-orange-500/60 ring-1 ring-orange-500/40'
                    : isSelectedScopeDisabled
                    ? 'bg-neutral-900/40 border-neutral-800/60 opacity-40 cursor-not-allowed'
                    : 'bg-neutral-900/60 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">Carteirinhas Selecionadas</span>
                  <span
                    className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                      scope === 'selected' && !isSelectedScopeDisabled
                        ? 'border-orange-500 bg-orange-500'
                        : 'border-neutral-600'
                    }`}
                  >
                    {scope === 'selected' && !isSelectedScopeDisabled && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    )}
                  </span>
                </div>
                <div className="text-[11px] text-neutral-400">
                  {selectedUsers.length > 0
                    ? `${selectedUsers.length} atleta(s) marcados na lista`
                    : 'Nenhum atleta selecionado'}
                </div>
              </button>

              {/* Opção Todas as Ativas */}
              <button
                type="button"
                id="btn-scope-all"
                disabled={isProcessing}
                onClick={() => setScope('all')}
                className={`p-3.5 rounded-2xl border text-left transition flex flex-col justify-between gap-1 cursor-pointer ${
                  scope === 'all'
                    ? 'bg-orange-500/10 border-orange-500/60 ring-1 ring-orange-500/40'
                    : 'bg-neutral-900/60 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">Todas as Ativas</span>
                  <span
                    className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                      scope === 'all'
                        ? 'border-orange-500 bg-orange-500'
                        : 'border-neutral-600'
                    }`}
                  >
                    {scope === 'all' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </div>
                <div className="text-[11px] text-neutral-400">
                  {allActiveUsers.length} atleta(s) com cadastro ativo
                </div>
              </button>
            </div>
          </div>

          {/* 2. FORMATO DE ARQUIVO */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider block">
              2. Formato de Saída
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Modo Agrupado (Folha A4) */}
              <button
                type="button"
                id="btn-format-sheet"
                disabled={isProcessing}
                onClick={() => setFormat('sheet')}
                className={`p-3.5 rounded-2xl border text-left transition flex flex-col justify-between gap-2 cursor-pointer ${
                  format === 'sheet'
                    ? 'bg-orange-500/10 border-orange-500/60 ring-1 ring-orange-500/40'
                    : 'bg-neutral-900/60 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Printer className="w-4 h-4 text-orange-400" />
                    <span className="text-xs font-bold text-white">Folha A4 (Agrupado)</span>
                  </div>
                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    Gráfica
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  Único PDF com múltiplas carteirinhas por folha e marcas de corte profissionais para guilhotina.
                </p>
              </button>

              {/* Modo Separado (ZIP) */}
              <button
                type="button"
                id="btn-format-separated"
                disabled={isProcessing}
                onClick={() => setFormat('separated')}
                className={`p-3.5 rounded-2xl border text-left transition flex flex-col justify-between gap-2 cursor-pointer ${
                  format === 'separated'
                    ? 'bg-orange-500/10 border-orange-500/60 ring-1 ring-orange-500/40'
                    : 'bg-neutral-900/60 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-blue-400" />
                    <span className="text-xs font-bold text-white">Arquivos Individuais (.zip)</span>
                  </div>
                </div>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  Compacta 1 PDF individual para cada pessoa, nas dimensões exatas de cartão de crédito.
                </p>
              </button>
            </div>
          </div>

          {/* 3. FACE DA CARTEIRINHA */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider block">
              3. Faces do Cartão
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                id="btn-face-ambos"
                disabled={isProcessing}
                onClick={() => setFace('ambos')}
                className={`p-2.5 rounded-xl border text-center transition cursor-pointer text-xs font-bold ${
                  face === 'ambos'
                    ? 'bg-orange-500/10 border-orange-500/60 text-orange-400'
                    : 'bg-neutral-900/60 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                Frente e Verso
              </button>
              <button
                type="button"
                id="btn-face-frente"
                disabled={isProcessing}
                onClick={() => setFace('frente')}
                className={`p-2.5 rounded-xl border text-center transition cursor-pointer text-xs font-bold ${
                  face === 'frente'
                    ? 'bg-orange-500/10 border-orange-500/60 text-orange-400'
                    : 'bg-neutral-900/60 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                Somente Frente
              </button>
              <button
                type="button"
                id="btn-face-verso"
                disabled={isProcessing}
                onClick={() => setFace('verso')}
                className={`p-2.5 rounded-xl border text-center transition cursor-pointer text-xs font-bold ${
                  face === 'verso'
                    ? 'bg-orange-500/10 border-orange-500/60 text-orange-400'
                    : 'bg-neutral-900/60 border-neutral-800 text-neutral-400 hover:text-white'
                }`}
              >
                Somente Verso
              </button>
            </div>
          </div>

          {/* INFORMATIVO PADRÃO ISO */}
          <div className="p-3.5 rounded-2xl bg-neutral-950/60 border border-neutral-800/80 flex items-start gap-3 text-xs text-neutral-400">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-neutral-200">Garantia de Proporção Oficial</div>
              <p className="text-[11px] leading-relaxed">
                Todas as carteirinhas utilizam a proporção exata de cartão de crédito ({CARTEIRINHA_LARGURA_MM} × {CARTEIRINHA_ALTURA_MM} mm), com resolução de 300 DPI, garantindo legibilidade perfeita do QR Code e código de barras.
              </p>
            </div>
          </div>

          {/* BARRA DE PROGRESSO DURANTE O PROCESSAMENTO */}
          {isProcessing && progress && (
            <div className="p-4 rounded-2xl bg-orange-950/20 border border-orange-500/30 space-y-3 animate-fade-in">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-orange-300 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-orange-400" />
                  <span>
                    {progress.phase === 'preparando' && 'Carregando fotos e credenciais...'}
                    {progress.phase === 'renderizando' && `Renderizando ${progress.current} de ${progress.total}...`}
                    {progress.phase === 'gerando_pdf' && 'Construindo páginas do PDF...'}
                    {progress.phase === 'empacotando' && 'Compactando arquivos no ZIP...'}
                    {progress.phase === 'concluido' && 'Processamento concluído!'}
                  </span>
                </span>
                <span className="font-mono font-bold text-orange-400">{progress.percent}%</span>
              </div>

              {/* Trilho da barra */}
              <div className="w-full bg-neutral-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-gradient-to-r from-orange-500 to-amber-500 h-full transition-all duration-300 rounded-full"
                  style={{ width: `${Math.max(5, progress.percent)}%` }}
                />
              </div>

              <div className="text-[11px] text-neutral-400 truncate">
                Atleta atual: <span className="text-neutral-200 font-semibold">{progress.currentUserName}</span>
              </div>
            </div>
          )}
        </div>

        {/* RODAPÉ DE AÇÕES */}
        <div className="p-6 border-t border-neutral-800 flex items-center justify-between gap-3 bg-neutral-950/40">
          <button
            type="button"
            id="btn-cancel-batch"
            disabled={isProcessing}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-neutral-800 hover:bg-neutral-800 text-neutral-300 text-xs font-bold transition cursor-pointer disabled:opacity-40"
          >
            Cancelar
          </button>

          <button
            type="button"
            id="btn-confirm-download-batch"
            disabled={isProcessing || targetUsers.length === 0}
            onClick={handleStartExport}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 transition cursor-pointer shadow-lg shadow-orange-950/50 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processando...</span>
              </>
            ) : (
              <>
                <FileDown className="w-4 h-4" />
                <span>Baixar {targetUsers.length} Carteirinha(s)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
