/**
 * themeColorUtils.ts
 * Utilitários para gestão de cores de tema, detecção de luminosidade (WCAG/YIQ),
 * resolução dinâmica do logotipo (colorido x branco) e conversões de cores.
 */

import { THEME_COLORS } from '../components/DashboardPane';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HsvColor {
  h: number; // 0 - 360
  s: number; // 0 - 100 (%)
  v: number; // 0 - 100 (%)
}

export interface HslColor {
  h: number; // 0 - 360
  s: number; // 0 - 100 (%)
  l: number; // 0 - 100 (%)
}

/**
 * Converte Hex para RGB
 */
export function hexToRgb(hex: string): RgbColor {
  let clean = (hex || '').trim().replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  if (clean.length !== 6) {
    return { r: 249, g: 115, b: 22 }; // Fallback para laranja #f97316
  }
  const r = parseInt(clean.substring(0, 2), 16) || 0;
  const g = parseInt(clean.substring(2, 4), 16) || 0;
  const b = parseInt(clean.substring(4, 6), 16) || 0;
  return { r, g, b };
}

/**
 * Converte RGB para Hex (#RRGGBB)
 */
export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (val: number) => Math.max(0, Math.min(255, Math.round(val)));
  const toHex = (val: number) => clamp(val).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Converte RGB para HSL (Hue 0-360, Sat 0-100, Lightness 0-100)
 */
export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;

  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  const delta = max - min;

  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (delta !== 0) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);

    if (max === rNorm) {
      h = ((gNorm - bNorm) / delta) + (gNorm < bNorm ? 6 : 0);
    } else if (max === gNorm) {
      h = ((bNorm - rNorm) / delta) + 2;
    } else {
      h = ((rNorm - gNorm) / delta) + 4;
    }
    h = Math.round(h * 60);
  }

  return {
    h: Math.round(h) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

/**
 * Converte HSL para RGB
 */
export function hslToRgb(h: number, s: number, l: number): RgbColor {
  const sNorm = Math.max(0, Math.min(100, s)) / 100;
  const lNorm = Math.max(0, Math.min(100, l)) / 100;
  const hNorm = ((h % 360) + 360) % 360;

  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((hNorm / 60) % 2) - 1));
  const m = lNorm - c / 2;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (hNorm >= 0 && hNorm < 60) {
    rPrime = c;
    gPrime = x;
    bPrime = 0;
  } else if (hNorm >= 60 && hNorm < 120) {
    rPrime = x;
    gPrime = c;
    bPrime = 0;
  } else if (hNorm >= 120 && hNorm < 180) {
    rPrime = 0;
    gPrime = c;
    bPrime = x;
  } else if (hNorm >= 180 && hNorm < 240) {
    rPrime = 0;
    gPrime = x;
    bPrime = c;
  } else if (hNorm >= 240 && hNorm < 300) {
    rPrime = x;
    gPrime = 0;
    bPrime = c;
  } else {
    rPrime = c;
    gPrime = 0;
    bPrime = x;
  }

  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255),
  };
}

/**
 * Converte RGB (0-255) para HSV (0-360, 0-100, 0-100)
 */
export function rgbToHsv(r: number, g: number, b: number): HsvColor {
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;

  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rNorm) {
      h = ((gNorm - bNorm) / delta) % 6;
    } else if (max === gNorm) {
      h = (bNorm - rNorm) / delta + 2;
    } else {
      h = (rNorm - gNorm) / delta + 4;
    }
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : Math.round((delta / max) * 100);
  const v = Math.round(max * 100);

  return { h, s, v };
}

/**
 * Converte HSV para RGB
 */
export function hsvToRgb(h: number, s: number, v: number): RgbColor {
  const sNorm = s / 100;
  const vNorm = v / 100;

  const c = vNorm * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = vNorm - c;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (h >= 0 && h < 60) {
    rPrime = c;
    gPrime = x;
    bPrime = 0;
  } else if (h >= 60 && h < 120) {
    rPrime = x;
    gPrime = c;
    bPrime = 0;
  } else if (h >= 120 && h < 180) {
    rPrime = 0;
    gPrime = c;
    bPrime = x;
  } else if (h >= 180 && h < 240) {
    rPrime = 0;
    gPrime = x;
    bPrime = c;
  } else if (h >= 240 && h < 300) {
    rPrime = x;
    gPrime = 0;
    bPrime = c;
  } else {
    rPrime = c;
    gPrime = 0;
    bPrime = x;
  }

  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255),
  };
}

