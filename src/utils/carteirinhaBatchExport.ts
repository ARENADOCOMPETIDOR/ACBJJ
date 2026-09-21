/**
 * UTILITÁRIO DE EXPORTAÇÃO EM LOTE DE CARTEIRINHAS (PDF / ZIP)
 * Arena do Competidor (ACBJJ)
 *
 * Padronização ISO/IEC 7810 ID-1 (85,60 mm × 53,98 mm)
 * - Reaproveita buildCarteirinhaPrintHtml para renderização visual oficial
 * - Modo Separado: 1 PDF individual por pessoa, empacotado em ZIP
 * - Modo Agrupado: Folha A4 com distribuição dinâmica e marcas de corte profissionais
 * - Respeita a Regra 13: fotos de perfil convertidas em base64 sob demanda apenas no escopo local
 */

import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import html2canvas from 'html2canvas';
import { User, Student, CarteirinhaConfig, ClassUnit, CarteirinhaCredential } from '../types';
import {
  CARTEIRINHA_LARGURA_MM,
  CARTEIRINHA_ALTURA_MM,
  CARTEIRINHA_ASPECT_RATIO,
  getUserCarteirinhaData,
  isCarteirinhaGoldActive,
  getCarteirinhaConfig,
  getUserCredential,
  getOrCreateUserCredential,
} from './carteirinhaUtils';
import {
  buildCarteirinhaPrintHtml,
  sanitizeFilename,
} from './carteirinhaPrintDocument';
import { findCanonicalStudentForUser } from './operationalEligibility';

export type BatchExportFormat = 'separated' | 'sheet';
export type BatchExportFace = 'ambos' | 'frente' | 'verso';

export interface BatchExportProgress {
  current: number;
  total: number;
  currentUserName: string;
  phase: 'preparando' | 'renderizando' | 'gerando_pdf' | 'empacotando' | 'concluido';
  percent: number;
}

export interface BatchExportOptions {
  users: User[];
  alunos?: Student[];
  turmas?: ClassUnit[];
  config?: CarteirinhaConfig;
  format: BatchExportFormat;
  face: BatchExportFace;
  scopeName?: string;
  onProgress?: (progress: BatchExportProgress) => void;
}

export interface BatchExportResult {
  success: boolean;
  totalRequested: number;
  totalExported: number;
  failedUsers: Array<{ user: User; error: string }>;
  filename: string;
}

/**
 * Busca e converte foto do endpoint avatar em dataURL base64 sob demanda
 * Mantém o estado global (usuarios/alunos) 100% livre de base64 (Regra 13)
 */
