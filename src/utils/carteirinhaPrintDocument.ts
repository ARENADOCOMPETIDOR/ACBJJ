/**
 * =========================================================================================
 * AVISO DE ARQUITETURA - SINCRONIZAÇÃO DE RENDERIZAÇÃO DA CARTEIRINHA:
 * 
 * Este arquivo implementa a geração em HTML estático da Carteirinha Virtual (frente e verso)
 * para exibição em nova aba ("Ver Carteirinha") e impressão física ("Imprimir").
 * 
 * ATENÇÃO: A renderização na tela interna do sistema é realizada por componentes React vivos:
 * - Frente: `src/components/CarteirinhaCard.tsx`
 * - Verso:  `src/components/CarteirinhaBack.tsx`
 * 
 * Como estes dois caminhos de renderização (React vs HTML Estático de Impressão) são independentes
 * e não compartilham o mesmo runtime de componentes, QUALQUER ALTERAÇÃO VISUAL futura na carteirinha
 * (modo comum ou Edição Gold) realizada nos componentes React DEVE SER MANUALMENTE REPLICADA E
 * SINCRONIZADA NESTE ARQUIVO, incluindo:
 * 1. Cores, gradientes, molduras e bordas duplas (fillets);
 * 2. Cantos ornamentados (gold corners) e sombras com brilho;
 * 3. Ícones em formato SVG puro (NUNCA usar caracteres emojis como substitutos de ícones);
 * 4. Molduras ao redor da foto, badges de status, selo de coroa e QR code;
 * 5. Linhas divisórias com destaque/gradiente central e mensagens de segurança no rodapé.
 * =========================================================================================
 */

import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { User, Student, CarteirinhaConfig, UserCarteirinhaData, CarteirinhaCredential } from '../types';
import {
  getPerfilCarteirinhaLabel,
  getCarteirinhaConfig,
  getOrCreateUserCredential,
  isCarteirinhaProfessorOrInstrutor,
  resolveCarteirinhaRelationship,
  formatPraticanteDesde,
  formatCarteirinhaTurmaLines,
  isUserAdminAccount,
  isCarteirinhaGoldActive,
  isAdminCarteirinhaGoldActive,
} from './carteirinhaUtils';
import { formatProfessorDisplayName } from './professorUtils';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export interface CarteirinhaPrintOptions {
  user: User;
  student?: Student | null;
  config?: CarteirinhaConfig;
  userCardData?: UserCarteirinhaData | null;
  credential?: CarteirinhaCredential | null;
  includePrintScript?: boolean;
  turmas?: any[] | null;
  isGoldEdition?: boolean;
}

export function sanitizeFilename(name: string): string {
  return (name || 'USUARIO')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .trim();
}

