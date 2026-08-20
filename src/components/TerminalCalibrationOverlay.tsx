import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Grid,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Sliders,
  Eye,
  EyeOff,
  RotateCcw,
  Ruler,
  Crosshair,
  Monitor,
  Tablet,
  Laptop,
  AlignCenter,
  AlignLeft,
  AlignRight,
  MoveHorizontal,
  MoveVertical,
  ChevronDown,
  Check,
  Smartphone,
} from 'lucide-react';

export interface ResolutionPreset {
  id: string;
  label: string;
  width: number | string;
  height: number | string;
  aspectRatio?: string;
  deviceType: 'monitor' | 'notebook' | 'tablet' | 'custom';
}

export const RESOLUTION_PRESETS: Record<string, ResolutionPreset> = {
  '1920x1080': {
    id: '1920x1080',
    label: '1920 × 1080 (Monitor Full HD)',
    width: 1920,
    height: 1080,
    aspectRatio: '16/9',
    deviceType: 'monitor',
  },
  '1366x768': {
    id: '1366x768',
    label: '1366 × 768 (Notebook)',
    width: 1366,
    height: 768,
    aspectRatio: '16/9',
    deviceType: 'notebook',
  },
  '1280x720': {
    id: '1280x720',
    label: '1280 × 720 (HD Monitor)',
    width: 1280,
    height: 720,
    aspectRatio: '16/9',
    deviceType: 'monitor',
  },
  '2560x1440': {
    id: '2560x1440',
    label: '2560 × 1440 (Monitor 2K)',
    width: 2560,
    height: 1440,
    aspectRatio: '16/9',
    deviceType: 'monitor',
  },
  '1024x768': {
    id: '1024x768',
    label: '1024 × 768 (Tablet Horizontal)',
    width: 1024,
    height: 768,
    aspectRatio: '4/3',
    deviceType: 'tablet',
  },
  '768x1024': {
    id: '768x1024',
    label: '768 × 1024 (Tablet Vertical)',
    width: 768,
    height: 1024,
    aspectRatio: '3/4',
    deviceType: 'tablet',
  },
  full: {
    id: 'full',
    label: 'Adaptável (100% da Tela)',
    width: '100%',
    height: '100%',
    deviceType: 'custom',
  },
};

export const GRID_SIZE_OPTIONS = [1, 5, 10, 20, 50, 100];
export const PREVIEW_ZOOM_OPTIONS = [0.4, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 2.5];

/**
 * High-precision SVG Grid Overlay Mesh
 */
