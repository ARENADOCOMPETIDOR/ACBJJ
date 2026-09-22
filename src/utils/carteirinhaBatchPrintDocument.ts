/**
 * Carteirinha Virtual - Gerador e Visualizador em Lote (Batch Viewer & Print Document)
 * 
 * Fonte Única da Verdade: reutiliza 100% dos fragmentos HTML/CSS gerados por
 * `src/utils/carteirinhaPrintDocument.ts` sem alterar o design interno, fontes,
 * fotos ou códigos das carteirinhas individuais.
 * 
 * Regras de Escala:
 * - Escala padrão de 78% (0.78) aplicada exclusivamente ao wrapper externo (.card-group / .pair-group).
 * - Paginação automática:
 *   - Frente: 6 cartões por página A4 (2 colunas x 3 linhas)
 *   - Verso: 6 cartões por página A4 (2 colunas x 3 linhas)
 *   - Frente e Verso (Ambos): 4 conjuntos por página A4 (2 colunas x 2 linhas)
 */

import { User, Student, CarteirinhaConfig, UserCarteirinhaData } from '../types';
import { getCarteirinhaConfig } from './carteirinhaUtils';
import {
  buildCarteirinhaPrintHtml,
  extractCarteirinhaCardElements,
  ExtractedCarteirinhaCard,
} from './carteirinhaPrintDocument';

export type CarteirinhaBatchMode = 'frente' | 'verso' | 'ambos';

export interface CarteirinhaBatchItem {
  user: User;
  student?: Student | null;
  userCardData?: UserCarteirinhaData | null;
  turmas?: any[] | null;
  isGoldEdition?: boolean;
}

export interface CarteirinhaBatchPrintOptions {
  items: CarteirinhaBatchItem[];
  config?: CarteirinhaConfig;
  mode?: CarteirinhaBatchMode;
  includePrintScript?: boolean;
}

export interface ProcessedBatchCard {
  item: CarteirinhaBatchItem;
  extracted: ExtractedCarteirinhaCard;
}

/**
 * Converte cada item em seu HTML de cartão oficial (frente, verso, corte)
 */
export async function processAllBatchItems(
  items: CarteirinhaBatchItem[],
  config: CarteirinhaConfig
): Promise<ProcessedBatchCard[]> {
  const promises = items.map(async (item) => {
    const fullHtml = await buildCarteirinhaPrintHtml({
      user: item.user,
      student: item.student,
      userCardData: item.userCardData,
      turmas: item.turmas,
      isGoldEdition: item.isGoldEdition,
      config,
      includePrintScript: false,
    });

    const extracted = extractCarteirinhaCardElements(fullHtml);
    return { item, extracted };
  });

  return Promise.all(promises);
}

/**
 * Constrói o HTML completo com os 3 modos (frente, verso, ambos) embutidos,
 * permitindo alternância instantânea na visualização e impressão nativa a 78%.
 */