export function formatIipDisplay(raw: string): { label: string; code: string } {
  let clean = (raw || '').trim();
  if (clean.toLowerCase().startsWith('iip provisório:')) {
    clean = clean.replace(/iip provisório:\s*/i, '').trim();
  }
  if (!clean) clean = 'INF-000.000.000-01';

  // Check for INF- or IIP- prefix followed by 11 digits
  const match = clean.match(/^(INF-|IIP-)?(\d{11})$/i);
  if (match) {
    const prefix = (match[1] || 'INF-').toUpperCase();
    const digits = match[2];
    const formatted = `${prefix}${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
    return { label: 'IIP Provisório:', code: formatted };
  }

  const digitsOnly = clean.replace(/\D/g, '');
  if (digitsOnly.length === 11 && !clean.includes('.')) {
    const prefix = clean.toUpperCase().startsWith('IIP-') ? 'IIP-' : 'INF-';
    const formatted = `${prefix}${digitsOnly.slice(0, 3)}.${digitsOnly.slice(3, 6)}.${digitsOnly.slice(6, 9)}-${digitsOnly.slice(9)}`;
    return { label: 'IIP Provisório:', code: formatted };
  }

  return { label: 'IIP Provisório:', code: clean.toUpperCase() };
}

export const printerSvg = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; flex-shrink: 0;"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"></path><rect x="6" y="14" width="12" height="8" rx="1"></rect></svg>`;

/**
 * Returns the CSS styling document string used across single and batch carteirinha views.
 */
export function getCarteirinhaDocumentStyles(options?: {
  config?: CarteirinhaConfig;
  mode?: 'frente' | 'verso' | 'ambos';
}): string {
  const cfg = options?.config || getCarteirinhaConfig();
  const isLandscape = options?.mode === 'ambos';

  return `
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
      text-rendering: optimizeLegibility;
    }

    html, body {
      margin: 0;
      padding: 0;
      background-color: #ffffff;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    body {
      padding: 24px 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-start;
      background-color: #ffffff;
      min-height: 100vh;
      box-sizing: border-box;
    }

    .print-page {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
      width: 500px;
      margin: 0 auto;
      background-color: #ffffff;
      padding: 0;
    }

    .card {
      width: 500px;
      height: 315px;
      border: 1px solid #222222;
      border-radius: 18px;
      padding: 16px 20px 14px 20px;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      box-shadow: 0 8px 24px rgba(0,0,0,0.3);
      overflow: hidden;
      background-color: #0f0f0f;
    }

    .card.frente {
      background-color: #0f0f0f;
    }

    .card.verso {
      background-color: #0f0f0f;
    }

    .cut-line {
      width: 500px;
      border-top: 2px dashed #f97316;
      text-align: center;
      margin: 8px 0;
      position: relative;
    }

    .cut-label {
      background-color: #ffffff;
      color: #f97316;
      font-size: 10px;
      font-weight: 900;
      font-family: 'JetBrains Mono', 'Courier New', monospace;
      padding: 0 10px;
      position: relative;
      top: -8px;
      display: inline-block;
    }

    /* Batch Mode Containers */
    .batch-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      width: 100%;
      gap: 24px;
    }

    .batch-person-row {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: center;
      gap: 24px;
      margin-bottom: 24px;
      page-break-inside: avoid;
      break-inside: avoid;
    }

    .vertical-cut-line {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 315px;
      position: relative;
      width: 28px;
      flex-shrink: 0;
    }

    .vertical-cut-line::before {
      content: '';
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      transform: translateX(-50%);
      border-left: 2px dashed #f97316;
      z-index: 1;
    }

    .vertical-cut-label {
      background-color: #ffffff;
      color: #f97316;
      font-size: 9px;
      font-weight: 900;
      font-family: 'JetBrains Mono', 'Courier New', monospace;
      padding: 10px 0;
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      position: relative;
      z-index: 2;
      letter-spacing: 0.8px;
      white-space: nowrap;
      user-select: none;
    }

    .batch-fluid-grid {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: center;
      gap: 20px;
      width: 100%;
      max-width: 1650px;
      margin: 0 auto;
      padding: 0 8px;
      box-sizing: border-box;
    }

    .batch-fluid-grid .card {
      margin: 0;
      page-break-inside: avoid;
      break-inside: avoid;
    }

    .card::before {
      content: '';
      position: absolute;
      inset: 0;
      border: 2px solid rgba(249, 115, 22, 0.15);
      border-radius: 18px;
      pointer-events: none;
    }

    .card.gold-edition {
      border: 2px solid rgba(245, 158, 11, 0.7) !important;
      box-shadow: 0 0 30px rgba(245, 158, 11, 0.22) !important;
    }

    .card.gold-edition::before {
      border-color: rgba(251, 191, 36, 0.6) !important;
      box-shadow: inset 0 0 20px rgba(245, 158, 11, 0.2) !important;
    }

    .card.gold-edition::after {
      content: '';
      position: absolute;
      inset: 6px;
      border: 1px solid rgba(245, 158, 11, 0.4);
      border-radius: 12px;
      pointer-events: none;
      z-index: 2;
    }

    .card.gold-edition .footer {
      border-top: 1px solid rgba(245, 158, 11, 0.45);
      position: relative;
    }

    .card.gold-edition .footer::before {
      content: '';
      position: absolute;
      top: -1px;
      left: 20%;
      right: 20%;
      height: 1px;
      background: linear-gradient(90deg, transparent 0%, rgba(253, 230, 138, 0.85) 50%, transparent 100%);
    }

    .gold-corner {
      position: absolute;
      width: 14px;
      height: 14px;
      pointer-events: none;
      z-index: 10;
    }
    .gold-corner.tl { top: 8px; left: 8px; border-top: 2px solid rgba(251, 191, 36, 0.9); border-left: 2px solid rgba(251, 191, 36, 0.9); border-top-left-radius: 3px; }
    .gold-corner.tr { top: 8px; right: 8px; border-top: 2px solid rgba(251, 191, 36, 0.9); border-right: 2px solid rgba(251, 191, 36, 0.9); border-top-right-radius: 3px; }
    .gold-corner.bl { bottom: 8px; left: 8px; border-bottom: 2px solid rgba(251, 191, 36, 0.9); border-left: 2px solid rgba(251, 191, 36, 0.9); border-bottom-left-radius: 3px; }
    .gold-corner.br { bottom: 8px; right: 8px; border-bottom: 2px solid rgba(251, 191, 36, 0.9); border-right: 2px solid rgba(251, 191, 36, 0.9); border-bottom-right-radius: 3px; }

    .watermark {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%) rotate(${cfg.rotacaoMarcaDagua ?? 0}deg);
      margin-left: ${cfg.offsetXMarcaDagua ?? 0}px;
      margin-top: ${cfg.offsetYMarcaDagua ?? 0}px;
      font-size: ${cfg.tamanhoFonteMarcaDagua ?? 110}px;
      font-weight: 900;
      font-family: '${cfg.fonteMarcaDagua || 'JetBrains Mono'}', 'Courier New', monospace, sans-serif;
      pointer-events: none;
      user-select: none;
      white-space: nowrap;
      z-index: 1;
    }

    .watermark-verso {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      opacity: 0.05;
      pointer-events: none;
      user-select: none;
      z-index: 1;
    }

    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 1px solid rgba(255,255,255,0.1);
      padding-bottom: 6px;
      margin-bottom: 0px;
      position: relative;
      z-index: 10;
    }

    .status-badge {
      font-size: 8.5px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      padding: 3px 8px;
      border-radius: 12px;
      background-color: rgba(249, 115, 22, 0.15);
      color: #f97316;
      border: 1px solid rgba(249, 115, 22, 0.3);
      font-family: 'JetBrains Mono', 'Courier New', monospace;
      white-space: nowrap;
    }

    .content {
      display: flex;
      align-items: stretch;
      gap: 14px;
      position: relative;
      z-index: 10;
      margin-top: 6px;
    }

    .photo-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .photo {
      width: 78px;
      height: 98px;
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid rgba(255,255,255,0.2);
      box-shadow: 0 4px 10px rgba(0,0,0,0.5);
      background-color: #171717;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .photo-cpf {
      width: 78px;
      background-color: rgba(0, 0, 0, 0.75);
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 5px;
      padding: 2px 2px;
      text-align: center;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .metadata {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-width: 0;
      padding-top: 0px;
    }

    .meta-item {
      margin-bottom: 2px;
    }

    .meta-row {
      display: flex;
      gap: 10px;
      margin-bottom: 2px;
    }

    .meta-col {
      flex: 1;
      min-width: 0;
    }

    .meta-label {
      font-size: 7.5px;
      color: #888888;
      text-transform: uppercase;
      font-weight: 800;
      display: block;
      margin-bottom: 1px;
      letter-spacing: 0.5px;
      line-height: 1;
    }

    .meta-val {
      font-size: 11px;
      font-weight: 800;
      color: #ffffff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.15;
    }

    .meta-val.reg {
      font-family: 'JetBrains Mono', 'Courier New', monospace;
      color: #f97316;
      font-size: 11px;
      font-weight: 900;
    }

    .meta-val.prof {
      font-size: 9.5px;
      color: #cccccc;
      white-space: normal;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      line-height: 1.1;
      max-height: 22px;
    }

    .meta-val.prof.compact {
      font-size: 8.5px;
      line-height: 1.05;
      max-height: 20px;
    }

    .meta-val.turma {
      display: flex;
      flex-direction: column;
      gap: 1px;
      max-width: 100%;
    }

    .turma-line {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 9px;
      color: #dddddd;
      line-height: 1.1;
    }

    .meta-val.turma.compact .turma-line {
      font-size: 8px;
      line-height: 1;
    }

    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-top: 1px solid rgba(255,255,255,0.1);
      padding-top: 6px;
      margin-top: 0px;
      position: relative;
      z-index: 10;
    }

    .location-text {
      font-size: 7.5px;
      color: #aaaaaa;
      font-weight: 700;
      margin-top: 2px;
      display: flex;
      align-items: center;
      gap: 4px;
      line-height: 1;
    }

    .belt {
      height: 24px;
      border-radius: 5px;
      padding: 0 38px 0 10px;
      display: flex;
      align-items: center;
      justify-content: flex-start;
      font-family: 'JetBrains Mono', 'Courier New', monospace;
      font-size: 9px;
      font-weight: 900;
      text-transform: uppercase;
      width: fit-content;
      min-width: 115px;
      max-width: 210px;
      white-space: nowrap;
      position: relative;
      box-sizing: border-box;
    }

    .belt span {
      display: flex;
      align-items: center;
      height: 24px;
      line-height: 24px;
      margin: 0;
      padding: 0;
    }

    .belt-bar {
      position: absolute;
      right: 0;
      top: 0;
      bottom: 0;
      width: 34px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 0 4px 4px 0;
    }

    .belt-stripe {
      display: flex;
      gap: 2px;
    }

    .stripe {
      width: 2px;
      height: 12px;
      background-color: #ffffff;
    }

    @media print {
      .no-print {
        display: none !important;
      }
      html, body {
        background-color: #ffffff !important;
        padding: 0 !important;
        margin: 0 !important;
      }
      body {
        display: block !important;
        min-height: auto !important;
      }
      .card {
        box-shadow: none !important;
        border: 1px solid #111111 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .batch-person-row {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        margin-bottom: 20px !important;
        display: flex !important;
        flex-direction: row !important;
        justify-content: center !important;
      }
      .batch-fluid-grid {
        display: flex !important;
        flex-wrap: wrap !important;
        justify-content: center !important;
        gap: 16px !important;
        padding: 0 !important;
        max-width: 100% !important;
      }
      .batch-fluid-grid .card {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        margin-bottom: 16px !important;
      }
      .cut-label, .vertical-cut-label {
        background-color: #ffffff !important;
      }
      ${isLandscape ? '@page { size: landscape; margin: 8mm; }' : '@page { margin: 8mm; }'}
    }
  `;
}

export interface CarteirinhaCardsFragment {
  frenteHtml: string;
  versoHtml: string;
  isGoldEdition: boolean;
  user: User;
}

/**
 * Builds the isolated front and back HTML cards for a single user/student.
 * This is reusable across single-card print/views and batch combined views.
 */
export async function buildCarteirinhaCardsFragment(options: CarteirinhaPrintOptions): Promise<CarteirinhaCardsFragment> {
  const {
    user,
    student,
    config = getCarteirinhaConfig(),
    userCardData,
    credential: providedCredential,
  } = options;

  const credential =
    providedCredential ||
    (student
      ? getOrCreateUserCredential('student', student.id, null, student)
      : getOrCreateUserCredential('user', user.id, user, null));

  const resolved = resolveCarteirinhaRelationship(user, student, options.turmas);
  const roleLabel = resolved.perfilLabel;
  const foto = student?.fotoPerfil || user.fotoPerfil || '';
  const professorNome = resolved.professorNome;
  const showProfessorField = resolved.showProfessorField;
  const cargoTexto = resolved.cargoTexto || resolved.carteirinhaCargoTexto || '';
  const showCargoField = Boolean(resolved.showCargoField);
  const turmaNome = resolved.turmaNome;
  const showTurmaField = resolved.showTurmaField;
  const turmaLines = formatCarteirinhaTurmaLines(turmaNome);

  const regNumber =
    credential.registro ||
    (student?.id
      ? `ACBJJ2026${String(student.id).padStart(3, '0')}`
      : `ACBJJ2026${String(user.id).padStart(3, '0')}`);

  const status = userCardData?.status || credential.status || 'ativo';
  const viasEmitidas = userCardData?.viasEmitidas || credential.viasEmitidas || 1;
  const validadeStr = userCardData?.validade || credential.validade || 'DEZ/2026';
  const rawDataInicioTreino = student?.dataInicioTreino || user?.dataInicioTreino || '';
  const praticanteDesdeStr = formatPraticanteDesde(rawDataInicioTreino);

  const isAdminAccount = isUserAdminAccount(user, student);
  const isGoldEdition = options.isGoldEdition !== undefined
    ? options.isGoldEdition
    : isCarteirinhaGoldActive(user, student, credential);

  // --- ÍCONES SVG FIÉIS (LUCIDE-REACT) PARA RENDERIZAÇÃO ESTÁTICA ---
  // Crown icon (Lucide Crown) para Badges e Títulos
  const crownSvgBadge = `<svg viewBox="0 0 24 24" width="10" height="10" fill="rgba(253, 230, 138, 0.4)" stroke="#fde68a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; flex-shrink: 0;"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"></path><path d="M5 21h14"></path></svg>`;

  // Crown icon ao lado do nome do usuário
  const crownSvgName = `<svg viewBox="0 0 24 24" width="14" height="14" fill="rgba(251, 191, 36, 0.3)" stroke="#fbbf24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; flex-shrink: 0;"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"></path><path d="M5 21h14"></path></svg>`;

  // Crown icon no selo do canto da foto (Gold)
  const crownSvgPhotoPin = `<svg viewBox="0 0 24 24" width="10" height="10" fill="#0c0a09" stroke="#0c0a09" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: block; margin: auto;"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"></path><path d="M5 21h14"></path></svg>`;

  // Crown icon no rodapé do verso (Gold)
  const crownSvgVersoFooter = `<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="#fbbf24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; flex-shrink: 0;"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"></path><path d="M5 21h14"></path></svg>`;

  // Lock icon no rodapé do verso (Normal)
  const lockSvgVersoFooter = `<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="#f97316" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; flex-shrink: 0;"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`;

  // Printer icon para barra de controle de topo
  const printerSvg = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; flex-shrink: 0;"><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"></path><rect x="6" y="14" width="12" height="8" rx="1"></rect></svg>`;

  // Avatar placeholder quando não há foto
  const userAvatarSvg = `<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#525252" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="display: block; margin: auto;"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>`;

  // Alert triangle icon para IIP Provisório
  const alertTriangleSvg = `<svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; flex-shrink: 0;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;

  const rawCpf = student?.cpf || user.cpf || '';
  const cleanCpfDigits = rawCpf.replace(/\D/g, '');
  const isAllSameDigits = cleanCpfDigits.length === 11 && /^(\d)\1{10}$/.test(cleanCpfDigits);
  const isOmittedCpf = isAllSameDigits && (isAdminAccount || cleanCpfDigits === '00000000000');
  const isCpfProvisorio = !isOmittedCpf && Boolean(
    user.isCpfProvisorio || student?.isCpfProvisorio || rawCpf.startsWith('INF-') || rawCpf.startsWith('IIP-')
  );
  const hasValidCpf = !isOmittedCpf && !isCpfProvisorio && cleanCpfDigits.length === 11;
  const formattedCpf = hasValidCpf
    ? `CPF: ${cleanCpfDigits.slice(0, 3)}.${cleanCpfDigits.slice(3, 6)}.${cleanCpfDigits.slice(6, 9)}-${cleanCpfDigits.slice(9)}`
    : '';
  const isIIPProvisorio = !isOmittedCpf && (isCpfProvisorio || !hasValidCpf);
  const iipInfo = formatIipDisplay(rawCpf);

  const rawBelt = student?.faixa || student?.graduacao || user.faixa || user.graduacao;
  const isMasterOrAdminOrProfessor =
    user.tipo === 'admin' ||
    user.tipo === 'professor' ||
    user.perfilLabel?.toLowerCase().includes('admin') ||
    user.perfilLabel?.toLowerCase().includes('professor') ||
    user.email === 'admin@admin.com' ||
    (user.nome && (user.nome.toUpperCase().includes('YURI') || user.nome.toUpperCase().includes('URI CRUZ')));

  const beltName = (rawBelt && rawBelt.trim().length > 0 && rawBelt.toLowerCase() !== 'faixa ' && rawBelt.toLowerCase() !== 'faixa')
    ? rawBelt
    : (isMasterOrAdminOrProfessor ? 'Faixa Preta' : 'Faixa Branca');

  const normBelt = beltName.toLowerCase();
  const isCoral = normBelt.includes('coral') || normBelt.includes('vermelha e preta');
  const isVermelhaBranca = normBelt.includes('vermelha e branca');
  const isVermelha = normBelt.includes('vermelha') && !isCoral && !isVermelhaBranca;
  const isPreta = normBelt.includes('preta') && !isCoral;
  const isMarrom = normBelt.includes('marrom') || normBelt.includes('brown');
  const isRoxa = normBelt.includes('roxa') || normBelt.includes('purple');
  const isAzul = normBelt.includes('azul') || normBelt.includes('blue');
  const isVerde = normBelt.includes('verde') || normBelt.includes('green');
  const isLaranja = normBelt.includes('laranja') || normBelt.includes('orange');
  const isAmarela = normBelt.includes('amarela') || normBelt.includes('yellow');
  const isCinza = normBelt.includes('cinza') || normBelt.includes('grey') || normBelt.includes('gray');
  const isBranca = normBelt.includes('branca') || normBelt.includes('white');

  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(credential.qrToken, { width: 300, margin: 1 });
  } catch (e) {
    console.error('Erro ao gerar QR Code para impressão:', e);
  }

  let barcodeHtml = '';
  try {
    if (typeof document !== 'undefined' && typeof XMLSerializer !== 'undefined') {
      const svgNode = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      JsBarcode(svgNode, credential.credentialId, {
        format: 'CODE128',
        width: 2.2,
        height: 48,
        displayValue: false,
        margin: 4,
        background: '#ffffff',
        lineColor: '#000000',
      });
      svgNode.setAttribute('style', 'width: 100%; height: 46px; max-width: 330px; display: block; margin: 0 auto; shape-rendering: crispEdges;');
      const serializer = new XMLSerializer();
      barcodeHtml = serializer.serializeToString(svgNode);
    }
  } catch (e) {
    console.warn('Fallback para canvas no código de barras de impressão:', e);
  }

  if (!barcodeHtml) {
    try {
      if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        JsBarcode(canvas, credential.credentialId, {
          format: 'CODE128',
          width: 3,
          height: 70,
          displayValue: false,
          margin: 4,
          background: '#ffffff',
          lineColor: '#000000',
        });
        const dataUrl = canvas.toDataURL('image/png', 1.0);
        barcodeHtml = `<img src="${dataUrl}" style="height: 46px; width: 100%; max-width: 330px; object-fit: contain; display: block; margin: 0 auto; image-rendering: -webkit-optimize-contrast; image-rendering: crisp-edges;" alt="Código de Barras" />`;
      }
    } catch (e) {
      console.error('Erro ao gerar código de barras para impressão:', e);
    }
  }

  let cssBeltBg = 'background-color: #ffffff; color: #000000; border: 1px solid #cccccc;';
  let cssBarBg = 'background-color: #000000;';
  if (isCoral) {
    cssBeltBg = 'background: linear-gradient(90deg, #991b1b 0%, #111111 50%, #991b1b 100%); color: #ffffff; border: 1px solid #555555;';
    cssBarBg = 'background-color: #ffffff;';
  } else if (isVermelhaBranca) {
    cssBeltBg = 'background-color: #dc2626; color: #ffffff;';
    cssBarBg = 'background-color: #ffffff;';
  } else if (isVermelha) {
    cssBeltBg = 'background-color: #dc2626; color: #ffffff;';
    cssBarBg = 'background-color: #eab308;';
  } else if (isPreta) {
    cssBeltBg = 'background-color: #000000; color: #ffffff; border: 1px solid #333333;';
    cssBarBg = 'background-color: #dc2626;';
  } else if (isMarrom) {
    cssBeltBg = 'background-color: #5c3818; color: #ffffff;';
    cssBarBg = 'background-color: #000000;';
  } else if (isRoxa) {
    cssBeltBg = 'background-color: #6b21a8; color: #ffffff;';
    cssBarBg = 'background-color: #000000;';
  } else if (isAzul) {
    cssBeltBg = 'background-color: #1d4ed8; color: #ffffff;';
    cssBarBg = 'background-color: #000000;';
  } else if (isVerde) {
    cssBeltBg = 'background-color: #047857; color: #ffffff;';
    cssBarBg = 'background-color: #000000;';
  } else if (isLaranja) {
    cssBeltBg = 'background-color: #ea580c; color: #ffffff;';
    cssBarBg = 'background-color: #000000;';
  } else if (isAmarela) {
    cssBeltBg = 'background-color: #eab308; color: #000000;';
    cssBarBg = 'background-color: #000000;';
  } else if (isCinza) {
    cssBeltBg = 'background-color: #6b7280; color: #ffffff;';
    cssBarBg = 'background-color: #000000;';
  } else if (isBranca) {
    cssBeltBg = 'background-color: #ffffff; color: #000000; border: 1px solid #cccccc;';
    cssBarBg = 'background-color: #000000;';
  }

  const resolvedPhotoSrc = foto && typeof foto === 'string' && foto.startsWith('/api/avatar/')
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}${foto}`
    : foto;

  const photoHtml = resolvedPhotoSrc
    ? `<img src="${resolvedPhotoSrc}" style="width: 100%; height: 100%; object-fit: cover;" />`
    : `<div style="width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; background-color: #1a1a1a;">${userAvatarSvg}</div>`;

  const bgStyleFront = isGoldEdition
    ? `background: linear-gradient(135deg, #18150f 0%, #0d0c0a 50%, #1f1a10 100%); border: 2px solid rgba(245, 158, 11, 0.7);`
    : config.usarGradient
    ? `background: linear-gradient(135deg, ${config.corPrincipal || '#0f0f0f'} 0%, ${config.corSecundaria || '#1c1c1c'} 100%);`
    : `background-color: ${config.corPrincipal || '#0f0f0f'};`;

  const bgStyleBack = isGoldEdition
    ? `background: linear-gradient(135deg, #18150f 0%, #0d0c0a 50%, #1f1a10 100%); border: 2px solid rgba(245, 158, 11, 0.7);`
    : config.versoUsarGradient !== false
    ? `background: linear-gradient(135deg, ${config.versoCorPrincipal || '#0f0f0f'} 0%, ${config.versoCorSecundaria || '#1c1c1c'} 100%);`
    : `background-color: ${config.versoCorPrincipal || '#0f0f0f'};`;

  const logoBgFront = isGoldEdition
    ? 'background: linear-gradient(135deg, #fbbf24 0%, #eab308 50%, #d97706 100%); box-shadow: 0 4px 12px rgba(245, 158, 11, 0.35);'
    : 'background: linear-gradient(135deg, #f97316 0%, #dc2626 100%); box-shadow: 0 4px 10px rgba(249, 115, 22, 0.25);';

  const logoBgBack = isGoldEdition
    ? 'background: linear-gradient(135deg, #fbbf24 0%, #eab308 50%, #d97706 100%); box-shadow: 0 4px 12px rgba(245, 158, 11, 0.35);'
    : 'background: linear-gradient(135deg, #f97316 0%, #dc2626 100%); box-shadow: 0 4px 10px rgba(249, 115, 22, 0.25);';

  const logoSrc = config.logoPrincipalUrl || '/logo-branca.webp';
  const logoHtmlFront = `<div style="display: flex; align-items: flex-start; gap: 10px;">
       <div style="width: 36px; height: 36px; border-radius: 10px; ${logoBgFront} display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 3px; box-sizing: border-box; flex-shrink: 0;">
         <img src="${logoSrc}" style="max-width: 100%; max-height: 100%; object-fit: contain;" />
       </div>
       <div style="display: flex; flex-direction: column; justify-content: flex-start; padding-top: 1px; margin-top: -1px;">
         <div style="font-size: 11px; font-weight: 900; letter-spacing: 1.5px; color: #ffffff; text-transform: uppercase; line-height: 1.15;">${config.nomeInstituicao || 'ARENA DO COMPETIDOR'}</div>
         ${config.exibirNumeroAcademia ? `<div style="font-size: 8px; color: #aaaaaa; font-weight: 700; letter-spacing: 0.8px; text-transform: uppercase; margin-top: 2px; line-height: 1.15;">ID ACADEMIA: ${config.numeroAcademia || '#9240'}</div>` : ''}
       </div>
     </div>`;

  const logoHtmlBack = `<div style="display: flex; align-items: flex-start; gap: 10px;">
       <div style="width: 32px; height: 32px; border-radius: 8px; ${logoBgBack} display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 3px; box-sizing: border-box; flex-shrink: 0;">
         <img src="${logoSrc}" style="max-width: 100%; max-height: 100%; object-fit: contain;" />
       </div>
       <div style="display: flex; flex-direction: column; justify-content: flex-start; padding-top: 1px; margin-top: -1px;">
         <div style="font-size: 10px; font-weight: 900; letter-spacing: 1.5px; color: #ffffff; text-transform: uppercase; line-height: 1.15;">${config.nomeInstituicao || 'ARENA DO COMPETIDOR'}</div>
         <div style="font-size: 7px; color: #aaaaaa; font-weight: 700; letter-spacing: 0.8px; text-transform: uppercase; margin-top: 2px; line-height: 1.15;">SISTEMA OFICIAL DE IDENTIFICAÇÃO VIRTUAL</div>
       </div>
     </div>`;

  const flagSvgString = `<svg style="width: 13px; height: 9px; flex-shrink: 0; display: block; border-radius: 1px; box-shadow: 0 0.5px 2px rgba(0,0,0,0.4);" viewBox="0 0 720 504">
    <rect width="720" height="504" fill="#009933"/>
    <polygon points="360,36 684,252 360,468 36,252" fill="#FFCC00"/>
    <circle cx="360" cy="252" r="126" fill="#002776"/>
    <path d="M 238,270 A 136,136 0 0,1 482,234" stroke="#FFFFFF" stroke-width="16" fill="none"/>
  </svg>`;

  const locationPinSvgString = `<svg style="width: 10px; height: 10px; flex-shrink: 0; display: inline-block; vertical-align: -1px; margin-right: 3px;" viewBox="0 0 24 24" fill="#ef4444">
    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>
  </svg>`;

  const frenteHtml = `
          <!-- FRENTE DA CARTEIRINHA -->
          <div class="card frente ${isGoldEdition ? 'gold-edition' : ''}" style="${bgStyleFront}">
            ${
              isGoldEdition
                ? `
              <div class="gold-corner tl"></div>
              <div class="gold-corner tr"></div>
              <div class="gold-corner bl"></div>
              <div class="gold-corner br"></div>
            `
                : ''
            }
            ${config.exibirMarcaDagua ? `<div class="watermark">${config.textoMarcaDagua || 'ACBJJ'}</div>` : ''}

            <div class="header">
              ${logoHtmlFront}
              ${
                isGoldEdition
                  ? `<div class="status-badge" style="background: linear-gradient(90deg, rgba(245, 158, 11, 0.2) 0%, rgba(234, 179, 8, 0.28) 50%, rgba(217, 119, 6, 0.2) 100%); color: #fde68a; border: 1px solid rgba(245, 158, 11, 0.7); box-shadow: 0 0 12px rgba(245, 158, 11, 0.3); display: flex; align-items: center; gap: 5px;">${crownSvgBadge}<span>● ATIVO • EDIÇÃO GOLD</span></div>`
                  : config.exibirStatus
                  ? `<div class="status-badge">● ${status.toUpperCase()}</div>`
                  : ''
              }
            </div>

            <div class="content">
              ${
                config.exibirFoto
                  ? `
                <div class="photo-container">
                  <div style="position: relative; flex-shrink: 0; ${isGoldEdition ? 'padding: 2px; border-radius: 14px; background: linear-gradient(135deg, #fde68a 0%, #f59e0b 50%, #b45309 100%); box-shadow: 0 0 14px rgba(245, 158, 11, 0.4);' : ''}">
                    <div class="photo" style="${isGoldEdition ? 'border-radius: 12px; border: 1px solid #1c1917; background-color: #0c0a09;' : ''}">${photoHtml}</div>
                    ${
                      isGoldEdition
                        ? `
                      <div style="position: absolute; top: -5px; right: -5px; width: 18px; height: 18px; border-radius: 50%; background: linear-gradient(135deg, #fde68a 0%, #eab308 50%, #b45309 100%); border: 1.5px solid #fef08a; box-shadow: 0 1px 4px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 12;">
                        ${crownSvgPhotoPin}
                      </div>
                    `
                        : ''
                    }
                  </div>
                  ${
                    !isOmittedCpf
                      ? `
                  <div class="photo-cpf">
                    ${
                      hasValidCpf && !isIIPProvisorio
                        ? `<span style="color: #dddddd; font-size: 7.5px; font-weight: 800; font-family: 'JetBrains Mono', monospace; line-height: 10px; display: block; white-space: nowrap;">${formattedCpf}</span>`
                        : `
                          <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%;">
                            <span style="font-size: 6.5px; font-weight: 900; color: #fbbf24; display: block; line-height: 8px; text-transform: uppercase; letter-spacing: 0.2px; white-space: nowrap;">${iipInfo.label}</span>
                            <span style="font-size: 7px; font-weight: 900; color: #fef08a; display: block; font-family: 'JetBrains Mono', monospace; line-height: 9px; letter-spacing: -0.2px; white-space: nowrap;">${iipInfo.code}</span>
                          </div>
                        `
                    }
                  </div>
                  `
                      : ''
                  }
                </div>
              `
                  : ''
              }
              
              <div class="metadata">
                ${
                  config.exibirNome
                    ? `
                  <div class="meta-item">
                    <span class="meta-label">${roleLabel}</span>
                    <div class="meta-val" style="display: flex; align-items: center; gap: 6px;">
                      <span>${user.nome}</span>
                      ${isGoldEdition ? `<span style="display: inline-flex; align-items: center; margin-left: 2px;" title="Edição Oficial Gold">${crownSvgName}</span>` : ''}
                    </div>
                  </div>
                `
                    : ''
                }

                <div class="meta-row">
                  ${
                    config.exibirRegistro
                      ? `
                    <div class="meta-col">
                      <span class="meta-label">Registro ${config.textoMarcaDagua || 'ACBJJ'}</span>
                      <span class="meta-val reg">${regNumber}</span>
                    </div>
                  `
                      : '<div class="meta-col"></div>'
                  }

                  ${
                    config.exibirProfessor && showProfessorField
                      ? `
                    <div class="meta-col">
                      <span class="meta-label">Professor</span>
                      <span class="meta-val prof">${professorNome}</span>
                    </div>
                  `
                      : showCargoField && cargoTexto
                      ? `
                    <div class="meta-col">
                      <span class="meta-label">Cargo</span>
                      <span class="meta-val prof ${cargoTexto.length > 25 ? 'compact' : ''}">${escapeHtml(cargoTexto)}</span>
                    </div>
                  `
                      : '<div class="meta-col"></div>'
                  }
                </div>

                <div class="meta-row">
                  ${
                    config.exibirTurma && showTurmaField
                      ? `
                    <div class="meta-col" style="min-width: 0;">
                      <span class="meta-label">Turma</span>
                      <div class="meta-val turma ${turmaLines.length >= 3 || turmaNome.length > 35 ? 'compact' : ''}">
                        ${turmaLines.map((l) => `<span class="turma-line">${escapeHtml(l)}</span>`).join('')}
                      </div>
                    </div>
                  `
                      : '<div class="meta-col"></div>'
                  }

                  ${
                    config.exibirGraduacao
                      ? `
                    <div class="meta-col">
                      <span class="meta-label">Graduação</span>
                      <span class="meta-val prof">${beltName.toUpperCase()}</span>
                    </div>
                  `
                      : '<div class="meta-col"></div>'
                  }
                </div>
              </div>
            </div>

            <div class="footer">
              <div>
                ${
                  config.exibirValidade
                    ? `
                  <div class="meta-item" style="margin-bottom: 0;">
                    <span class="meta-label">Validade</span>
                    <span style="font-size: 10px; font-weight: 900; color: #ffffff; line-height: 1.2;">${validadeStr}</span>
                  </div>
                `
                    : ''
                }
                ${
                  config.exibirLocalizacao
                    ? `
                  <div class="location-text">
                    <span style="display: inline-flex; align-items: center;">
                      ${locationPinSvgString}
                      ${config.localizacaoTexto || 'São Luís – Maranhão / Brasil'}
                    </span>
                    ${config.exibirBandeiraBrasil ? flagSvgString : ''}
                  </div>
                `
                    : ''
                }
              </div>

              ${
                config.exibirGraduacao
                  ? `
                <div class="belt" style="${cssBeltBg}">
                  <span>${beltName.replace(/^faixa\s+/i, '').toUpperCase()}</span>
                  <div class="belt-bar" style="${cssBarBg}">
                    <div class="belt-stripe">
                      <div class="stripe"></div>
                      <div class="stripe"></div>
                    </div>
                  </div>
                </div>
              `
                  : ''
              }
            </div>

            ${
              isIIPProvisorio && !isOmittedCpf
                ? `
              <div style="font-size: 6.5px; font-weight: 800; color: #fbbf24; text-align: center; line-height: 8px; margin-top: 5px; z-index: 10; letter-spacing: 0.1px; display: flex; align-items: center; justify-content: center; gap: 4px; font-family: 'Inter', sans-serif;">
                ${alertTriangleSvg}
                <span>Este é um IIP Provisório, competidor ainda não possui um CPF válido para uso.</span>
                ${alertTriangleSvg}
              </div>
            `
                : ''
            }
          </div>

  `;

  const versoHtml = `
          <!-- VERSO DA CARTEIRINHA -->
          <div class="card verso ${isGoldEdition ? 'gold-edition' : ''}" style="${bgStyleBack}">
            ${
              isGoldEdition
                ? `
              <div class="gold-corner tl"></div>
              <div class="gold-corner tr"></div>
              <div class="gold-corner bl"></div>
              <div class="gold-corner br"></div>
            `
                : ''
            }
            <!-- Institutional Watermark for Verso -->
            <div class="watermark-verso">
              ${logoSrc ? `<img src="${logoSrc}" style="width: 240px; height: 240px; object-fit: contain; transform: rotate(-10deg); filter: brightness(0) invert(1);" />` : ''}
            </div>

            <div class="header">
              ${logoHtmlBack}
              ${
                isGoldEdition
                  ? `<div class="status-badge" style="align-self: flex-start; margin-top: 0px; background: linear-gradient(90deg, rgba(245, 158, 11, 0.2) 0%, rgba(234, 179, 8, 0.28) 50%, rgba(217, 119, 6, 0.2) 100%); color: #fde68a; border: 1px solid rgba(245, 158, 11, 0.7); box-shadow: 0 0 12px rgba(245, 158, 11, 0.3); display: flex; align-items: center; gap: 5px;">${crownSvgBadge}<span>● EDIÇÃO GOLD</span></div>`
                  : `<div class="status-badge" style="align-self: flex-start; margin-top: 0px;">● ${status.toUpperCase()}</div>`
              }
            </div>

            <div style="display: flex; align-items: center; justify-content: space-between; gap: 14px; margin: auto 0; z-index: 10;">
              <div style="background-color: #ffffff; padding: 5px 5px 3px 5px; border-radius: 10px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; box-shadow: 0 4px 12px rgba(0,0,0,0.3); width: 88px; height: 98px; box-sizing: border-box; ${isGoldEdition ? 'border: 2px solid #f59e0b; outline: 1px solid rgba(254, 240, 138, 0.7); outline-offset: 1px; box-shadow: 0 0 12px rgba(245, 158, 11, 0.35);' : ''}">
                ${qrDataUrl ? `<img src="${qrDataUrl}" style="width: 78px; height: 78px; display: block; border-radius: 5px;" />` : ''}
                <div style="font-size: 6.5px; font-weight: 900; color: #111111; text-align: center; margin-top: 2px; font-family: 'Inter', sans-serif; letter-spacing: 0.5px; line-height: 8px; height: 8px;">VERIFICAÇÃO QR</div>
              </div>

              <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; padding-top: 0px;">
                <div style="display: flex; justify-content: space-between; align-items: flex-start; width: 100%;">
                  <div style="min-width: 0; flex: 1;">
                    <span style="font-size: 7px; color: #888888; font-weight: 800; text-transform: uppercase; display: block; line-height: 9px; height: 9px;">CÓDIGO DE AUTENTICAÇÃO</span>
                    <div style="font-size: 13px; font-weight: 900; color: ${isGoldEdition ? '#fbbf24' : '#f97316'}; font-family: 'JetBrains Mono', 'Courier New', monospace; letter-spacing: 1px; line-height: 16px; height: 16px;">
                      ${credential.authCode}
                    </div>
                  </div>
                  ${
                    config.versoExibirRegistro !== false
                      ? `
                    <div style="text-align: right; padding-left: 8px; flex-shrink: 0;">
                      <span style="font-size: 7px; color: #888888; font-weight: 800; text-transform: uppercase; display: block; line-height: 9px; height: 9px;">REGISTRO</span>
                      <div style="font-size: 10px; font-weight: 900; color: #ffffff; font-family: 'JetBrains Mono', 'Courier New', monospace; line-height: 16px; height: 16px;">
                        ${credential.registro}
                      </div>
                    </div>
                  `
                      : ''
                  }
                </div>

                <div style="display: flex; flex-direction: row; justify-content: space-between; gap: 8px; width: 100%;">
                  <div style="flex: 1; min-width: 0;">
                    <span style="font-size: 7px; color: #888888; font-weight: 800; text-transform: uppercase; display: block; line-height: 9px; height: 9px;">VALIDADE</span>
                    <div style="font-size: 10px; font-weight: 900; color: #ffffff; line-height: 13px; height: 13px;">${validadeStr}</div>
                  </div>
                  <div style="flex: 1; min-width: 0;">
                    <span style="font-size: 7px; color: #888888; font-weight: 800; text-transform: uppercase; display: block; line-height: 9px; height: 9px;">PRATICANTE DESDE</span>
                    <div style="font-size: 10px; font-weight: 900; color: #ffffff; font-family: 'JetBrains Mono', 'Courier New', monospace; line-height: 13px; height: 13px;">${praticanteDesdeStr}</div>
                  </div>
                  <div style="flex: 1; min-width: 0;">
                    <span style="font-size: 7px; color: #888888; font-weight: 800; text-transform: uppercase; display: block; line-height: 9px; height: 9px;">EMISSÃO</span>
                    <div style="font-size: 10px; font-weight: 900; color: #f59e0b; font-family: 'JetBrains Mono', 'Courier New', monospace; line-height: 13px; height: 13px;">${String(viasEmitidas || 1).padStart(2, '0')}ª VIA</div>
                  </div>
                </div>

                ${
                  barcodeHtml
                    ? `
                  <div style="margin-top: 5px; padding: 5px 8px 4px 8px; background-color: #ffffff; border-radius: 8px; text-align: center; border: 1px solid #e5e5e5; box-shadow: 0 2px 6px rgba(0,0,0,0.15); display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; box-sizing: border-box;">
                    <div style="width: 100%; display: flex; align-items: center; justify-content: center; overflow: hidden; background-color: #ffffff;">
                      ${barcodeHtml}
                    </div>
                    <div style="font-size: 7.5px; font-weight: 900; color: #000000; font-family: 'JetBrains Mono', 'Courier New', monospace; margin-top: 2px; text-align: center; letter-spacing: 0.8px; line-height: 10px; height: 10px; text-transform: uppercase;">
                      ID CREDENCIAL: ${credential.credentialId}
                    </div>
                  </div>
                `
                    : ''
                }
              </div>
            </div>

            <div style="height: 20px; border-top: 1px solid ${isGoldEdition ? 'rgba(245, 158, 11, 0.4)' : 'rgba(255,255,255,0.1)'}; padding-top: 4px; font-size: 7px; color: ${isGoldEdition ? '#d4af37' : '#aaaaaa'}; z-index: 10; display: flex; align-items: center; gap: 5px; line-height: 10px; box-sizing: border-box; width: 100%;">
              <span style="display: inline-flex; align-items: center; flex-shrink: 0;">${isGoldEdition ? crownSvgVersoFooter : lockSvgVersoFooter}</span>
              <span style="line-height: 9.5px; font-size: 6.8px; white-space: normal;">${config.versoMensagemSeguranca || 'Carteirinha oficial. Autentique esta identificação através do QR Code ou código de autenticação no sistema Arena do Competidor.'}</span>
            </div>
          </div>
  `;

  return {
    frenteHtml,
    versoHtml,
    isGoldEdition,
    user,
  };
}

/**
 * Builds the full standalone HTML document for printing a single carteirinha.
 */
export async function buildCarteirinhaPrintHtml(options: CarteirinhaPrintOptions): Promise<string> {
  const cards = await buildCarteirinhaCardsFragment(options);
  const styles = getCarteirinhaDocumentStyles({ config: options.config });
  const includePrintScript = options.includePrintScript !== false;

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Carteira Virtual (Frente + Verso) ${options.config?.textoMarcaDagua || 'ACBJJ'} - ${cards.user.nome}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&family=JetBrains+Mono:wght@600;700;800;900&display=swap" rel="stylesheet">
    <style>
${styles}
    </style>
  </head>
  <body>
    <!-- Top Visual Control Bar (Hidden when printing) -->
    <div class="no-print" style="margin-bottom: 24px; display: flex; align-items: center; justify-content: center; gap: 14px; width: 100%; max-width: 500px; padding: 12px 16px; background-color: #171717; border: 1px solid #333333; border-radius: 16px; box-shadow: 0 8px 24px rgba(0,0,0,0.5); box-sizing: border-box;">
      <button onclick="window.print()" style="flex: 1; background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); color: #ffffff; border: none; padding: 11px 20px; border-radius: 12px; font-weight: 800; font-size: 13px; font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 4px 14px rgba(249,115,22,0.35); text-transform: uppercase; letter-spacing: 0.5px;">
        ${printerSvg}
        <span>Imprimir Carteirinha</span>
      </button>
      <button onclick="window.close()" style="background: #262626; color: #e5e5e5; border: 1px solid #404040; padding: 11px 18px; border-radius: 12px; font-weight: 700; font-size: 13px; font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
        <span>✕ Fechar</span>
      </button>
    </div>

    <div class="print-page">
      ${cards.frenteHtml}

      <!-- LINHA DE CORTE / DOBRA -->
      <div class="cut-line">
        <span class="cut-label">✂ LINHA DE CORTE E DOBRA PARA ENCADERNAÇÃO</span>
      </div>

      ${cards.versoHtml}
    </div>

    ${
      includePrintScript
        ? `
      <script>
        window.onload = function() {
          setTimeout(function() {
            window.print();
          }, 400);
        };
      </script>
    `
        : ''
    }
  </body>
</html>`;
}

export type BatchPrintMode = 'frente' | 'verso' | 'ambos';

export interface CarteirinhaBatchHtmlOptions {
  optionsList: CarteirinhaPrintOptions[];
  mode?: BatchPrintMode;
  config?: CarteirinhaConfig;
}

/**
 * Builds the combined HTML document displaying multiple selected carteirinhas.
 * Supports:
 * - 'ambos' (Frente e Verso lado a lado com linha de corte vertical)
 * - 'frente' (Somente frentes em grid fluido para corte)
 * - 'verso' (Somente versos em grid fluido para corte)
 */
export async function buildCarteirinhaBatchHtml(params: CarteirinhaBatchHtmlOptions): Promise<string> {
  const { optionsList, mode = 'ambos', config = getCarteirinhaConfig() } = params;

  const fragments: CarteirinhaCardsFragment[] = [];
  for (const opt of optionsList) {
    const frag = await buildCarteirinhaCardsFragment(opt);
    fragments.push(frag);
  }

  const styles = getCarteirinhaDocumentStyles({ config, mode });
  const modeLabel = mode === 'frente' ? 'Somente Frentes' : mode === 'verso' ? 'Somente Versos' : 'Frente e Verso';
  const totalCount = fragments.length;

  let bodyContent = '';

  if (mode === 'ambos') {
    bodyContent = `
      <div class="batch-container">
        ${fragments.map(frag => `
          <div class="batch-person-row">
            ${frag.frenteHtml}
            <div class="vertical-cut-line">
              <span class="vertical-cut-label">✂ CORTE / DOBRA</span>
            </div>
            ${frag.versoHtml}
          </div>
        `).join('')}
      </div>
    `;
  } else if (mode === 'frente') {
    bodyContent = `
      <div class="batch-fluid-grid">
        ${fragments.map(frag => frag.frenteHtml).join('')}
      </div>
    `;
  } else {
    bodyContent = `
      <div class="batch-fluid-grid">
        ${fragments.map(frag => frag.versoHtml).join('')}
      </div>
    `;
  }

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Carteirinhas Selecionadas (${totalCount}) - ${modeLabel} - ${config.textoMarcaDagua || 'ACBJJ'}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&family=JetBrains+Mono:wght@600;700;800;900&display=swap" rel="stylesheet">
    <style>
${styles}
    </style>
  </head>
  <body>
    <!-- Top Visual Control Bar (Hidden when printing) -->
    <div class="no-print" style="margin-bottom: 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; max-width: 1040px; padding: 12px 20px; background-color: #171717; border: 1px solid #333333; border-radius: 16px; box-shadow: 0 8px 24px rgba(0,0,0,0.5); box-sizing: border-box;">
      <div style="display: flex; align-items: center; gap: 12px;">
        <span style="font-size: 13px; font-weight: 800; color: #f97316; font-family: 'JetBrains Mono', monospace; text-transform: uppercase;">${totalCount} Carteirinha${totalCount > 1 ? 's' : ''}</span>
        <span style="color: #666;">•</span>
        <span style="font-size: 12px; font-weight: 700; color: #e5e5e5;">Modo: ${modeLabel}</span>
      </div>
      <div style="display: flex; align-items: center; gap: 10px;">
        <button onclick="window.print()" style="background: linear-gradient(135deg, #f97316 0%, #ea580c 100%); color: #ffffff; border: none; padding: 10px 18px; border-radius: 10px; font-weight: 800; font-size: 12.5px; font-family: 'Inter', sans-serif; cursor: pointer; display: flex; align-items: center; gap: 8px; box-shadow: 0 4px 14px rgba(249,115,22,0.35); text-transform: uppercase; letter-spacing: 0.5px;">
          ${printerSvg}
          <span>Imprimir Todas</span>
        </button>
        <button onclick="window.close()" style="background: #262626; color: #e5e5e5; border: 1px solid #404040; padding: 10px 16px; border-radius: 10px; font-weight: 700; font-size: 12.5px; font-family: 'Inter', sans-serif; cursor: pointer;">
          ✕ Fechar
        </button>
      </div>
    </div>

    ${bodyContent}
  </body>
</html>`;
}

/**
 * Opens a combined new tab with multiple carteirinhas in the chosen mode.
 * Does NOT auto-print (awaits manual click on 'Imprimir Todas').
 */
export async function openCarteirinhaBatchInNewTab(
  optionsList: CarteirinhaPrintOptions[],
  mode: BatchPrintMode = 'ambos',
  config?: CarteirinhaConfig
): Promise<void> {
  if (!optionsList || optionsList.length === 0) return;

  const html = await buildCarteirinhaBatchHtml({
    optionsList,
    mode,
    config,
  });

  const printWindow = window.open('', '_blank');
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  }
}

/**
 * Opens a clean viewer tab showing the full carteirinha (Frente + Linha de Corte/Dobra + Verso) with the IMPRIMIR button.
 * Does NOT trigger auto-print and does NOT download any file.
 */
export async function openCarteirinhaInNewTab(options: CarteirinhaPrintOptions): Promise<void> {
  const previewWindow = window.open('', '_blank');
  if (!previewWindow) {
    alert('Por favor, permita popups no seu navegador para visualizar a carteirinha.');
    return;
  }

  const html = await buildCarteirinhaPrintHtml({
    ...options,
    includePrintScript: false,
  });

  previewWindow.document.open();
  previewWindow.document.write(html);
  previewWindow.document.close();
  if (previewWindow.document) {
    previewWindow.document.title = `Carteira Virtual - ${options.user.nome}`;
  }
}

/**
 * Opens a print window using the exact shared HTML document and triggers native print.
 */
export async function printCarteirinhaInNewTab(options: CarteirinhaPrintOptions): Promise<void> {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Por favor, permita popups no seu navegador para imprimir a carteirinha.');
    return;
  }

  const html = await buildCarteirinhaPrintHtml({
    ...options,
    includePrintScript: true,
  });

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}