export const TerminalGridMeshOverlay: React.FC<{
  gridSize: number;
  opacity?: number;
}> = ({ gridSize, opacity = 0.35 }) => {
  const patternIdMinor = useMemo(() => `gridPatternMinor_${gridSize}`, [gridSize]);
  const patternIdMajor = useMemo(() => `gridPatternMajor_${gridSize}`, [gridSize]);

  const majorMultiplier = gridSize <= 5 ? 10 : 5;
  const majorSize = gridSize * majorMultiplier;

  return (
    <div className="absolute inset-0 pointer-events-none z-10 overflow-hidden" style={{ opacity }}>
      <svg className="w-full h-full" width="100%" height="100%">
        <defs>
          <pattern id={patternIdMinor} width={gridSize} height={gridSize} patternUnits="userSpaceOnUse">
            <path d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`} fill="none" stroke="#f97316" strokeWidth="0.5" strokeDasharray={gridSize === 1 ? 'none' : '2 2'} />
          </pattern>
          <pattern id={patternIdMajor} width={majorSize} height={majorSize} patternUnits="userSpaceOnUse">
            <rect width={majorSize} height={majorSize} fill={`url(#${patternIdMinor})`} />
            <path d={`M ${majorSize} 0 L 0 0 0 ${majorSize}`} fill="none" stroke="#ea580c" strokeWidth="1.2" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternIdMajor})`} />
      </svg>
    </div>
  );
};

/**
 * Center Alignment Guides (Horizontal & Vertical 50% Lines)
 */
export const TerminalCenterGuides: React.FC = () => {
  return (
    <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
      {/* HORIZONTAL CENTER LINE (y = 50%) */}
      <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-0.5 bg-gradient-to-r from-orange-500/20 via-orange-500 to-orange-500/20 shadow-[0_0_12px_#f97316] flex items-center justify-between px-3">
        <span className="bg-orange-500 text-black text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded shadow tracking-wider">
          EIXO H (50%)
        </span>
        <span className="bg-orange-500 text-black text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded shadow tracking-wider">
          CENTRO VERTICAL
        </span>
      </div>

      {/* VERTICAL CENTER LINE (x = 50%) */}
      <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-gradient-to-b from-orange-500/20 via-orange-500 to-orange-500/20 shadow-[0_0_12px_#f97316] flex flex-col justify-between py-3 items-center">
        <span className="bg-orange-500 text-black text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded shadow tracking-wider whitespace-nowrap">
          EIXO V (50%)
        </span>
        <span className="bg-orange-500 text-black text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded shadow tracking-wider whitespace-nowrap">
          CENTRO HORIZONTAL
        </span>
      </div>
    </div>
  );
};

/**
 * Pixel Rulers Component along Top and Left edges
 */
export const TerminalPixelRulers: React.FC<{
  widthPx?: number;
  heightPx?: number;
}> = ({ widthPx = 1920, heightPx = 1080 }) => {
  const horizontalTicks = useMemo(() => {
    const ticks = [];
    const step = 50;
    const max = Math.max(widthPx, 2560);
    for (let x = 0; x <= max; x += step) {
      ticks.push(x);
    }
    return ticks;
  }, [widthPx]);

  const verticalTicks = useMemo(() => {
    const ticks = [];
    const step = 50;
    const max = Math.max(heightPx, 1440);
    for (let y = 0; y <= max; y += step) {
      ticks.push(y);
    }
    return ticks;
  }, [heightPx]);

  return (
    <div className="absolute inset-0 pointer-events-none z-20 select-none overflow-hidden">
      {/* TOP HORIZONTAL RULER */}
      <div className="absolute top-0 left-0 right-0 h-6 bg-[#0d0d0d]/95 border-b border-orange-500/50 flex items-end overflow-hidden font-mono text-[9px] text-orange-400 backdrop-blur-sm">
        {horizontalTicks.map((x) => (
          <div
            key={`h-${x}`}
            className="absolute bottom-0 border-l border-orange-500/40 flex flex-col justify-between pl-0.5 h-full"
            style={{ left: `${x}px` }}
          >
            <span className={`leading-none pt-0.5 ${x % 100 === 0 ? 'font-black text-white text-[9px]' : 'text-[7px] text-orange-400/80'}`}>
              {x % 100 === 0 ? `${x}px` : ''}
            </span>
            <div className={`w-px bg-orange-500 ${x % 100 === 0 ? 'h-3 bg-orange-400' : 'h-1.5 opacity-60'}`} />
          </div>
        ))}
      </div>

      {/* LEFT VERTICAL RULER */}
      <div className="absolute top-0 bottom-0 left-0 w-6 bg-[#0d0d0d]/95 border-r border-orange-500/50 flex flex-col overflow-hidden font-mono text-[9px] text-orange-400 backdrop-blur-sm">
        {verticalTicks.map((y) => (
          <div
            key={`v-${y}`}
            className="absolute left-0 border-t border-orange-500/40 flex items-center justify-between w-full"
            style={{ top: `${y}px` }}
          >
            <span className={`leading-none pl-0.5 ${y % 100 === 0 ? 'font-black text-white text-[8px]' : 'text-[7px] text-orange-400/80'}`}>
              {y % 100 === 0 ? y : ''}
            </span>
            <div className={`h-px bg-orange-500 ${y % 100 === 0 ? 'w-3 bg-orange-400' : 'w-1.5 opacity-60'}`} />
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Top Badge displaying Viewport Resolution Bounds
 */
export const TerminalResolutionBadge: React.FC<{
  resolutionKey: string;
  zoom: number;
}> = ({ resolutionKey, zoom }) => {
  const preset = RESOLUTION_PRESETS[resolutionKey] || RESOLUTION_PRESETS['1920x1080'];
  return (
    <div className="absolute top-8 right-6 z-30 pointer-events-none flex items-center gap-2 bg-[#121212]/90 border border-orange-500/40 px-3 py-1.5 rounded-xl shadow-xl text-[10px] font-mono text-white backdrop-blur-md">
      <Monitor className="w-3.5 h-3.5 text-orange-500 animate-pulse" />
      <span className="text-orange-400 font-bold uppercase">ÁREA ÚTIL DA PRÉVIA:</span>
      <span className="font-black text-white">{typeof preset.width === 'number' ? `${preset.width} × ${preset.height} px` : preset.label}</span>
      {preset.aspectRatio && (
        <span className="bg-orange-500/20 text-orange-300 px-1.5 py-0.5 rounded text-[9px] font-bold border border-orange-500/30">
          {preset.aspectRatio}
        </span>
      )}
      <span className="text-neutral-400 border-l border-neutral-800 pl-2">ZOOM: <strong className="text-amber-400">{Math.round(zoom * 100)}%</strong></span>
    </div>
  );
};

/**
 * Calibration Mirror Toolbar Component
 */
export interface TerminalCalibrationToolbarProps {
  showGrid: boolean;
  onToggleGrid: () => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  gridSize: number;
  onChangeGridSize: (size: number) => void;
  showCenterGuides: boolean;
  onToggleCenterGuides: () => void;
  showRulers: boolean;
  onToggleRulers: () => void;
  previewZoom: number;
  onChangePreviewZoom: (zoom: number) => void;
  resolutionKey: string;
  onChangeResolutionKey: (key: string) => void;
  onCenterCanvasH?: () => void;
  onCenterCanvasV?: () => void;
  onResetView: () => void;
  isStandalonePreview?: boolean;
  onToggleToolsVisible?: () => void;
  toolsVisible?: boolean;
}

export const TerminalCalibrationToolbar: React.FC<TerminalCalibrationToolbarProps> = ({
  showGrid,
  onToggleGrid,
  snapEnabled,
  onToggleSnap,
  gridSize,
  onChangeGridSize,
  showCenterGuides,
  onToggleCenterGuides,
  showRulers,
  onToggleRulers,
  previewZoom,
  onChangePreviewZoom,
  resolutionKey,
  onChangeResolutionKey,
  onCenterCanvasH,
  onCenterCanvasV,
  onResetView,
  isStandalonePreview,
  onToggleToolsVisible,
  toolsVisible = true,
}) => {
  const [isResDropdownOpen, setIsResDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or ESC key
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsResDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsResDropdownOpen(false);
      }
    };

    if (isResDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isResDropdownOpen]);

  const activePreset = RESOLUTION_PRESETS[resolutionKey] || RESOLUTION_PRESETS['1920x1080'];

  const getDeviceIcon = (type: string) => {
    switch (type) {
      case 'notebook':
        return <Laptop className="w-3.5 h-3.5 text-orange-400" />;
      case 'tablet':
        return <Tablet className="w-3.5 h-3.5 text-orange-400" />;
      case 'monitor':
        return <Monitor className="w-3.5 h-3.5 text-orange-400" />;
      default:
        return <Sliders className="w-3.5 h-3.5 text-orange-400" />;
    }
  };

  return (
    <div className="bg-[#141414] border-b border-neutral-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs text-white z-50 shadow-2xl shrink-0 select-none relative">
      {/* TITLE / BADGE */}
      <div className="flex items-center gap-2">
        <div className="p-1.5 bg-orange-500/20 text-orange-500 border border-orange-500/40 rounded-xl shrink-0">
          <Sliders className="w-4 h-4" />
        </div>
        <div>
          <span className="text-[11px] font-black uppercase tracking-wider text-white flex items-center gap-1.5">
            CALIBRAÇÃO E VISUALIZAÇÃO DO TERMINAL
          </span>
          <p className="text-[9px] text-orange-400/90 font-mono">
            Ferramentas de alinhamento em tempo real (Não afetam o layout salvo)
          </p>
        </div>
      </div>

      {/* CONTROLS CLUSTER */}
      <div className="flex flex-wrap items-center gap-2">
        {/* GRID TOGGLE & SCALE */}
        <div className="flex items-center gap-1 bg-[#0a0a0a] px-2 py-1 rounded-xl border border-neutral-800">
          <button
            type="button"
            onClick={onToggleGrid}
            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold uppercase flex items-center gap-1 transition cursor-pointer ${
              showGrid ? 'bg-orange-500 text-black shadow' : 'bg-neutral-800 text-neutral-400 hover:text-white'
            }`}
            title="Mostrar / Ocultar Grade na Prévia"
          >
            <Grid className="w-3.5 h-3.5" />
            <span>GRID {showGrid ? 'ON' : 'OFF'}</span>
          </button>

          <select
            value={gridSize}
            onChange={(e) => onChangeGridSize(parseInt(e.target.value, 10))}
            className="bg-neutral-900 border border-neutral-700 text-orange-400 font-mono text-[10px] font-bold rounded px-1.5 py-1 outline-none cursor-pointer"
            title="Selecionar Tamanho da Grade (px)"
          >
            {GRID_SIZE_OPTIONS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}px
              </option>
            ))}
          </select>
        </div>

        {/* SNAP GRID TOGGLE */}
        <div className="flex items-center gap-1 bg-[#0a0a0a] px-2 py-1 rounded-xl border border-neutral-800">
          <span className="text-[9px] font-bold text-neutral-400 uppercase">SNAP:</span>
          <button
            type="button"
            onClick={onToggleSnap}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition ${
              snapEnabled ? 'bg-emerald-500 text-black shadow' : 'bg-neutral-800 text-neutral-500'
            }`}
            title="Ativar/Desativar Snap no Grid durante movimentação"
          >
            {snapEnabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* CENTER GUIDES TOGGLE */}
        <button
          type="button"
          onClick={onToggleCenterGuides}
          className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase flex items-center gap-1.5 border transition cursor-pointer ${
            showCenterGuides
              ? 'bg-orange-500/20 text-orange-400 border-orange-500/50'
              : 'bg-[#0a0a0a] text-neutral-400 border-neutral-800 hover:text-white'
          }`}
          title="Linhas Centrais Vertical e Horizontal"
        >
          <Crosshair className="w-3.5 h-3.5 text-orange-500" />
          <span>CENTRO</span>
        </button>

        {/* RULERS TOGGLE */}
        <button
          type="button"
          onClick={onToggleRulers}
          className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase flex items-center gap-1.5 border transition cursor-pointer ${
            showRulers
              ? 'bg-orange-500/20 text-orange-400 border-orange-500/50'
              : 'bg-[#0a0a0a] text-neutral-400 border-neutral-800 hover:text-white'
          }`}
          title="Ativar / Ocultar Réguas em Pixels"
        >
          <Ruler className="w-3.5 h-3.5 text-orange-500" />
          <span>RÉGUAS</span>
        </button>

        {/* CUSTOM INTERACTIVE RESOLUTION SELECTOR DROPDOWN */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsResDropdownOpen((prev) => !prev)}
            className="flex items-center gap-1.5 bg-[#0a0a0a] hover:bg-neutral-900 px-2.5 py-1.5 rounded-xl border border-neutral-800 hover:border-orange-500/50 transition cursor-pointer group"
            title="Clique para escolher a resolução da tela/viewport do Terminal"
          >
            {getDeviceIcon(activePreset.deviceType)}
            <span className="text-[9px] font-bold text-neutral-400 uppercase hidden sm:inline">TELA:</span>
            <span className="font-mono text-[10px] font-bold text-white group-hover:text-orange-400 max-w-[170px] truncate">
              {activePreset.label}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-neutral-400 group-hover:text-orange-400 transition-transform duration-200 ${
                isResDropdownOpen ? 'rotate-180 text-orange-400' : ''
              }`}
            />
          </button>

          {/* FLOATING POPOVER MENU */}
          {isResDropdownOpen && (
            <div className="absolute top-full mt-1.5 left-0 min-w-[300px] sm:min-w-[340px] bg-[#161616] border border-neutral-700 rounded-2xl shadow-2xl z-[9999] p-2 space-y-1 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100">
              <div className="px-2.5 py-1.5 border-b border-neutral-800 mb-1 flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-400 flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5" />
                  RESOLUÇÃO DO TERMINAL
                </span>
                <span className="text-[9px] text-neutral-500 font-mono">Viewport Real</span>
              </div>

              <div className="max-h-72 overflow-y-auto space-y-1 pr-1">
                {Object.values(RESOLUTION_PRESETS).map((preset) => {
                  const isSelected = preset.id === resolutionKey;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onChangeResolutionKey(preset.id);
                        setIsResDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between p-2 rounded-xl text-left transition cursor-pointer ${
                        isSelected
                          ? 'bg-orange-500/20 border border-orange-500/50 text-white font-black'
                          : 'hover:bg-neutral-800 text-neutral-300 hover:text-white border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`p-1.5 rounded-lg shrink-0 ${
                            isSelected ? 'bg-orange-500 text-black' : 'bg-neutral-900 text-neutral-400'
                          }`}
                        >
                          {getDeviceIcon(preset.deviceType)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-white truncate leading-tight">{preset.label}</p>
                          <p className="text-[9px] text-neutral-400 font-mono mt-0.5">
                            {typeof preset.width === 'number'
                              ? `${preset.width} × ${preset.height} px`
                              : 'Adaptável 100%'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        {preset.aspectRatio && (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded font-mono ${
                              isSelected
                                ? 'bg-orange-500 text-black'
                                : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                            }`}
                          >
                            {preset.aspectRatio}
                          </span>
                        )}
                        {isSelected && <Check className="w-4 h-4 text-orange-400" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* PREVIEW ZOOM CONTROLS */}
        <div className="flex items-center gap-1 bg-[#0a0a0a] px-2 py-1 rounded-xl border border-neutral-800">
          <span className="text-[9px] font-bold text-neutral-400 uppercase hidden sm:inline">ZOOM:</span>
          <button
            type="button"
            onClick={() => {
              const currIdx = PREVIEW_ZOOM_OPTIONS.indexOf(previewZoom);
              if (currIdx > 0) onChangePreviewZoom(PREVIEW_ZOOM_OPTIONS[currIdx - 1]);
              else onChangePreviewZoom(Math.max(0.4, Math.round((previewZoom - 0.1) * 10) / 10));
            }}
            className="p-1 text-neutral-400 hover:text-white cursor-pointer"
            title="Reduzir Zoom da Prévia"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] font-black text-amber-400 min-w-[38px] text-center">
            {previewZoom === 0 ? 'FIT' : `${Math.round(previewZoom * 100)}%`}
          </span>
          <button
            type="button"
            onClick={() => {
              const currIdx = PREVIEW_ZOOM_OPTIONS.indexOf(previewZoom);
              if (currIdx >= 0 && currIdx < PREVIEW_ZOOM_OPTIONS.length - 1) {
                onChangePreviewZoom(PREVIEW_ZOOM_OPTIONS[currIdx + 1]);
              } else {
                onChangePreviewZoom(Math.min(2.5, Math.round((previewZoom + 0.1) * 10) / 10));
              }
            }}
            className="p-1 text-neutral-400 hover:text-white cursor-pointer"
            title="Aumentar Zoom da Prévia"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangePreviewZoom(0)}
            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer transition ${
              previewZoom === 0 ? 'bg-orange-500 text-black shadow' : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
            }`}
            title="Ajustar Automaticamente à Área Disponível (Fit)"
          >
            FIT
          </button>
          <button
            type="button"
            onClick={() => onChangePreviewZoom(1.0)}
            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer transition ${
              previewZoom === 1.0 ? 'bg-orange-500 text-black shadow' : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
            }`}
            title="Redefinir Zoom para 100%"
          >
            100%
          </button>
        </div>

        {/* ALIGNMENT ACTIONS FOR EDITOR */}
        {onCenterCanvasH && (
          <button
            type="button"
            onClick={onCenterCanvasH}
            className="px-2 py-1 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 rounded-lg text-[9px] font-bold uppercase flex items-center gap-1 cursor-pointer"
            title="Centralizar Elementos Selecionados na Horizontal da Tela"
          >
            <MoveHorizontal className="w-3 h-3" />
            <span>CENTRO H</span>
          </button>
        )}
        {onCenterCanvasV && (
          <button
            type="button"
            onClick={onCenterCanvasV}
            className="px-2 py-1 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 rounded-lg text-[9px] font-bold uppercase flex items-center gap-1 cursor-pointer"
            title="Centralizar Elementos Selecionados na Vertical da Tela"
          >
            <MoveVertical className="w-3 h-3" />
            <span>CENTRO V</span>
          </button>
        )}

        {/* RESET VIEW */}
        <button
          type="button"
          onClick={onResetView}
          className="p-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-400 hover:text-white rounded-xl transition cursor-pointer text-[10px] font-bold flex items-center gap-1"
          title="Redefinir Ferramentas de Visualização para o Padrão"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">REDEFINIR</span>
        </button>

        {/* STANDALONE HIDE TOOLS TOGGLE */}
        {isStandalonePreview && onToggleToolsVisible && (
          <button
            type="button"
            onClick={onToggleToolsVisible}
            className="px-3 py-1 bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 rounded-xl text-[10px] font-black uppercase flex items-center gap-1.5 cursor-pointer ml-1"
            title="Ocultar Ferramentas (Visualizar Terminal Limpo)"
          >
            <EyeOff className="w-3.5 h-3.5 text-red-400" />
            <span>MODO LIMPO</span>
          </button>
        )}
      </div>
    </div>
  );
};
