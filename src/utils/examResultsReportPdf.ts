import { jsPDF } from 'jspdf';
import {
  ConsolidatedExamReport,
  ConsolidatedQuestionResult,
  ConsolidatedStudentExamResult,
  computeExamSummaryStats,
  describeActiveResultsFilters,
  ExamResultsFilterState,
  formatIsoToPtBrDateTime,
} from './examResultsConsolidation';
import {
  ContractLogoConfig,
  DEFAULT_CONTRACT_LOGO_CONFIG,
  fetchRemoteContractLogoConfig,
} from './contractLogoUtils';

export interface LoadedLogoImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

export function sanitizeExamFilenameSlug(title: string): string {
  const cleaned = String(title || 'Prova_Teorica')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'Prova_Teorica';
}

export function formatCurrentBrDateForFilename(dateMs: number = Date.now()): string {
  const d = new Date(dateMs);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

export function buildExamResultsPdfFilename(tituloProva: string, nowMs: number = Date.now()): string {
  return `Relatorio_Resultados_${sanitizeExamFilenameSlug(tituloProva)}_${formatCurrentBrDateForFilename(nowMs)}.pdf`;
}

export function formatSecondsShort(sec?: number | null): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—';
  const rounded = Math.max(0, Math.round(sec));
  if (rounded < 60) return `${rounded}s`;
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function formatNotaDisplay(row: ConsolidatedStudentExamResult): string {
  if (row.situacao === 'nao_realizou') return 'Não atribuída';
  if (row.situacao === 'em_andamento') return 'Em andamento';
  if (row.situacao === 'aguardando_correcao' || row.notaObtida === null) return 'Aguardando correção';
  return `${row.notaObtida.toFixed(1)} / ${row.pontuacaoMaxima.toFixed(1)}`;
}

export function escapeHtmlForPrint(raw?: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hexToRgbTuple(hex?: string): [number, number, number] {
  const clean = String(hex || '').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [234, 88, 12];
}

async function resolveBrowserLogoImage(imageUrl?: string): Promise<LoadedLogoImage | null> {
  if (!imageUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  const src = String(imageUrl).trim();
  if (!src) return null;

  try {
    let workingUrl = src;
    let shouldRevoke = false;
    if (!src.startsWith('data:')) {
      const resp = await fetch(src, { credentials: 'same-origin' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      workingUrl = URL.createObjectURL(blob);
      shouldRevoke = true;
    }

    const loaded = await new Promise<LoadedLogoImage | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth || 240;
          const h = img.naturalHeight || 240;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const pngDataUrl = canvas.toDataURL('image/png');
          resolve({
            dataUrl: pngDataUrl,
            format: 'PNG',
            width: w,
            height: h,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = workingUrl;
    });

    if (shouldRevoke) {
      URL.revokeObjectURL(workingUrl);
    }
    return loaded;
  } catch {
    return null;
  }
}

function getSituationPdfBadgeStyle(situacao: ConsolidatedStudentExamResult['situacao']): {
  bg: [number, number, number];
  fg: [number, number, number];
  border: [number, number, number];
} {
  switch (situacao) {
    case 'concluida':
      return { bg: [220, 252, 231], fg: [21, 128, 61], border: [134, 239, 172] };
    case 'em_andamento':
      return { bg: [219, 234, 254], fg: [29, 78, 216], border: [147, 197, 253] };
    case 'expirada':
      return { bg: [255, 237, 213], fg: [194, 65, 12], border: [253, 186, 116] };
    case 'antifraude':
      return { bg: [254, 226, 226], fg: [153, 27, 27], border: [252, 165, 165] };
    case 'aguardando_correcao':
      return { bg: [224, 231, 255], fg: [67, 56, 202], border: [165, 180, 252] };
    case 'nao_realizou':
    default:
      return { bg: [241, 245, 249], fg: [71, 85, 105], border: [203, 213, 225] };
  }
}

function getQuestionPdfColor(status: ConsolidatedQuestionResult['status']): [number, number, number] {
  switch (status) {
    case 'correta':
      return [21, 128, 61];
    case 'incorreta':
      return [185, 28, 28];
    case 'tempo_esgotado':
      return [194, 65, 12];
    case 'antifraude':
      return [127, 29, 29];
    case 'aguardando_correcao':
      return [29, 78, 216];
    case 'nao_respondida':
    default:
      return [100, 116, 139];
  }
}

export function createExamResultsPdfDocument(params: {
  report: ConsolidatedExamReport;
  filteredResults: ConsolidatedStudentExamResult[];
  filters: ExamResultsFilterState;
  logoConfig?: ContractLogoConfig;
  loadedLogo?: LoadedLogoImage | null;
  nowMs?: number;
}): {
  doc: jsPDF;
  filename: string;
  pageCount: number;
  arrayBuffer: ArrayBuffer;
} {
  const {
    report,
    filteredResults,
    filters,
    logoConfig = DEFAULT_CONTRACT_LOGO_CONFIG,
    loadedLogo = null,
    nowMs = Date.now(),
  } = params;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 12;
  const contentWidth = pageWidth - margin * 2; // 273mm
  const footerReserve = 12;
  const maxY = pageHeight - footerReserve;

  const summary = computeExamSummaryStats(filteredResults);
  const activeFilters = describeActiveResultsFilters(filters, report.availableTurmas);
  const generatedLabel = formatIsoToPtBrDateTime(new Date(nowMs).toISOString());

  let y = margin;

  const drawRunningHeader = (isFirstPage: boolean) => {
    if (!isFirstPage) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, 8, contentWidth, 9, 'F');
      doc.setFillColor(234, 88, 12);
      doc.rect(margin, 8, 2.5, 9, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(17, 24, 39);
      doc.text(
        `ARENA DO COMPETIDOR · ACBJJ — ${report.exam.tituloProva}`,
        margin + 5,
        13.8,
        { maxWidth: contentWidth - 70 }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Gerado em ${generatedLabel}`, pageWidth - margin - 2, 13.8, { align: 'right' });
      y = 21;
      return;
    }

    // First page institutional header
    const headerHeight = 25;
    doc.setFillColor(255, 255, 255);
    doc.rect(margin, margin, contentWidth, headerHeight, 'F');

    // Top orange accent rule
    doc.setFillColor(234, 88, 12);
    doc.rect(margin, margin, contentWidth, 1.4, 'F');

    // Left Logo or Institutional Emblem
    const logoBoxW = 36;
    const logoBoxH = 19;
    const logoX = margin;
    const logoY = margin + 3.2;

    if (loadedLogo?.dataUrl) {
      if (logoConfig.showBox) {
        const [r, g, b] = hexToRgbTuple(logoConfig.boxColor);
        doc.setFillColor(r, g, b);
        doc.roundedRect(logoX, logoY, logoBoxW, logoBoxH, 2, 2, 'F');
      }
      const ratio = Math.min(
        (logoBoxW - 2) / Math.max(1, loadedLogo.width),
        (logoBoxH - 2) / Math.max(1, loadedLogo.height)
      );
      const drawW = loadedLogo.width * ratio;
      const drawH = loadedLogo.height * ratio;
      const offsetX = logoX + (logoBoxW - drawW) / 2;
      const offsetY = logoY + (logoBoxH - drawH) / 2;
      try {
        doc.addImage(loadedLogo.dataUrl, loadedLogo.format, offsetX, offsetY, drawW, drawH);
      } catch {
        doc.setFillColor(234, 88, 12);
        doc.roundedRect(logoX, logoY, 18, 18, 2, 2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(255, 255, 255);
        doc.text('AC', logoX + 9, logoY + 11, { align: 'center' });
      }
    } else {
      doc.setFillColor(234, 88, 12);
      doc.roundedRect(logoX, logoY + 1, 17, 17, 2.5, 2.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(255, 255, 255);
      doc.text('AC', logoX + 8.5, logoY + 11.5, { align: 'center' });
    }

    // Right Header Block
    const rightX = pageWidth - margin;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(234, 88, 12);
    doc.text('ARENA DO COMPETIDOR · ACBJJ', rightX, margin + 6.5, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(17, 24, 39);
    doc.text('RELATÓRIO OFICIAL DE RESULTADOS DE PROVA TEÓRICA', rightX, margin + 12.2, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text(report.exam.tituloProva, rightX, margin + 17.5, { align: 'right', maxWidth: contentWidth - 46 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Publicação: ${report.exam.dataPublicacaoLabel}   |   Emissão do relatório: ${generatedLabel}`,
      rightX,
      margin + 22.3,
      { align: 'right' }
    );

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.line(margin, margin + headerHeight, pageWidth - margin, margin + headerHeight);

    y = margin + headerHeight + 3.5;
  };

  const ensureSpace = (neededMm: number): void => {
    if (y + neededMm > maxY) {
      doc.addPage();
      drawRunningHeader(false);
    }
  };

  drawRunningHeader(true);

  // Active Filter Notice (when filters are applied)
  if (activeFilters.length > 0) {
    const filterText = `Filtros aplicados na exibição e exportação: ${activeFilters.join(' · ')} (${filteredResults.length} de ${report.results.length} alunos elegíveis exibidos)`;
    const wrappedFilter = doc.splitTextToSize(filterText, contentWidth - 8);
    const boxH = wrappedFilter.length * 4 + 4;
    ensureSpace(boxH + 2);
    doc.setFillColor(255, 247, 237);
    doc.setDrawColor(253, 186, 116);
    doc.roundedRect(margin, y, contentWidth, boxH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(154, 52, 18);
    doc.text(wrappedFilter, margin + 4, y + 4.8);
    y += boxH + 3;
  }

  // Exam Metadata Box
  const metaRows = [
    [
      `Professor Responsável: ${report.exam.professorResponsavel}`,
      `Público-Alvo: ${report.exam.publicoAlvoLabel}`,
      `Formato: ${report.exam.formatoApresentacao === 'sequencial' ? 'Sequencial (1 questão por tela)' : 'Tradicional (Lista)'}`,
    ],
    [
      `Questões: ${report.exam.totalQuestoes}`,
      `Pontuação Máxima: ${report.exam.pontuacaoTotal.toFixed(1)} pts`,
      `Prazo / Limite: ${report.exam.dataLimiteLabel} (${report.exam.statusLiberacao})`,
    ],
  ];
  ensureSpace(17);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 14.5, 1.5, 1.5, 'FD');
  const colW = (contentWidth - 8) / 3;
  metaRows.forEach((rowItems, rIdx) => {
    rowItems.forEach((txt, cIdx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(51, 65, 85);
      doc.text(txt, margin + 4 + cIdx * colW, y + 5.2 + rIdx * 5.6, { maxWidth: colW - 3 });
    });
  });
  y += 18;

  // KPI Summary Strip (6 cards)
  ensureSpace(20);
  const kpis = [
    { label: 'VINCULADOS', value: String(summary.totalVinculados) },
    { label: 'INICIADAS', value: String(summary.iniciadas) },
    { label: 'CONCLUÍDAS', value: String(summary.concluidas) },
    { label: 'NÃO REALIZARAM', value: String(summary.naoRealizadas) },
    { label: 'EM ANDAMENTO', value: String(summary.emAndamento) },
    {
      label: 'MÉDIA GERAL (CORRIGIDAS)',
      value:
        summary.mediaGeral !== null
          ? `${summary.mediaGeral.toFixed(1)} / ${report.exam.pontuacaoTotal.toFixed(1)}`
          : 'Aguardando',
    },
  ];
  const cardGap = 2.5;
  const cardW = (contentWidth - cardGap * (kpis.length - 1)) / kpis.length;
  kpis.forEach((kpi, idx) => {
    const cx = margin + idx * (cardW + cardGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(cx, y, cardW, 15, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, cx + 3, y + 5, { maxWidth: cardW - 6 });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(17, 24, 39);
    doc.text(kpi.value, cx + 3, y + 11.8, { maxWidth: cardW - 6 });
  });
  y += 19;

  // Consolidated Student Results Table
  ensureSpace(16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(17, 24, 39);
  doc.text('LISTAGEM CONSOLIDADA DE DESEMPENHO', margin, y);
  y += 3.5;

  const columns = [
    { header: 'ALUNO', width: 58, align: 'left' as const },
    { header: 'TURMA', width: 42, align: 'left' as const },
    { header: 'FAIXA', width: 24, align: 'left' as const },
    { header: 'SITUAÇÃO', width: 42, align: 'left' as const },
    { header: 'ACERTOS', width: 17, align: 'center' as const },
    { header: 'ERROS', width: 15, align: 'center' as const },
    { header: 'NÃO RESP./EXP.', width: 23, align: 'center' as const },
    { header: 'NOTA DA PROVA', width: 28, align: 'right' as const },
    { header: 'DATA', width: 24, align: 'right' as const },
  ];

  const drawSummaryTableHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, contentWidth, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(255, 255, 255);
    let colX = margin;
    columns.forEach((col) => {
      const tx =
        col.align === 'center'
          ? colX + col.width / 2
          : col.align === 'right'
          ? colX + col.width - 2
          : colX + 2;
      doc.text(col.header, tx, y + 5, { align: col.align, maxWidth: col.width - 3 });
      colX += col.width;
    });
    y += 7.5;
  };

  drawSummaryTableHeader();

  if (filteredResults.length === 0) {
    ensureSpace(12);
    doc.setFillColor(248, 250, 252);
    doc.rect(margin, y, contentWidth, 10, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Nenhum aluno encontrado para os filtros aplicados.', margin + contentWidth / 2, y + 6.5, {
      align: 'center',
    });
    y += 14;
  } else {
    filteredResults.forEach((row, idx) => {
      const nomeLines = doc.splitTextToSize(row.nome, columns[0].width - 4);
      const turmaLines = doc.splitTextToSize(row.turmaDisplay, columns[1].width - 4);
      const lineCount = Math.max(nomeLines.length, turmaLines.length, 1);
      const rowHeight = Math.max(7.5, lineCount * 3.8 + 3.2);

      if (y + rowHeight > maxY) {
        doc.addPage();
        drawRunningHeader(false);
        drawSummaryTableHeader();
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

      let colX = margin;
      // Nome
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(17, 24, 39);
      doc.text(nomeLines, colX + 2, y + 4.5);
      colX += columns[0].width;

      // Turma
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(51, 65, 85);
      doc.text(turmaLines, colX + 2, y + 4.5);
      colX += columns[1].width;

      // Faixa
      doc.text(row.faixa, colX + 2, y + 4.5, { maxWidth: columns[2].width - 3 });
      colX += columns[2].width;

      // Situação pill
      const badge = getSituationPdfBadgeStyle(row.situacao);
      doc.setFillColor(...badge.bg);
      doc.setDrawColor(...badge.border);
      doc.roundedRect(colX + 1.5, y + 1.5, columns[3].width - 3, 4.6, 1, 1, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.4);
      doc.setTextColor(...badge.fg);
      doc.text(row.situacaoLabel, colX + 3, y + 4.6, { maxWidth: columns[3].width - 6 });
      colX += columns[3].width;

      // Acertos / Erros / Não Resp./Exp.
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(21, 128, 61);
      doc.text(
        row.situacao === 'nao_realizou' ? '—' : String(row.acertos),
        colX + columns[4].width / 2,
        y + 4.6,
        { align: 'center' }
      );
      colX += columns[4].width;

      doc.setTextColor(185, 28, 28);
      doc.text(
        row.situacao === 'nao_realizou' ? '—' : String(row.erros),
        colX + columns[5].width / 2,
        y + 4.6,
        { align: 'center' }
      );
      colX += columns[5].width;

      const missingCount = row.tempoEsgotadoCount + row.naoRespondidasCount + row.antifraudeCount;
      doc.setTextColor(100, 116, 139);
      doc.text(
        row.situacao === 'nao_realizou' ? String(row.totalQuestoes) : String(missingCount),
        colX + columns[6].width / 2,
        y + 4.6,
        { align: 'center' }
      );
      colX += columns[6].width;

      // Nota da Prova
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(row.notaObtida !== null ? 17 : 100, row.notaObtida !== null ? 24 : 116, row.notaObtida !== null ? 39 : 139);
      doc.text(formatNotaDisplay(row), colX + columns[7].width - 2, y + 4.6, {
        align: 'right',
        maxWidth: columns[7].width - 3,
      });
      colX += columns[7].width;

      // Data
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(71, 85, 105);
      doc.text(row.dataRealizacaoFormatada, colX + columns[8].width - 2, y + 4.6, {
        align: 'right',
        maxWidth: columns[8].width - 3,
      });

      y += rowHeight;
    });
    y += 7;
  }

  // Detailed Per-Student Per-Question Section
  if (filteredResults.length > 0 && report.exam.questoes.length > 0) {
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(17, 24, 39);
    doc.text('DETALHAMENTO INDIVIDUAL POR QUESTÃO', margin, y);
    y += 4;

    const qCols = {
      num: 12,
      prompt: 105,
      ans: 42,
      key: 42,
      status: 36,
      time: 18,
      pts: 18,
    };

    const drawStudentDetailHeader = (student: ConsolidatedStudentExamResult) => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(margin, y, contentWidth, 9.5, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(17, 24, 39);
      doc.text(`${student.nome} · ${student.turmaDisplay} · Faixa ${student.faixa}`, margin + 3, y + 4.4, {
        maxWidth: contentWidth - 90,
      });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(234, 88, 12);
      const timeSummary = student.hasTimingData && student.totalTimeSpentSec !== null
        ? ` | Tempo total: ${formatSecondsShort(student.totalTimeSpentSec)}`
        : '';
      doc.text(
        `${student.situacaoLabel} | Nota: ${formatNotaDisplay(student)}${timeSummary}`,
        pageWidth - margin - 3,
        y + 4.4,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Acertos: ${student.acertos} | Erros: ${student.erros} | Tempo esgotado: ${student.tempoEsgotadoCount} | Não respondidas: ${student.naoRespondidasCount} | Realização: ${student.dataRealizacaoFormatada}`,
        margin + 3,
        y + 8
      );
      y += 10.5;

      // Subtable header
      doc.setFillColor(30, 41, 59);
      doc.rect(margin, y, contentWidth, 5.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(255, 255, 255);
      let sx = margin;
      doc.text('Q#', sx + 2, y + 4);
      sx += qCols.num;
      doc.text('ENUNCIADO', sx + 2, y + 4);
      sx += qCols.prompt;
      doc.text('RESPOSTA DO ALUNO', sx + 2, y + 4);
      sx += qCols.ans;
      doc.text('GABARITO', sx + 2, y + 4);
      sx += qCols.key;
      doc.text('RESULTADO', sx + 2, y + 4);
      sx += qCols.status;
      doc.text('TEMPO', sx + qCols.time / 2, y + 4, { align: 'center' });
      sx += qCols.time;
      doc.text('PONTOS', sx + qCols.pts - 2, y + 4, { align: 'right' });
      y += 5.8;
    };

    filteredResults.forEach((student) => {
      ensureSpace(24);
      drawStudentDetailHeader(student);

      student.questoes.forEach((q, qIdx) => {
        const promptLines = doc.splitTextToSize(q.pergunta, qCols.prompt - 4);
        const ansText = q.chosenAnswer || '—';
        const keyText = q.correctAnswer || '—';
        const ansLines = doc.splitTextToSize(ansText, qCols.ans - 4);
        const keyLines = doc.splitTextToSize(keyText, qCols.key - 4);
        const maxLines = Math.max(promptLines.length, ansLines.length, keyLines.length, 1);
        const rowH = Math.max(6.4, maxLines * 3.5 + 2.8);

        if (y + rowH > maxY) {
          doc.addPage();
          drawRunningHeader(false);
          drawStudentDetailHeader(student);
        }

        if (qIdx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, contentWidth, rowH, 'F');
        }
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y + rowH, margin + contentWidth, y + rowH);

        let sx = margin;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(30, 41, 59);
        doc.text(`Q${q.questionNumber}`, sx + 2, y + 4.1);
        sx += qCols.num;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(51, 65, 85);
        doc.text(promptLines, sx + 2, y + 4.1);
        sx += qCols.prompt;

        doc.text(ansLines, sx + 2, y + 4.1);
        sx += qCols.ans;

        doc.text(keyLines, sx + 2, y + 4.1);
        sx += qCols.key;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(...getQuestionPdfColor(q.status));
        doc.text(q.statusLabel, sx + 2, y + 4.1, { maxWidth: qCols.status - 3 });
        sx += qCols.status;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);
        const timeText = q.hasTimingData
          ? q.timeLimitSeconds
            ? `${formatSecondsShort(q.timeSpentSec)}/${formatSecondsShort(q.timeLimitSeconds)}`
            : formatSecondsShort(q.timeSpentSec)
          : '—';
        doc.text(timeText, sx + qCols.time / 2, y + 4.1, { align: 'center' });
        sx += qCols.time;

        const ptsText =
          q.pointsAwarded !== null
            ? `${q.pointsAwarded.toFixed(1)}/${q.pontuacaoMax.toFixed(1)}`
            : `—/${q.pontuacaoMax.toFixed(1)}`;
        doc.text(ptsText, sx + qCols.pts - 2, y + 4.1, { align: 'right' });

        y += rowH;
      });

      y += 5;
    });
  }

  // Stamp page footers across all pages
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 9.5, pageWidth - margin, pageHeight - 9.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Arena do Competidor · ACBJJ · Relatório Oficial de Resultados de Prova Teórica`,
      margin,
      pageHeight - 5.2
    );
    doc.setFont('helvetica', 'bold');
    doc.text(`Página ${p} de ${pageCount}`, pageWidth - margin, pageHeight - 5.2, { align: 'right' });
  }

  const filename = buildExamResultsPdfFilename(report.exam.tituloProva, nowMs);
  const arrayBuffer = doc.output('arraybuffer');

  return {
    doc,
    filename,
    pageCount,
    arrayBuffer,
  };
}

export async function downloadExamResultsPdf(params: {
  report: ConsolidatedExamReport;
  filteredResults: ConsolidatedStudentExamResult[];
  filters: ExamResultsFilterState;
}): Promise<{ filename: string; pageCount: number }> {
  const logoConfig = await fetchRemoteContractLogoConfig().catch(() => DEFAULT_CONTRACT_LOGO_CONFIG);
  const loadedLogo = await resolveBrowserLogoImage(logoConfig?.imageUrl);
  const { doc, filename, pageCount } = createExamResultsPdfDocument({
    report: params.report,
    filteredResults: params.filteredResults,
    filters: params.filters,
    logoConfig,
    loadedLogo,
  });
  doc.save(filename);
  return { filename, pageCount };
}

function getSituationHtmlClass(situacao: ConsolidatedStudentExamResult['situacao']): string {
  switch (situacao) {
    case 'concluida':
      return 'badge-green';
    case 'em_andamento':
      return 'badge-blue';
    case 'expirada':
      return 'badge-orange';
    case 'antifraude':
      return 'badge-red';
    case 'aguardando_correcao':
      return 'badge-indigo';
    case 'nao_realizou':
    default:
      return 'badge-slate';
  }
}

export function buildExamResultsPrintHtml(params: {
  report: ConsolidatedExamReport;
  filteredResults: ConsolidatedStudentExamResult[];
  filters: ExamResultsFilterState;
  logoConfig?: ContractLogoConfig;
  nowMs?: number;
}): string {
  const {
    report,
    filteredResults,
    filters,
    logoConfig = DEFAULT_CONTRACT_LOGO_CONFIG,
    nowMs = Date.now(),
  } = params;

  const summary = computeExamSummaryStats(filteredResults);
  const activeFilters = describeActiveResultsFilters(filters, report.availableTurmas);
  const generatedLabel = formatIsoToPtBrDateTime(new Date(nowMs).toISOString());
  const titleSafe = escapeHtmlForPrint(report.exam.tituloProva);

  const logoHtml = logoConfig?.imageUrl
    ? `<div class="logo-wrap" style="${
        logoConfig.showBox ? `background:${escapeHtmlForPrint(logoConfig.boxColor || '#ea580c')};padding:6px 10px;border-radius:8px;` : ''
      }"><img src="${escapeHtmlForPrint(logoConfig.imageUrl)}" alt="Arena do Competidor ACBJJ" class="logo-img" /></div>`
    : `<div class="emblem">AC</div>`;

  const filterBannerHtml =
    activeFilters.length > 0
      ? `<div class="filter-banner"><strong>Filtros aplicados na exibição e impressão:</strong> ${escapeHtmlForPrint(
          activeFilters.join(' · ')
        )} (${filteredResults.length} de ${report.results.length} alunos elegíveis)</div>`
      : '';

  const summaryRowsHtml =
    filteredResults.length === 0
      ? `<tr><td colspan="9" class="empty-cell">Nenhum aluno encontrado para os filtros aplicados.</td></tr>`
      : filteredResults
          .map((row) => {
            const missingCount = row.tempoEsgotadoCount + row.naoRespondidasCount + row.antifraudeCount;
            return `<tr>
              <td><strong>${escapeHtmlForPrint(row.nome)}</strong></td>
              <td>${escapeHtmlForPrint(row.turmaDisplay)}</td>
              <td>${escapeHtmlForPrint(row.faixa)}</td>
              <td><span class="badge ${getSituationHtmlClass(row.situacao)}">${escapeHtmlForPrint(row.situacaoLabel)}</span></td>
              <td class="center ok">${row.situacao === 'nao_realizou' ? '—' : row.acertos}</td>
              <td class="center err">${row.situacao === 'nao_realizou' ? '—' : row.erros}</td>
              <td class="center muted">${row.situacao === 'nao_realizou' ? row.totalQuestoes : missingCount}</td>
              <td class="right bold">${escapeHtmlForPrint(formatNotaDisplay(row))}</td>
              <td class="right muted">${escapeHtmlForPrint(row.dataRealizacaoFormatada)}</td>
            </tr>`;
          })
          .join('');

  const detailBlocksHtml = filteredResults
    .map((student) => {
      const timeSummary =
        student.hasTimingData && student.totalTimeSpentSec !== null
          ? ` · Tempo total: ${formatSecondsShort(student.totalTimeSpentSec)}`
          : '';
      const qRows = student.questoes
        .map((q) => {
          const timeText = q.hasTimingData
            ? q.timeLimitSeconds
              ? `${formatSecondsShort(q.timeSpentSec)} / ${formatSecondsShort(q.timeLimitSeconds)}`
              : formatSecondsShort(q.timeSpentSec)
            : '—';
          const ptsText =
            q.pointsAwarded !== null
              ? `${q.pointsAwarded.toFixed(1)} / ${q.pontuacaoMax.toFixed(1)}`
              : `— / ${q.pontuacaoMax.toFixed(1)}`;
          return `<tr>
            <td><strong>Q${q.questionNumber}</strong></td>
            <td>${escapeHtmlForPrint(q.pergunta)}</td>
            <td>${escapeHtmlForPrint(q.chosenAnswer || '—')}</td>
            <td>${escapeHtmlForPrint(q.correctAnswer || '—')}</td>
            <td><strong>${escapeHtmlForPrint(q.statusLabel)}</strong></td>
            <td class="center">${escapeHtmlForPrint(timeText)}</td>
            <td class="right">${escapeHtmlForPrint(ptsText)}</td>
          </tr>`;
        })
        .join('');

      return `<section class="student-block">
        <div class="student-head">
          <div>
            <strong>${escapeHtmlForPrint(student.nome)}</strong>
            <span class="muted"> · ${escapeHtmlForPrint(student.turmaDisplay)} · Faixa ${escapeHtmlForPrint(student.faixa)}</span>
            <div class="subline">Acertos: ${student.acertos} · Erros: ${student.erros} · Tempo esgotado: ${student.tempoEsgotadoCount} · Não respondidas: ${student.naoRespondidasCount} · Realização: ${escapeHtmlForPrint(student.dataRealizacaoFormatada)}</div>
          </div>
          <div class="student-score">
            <span class="badge ${getSituationHtmlClass(student.situacao)}">${escapeHtmlForPrint(student.situacaoLabel)}</span>
            <div class="score-line">Nota: ${escapeHtmlForPrint(formatNotaDisplay(student))}${escapeHtmlForPrint(timeSummary)}</div>
          </div>
        </div>
        <table class="detail-table">
          <thead>
            <tr>
              <th style="width:42px;">Q#</th>
              <th>Enunciado</th>
              <th style="width:16%;">Resposta do Aluno</th>
              <th style="width:16%;">Gabarito</th>
              <th style="width:15%;">Resultado</th>
              <th style="width:76px;text-align:center;">Tempo</th>
              <th style="width:70px;text-align:right;">Pontos</th>
            </tr>
          </thead>
          <tbody>${qRows}</tbody>
        </table>
      </section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório Oficial de Resultados — ${titleSafe}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      font-size: 11px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .doc { width: 100%; max-width: 1080px; margin: 0 auto; padding: 8px; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 4px solid #ea580c;
      border-bottom: 1px solid #cbd5e1;
      padding: 12px 0;
      margin-bottom: 12px;
      gap: 16px;
    }
    .logo-wrap { display: inline-flex; align-items: center; justify-content: center; }
    .logo-img { max-height: 54px; max-width: 150px; object-fit: contain; display: block; }
    .emblem {
      width: 48px; height: 48px; border-radius: 10px;
      background: #ea580c; color: #fff; font-weight: 900; font-size: 18px;
      display: flex; align-items: center; justify-content: center;
    }
    .header-right { text-align: right; }
    .org { font-size: 10px; font-weight: 800; color: #ea580c; letter-spacing: 0.08em; text-transform: uppercase; }
    .title { font-size: 16px; font-weight: 900; color: #0f172a; margin: 2px 0; }
    .exam-name { font-size: 13px; font-weight: 700; color: #1e293b; }
    .dates { font-size: 10px; color: #64748b; margin-top: 3px; }
    .filter-banner {
      background: #fff7ed; border: 1px solid #fdba74; color: #9a3412;
      padding: 7px 10px; border-radius: 6px; margin-bottom: 10px; font-size: 10.5px;
    }
    .meta-box {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px 14px;
      background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px;
      padding: 8px 12px; margin-bottom: 12px; font-size: 10.5px; color: #334155;
    }
    .kpis {
      display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-bottom: 14px;
    }
    .kpi {
      border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #fff;
    }
    .kpi-label { font-size: 8.5px; font-weight: 800; color: #64748b; text-transform: uppercase; }
    .kpi-val { font-size: 15px; font-weight: 900; color: #0f172a; margin-top: 2px; }
    h2 { font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.04em; margin: 14px 0 6px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th {
      background: #0f172a; color: #fff; text-align: left; font-size: 9.5px;
      font-weight: 800; text-transform: uppercase; padding: 6px 7px;
    }
    td { padding: 6px 7px; border-bottom: 1px solid #e2e8f0; font-size: 10.2px; vertical-align: top; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: 800; }
    .ok { color: #15803d; font-weight: 800; }
    .err { color: #b91c1c; font-weight: 800; }
    .muted { color: #64748b; }
    .empty-cell { text-align: center; padding: 14px; color: #64748b; }
    .badge {
      display: inline-block; padding: 2px 7px; border-radius: 4px;
      font-size: 9px; font-weight: 800; border: 1px solid transparent;
    }
    .badge-green { background: #dcfce7; color: #15803d; border-color: #86efac; }
    .badge-blue { background: #dbeafe; color: #1d4ed8; border-color: #93c5fd; }
    .badge-orange { background: #ffedd5; color: #c2410c; border-color: #fdba74; }
    .badge-red { background: #fee2e2; color: #991b1b; border-color: #fca5a5; }
    .badge-indigo { background: #e0e7ff; color: #4338ca; border-color: #a5b4fc; }
    .badge-slate { background: #f1f5f9; color: #475569; border-color: #cbd5e1; }
    .student-block { break-inside: avoid; page-break-inside: avoid; margin-bottom: 14px; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; }
    .student-head {
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
      background: #f1f5f9; padding: 8px 10px; border-bottom: 1px solid #cbd5e1;
    }
    .subline { font-size: 9.5px; color: #475569; margin-top: 2px; }
    .student-score { text-align: right; }
    .score-line { font-size: 10.5px; font-weight: 800; color: #ea580c; margin-top: 3px; }
    .detail-table { margin-bottom: 0; }
    .detail-table th { background: #1e293b; font-size: 9px; padding: 5px 6px; }
    .footer-note { border-top: 1px solid #e2e8f0; padding-top: 6px; margin-top: 12px; font-size: 9.5px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="doc">
    <header class="header">
      <div>${logoHtml}</div>
      <div class="header-right">
        <div class="org">Arena do Competidor · ACBJJ</div>
        <div class="title">RELATÓRIO OFICIAL DE RESULTADOS DE PROVA TEÓRICA</div>
        <div class="exam-name">${titleSafe}</div>
        <div class="dates">Publicação: ${escapeHtmlForPrint(report.exam.dataPublicacaoLabel)} · Emissão: ${escapeHtmlForPrint(generatedLabel)}</div>
      </div>
    </header>

    ${filterBannerHtml}

    <div class="meta-box">
      <div><strong>Professor Responsável:</strong> ${escapeHtmlForPrint(report.exam.professorResponsavel)}</div>
      <div><strong>Público-Alvo:</strong> ${escapeHtmlForPrint(report.exam.publicoAlvoLabel)}</div>
      <div><strong>Formato:</strong> ${report.exam.formatoApresentacao === 'sequencial' ? 'Sequencial (1 questão por tela)' : 'Tradicional (Lista)'}</div>
      <div><strong>Questões:</strong> ${report.exam.totalQuestoes}</div>
      <div><strong>Pontuação Máxima:</strong> ${report.exam.pontuacaoTotal.toFixed(1)} pts</div>
      <div><strong>Prazo / Limite:</strong> ${escapeHtmlForPrint(report.exam.dataLimiteLabel)} (${escapeHtmlForPrint(report.exam.statusLiberacao)})</div>
    </div>

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Vinculados</div><div class="kpi-val">${summary.totalVinculados}</div></div>
      <div class="kpi"><div class="kpi-label">Iniciadas</div><div class="kpi-val">${summary.iniciadas}</div></div>
      <div class="kpi"><div class="kpi-label">Concluídas</div><div class="kpi-val">${summary.concluidas}</div></div>
      <div class="kpi"><div class="kpi-label">Não Realizaram</div><div class="kpi-val">${summary.naoRealizadas}</div></div>
      <div class="kpi"><div class="kpi-label">Em Andamento</div><div class="kpi-val">${summary.emAndamento}</div></div>
      <div class="kpi"><div class="kpi-label">Média Geral</div><div class="kpi-val">${
        summary.mediaGeral !== null
          ? `${summary.mediaGeral.toFixed(1)} / ${report.exam.pontuacaoTotal.toFixed(1)}`
          : 'Aguardando'
      }</div></div>
    </div>

    <h2>Listagem Consolidada de Desempenho</h2>
    <table>
      <thead>
        <tr>
          <th>Aluno</th>
          <th>Turma</th>
          <th>Faixa</th>
          <th>Situação</th>
          <th class="center">Acertos</th>
          <th class="center">Erros</th>
          <th class="center">Não Resp./Exp.</th>
          <th class="right">Nota da Prova</th>
          <th class="right">Data</th>
        </tr>
      </thead>
      <tbody>${summaryRowsHtml}</tbody>
    </table>

    ${
      filteredResults.length > 0 && report.exam.questoes.length > 0
        ? `<h2>Detalhamento Individual por Questão</h2>${detailBlocksHtml}`
        : ''
    }

    <footer class="footer-note">
      <span>Arena do Competidor · ACBJJ · Relatório Oficial de Resultados de Prova Teórica</span>
      <span>Emitido em ${escapeHtmlForPrint(generatedLabel)}</span>
    </footer>
  </div>
</body>
</html>`;
}

export async function printExamResultsReport(params: {
  report: ConsolidatedExamReport;
  filteredResults: ConsolidatedStudentExamResult[];
  filters: ExamResultsFilterState;
}): Promise<void> {
  if (typeof document === 'undefined') return;
  const logoConfig = await fetchRemoteContractLogoConfig().catch(() => DEFAULT_CONTRACT_LOGO_CONFIG);
  const html = buildExamResultsPrintHtml({
    report: params.report,
    filteredResults: params.filteredResults,
    filters: params.filters,
    logoConfig,
  });

  const existing = document.getElementById('arena-exam-results-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'arena-exam-results-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  document.body.appendChild(iframe);

  await new Promise<void>((resolve) => {
    let done = false;
    const triggerPrint = () => {
      if (done) return;
      done = true;
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          iframe.remove();
        }, 1500);
        resolve();
      }
    };
    iframe.onload = () => setTimeout(triggerPrint, 120);
    iframe.srcdoc = html;
    // Safety fallback if onload already fired synchronously
    setTimeout(triggerPrint, 800);
  });
}
