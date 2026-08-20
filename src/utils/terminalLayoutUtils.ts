export interface ElementStyle {
  visible: boolean;
  x: number; // e.g. percentage or px
  y: number; // e.g. percentage or px
  unitX: '%' | 'px' | 'vw' | 'vh';
  unitY: '%' | 'px' | 'vw' | 'vh';
  width?: number;
  height?: number;
  unitWidth?: '%' | 'px' | 'vw' | 'vh' | 'auto';
  unitHeight?: '%' | 'px' | 'vw' | 'vh' | 'auto';
  scale?: number; // Zoom scale multiplier e.g. 1.0 (100%), 1.5 (150%), 2.0 (200%)
  rotation?: number; // Deg e.g. 0, 90, 180
  anchor?: 'top-left' | 'top-center' | 'top-right' | 'center-left' | 'center' | 'center-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
  positionRef?: 'canvas' | 'container' | 'group';
  group?: string; // Group identifier for grouped elements
  fontFamily?: string;
  fontSize?: number; // px
  fontWeight?: 'normal' | 'bold' | '800' | '900' | string;
  fontStyle?: 'normal' | 'italic';
  letterSpacing?: string; // e.g. '0.05em'
  lineHeight?: string; // e.g. '1.2'
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  alignHorizontal?: 'left' | 'center' | 'right';
  alignVertical?: 'top' | 'center' | 'bottom';
  zIndex?: number;
  customText?: string;
  color?: string;
  bgColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  padding?: number;
  objectFit?: 'contain' | 'cover' | 'fill';
  opacity?: number;
}

export interface TerminalLayoutConfig {
  version: number;
  positionMode: 'percentage' | 'px' | 'responsive' | 'hybrid';
  presetName?: string;
  logoUrl?: string;
  unitName?: string;
  gridSnapEnabled?: boolean;
  gridSnapSize?: number;
  elements: Record<string, ElementStyle>;
  groups?: Record<string, { name: string; elementKeys: string[] }>;
}

export const STORAGE_KEY_LAYOUT = 'arena_presenca_layout_config';

export const SAFE_FONTS = [
  { label: 'Inter / Padrão', value: 'Inter, system-ui, sans-serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Helvetica', value: 'Helvetica, sans-serif' },
  { label: 'System UI', value: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Courier New / Monospaced', value: '"Courier New", Courier, monospace' },
  { label: 'Monospace Code', value: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace' },
];

export const DEFAULT_ELEMENT_STYLES: Record<string, ElementStyle> = {
  // CABEÇALHO
  header_logo: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    width: 220,
    height: 70,
    unitWidth: 'px',
    unitHeight: 'px',
    scale: 1,
    rotation: 0,
    alignHorizontal: 'center',
    zIndex: 10,
    objectFit: 'contain',
  },
  header_academyName: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: '0.12em',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    scale: 1,
    zIndex: 10,
  },
  header_unitName: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: '0.15em',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    scale: 1,
    zIndex: 10,
  },
  header_clockBox: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    width: 280,
    height: 90,
    unitWidth: 'px',
    unitHeight: 'px',
    bgColor: '#141414',
    borderColor: '#262626',
    borderWidth: 1,
    borderRadius: 20,
    padding: 12,
    alignHorizontal: 'center',
    scale: 1,
    zIndex: 10,
  },
  header_clock: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: '0.05em',
    color: '#fb923c',
    alignHorizontal: 'center',
    scale: 1,
    zIndex: 12,
  },
  header_date: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: '#a3a3a3',
    alignHorizontal: 'center',
    scale: 1,
    zIndex: 12,
  },
  header_controls: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    alignHorizontal: 'right',
    scale: 1,
    zIndex: 10,
  },
  terminalCalibrationButton: {
    visible: true,
    x: 24,
    y: 24,
    unitX: 'px',
    unitY: 'px',
    width: 120,
    height: 40,
    unitWidth: 'px',
    unitHeight: 'px',
    scale: 1,
    zIndex: 100,
    alignHorizontal: 'center',
    alignVertical: 'center',
    bgColor: '#141414',
    borderColor: '#333333',
    borderWidth: 1,
    borderRadius: 12,
    color: '#f97316',
    customText: 'CALIBRAÇÃO',
  },

  // ÁREA CENTRAL / AGUARDANDO — BOX PRINCIPAL (CONTAINER PAI REDIMENSIONÁVEL)
  stage_card: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    width: 680,
    height: 520,
    unitWidth: 'px',
    unitHeight: 'px',
    scale: 1,
    rotation: 0,
    alignHorizontal: 'center',
    alignVertical: 'center',
    bgColor: '#141414',
    borderColor: '#f97316',
    borderWidth: 2,
    borderRadius: 24,
    padding: 32,
    opacity: 1,
    zIndex: 5,
  },
  stage_badge: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: '0.2em',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  stage_title: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  stage_scannerIcon: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    width: 100,
    height: 100,
    unitWidth: 'px',
    unitHeight: 'px',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  stage_waitingTitle: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  stage_subtitle: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 14,
    fontWeight: 'normal',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  stage_scannerInput: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    width: 100,
    unitWidth: '%',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: 18,
    alignHorizontal: 'center',
    zIndex: 10,
  },
  manualCardInput: {
    visible: true,
    x: 0,
    y: 0,
    unitX: 'px',
    unitY: 'px',
    width: 672,
    height: 120,
    unitWidth: 'px',
    unitHeight: 'auto',
    scale: 1,
    zIndex: 15,
    alignHorizontal: 'center',
    bgColor: '#141414',
    borderColor: '#262626',
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    color: '#fb923c',
    fontSize: 15,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    customText: 'DIGITE O CARD ID',
  },

  // IDENTIFICANDO
  ident_title: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 26,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  ident_subtitle: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 14,
    alignHorizontal: 'center',
    zIndex: 10,
  },

  // REGISTRANDO
  reg_title: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 26,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  reg_subtitle: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 14,
    alignHorizontal: 'center',
    zIndex: 10,
  },

  // SUCESSO
  success_badge: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  success_photo: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    width: 112,
    height: 112,
    unitWidth: 'px',
    unitHeight: 'px',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  success_userName: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 22,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'left',
    zIndex: 10,
  },
  success_userType: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    alignHorizontal: 'left',
    zIndex: 10,
  },
  success_belt: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 13,
    fontWeight: 'bold',
    alignHorizontal: 'left',
    zIndex: 10,
  },
  success_entryTime: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: 12,
    fontWeight: 'bold',
    alignHorizontal: 'left',
    zIndex: 10,
  },
  success_entryDate: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: 12,
    fontWeight: 'bold',
    alignHorizontal: 'right',
    zIndex: 10,
  },
  success_message: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 14,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },

  // ERRO
  error_badge: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 20,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  error_title: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 22,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  error_message: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 14,
    alignHorizontal: 'center',
    zIndex: 10,
  },

  // DUPLICIDADE
  dup_badge: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 20,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  dup_userName: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 22,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  dup_message: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 14,
    fontWeight: 'bold',
    alignHorizontal: 'center',
    zIndex: 10,
  },

  // ERRO DE BANCO
  dberror_badge: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 20,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  dberror_title: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 20,
    fontWeight: '900',
    textTransform: 'uppercase',
    alignHorizontal: 'center',
    zIndex: 10,
  },
  dberror_message: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 14,
    alignHorizontal: 'center',
    zIndex: 10,
  },

  // RODAPÉ
  footer_terminalBadge: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: 11,
    alignHorizontal: 'left',
    zIndex: 10,
  },
  footer_connectionBadge: {
    visible: true,
    x: 0,
    y: 0,
    unitX: '%',
    unitY: '%',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: 11,
    alignHorizontal: 'right',
    zIndex: 10,
  },
};