/**
 * Calcula a luminosidade perceptiva (fórmula YIQ / WCAG)
 * Retorna valor de 0 a 255.
 */
export function getLuminanceYiq(r: number, g: number, b: number): number {
  return (r * 299 + g * 587 + b * 114) / 1000;
}

/**
 * Determina se uma cor é considerada "muito clara".
 * Se muito clara (YIQ >= 165), o fundo exige logo colorida e texto escuro para contraste.
 * Se não for muito clara (YIQ < 165), deve-se usar a logo branca.
 */
export function isColorVeryLight(colorKeyOrHex: string): boolean {
  if (!colorKeyOrHex) return false;
  const lower = colorKeyOrHex.toLowerCase().trim();

  if (lower === 'white' || lower === '#ffffff' || lower === '#fff') {
    return true;
  }

  // Verifica se é uma chave de tema predefinida
  const preset = THEME_COLORS.find((c) => c.key === lower);
  if (preset) {
    if (preset.key === 'white') return true;
    const { r, g, b } = hexToRgb(preset.hex);
    return getLuminanceYiq(r, g, b) >= 165;
  }

  // Se for código Hexadecimal
  if (lower.startsWith('#')) {
    const { r, g, b } = hexToRgb(lower);
    return getLuminanceYiq(r, g, b) >= 165;
  }

  return false;
}

/**
 * Obtém a URL oficial do logotipo respeitando a regra de contraste:
 * - Se a cor for muito clara: usa a logo colorida (/arenadocompetidor.webp)
 * - Se não for muito clara: usa a logo branca (/logo-branca.webp)
 * - Se houver imagem customizada do applet (logoApp), mantém como prioridade
 */
export function resolveThemeLogoSrc(themeKeyOrHex: string, logoApp?: string): string {
  if (
    logoApp &&
    (logoApp.startsWith('data:image/') ||
      logoApp.startsWith('http://') ||
      logoApp.startsWith('https://') ||
      logoApp.startsWith('blob:'))
  ) {
    return logoApp;
  }

  const isLight = isColorVeryLight(themeKeyOrHex);
  return isLight ? '/arenadocompetidor.webp' : '/logo-branca.webp';
}

/**
 * Gera as cores de suporte primária, hover, secundária e contraste
 * para aplicação no DOM e estilo CSS global.
 */
