import React, { useState, useEffect, useMemo } from 'react';
import {
  Printer,
  ExternalLink,
  X,
  ChevronLeft,
  ChevronRight,
  Layers,
  FileText,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { User, Student, ClassUnit, CarteirinhaConfig } from '../types';
import {
  CarteirinhaBatchMode,
  CarteirinhaBatchItem,
  ProcessedBatchCard,
  processAllBatchItems,
  openCarteirinhaBatchInNewTab,
  printCarteirinhaBatchInNewTab,
} from '../utils/carteirinhaBatchPrintDocument';
import { getCarteirinhaConfig } from '../utils/carteirinhaUtils';

interface CarteirinhaBatchViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedUsers: User[];
  alunos?: Student[];
  turmas?: ClassUnit[];
  config?: CarteirinhaConfig;
}

export const CarteirinhaBatchViewerModal: React.FC<CarteirinhaBatchViewerModalProps> = ({
  isOpen,
  onClose,
  selectedUsers,
  alunos = [],
  turmas = [],
  config: providedConfig,
}) => {
  const [mode, setMode] = useState<CarteirinhaBatchMode>('ambos');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [processedCards, setProcessedCards] = useState<ProcessedBatchCard[]>([]);

  const config = useMemo(() => providedConfig || getCarteirinhaConfig(), [providedConfig]);

  // Monta a lista de itens com seus dados relacionados
  const batchItems = useMemo<CarteirinhaBatchItem[]>(() => {
    return selectedUsers.map((user) => {
      // Procura estudante correspondente se houver
      const student = alunos.find((a) => String(a.id) === String(user.id)) || null;
      return {
        user,
        student,
        turmas,
      };
    });
  }, [selectedUsers, alunos, turmas]);

  // Processa as carteirinhas quando o modal abre ou os itens mudam
  useEffect(() => {
    let isMounted = true;

    if (!isOpen || batchItems.length === 0) {
      setProcessedCards([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    processAllBatchItems(batchItems, config)
      .then((cards) => {
        if (isMounted) {
          setProcessedCards(cards);
          setLoading(false);
          setCurrentPage(1);
        }
      })
      .catch((err) => {
        console.error('Erro ao processar lote de carteirinhas:', err);
        if (isMounted) {
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, batchItems, config]);

  // Tamanho de página por modo
  const pageSize = mode === 'ambos' ? 4 : 6;
  const totalPages = Math.max(1, Math.ceil(processedCards.length / pageSize));

  // Ajusta a página atual caso mude de modo e exceda o total
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [mode, totalPages, currentPage]);

  if (!isOpen) return null;

  // Itens da página atual
  const startIndex = (currentPage - 1) * pageSize;
  const currentCards = processedCards.slice(startIndex, startIndex + pageSize);

  const handlePrint = () => {
    printCarteirinhaBatchInNewTab({
      items: batchItems,
      config,
      mode,
    });
  };

  const handleOpenNewTab = () => {
    openCarteirinhaBatchInNewTab({
      items: batchItems,
      config,
      mode,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-2 sm:p-4 overflow-hidden">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-6xl h-[94vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in duration-200">
        {/* HEADER CONTROLS */}
        <div className="bg-neutral-950/90 border-b border-neutral-800/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {/* TÍTULO E CONTADOR */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-400">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-white font-bold text-base leading-tight">
                  Visualização em Lote
                </h3>
                <span className="bg-orange-500/20 text-orange-400 border border-orange-500/40 text-xs font-black px-2 py-0.5 rounded-full">
                  {selectedUsers.length} selecionadas
                </span>
              </div>
              <p className="text-neutral-400 text-xs mt-0.5">
                Escala oficial de 78% padronizada para impressão A4
              </p>
            </div>
          </div>

          {/* SELETOR DE MODO (FRENTE / VERSO / AMBOS) */}
          <div className="flex items-center bg-neutral-900 p-1 rounded-xl border border-neutral-800">
            <button
              onClick={() => setMode('frente')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mode === 'frente'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Frente (6/pág)
            </button>
            <button
              onClick={() => setMode('verso')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mode === 'verso'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Verso (6/pág)
            </button>
            <button
              onClick={() => setMode('ambos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mode === 'ambos'
                  ? 'bg-orange-600 text-white shadow-md'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Frente e Verso (4/pág)
            </button>
          </div>

          {/* PAGINAÇÃO */}
          <div className="flex items-center gap-2 bg-neutral-900 px-2.5 py-1 rounded-xl border border-neutral-800">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1 || loading}
              className="p-1 rounded text-neutral-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              title="Página Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold text-neutral-200 min-w-[70px] text-center font-mono">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages || loading}
              className="p-1 rounded text-neutral-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              title="Próxima Página"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* AÇÕES (IMPRIMIR, NOVA ABA, FECHAR) */}
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              disabled={loading || processedCards.length === 0}
              className="bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-lg shadow-orange-500/20 disabled:opacity-50 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Lote ({totalPages} pág.)</span>
            </button>

            <button
              onClick={handleOpenNewTab}
              disabled={loading || processedCards.length === 0}
              className="bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-bold text-xs px-3 py-2 rounded-xl flex items-center gap-1.5 border border-neutral-700 transition-colors"
              title="Abrir lote em uma nova aba completa"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Nova Aba</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-xl transition-colors"
              title="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* CORPO PRINCIPAL COM ROLAGEM E SIMULAÇÃO DA FOLHA A4 */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-neutral-950 flex flex-col items-center">
          {loading ? (
            <div className="flex flex-col items-center justify-center my-auto py-20 text-neutral-400">
              <Loader2 className="w-10 h-10 text-orange-500 animate-spin mb-4" />
              <p className="text-sm font-semibold text-neutral-300">
                Processando carteirinhas em lote...
              </p>
              <p className="text-xs text-neutral-500 mt-1">
                Renderizando dados oficiais, QR Codes e autenticações
              </p>
            </div>
          ) : processedCards.length === 0 ? (
            <div className="flex flex-col items-center justify-center my-auto py-20 text-neutral-400">
              <FileText className="w-12 h-12 text-neutral-600 mb-3" />
              <p className="text-sm font-semibold text-neutral-300">
                Nenhuma carteirinha para exibir.
              </p>
            </div>
          ) : (
            <div className="w-full max-w-[840px] flex flex-col items-center">
              {/* FOLHA A4 SIMULADA */}
              <div
                id="printable-batch-sheet"
                className="bg-white rounded-lg shadow-2xl p-6 sm:p-8 w-full min-h-[1050px] flex flex-col items-center border border-neutral-300/40"
              >
                {/* INFORMAÇÃO DA PÁGINA NA FOLHA */}
                <div className="w-full flex items-center justify-between pb-4 mb-5 border-b border-neutral-200 text-neutral-500 text-[11px] font-mono font-semibold">
                  <span className="uppercase tracking-wider">
                    {config.textoMarcaDagua || 'ACBJJ'} • Lote de Carteirinhas
                  </span>
                  <span>
                    Página {currentPage} de {totalPages} ({currentCards.length} {mode === 'ambos' ? 'conjuntos' : 'itens'})
                  </span>
                </div>

                {/* GRADE DE CARTEIRINHAS A 78% DE ESCALA */}
                <div
                  className={`grid grid-cols-2 justify-center items-start w-full ${
                    mode === 'ambos' ? 'gap-y-6 gap-x-3' : 'gap-y-4 gap-x-3'
                  }`}
                  style={{
                    gridTemplateColumns: 'repeat(2, calc(500px * 0.78))',
                    justifyContent: 'center',
                  }}
                >
                  {/* Incorpora o CSS oficial da carteirinha no escopo desta folha */}
                  {processedCards[0]?.extracted.css && (
                    <style
                      dangerouslySetInnerHTML={{
                        __html: processedCards[0].extracted.css,
                      }}
                    />
                  )}

                  {/* Estilos adicionais de posicionamento e escala 78% */}
                  <style>
                    {`
                      .modal-card-scale-wrapper {
                        width: calc(500px * 0.78);
                        height: calc(315px * 0.78);
                        position: relative;
                        overflow: hidden;
                        display: inline-block;
                        flex-shrink: 0;
                      }
                      .modal-card-scale-wrapper > .card-group {
                        width: 500px;
                        height: 315px;
                        transform: scale(0.78);
                        transform-origin: top left;
                        position: absolute;
                        top: 0;
                        left: 0;
                      }
                      .modal-pair-scale-wrapper {
                        width: calc(500px * 0.78);
                        height: calc(648px * 0.78);
                        position: relative;
                        overflow: hidden;
                        display: inline-block;
                        flex-shrink: 0;
                      }
                      .modal-pair-scale-wrapper > .pair-group {
                        width: 500px;
                        height: 648px;
                        transform: scale(0.78);
                        transform-origin: top left;
                        position: absolute;
                        top: 0;
                        left: 0;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                      }
                      .modal-pair-scale-wrapper .cut-line {
                        width: 500px;
                        margin: 6px 0;
                      }
                    `}
                  </style>

                  {/* RENDERIZAÇÃO DOS CARDS CONFORME O MODO SELECIONADO */}
                  {currentCards.map((pc, idx) => {
                    const uniqueKey = `batch-card-${pc.item.user.id}-${idx}`;

                    if (mode === 'frente') {
                      return (
                        <div key={uniqueKey} className="modal-card-scale-wrapper">
                          <div
                            className="card-group"
                            dangerouslySetInnerHTML={{
                              __html: pc.extracted.frenteHtml,
                            }}
                          />
                        </div>
                      );
                    }

                    if (mode === 'verso') {
                      return (
                        <div key={uniqueKey} className="modal-card-scale-wrapper">
                          <div
                            className="card-group"
                            dangerouslySetInnerHTML={{
                              __html: pc.extracted.versoHtml,
                            }}
                          />
                        </div>
                      );
                    }

                    // Modo 'ambos' (Frente + Linha de Corte + Verso agrupados verticalmente)
                    return (
                      <div key={uniqueKey} className="modal-pair-scale-wrapper">
                        <div
                          className="pair-group"
                          dangerouslySetInnerHTML={{
                            __html: `${pc.extracted.frenteHtml}${pc.extracted.cutLineHtml}${pc.extracted.versoHtml}`,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* RODAPÉ DA FOLHA */}
                <div className="w-full mt-auto pt-6 border-t border-neutral-200 flex items-center justify-between text-[10px] text-neutral-400">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Autenticação e Registro sincronizados com o banco oficial</span>
                  </div>
                  <span>Arena do Competidor • Sistema de Carteirinhas Virtuais</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