export const DEFAULT_TERMINAL_LAYOUT_CONFIG: TerminalLayoutConfig = {
  version: 1,
  positionMode: 'responsive',
  presetName: 'Padrão Portaria',
  elements: DEFAULT_ELEMENT_STYLES,
};

export function getTerminalLayoutFromLocalStorage(): TerminalLayoutConfig {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_LAYOUT);
    if (saved) {
      const parsed = JSON.parse(saved);
      return mergeWithDefaults(parsed);
    }
  } catch (e) {
    console.warn('Erro ao ler layout do terminal do localStorage:', e);
  }
  return DEFAULT_TERMINAL_LAYOUT_CONFIG;
}

export function mergeWithDefaults(partialConfig: Partial<TerminalLayoutConfig>): TerminalLayoutConfig {
  const mergedElements: Record<string, ElementStyle> = {};

  // Ensure every default key is present
  Object.keys(DEFAULT_ELEMENT_STYLES).forEach((key) => {
    const baseDefault = DEFAULT_ELEMENT_STYLES[key];
    const userElem: Partial<ElementStyle> = partialConfig.elements?.[key] || {};
    mergedElements[key] = {
      ...baseDefault,
      ...userElem,
      scale: userElem.scale ?? baseDefault.scale ?? 1,
      rotation: userElem.rotation ?? baseDefault.rotation ?? 0,
      anchor: userElem.anchor ?? baseDefault.anchor ?? 'top-left',
      positionRef: userElem.positionRef ?? baseDefault.positionRef ?? 'canvas',
    };
  });

  // Include any extra keys if present
  if (partialConfig.elements) {
    Object.keys(partialConfig.elements).forEach((key) => {
      if (!mergedElements[key]) {
        const userElem: Partial<ElementStyle> = partialConfig.elements[key] || {};
        mergedElements[key] = {
          x: userElem.x ?? 0,
          y: userElem.y ?? 0,
          unitX: userElem.unitX ?? 'px',
          unitY: userElem.unitY ?? 'px',
          visible: userElem.visible ?? true,
          ...userElem,
          scale: userElem.scale ?? 1,
          rotation: userElem.rotation ?? 0,
          anchor: userElem.anchor ?? 'top-left',
          positionRef: userElem.positionRef ?? 'canvas',
        };
      }
    });
  }

  return {
    version: partialConfig.version || 1,
    positionMode: partialConfig.positionMode || 'responsive',
    presetName: partialConfig.presetName || 'Personalizado',
    logoUrl: partialConfig.logoUrl,
    unitName: partialConfig.unitName,
    gridSnapEnabled: partialConfig.gridSnapEnabled ?? true,
    gridSnapSize: partialConfig.gridSnapSize ?? 10,
    elements: mergedElements,
    groups: partialConfig.groups || {},
  };
}