export function resolveThemeColors(themeKeyOrHex: string) {
  const active = (themeKeyOrHex || 'orange').toLowerCase().trim();

  // Se for código Hex customizado (#RRGGBB)
  if (active.startsWith('#')) {
    const { r, g, b } = hexToRgb(active);
    const isLight = getLuminanceYiq(r, g, b) >= 165;

    // Calcula hover escurecendo 12% ou clareando 10%
    const factor = isLight ? 0.88 : 1.12;
    const hoverR = Math.min(255, Math.max(0, Math.round(r * factor)));
    const hoverG = Math.min(255, Math.max(0, Math.round(g * factor)));
    const hoverB = Math.min(255, Math.max(0, Math.round(b * factor)));

    // Secundária (mais escura/contrastante)
    const secFactor = 0.75;
    const secR = Math.min(255, Math.max(0, Math.round(r * secFactor)));
    const secG = Math.min(255, Math.max(0, Math.round(g * secFactor)));
    const secB = Math.min(255, Math.max(0, Math.round(b * secFactor)));

    return {
      primary: active,
      primaryHover: rgbToHex(hoverR, hoverG, hoverB),
      secondary: rgbToHex(secR, secG, secB),
      secondaryHover: rgbToHex(
        Math.round(secR * 0.85),
        Math.round(secG * 0.85),
        Math.round(secB * 0.85)
      ),
      contrastText: isLight ? '#141414' : '#ffffff',
      isCustomHex: true,
      isLight,
    };
  }

  // Predefinições conhecidas
  switch (active) {
    case 'blue':
      return {
        primary: '#3b82f6',
        primaryHover: '#2563eb',
        secondary: '#1d4ed8',
        secondaryHover: '#1e40af',
        contrastText: '#ffffff',
        isCustomHex: false,
        isLight: false,
      };
    case 'emerald':
      return {
        primary: '#10b981',
        primaryHover: '#059669',
        secondary: '#047857',
        secondaryHover: '#065f46',
        contrastText: '#ffffff',
        isCustomHex: false,
        isLight: false,
      };
    case 'purple':
      return {
        primary: '#a855f7',
        primaryHover: '#9333ea',
        secondary: '#701a75',
        secondaryHover: '#4a044e',
        contrastText: '#ffffff',
        isCustomHex: false,
        isLight: false,
      };
    case 'red':
      return {
        primary: '#ef4444',
        primaryHover: '#dc2626',
        secondary: '#991b1b',
        secondaryHover: '#7f1d1d',
        contrastText: '#ffffff',
        isCustomHex: false,
        isLight: false,
      };
    case 'yellow':
      return {
        primary: '#eab308',
        primaryHover: '#ca8a04',
        secondary: '#a16207',
        secondaryHover: '#854d0e',
        contrastText: '#141414',
        isCustomHex: false,
        isLight: true,
      };
    case 'cyan':
      return {
        primary: '#06b6d4',
        primaryHover: '#0891b2',
        secondary: '#0e7490',
        secondaryHover: '#155e75',
        contrastText: '#ffffff',
        isCustomHex: false,
        isLight: false,
      };
    case 'rose':
      return {
        primary: '#f43f5e',
        primaryHover: '#e11d48',
        secondary: '#be123c',
        secondaryHover: '#9f1239',
        contrastText: '#ffffff',
        isCustomHex: false,
        isLight: false,
      };
    case 'lime':
      return {
        primary: '#84cc16',
        primaryHover: '#65a30d',
        secondary: '#4d7c0f',
        secondaryHover: '#3f6212',
        contrastText: '#141414',
        isCustomHex: false,
        isLight: true,
      };
    case 'fuchsia':
      return {
        primary: '#d946ef',
        primaryHover: '#c026d3',
        secondary: '#a21caf',
        secondaryHover: '#86198f',
        contrastText: '#ffffff',
        isCustomHex: false,
        isLight: false,
      };
    case 'white':
      return {
        primary: '#ffffff',
        primaryHover: '#e5e5e5',
        secondary: '#a3a3a3',
        secondaryHover: '#737373',
        contrastText: '#141414',
        isCustomHex: false,
        isLight: true,
      };
    case 'orange':
    default:
      return {
        primary: '#f97316',
        primaryHover: '#ea580c',
        secondary: '#dc2626',
        secondaryHover: '#b91c1c',
        contrastText: '#ffffff',
        isCustomHex: false,
        isLight: false,
      };
  }
}

/**
 * Cores básicas clássicas do seletor do Paint (grade de 48 cores)
 */
export const PAINT_BASIC_COLORS = [
  // Linha 1
  '#000000', '#7f7f7f', '#880015', '#ed1c24', '#ff7f27', '#fff200', '#22b14c', '#00a2e8', '#3f48cc', '#a349a4',
  // Linha 2
  '#ffffff', '#c3c3c3', '#b97a57', '#ffaec9', '#ffc90e', '#efe4b0', '#b5e61d', '#99d9ea', '#7092be', '#c8bfe7',
  // Linha 3 (Cores vibrantes / intermediárias)
  '#464646', '#e0e0e0', '#6b360f', '#f25081', '#f58220', '#fce840', '#00b050', '#0070c0', '#203764', '#7030a0',
  // Linha 4
  '#1b1b1b', '#9e9e9e', '#8a4b2a', '#ff6b9a', '#ff9436', '#fffa75', '#5cd65c', '#40bfff', '#5970c2', '#b366ff',
  // Linha 5
  '#101010', '#555555', '#451e06', '#d62246', '#cf5c00', '#d4be00', '#107c10', '#004e8c', '#1b2a47', '#4b1d6b',
];