async function fetchAvatarAsBase64(avatarUrl: string | undefined): Promise<string | null> {
  if (!avatarUrl || typeof window === 'undefined') return null;
  if (avatarUrl.startsWith('data:image/')) return avatarUrl;

  try {
    const fullUrl = avatarUrl.startsWith('/') ? `${window.location.origin}${avatarUrl}` : avatarUrl;
    const response = await fetch(fullUrl, { credentials: 'same-origin' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Carrega avatares de uma lista de usuários em lotes com concorrência controlada
 */
async function preloadAvatarsConcurrently(
  items: Array<{ user: User; student?: Student | null }>,
  concurrency = 6
): Promise<Map<string | number, string>> {
  const avatarMap = new Map<string | number, string>();
  const queue = [...items];

  const worker = async () => {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;

      const photoUrl = item.student?.fotoPerfil || (item.student as any)?.foto || item.user.fotoPerfil;
      if (photoUrl && typeof photoUrl === 'string') {
        const base64 = await fetchAvatarAsBase64(photoUrl);
        if (base64) {
          avatarMap.set(item.user.id, base64);
        }
      }
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return avatarMap;
}

/**
 * Cria um iframe oculto isolado para renderização fiel do HTML da carteirinha
 */
function createOffscreenIframe(): HTMLIFrameElement {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '800px';
  iframe.style.height = '1000px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = 'none';
  iframe.style.zIndex = '-9999';
  document.body.appendChild(iframe);
  return iframe;
}

/**
 * Remove o iframe com segurança
 */
function cleanupIframe(iframe: HTMLIFrameElement | null) {
  if (iframe && iframe.parentNode) {
    iframe.parentNode.removeChild(iframe);
  }
}

/**
 * Captura um elemento DOM específico do iframe como imagem PNG em alta resolução
 */
async function captureElementToPng(el: HTMLElement): Promise<string> {
  const w = el.offsetWidth || Math.round(CARTEIRINHA_LARGURA_MM * 3.7795275591);
  const h = el.offsetHeight || Math.round(CARTEIRINHA_ALTURA_MM * 3.7795275591);

  const canvas = await html2canvas(el, {
    width: w,
    height: h,
    windowWidth: w,
    windowHeight: h,
    scrollX: 0,
    scrollY: 0,
    scale: 3, // ~300 DPI para alta definição de impressão
    useCORS: true,
    allowTaint: true,
    backgroundColor: null,
    logging: false,
  });

  const capturedRatio = canvas.width / canvas.height;
  const diff = Math.abs(capturedRatio - CARTEIRINHA_ASPECT_RATIO);
  if (diff > 0.05) {
    console.warn(
      `[captureElementToPng] Alerta de proporção: canvas ${canvas.width}x${canvas.height} (ratio: ${capturedRatio.toFixed(4)}) vs oficial ${CARTEIRINHA_ASPECT_RATIO.toFixed(4)}`
    );
  }

  return canvas.toDataURL('image/png');
}

/**
 * Calcula dinamicamente o layout de cartões na folha A4 respeitando margens e gaps
 */
export function calculateSheetLayout(
  pageWidth = 210,
  pageHeight = 297,
  cardWidth = CARTEIRINHA_LARGURA_MM,
  cardHeight = CARTEIRINHA_ALTURA_MM,
  minMargin = 10,
  gap = 5
) {
  const cols = Math.max(1, Math.floor((pageWidth - 2 * minMargin + gap) / (cardWidth + gap)));
  const rows = Math.max(1, Math.floor((pageHeight - 2 * minMargin + gap) / (cardHeight + gap)));
  const cardsPerPage = cols * rows;

  const totalGridWidth = cols * cardWidth + (cols - 1) * gap;
  const totalGridHeight = rows * cardHeight + (rows - 1) * gap;

  const marginX = (pageWidth - totalGridWidth) / 2;
  const marginY = (pageHeight - totalGridHeight) / 2;

  return {
    cols,
    rows,
    cardsPerPage,
    cardWidth,
    cardHeight,
    gap,
    marginX,
    marginY,
    pageWidth,
    pageHeight,
  };
}

/**
 * Desenha marcas de corte (crop marks) profissionais nos 4 cantos de cada carteirinha
 */
function drawCropMarks(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  markLen = 3.5,
  offset = 1.0
) {
  doc.setDrawColor(160, 160, 160);
  doc.setLineWidth(0.12);

  // Canto Superior Esquerdo
  doc.line(x - offset - markLen, y, x - offset, y);
  doc.line(x, y - offset - markLen, x, y - offset);

  // Canto Superior Direito
  doc.line(x + w + offset, y, x + w + offset + markLen, y);
  doc.line(x + w, y - offset - markLen, x + w, y - offset);

  // Canto Inferior Esquerdo
  doc.line(x - offset - markLen, y + h, x - offset, y + h);
  doc.line(x, y + h + offset, x, y + h + offset + markLen);

  // Canto Inferior Direito
  doc.line(x + w + offset, y + h, x + w + offset + markLen, y + h);
  doc.line(x + w, y + h + offset, x + w, y + h + offset + markLen);
}

/**
 * Dispara o download de um Blob no navegador
 */
function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) {
      a.parentNode.removeChild(a);
    }
    URL.revokeObjectURL(url);
  }, 300);
}

/**
 * Formata a data atual para uso em nomes de arquivo (DD-MM-AAAA)
 */
function getFormattedDateStamp(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  return `${d}-${m}-${y}`;
}

/**
 * EXECUTOR PRINCIPAL DO DOWNLOAD EM LOTE
 */
export async function exportCarteirinhasBatch(
  options: BatchExportOptions
): Promise<BatchExportResult> {
  const {
    users,
    alunos = [],
    turmas = [],
    config: initialConfig,
    format,
    face,
    scopeName = 'Carteirinhas',
    onProgress,
  } = options;

  const totalRequested = users.length;
  if (totalRequested === 0) {
    return {
      success: false,
      totalRequested: 0,
      totalExported: 0,
      failedUsers: [],
      filename: '',
    };
  }

  const activeConfig = initialConfig || getCarteirinhaConfig();
  const failedUsers: Array<{ user: User; error: string }> = [];

  // FASE 1: Pré-carregar avatares em paralelo (Regra 13)
  onProgress?.({
    current: 0,
    total: totalRequested,
    currentUserName: 'Preparando recursos...',
    phase: 'preparando',
    percent: 5,
  });

  const itemsToProcess = users.map((u) => {
    const student = findCanonicalStudentForUser(u, alunos);
    return { user: u, student };
  });

  const avatarMap = await preloadAvatarsConcurrently(itemsToProcess, 6);

  // FASE 2: Renderização dos cartões e geração de imagens
  const iframe = createOffscreenIframe();
  const renderedCards: Array<{
    user: User;
    student: Student | null;
    credential: CarteirinhaCredential;
    imgFrente: string | null;
    imgVerso: string | null;
  }> = [];

  try {
    for (let i = 0; i < itemsToProcess.length; i++) {
      const { user, student } = itemsToProcess[i];
      const progressPercent = 5 + Math.round(((i + 1) / totalRequested) * 75);

      onProgress?.({
        current: i + 1,
        total: totalRequested,
        currentUserName: user.nome,
        phase: 'renderizando',
        percent: progressPercent,
      });

      try {
        const userCardData = getUserCarteirinhaData(user.id, user);
        const credential = getUserCredential(user.id, user, student);
        const isGold = isCarteirinhaGoldActive(user, student, credential);

        // Clona dados de usuário/aluno injetando o avatar base64 localmente
        const base64Avatar = avatarMap.get(user.id);
        const localUser: User = base64Avatar
          ? { ...user, fotoPerfil: base64Avatar }
          : user;
        const localStudent: Student | null = student
          ? base64Avatar
            ? { ...student, fotoPerfil: base64Avatar }
            : student
          : null;

        // Gera o HTML oficial reaproveitando a fonte única da verdade
        const html = await buildCarteirinhaPrintHtml({
          user: localUser,
          student: localStudent,
          config: activeConfig,
          userCardData,
          credential,
          turmas,
          isGoldEdition: isGold,
          includePrintScript: false,
          hideControlBar: true,
        });

        // Injeta no iframe
        const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
        if (!iframeDoc) {
          throw new Error('Não foi possível obter o documento do iframe');
        }

        iframeDoc.open();
        iframeDoc.write(html);
        iframeDoc.close();

        // Aguarda fontes e renderização
        if (iframeDoc.fonts && iframeDoc.fonts.ready) {
          try {
            await iframeDoc.fonts.ready;
          } catch {
            // Segue normalmente caso o navegador não suporte fonts.ready
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 80));

        const frenteEl = iframeDoc.querySelector('.card.frente') as HTMLElement | null;
        const versoEl = iframeDoc.querySelector('.card.verso') as HTMLElement | null;

        let imgFrente: string | null = null;
        let imgVerso: string | null = null;

        if (face === 'ambos' || face === 'frente') {
          if (!frenteEl) throw new Error('Elemento da frente da carteirinha não encontrado');
          imgFrente = await captureElementToPng(frenteEl);
        }

        if (face === 'ambos' || face === 'verso') {
          if (!versoEl) throw new Error('Elemento do verso da carteirinha não encontrado');
          imgVerso = await captureElementToPng(versoEl);
        }

        renderedCards.push({
          user,
          student,
          credential,
          imgFrente,
          imgVerso,
        });
      } catch (err: any) {
        console.error(`Erro ao renderizar carteirinha de ${user.nome}:`, err);
        failedUsers.push({
          user,
          error: err?.message || 'Falha na renderização visual do cartão',
        });
      }
    }
  } finally {
    cleanupIframe(iframe);
  }

  const totalExported = renderedCards.length;
  if (totalExported === 0) {
    return {
      success: false,
      totalRequested,
      totalExported: 0,
      failedUsers,
      filename: '',
    };
  }

  const dateStamp = getFormattedDateStamp();
  const sanitizedScope = sanitizeFilename(scopeName);

  // FASE 3: MONTAGEM DOS PDFs E DOWNLOAD
  if (format === 'separated') {
    // MODO SEPARADO: Arquivos individuais em um arquivo ZIP
    onProgress?.({
      current: totalExported,
      total: totalRequested,
      currentUserName: 'Empacotando arquivos em ZIP...',
      phase: 'empacotando',
      percent: 85,
    });

    const zip = new JSZip();

    for (let i = 0; i < renderedCards.length; i++) {
      const { user, credential, imgFrente, imgVerso } = renderedCards[i];

      // Formato oficial ID-1 em paisagem
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: [CARTEIRINHA_LARGURA_MM, CARTEIRINHA_ALTURA_MM],
      });

      if (face === 'frente' && imgFrente) {
        pdf.addImage(imgFrente, 'PNG', 0, 0, CARTEIRINHA_LARGURA_MM, CARTEIRINHA_ALTURA_MM);
      } else if (face === 'verso' && imgVerso) {
        pdf.addImage(imgVerso, 'PNG', 0, 0, CARTEIRINHA_LARGURA_MM, CARTEIRINHA_ALTURA_MM);
      } else if (face === 'ambos' && imgFrente && imgVerso) {
        // Página 1: Frente
        pdf.addImage(imgFrente, 'PNG', 0, 0, CARTEIRINHA_LARGURA_MM, CARTEIRINHA_ALTURA_MM);
        // Página 2: Verso
        pdf.addPage([CARTEIRINHA_LARGURA_MM, CARTEIRINHA_ALTURA_MM], 'landscape');
        pdf.addImage(imgVerso, 'PNG', 0, 0, CARTEIRINHA_LARGURA_MM, CARTEIRINHA_ALTURA_MM);
      }

      const reg = sanitizeFilename(String(credential.registro || user.id));
      const safeUserName = sanitizeFilename(user.nome);
      const pdfFileName = `Carteirinha_${safeUserName}_${reg}.pdf`;

      const pdfArrayBuffer = pdf.output('arraybuffer');
      zip.file(pdfFileName, pdfArrayBuffer);
    }

    onProgress?.({
      current: totalExported,
      total: totalRequested,
      currentUserName: 'Finalizando download do arquivo compactado...',
      phase: 'empacotando',
      percent: 95,
    });

    const zipBlob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const zipFileName = `Carteirinhas_ACBJJ_${sanitizedScope}_${dateStamp}.zip`;
    triggerBlobDownload(zipBlob, zipFileName);

    onProgress?.({
      current: totalExported,
      total: totalRequested,
      currentUserName: 'Download concluído!',
      phase: 'concluido',
      percent: 100,
    });

    return {
      success: true,
      totalRequested,
      totalExported,
      failedUsers,
      filename: zipFileName,
    };
  } else {
    // MODO AGRUPADO: Único PDF em folha A4 com marcas de corte profissionais
    onProgress?.({
      current: totalExported,
      total: totalRequested,
      currentUserName: 'Montando folha de impressão em PDF...',
      phase: 'gerando_pdf',
      percent: 85,
    });

    const layout = calculateSheetLayout(210, 297, CARTEIRINHA_LARGURA_MM, CARTEIRINHA_ALTURA_MM, 10, 5);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const { cols, rows, cardsPerPage, cardWidth, cardHeight, gap, marginX, marginY, pageWidth, pageHeight } = layout;

    // Se a opção for 'ambos', agrupamos FRENTE e VERSO LADO A LADO na mesma folha:
    // Cada competidor ocupa 2 colunas adjacentes (coluna da frente e coluna do verso) na mesma linha.
    if (face === 'ambos') {
      const pairsPerRow = Math.max(1, Math.floor(cols / 2));
      const usersPerPage = pairsPerRow * rows;
      const totalPages = Math.ceil(renderedCards.length / usersPerPage);

      for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
        const pageCards = renderedCards.slice(pageIdx * usersPerPage, (pageIdx + 1) * usersPerPage);

        if (pageIdx > 0) {
          pdf.addPage('a4', 'portrait');
        }

        // Cabeçalho da folha
        pdf.setFontSize(7.5);
        pdf.setTextColor(130, 130, 130);
        pdf.text(
          `ARENA DO COMPETIDOR (ACBJJ) • FOLHA FRENTE E VERSO LADO A LADO • PÁGINA ${pageIdx + 1}/${totalPages} • PADRÃO ID-1 (85,60 × 53,98 mm)`,
          marginX,
          marginY - 4
        );

        pageCards.forEach((card, uIdx) => {
          const pairCol = uIdx % pairsPerRow;
          const row = Math.floor(uIdx / pairsPerRow);
          const colFrente = pairCol * 2;
          const colVerso = pairCol * 2 + 1;

          const xFrente = marginX + colFrente * (cardWidth + gap);
          const yFrente = marginY + row * (cardHeight + gap);
          const xVerso = marginX + colVerso * (cardWidth + gap);
          const yVerso = marginY + row * (cardHeight + gap);

          if (card.imgFrente) {
            pdf.addImage(card.imgFrente, 'PNG', xFrente, yFrente, cardWidth, cardHeight);
            drawCropMarks(pdf, xFrente, yFrente, cardWidth, cardHeight);
          }

          if (card.imgVerso) {
            pdf.addImage(card.imgVerso, 'PNG', xVerso, yVerso, cardWidth, cardHeight);
            drawCropMarks(pdf, xVerso, yVerso, cardWidth, cardHeight);
          }
        });

        // Rodapé da folha
        pdf.text(
          `Frente e verso dispostos lado a lado para cada competidor com marcas de corte oficiais. Gerado em ${dateStamp}.`,
          pageWidth / 2,
          pageHeight - 6,
          { align: 'center' }
        );
      }
    } else {
      // Se 'frente' ou 'verso':
      const totalPages = Math.ceil(renderedCards.length / cardsPerPage);

      for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
        const pageCards = renderedCards.slice(pageIdx * cardsPerPage, (pageIdx + 1) * cardsPerPage);

        if (pageIdx > 0) {
          pdf.addPage('a4', 'portrait');
        }

        const faceLabel = face === 'frente' ? 'FRENTES' : 'VERSOS';
        pdf.setFontSize(7.5);
        pdf.setTextColor(130, 130, 130);
        pdf.text(
          `ARENA DO COMPETIDOR (ACBJJ) • FOLHA DE ${faceLabel} • PÁGINA ${pageIdx + 1}/${totalPages} • PADRÃO ID-1 (85,60 × 53,98 mm)`,
          marginX,
          marginY - 4
        );

        pageCards.forEach((card, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = marginX + col * (cardWidth + gap);
          const y = marginY + row * (cardHeight + gap);

          const img = face === 'frente' ? card.imgFrente : card.imgVerso;
          if (img) {
            pdf.addImage(img, 'PNG', x, y, cardWidth, cardHeight);
            drawCropMarks(pdf, x, y, cardWidth, cardHeight);
          }
        });

        pdf.text(
          `Marcas nos cantos indicam as linhas de corte oficial. Gerado em ${dateStamp}.`,
          pageWidth / 2,
          pageHeight - 6,
          { align: 'center' }
        );
      }
    }

    onProgress?.({
      current: totalExported,
      total: totalRequested,
      currentUserName: 'Finalizando geração do PDF...',
      phase: 'gerando_pdf',
      percent: 95,
    });

    const pdfBlob = pdf.output('blob');
    const pdfFileName = `Carteirinhas_ACBJJ_Agrupadas_${sanitizedScope}_${dateStamp}.pdf`;
    triggerBlobDownload(pdfBlob, pdfFileName);

    onProgress?.({
      current: totalExported,
      total: totalRequested,
      currentUserName: 'Download concluído!',
      phase: 'concluido',
      percent: 100,
    });

    return {
      success: true,
      totalRequested,
      totalExported,
      failedUsers,
      filename: pdfFileName,
    };
  }
}