export async function fetchTerminalLayoutFromApi(): Promise<TerminalLayoutConfig> {
  try {
    const res = await fetch('/api/cloudsql/terminal-layout');
    if (res.ok) {
      const data = await res.json();
      if (data && data.config) {
        const fullConfig = mergeWithDefaults(data.config);
        localStorage.setItem(STORAGE_KEY_LAYOUT, JSON.stringify(fullConfig));
        return fullConfig;
      }
    }
  } catch (e) {
    console.warn('Erro ao buscar layout no Cloud SQL:', e);
  }
  return getTerminalLayoutFromLocalStorage();
}

export async function saveTerminalLayoutToApi(config: TerminalLayoutConfig): Promise<boolean> {
  const fullConfig = mergeWithDefaults(config);
  
  // Always update localStorage first for fast offline cache
  try {
    localStorage.setItem(STORAGE_KEY_LAYOUT, JSON.stringify(fullConfig));
    window.dispatchEvent(new Event('arena_terminal_layout_updated'));
  } catch (e) {
    console.warn('Erro ao salvar no localStorage:', e);
  }

  try {
    const res = await fetch('/api/cloudsql/terminal-layout/save', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ config: fullConfig }),
    });

    if (!res.ok) {
      // Fallback via update-state endpoint
      const fallbackRes = await fetch('/api/update-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: 'terminal_presenca_layout',
          data: fullConfig,
        }),
      });
      return fallbackRes.ok;
    }

    return true;
  } catch (err) {
    console.error('Erro ao salvar layout do terminal no backend:', err);
    return true; // Saved locally at least
  }
}

/**
 * Normaliza e formata a digitação manual de forma não destrutiva, suportando:
 * - CARD ID: CARD-XXXX-XXXX
 * - AUTH CODE: ACBJJ-XXXX-XXXX
 * - CPF: 000.000.000-00 ou 11 dígitos
 * - REGISTRO: ACBJJ2026...
 * - ID numérico ou textual: 1, 123, user-1, etc.
 */
export function maskCardId(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (!trimmed) return '';

  const upper = input.toUpperCase();

  // If typing CARD ID format (starts with CARD or is being typed as CARD...)
  if (upper.startsWith('CARD')) {
    const clean = upper.replace(/[^A-Z0-9]/g, '');
    const prefix = 'CARD';
    const rest = clean.slice(4, 12);
    let result = prefix;
    if (rest.length > 0) {
      result += '-' + rest.slice(0, 4);
      if (rest.length > 4) {
        result += '-' + rest.slice(4, 8);
      }
    } else if (clean === 'CARD' && input.endsWith('-')) {
      result += '-';
    }
    return result;
  }

  // If typing Auth Code format (starts with ACBJJ-)
  if (upper.startsWith('ACBJJ-') || (upper.startsWith('ACBJJ') && upper.length > 5 && upper[5] !== '2')) {
    const clean = upper.replace(/[^A-Z0-9]/g, '');
    const prefix = 'ACBJJ';
    const rest = clean.slice(5, 13);
    let result = prefix;
    if (rest.length > 0) {
      result += '-' + rest.slice(0, 4);
      if (rest.length > 4) {
        result += '-' + rest.slice(4, 8);
      }
    }
    return result;
  }

  // If typing only digits with length between 10 and 11, could format as CPF
  const digitsOnly = input.replace(/\D/g, '');
  if (/^\d{11}$/.test(digitsOnly) && !input.includes('-') && !input.includes('.')) {
    return digitsOnly.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  }

  // Default non-destructive: keep what user typed/pasted
  return input;
}

/**
 * Valida se o formato do identificador é válido (CARD ID, AUTH CODE, REGISTRO, CPF, ID ou Token).
 */
export function isValidCardIdFormat(cardId: string): boolean {
  if (!cardId) return false;
  const clean = cardId.trim();
  if (clean.length < 1) return false;

  // Standard CARD-XXXX-XXXX
  if (/^CARD-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(clean)) return true;
  // Auth Code ACBJJ-XXXX-XXXX
  if (/^ACBJJ-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(clean)) return true;
  // Registro ACBJJ...
  if (/^ACBJJ[0-9]{4,}/i.test(clean)) return true;
  // CPF format or 11 digits
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 11) return true;
  // Numeric ID or alphanumeric code
  if (clean.length >= 1) return true;

  return false;
}