export async function buildCarteirinhaBatchPrintHtml(
  options: CarteirinhaBatchPrintOptions
): Promise<string> {
  const {
    items,
    config = getCarteirinhaConfig(),
    mode = 'ambos',
    includePrintScript = false,
  } = options;

  if (!items || items.length === 0) {
    return `<!DOCTYPE html><html><body><p>Nenhuma carteirinha selecionada.</p></body></html>`;
  }

  const processedCards = await processAllBatchItems(items, config);

  // Extrai o CSS do primeiro cartão processado para servir como base
  const baseCardCss = processedCards[0]?.extracted.css || '';

  // Configurações de paginação
  const PAGE_SIZE_SINGLE = 6; // 6 frentes ou 6 versos por folha (2 colunas x 3 linhas)
  const PAGE_SIZE_AMBOS = 4;  // 4 conjuntos (frente + verso) por folha (2 colunas x 2 linhas)

  // --- 1. GERAR PÁGINAS PARA MODO 'FRENTE' ---
  const totalPagesFrente = Math.ceil(processedCards.length / PAGE_SIZE_SINGLE) || 1;
  const pagesFrenteHtml: string[] = [];

  for (let p = 0; p < totalPagesFrente; p++) {
    const pageSlice = processedCards.slice(p * PAGE_SIZE_SINGLE, (p + 1) * PAGE_SIZE_SINGLE);
    const cardsGridHtml = pageSlice
      .map(
        (pc) => `
        <div class="card-scale-wrapper">
          <div class="card-group">
            ${pc.extracted.frenteHtml}
          </div>
        </div>
      `
      )
      .join('');

    pagesFrenteHtml.push(`
      <div class="batch-page" data-page="${p + 1}">
        <div class="batch-page-header no-print">
          <span>PÁGINA ${p + 1} DE ${totalPagesFrente} • MODO: SOMENTE FRENTE (${pageSlice.length} DE ${processedCards.length})</span>
        </div>
        <div class="batch-grid single-grid">
          ${cardsGridHtml}
        </div>
      </div>
    `);
  }

  // --- 2. GERAR PÁGINAS PARA MODO 'VERSO' ---
  const totalPagesVerso = Math.ceil(processedCards.length / PAGE_SIZE_SINGLE) || 1;
  const pagesVersoHtml: string[] = [];

  for (let p = 0; p < totalPagesVerso; p++) {
    const pageSlice = processedCards.slice(p * PAGE_SIZE_SINGLE, (p + 1) * PAGE_SIZE_SINGLE);
    const cardsGridHtml = pageSlice
      .map(
        (pc) => `
        <div class="card-scale-wrapper">
          <div class="card-group">
            ${pc.extracted.versoHtml}
          </div>
        </div>
      `
      )
      .join('');

    pagesVersoHtml.push(`
      <div class="batch-page" data-page="${p + 1}">
        <div class="batch-page-header no-print">
          <span>PÁGINA ${p + 1} DE ${totalPagesVerso} • MODO: SOMENTE VERSO (${pageSlice.length} DE ${processedCards.length})</span>
        </div>
        <div class="batch-grid single-grid">
          ${cardsGridHtml}
        </div>
      </div>
    `);
  }

  // --- 3. GERAR PÁGINAS PARA MODO 'AMBOS' (Frente e Verso Agrupados) ---
  const totalPagesAmbos = Math.ceil(processedCards.length / PAGE_SIZE_AMBOS) || 1;
  const pagesAmbosHtml: string[] = [];

  for (let p = 0; p < totalPagesAmbos; p++) {
    const pageSlice = processedCards.slice(p * PAGE_SIZE_AMBOS, (p + 1) * PAGE_SIZE_AMBOS);
    const pairsGridHtml = pageSlice
      .map(
        (pc) => `
        <div class="pair-scale-wrapper">
          <div class="pair-group">
            ${pc.extracted.frenteHtml}
            ${pc.extracted.cutLineHtml}
            ${pc.extracted.versoHtml}
          </div>
        </div>
      `
      )
      .join('');

    pagesAmbosHtml.push(`
      <div class="batch-page" data-page="${p + 1}">
        <div class="batch-page-header no-print">
          <span>PÁGINA ${p + 1} DE ${totalPagesAmbos} • MODO: FRENTE E VERSO (${pageSlice.length} DE ${processedCards.length} CONJUNTOS)</span>
        </div>
        <div class="batch-grid pair-grid">
          ${pairsGridHtml}
        </div>
      </div>
    `);
  }

  const printerSvg = `<svg style="width: 16px; height: 16px; flex-shrink: 0;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="6 9 6 2 18 2 18 9"></polyline>
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path>
    <rect x="6" y="14" width="12" height="8"></rect>
  </svg>`;

  return `
    <!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Visualização em Lote (${items.length} Carteirinhas) - ${config.textoMarcaDagua || 'ACBJJ'}</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&family=JetBrains+Mono:wght@600;700;800;900&display=swap" rel="stylesheet">
        <style>
          /* CSS BASE DAS CARTEIRINHAS (FONTE ÚNICA DA VERDADE) */
          ${baseCardCss}

          /* REGRAS ESPECÍFICAS DA VISUALIZAÇÃO EM LOTE E ESCALA 78% */
          * {
            box-sizing: border-box;
          }

          html, body {
            margin: 0;
            padding: 0;
            background-color: #121212;
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            color: #ffffff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          body {
            padding: 24px 0 48px 0;
            display: flex;
            flex-direction: column;
            align-items: center;
          }

          /* CONTÊINER DO WRAPPER DE ESCALA 78% */
          /* Dimensão padrão do card: 500px largura x 315px altura */
          /* Com escala 0.78: 390px largura x 245.7px altura */
          .card-scale-wrapper {
            width: calc(500px * 0.78);
            height: calc(315px * 0.78);
            display: inline-block;
            position: relative;
            overflow: hidden;
            box-sizing: border-box;
            background: transparent;
            flex-shrink: 0;
          }

          .card-scale-wrapper > .card-group {
            width: 500px;
            height: 315px;
            transform: scale(0.78);
            transform-origin: top left;
            position: absolute;
            top: 0;
            left: 0;
          }

          /* Dimensão padrão do par (frente + linha de corte + verso): 500px x 648px */
          /* Com escala 0.78: 390px largura x 505.44px altura */
          .pair-scale-wrapper {
            width: calc(500px * 0.78);
            height: calc(648px * 0.78);
            display: inline-block;
            position: relative;
            overflow: hidden;
            box-sizing: border-box;
            background: transparent;
            flex-shrink: 0;
          }

          .pair-scale-wrapper > .pair-group {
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

          .pair-group .cut-line {
            width: 500px;
            margin: 6px 0;
          }

          /* GRADE DE POSICIONAMENTO NA FOLHA */
          .batch-grid {
            display: grid;
            grid-template-columns: repeat(2, calc(500px * 0.78));
            justify-content: center;
            align-content: start;
            box-sizing: border-box;
            width: 100%;
          }

          .batch-grid.single-grid {
            gap: 14px 10px;
          }

          .batch-grid.pair-grid {
            gap: 16px 10px;
          }

          /* SIMULAÇÃO VISUAL DA FOLHA DE IMPRESSÃO A4 NA TELA */
          .batch-page {
            background-color: #ffffff;
            color: #111111;
            box-shadow: 0 16px 40px rgba(0, 0, 0, 0.6);
            border-radius: 8px;
            width: 810px;
            min-height: 1140px;
            padding: 24px 10px;
            margin-bottom: 32px;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            align-items: center;
          }

          .batch-page-header {
            font-size: 11px;
            font-weight: 800;
            color: #64748b;
            margin-bottom: 16px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            font-family: 'JetBrains Mono', monospace;
            background: #f1f5f9;
            padding: 6px 16px;
            border-radius: 99px;
            border: 1px solid #e2e8f0;
          }

          /* BARRA DE CONTROLE FIXA NO TOPO (NO-PRINT) */
          .batch-control-bar {
            position: sticky;
            top: 16px;
            z-index: 999;
            margin-bottom: 24px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            width: 100%;
            max-width: 810px;
            padding: 12px 18px;
            background-color: #1a1a1a;
            border: 1px solid #333333;
            border-radius: 14px;
            box-shadow: 0 12px 32px rgba(0,0,0,0.7);
            box-sizing: border-box;
          }

          .batch-mode-toggle {
            display: flex;
            align-items: center;
            background-color: #0d0d0d;
            border: 1px solid #2a2a2a;
            border-radius: 10px;
            padding: 3px;
            gap: 4px;
          }

          .mode-btn {
            background: transparent;
            border: none;
            color: #888888;
            font-size: 12px;
            font-weight: 800;
            padding: 8px 14px;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.2s ease;
            font-family: 'Inter', sans-serif;
            text-transform: uppercase;
            letter-spacing: 0.3px;
          }

          .mode-btn:hover {
            color: #ffffff;
          }

          .mode-btn.active {
            background-color: #f97316;
            color: #ffffff;
            box-shadow: 0 2px 8px rgba(249, 115, 22, 0.4);
          }

          .batch-actions {
            display: flex;
            align-items: center;
            gap: 10px;
          }

          .btn-print {
            background: linear-gradient(135deg, #f97316 0%, #ea580c 100%);
            color: #ffffff;
            border: none;
            padding: 10px 18px;
            border-radius: 10px;
            font-weight: 800;
            font-size: 13px;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 8px;
            box-shadow: 0 4px 14px rgba(249,115,22,0.35);
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }

          .btn-close {
            background: #262626;
            color: #e5e5e5;
            border: 1px solid #404040;
            padding: 10px 14px;
            border-radius: 10px;
            font-weight: 700;
            font-size: 13px;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 6px;
          }

          /* REGRAS NATIVAS DE IMPRESSÃO FÍSICA */
          @media print {
            .no-print {
              display: none !important;
            }

            @page {
              size: A4 portrait;
              margin: 4mm 5mm;
            }

            html, body {
              background-color: #ffffff !important;
              padding: 0 !important;
              margin: 0 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

            .batch-page {
              page-break-after: always;
              break-after: page;
              box-sizing: border-box;
              width: 100% !important;
              max-width: 100% !important;
              margin: 0 auto !important;
              padding: 4px 0 !important;
              background-color: #ffffff !important;
              box-shadow: none !important;
              border: none !important;
              border-radius: 0 !important;
              min-height: auto !important;
            }

            .batch-page:last-child {
              page-break-after: avoid !important;
              break-after: avoid !important;
            }

            .card {
              box-shadow: none !important;
              border: 1px solid #111111 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

            .cut-label {
              background-color: #ffffff !important;
            }
          }
        </style>
      </head>
      <body>
        <!-- Top Control Bar (Visible on screen, hidden on print) -->
        <div class="batch-control-bar no-print">
          <div style="display: flex; align-items: center; gap: 10px;">
            <div style="width: 10px; height: 10px; border-radius: 50%; background-color: #f97316;"></div>
            <div>
              <div style="font-size: 13px; font-weight: 800; color: #ffffff;">Lote de Carteirinhas (${items.length} selecionadas)</div>
              <div style="font-size: 10.5px; color: #888888;">Escala nativa padronizada de 78% para A4</div>
            </div>
          </div>

          <!-- MODO SELECTOR TABS -->
          <div class="batch-mode-toggle">
            <button class="mode-btn ${mode === 'frente' ? 'active' : ''}" data-mode="frente" onclick="switchBatchMode('frente')">
              Frente
            </button>
            <button class="mode-btn ${mode === 'verso' ? 'active' : ''}" data-mode="verso" onclick="switchBatchMode('verso')">
              Verso
            </button>
            <button class="mode-btn ${mode === 'ambos' ? 'active' : ''}" data-mode="ambos" onclick="switchBatchMode('ambos')">
              Frente e Verso
            </button>
          </div>

          <!-- AÇÕES -->
          <div class="batch-actions">
            <button class="btn-print" onclick="window.print()">
              ${printerSvg}
              <span id="btn-print-label">Imprimir Lote (${mode === 'ambos' ? totalPagesAmbos : (mode === 'frente' ? totalPagesFrente : totalPagesVerso)} pág.)</span>
            </button>
            <button class="btn-close" onclick="window.close()">
              ✕ Fechar
            </button>
          </div>
        </div>

        <!-- MODO 1: FRENTE -->
        <div id="batch-container-frente" style="display: ${mode === 'frente' ? 'block' : 'none'}; width: 100%; max-width: 810px;">
          ${pagesFrenteHtml.join('')}
        </div>

        <!-- MODO 2: VERSO -->
        <div id="batch-container-verso" style="display: ${mode === 'verso' ? 'block' : 'none'}; width: 100%; max-width: 810px;">
          ${pagesVersoHtml.join('')}
        </div>

        <!-- MODO 3: AMBOS (FRENTE E VERSO) -->
        <div id="batch-container-ambos" style="display: ${mode === 'ambos' ? 'block' : 'none'}; width: 100%; max-width: 810px;">
          ${pagesAmbosHtml.join('')}
        </div>

        <!-- INTERACTIVE JS FOR INSTANT ZERO-LATENCY MODE SWITCHING -->
        <script>
          var currentMode = '${mode}';
          var pagesCount = {
            frente: ${totalPagesFrente},
            verso: ${totalPagesVerso},
            ambos: ${totalPagesAmbos}
          };

          function switchBatchMode(targetMode) {
            currentMode = targetMode;

            // Alterna visibilidade dos containers
            document.getElementById('batch-container-frente').style.display = targetMode === 'frente' ? 'block' : 'none';
            document.getElementById('batch-container-verso').style.display = targetMode === 'verso' ? 'block' : 'none';
            document.getElementById('batch-container-ambos').style.display = targetMode === 'ambos' ? 'block' : 'none';

            // Atualiza botões
            document.querySelectorAll('.mode-btn').forEach(function(btn) {
              if (btn.getAttribute('data-mode') === targetMode) {
                btn.classList.add('active');
              } else {
                btn.classList.remove('active');
              }
            });

            // Atualiza o texto do botão de impressão com a quantidade de páginas
            var printLabel = document.getElementById('btn-print-label');
            if (printLabel) {
              printLabel.textContent = 'Imprimir Lote (' + pagesCount[targetMode] + ' pág.)';
            }
          }

          ${
            includePrintScript
              ? `
            window.onload = function() {
              setTimeout(function() {
                window.print();
              }, 500);
            };
          `
              : ''
          }
        </script>
      </body>
    </html>
  `;
}

/**
 * Abre a visualização em lote em uma única nova aba interativa.
 * Permite ao usuário alternar Frente / Verso / Frente e Verso e imprimir diretamente.
 */
export async function openCarteirinhaBatchInNewTab(
  options: CarteirinhaBatchPrintOptions
): Promise<void> {
  const previewWindow = window.open('', '_blank');
  if (!previewWindow) {
    alert('Por favor, permita popups no seu navegador para visualizar as carteirinhas em lote.');
    return;
  }

  try {
    previewWindow.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8" />
          <title>Carregando Carteirinhas (${options.items.length})...</title>
          <style>
            body {
              background-color: #121212;
              color: #f5f5f5;
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              margin: 0;
              box-sizing: border-box;
            }
            .spinner {
              width: 44px;
              height: 44px;
              border: 3px solid #262626;
              border-top: 3px solid #f97316;
              border-radius: 50%;
              animation: spin 0.8s linear infinite;
              margin-bottom: 16px;
            }
            @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
            .msg { font-size: 15px; font-weight: 700; color: #ffffff; }
            .sub { font-size: 12px; color: #888888; margin-top: 6px; }
          </style>
        </head>
        <body>
          <div class="spinner"></div>
          <div class="msg">Carregando Lote de Carteirinhas (${options.items.length} selecionadas)...</div>
          <div class="sub">Organizando layout e dados em escala oficial 78%...</div>
        </body>
      </html>
    `);
  } catch (_) {}

  const html = await buildCarteirinhaBatchPrintHtml({
    ...options,
    includePrintScript: false,
  });

  previewWindow.document.open();
  previewWindow.document.write(html);
  previewWindow.document.close();
  if (previewWindow.document) {
    previewWindow.document.title = `Lote de Carteirinhas (${options.items.length}) - ACBJJ`;
  }
}

/**
 * Dispara a impressão física em lote do modo selecionado abrindo uma janela temporária com auto-print.
 */
export async function printCarteirinhaBatchInNewTab(
  options: CarteirinhaBatchPrintOptions
): Promise<void> {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Por favor, permita popups no seu navegador para imprimir as carteirinhas em lote.');
    return;
  }

  const html = await buildCarteirinhaBatchPrintHtml({
    ...options,
    includePrintScript: true,
  });

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}
