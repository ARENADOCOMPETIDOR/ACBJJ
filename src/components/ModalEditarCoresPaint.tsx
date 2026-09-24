import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, Plus, Sparkles, Check, AlertCircle } from 'lucide-react';
import {
  hexToRgb,
  rgbToHex,
  rgbToHsv,
  hsvToRgb,
  isColorVeryLight,
  PAINT_BASIC_COLORS,
} from '../utils/themeColorUtils';

interface ModalEditarCoresPaintProps {
  isOpen: boolean;
  currentColor: string;
  onClose: () => void;
  onSelectColor: (hex: string) => void;
}

const STORAGE_CUSTOM_COLORS_KEY = 'arena_custom_paint_palette';

export const ModalEditarCoresPaint: React.FC<ModalEditarCoresPaintProps> = ({
  isOpen,
  currentColor,
  onClose,
  onSelectColor,
}) => {
  // Estado de cor atual em edição
  const [rgb, setRgb] = useState(() => hexToRgb(currentColor || '#f97316'));
  const [hsv, setHsv] = useState(() => {
    const initRgb = hexToRgb(currentColor || '#f97316');
    return rgbToHsv(initRgb.r, initRgb.g, initRgb.b);
  });
  const [hexInput, setHexInput] = useState(() => {
    const initRgb = hexToRgb(currentColor || '#f97316');
    return rgbToHex(initRgb.r, initRgb.g, initRgb.b);
  });

  // Cores personalizadas salvas pelo usuário no formato Paint
  const [customColors, setCustomColors] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CUSTOM_COLORS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.slice(0, 16);
      }
    } catch (e) {
      // Ignora erro de storage
    }
    return [];
  });

  const spectrumRef = useRef<HTMLCanvasElement | null>(null);
  const luminanceBarRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSpectrum = useRef(false);
  const isDraggingLuminance = useRef(false);

  // Sincroniza cor inicial ao abrir
  useEffect(() => {
    if (isOpen) {
      const initRgb = hexToRgb(currentColor || '#f97316');
      setRgb(initRgb);
      const initHsv = rgbToHsv(initRgb.r, initRgb.g, initRgb.b);
      setHsv(initHsv);
      setHexInput(rgbToHex(initRgb.r, initRgb.g, initRgb.b));
    }
  }, [isOpen, currentColor]);

  // Atualiza representação a partir de HSV
  const updateFromHsv = useCallback((newHsv: { h: number; s: number; v: number }) => {
    setHsv(newHsv);
    const newRgb = hsvToRgb(newHsv.h, newHsv.s, newHsv.v);
    setRgb(newRgb);
    setHexInput(rgbToHex(newRgb.r, newRgb.g, newRgb.b));
  }, []);

  // Atualiza representação a partir de RGB
  const updateFromRgb = useCallback((newRgb: { r: number; g: number; b: number }) => {
    setRgb(newRgb);
    const newHsv = rgbToHsv(newRgb.r, newRgb.g, newRgb.b);
    setHsv(newHsv);
    setHexInput(rgbToHex(newRgb.r, newRgb.g, newRgb.b));
  }, []);

  // Renderiza o espectro 2D no canvas (Eixo X = Matiz 0-360, Eixo Y = Saturação/Luminosidade)
  useEffect(() => {
    const canvas = spectrumRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // Gradiente horizontal de Matiz (Hue 0 - 360)
    const hueGradient = ctx.createLinearGradient(0, 0, width, 0);
    hueGradient.addColorStop(0, '#ff0000');
    hueGradient.addColorStop(0.17, '#ffff00');
    hueGradient.addColorStop(0.33, '#00ff00');
    hueGradient.addColorStop(0.5, '#00ffff');
    hueGradient.addColorStop(0.67, '#0000ff');
    hueGradient.addColorStop(0.83, '#ff00ff');
    hueGradient.addColorStop(1, '#ff0000');

    ctx.fillStyle = hueGradient;
    ctx.fillRect(0, 0, width, height);

    // Gradiente vertical para Saturação (branco na base, cor pura no topo)
    const satGradient = ctx.createLinearGradient(0, 0, 0, height);
    satGradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
    satGradient.addColorStop(1, 'rgba(255, 255, 255, 1)');

    ctx.fillStyle = satGradient;
    ctx.fillRect(0, 0, width, height);
  }, []);

  // Handler de clique/arrasto no espectro 2D
  const handleSpectrumPointer = useCallback((e: React.PointerEvent | PointerEvent) => {
    const canvas = spectrumRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'clientX' in e ? e.clientX : (e as any).touches?.[0]?.clientX;
    const clientY = 'clientY' in e ? e.clientY : (e as any).touches?.[0]?.clientY;
    if (clientX === undefined || clientY === undefined) return;

    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));

    const hue = Math.round((x / rect.width) * 360) % 360;
    // Topo = 100% saturação, Fundo = 0% saturação (estilo Paint)
    const saturation = Math.round((1 - y / rect.height) * 100);

    updateFromHsv({ h: hue, s: saturation, v: hsv.v });
  }, [hsv.v, updateFromHsv]);

  // Handler de clique/arrasto no slider vertical de Luminosidade
  const handleLuminancePointer = useCallback((e: React.PointerEvent | PointerEvent) => {
    const bar = luminanceBarRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const clientY = 'clientY' in e ? e.clientY : (e as any).touches?.[0]?.clientY;
    if (clientY === undefined) return;

    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    // Topo = 100% brilho/valor, Fundo = 0% brilho (preto)
    const value = Math.round((1 - y / rect.height) * 100);

    updateFromHsv({ h: hsv.h, s: hsv.s, v: value });
  }, [hsv.h, hsv.s, updateFromHsv]);

  // Event listeners globais para arrasto fluido
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (isDraggingSpectrum.current) {
        handleSpectrumPointer(e);
      } else if (isDraggingLuminance.current) {
        handleLuminancePointer(e);
      }
    };

    const handlePointerUp = () => {
      isDraggingSpectrum.current = false;
      isDraggingLuminance.current = false;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [handleSpectrumPointer, handleLuminancePointer]);

  // Handler de input manual de Hex
  const handleHexChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.toUpperCase();
    setHexInput(val);
    if (/^#[0-9A-F]{6}$/i.test(val)) {
      const parsedRgb = hexToRgb(val);
      updateFromRgb(parsedRgb);
    }
  };

  // Handler de input numérico RGB
  const handleRgbChannelChange = (channel: 'r' | 'g' | 'b', valueStr: string) => {
    const num = Math.max(0, Math.min(255, parseInt(valueStr || '0', 10) || 0));
    const nextRgb = { ...rgb, [channel]: num };
    updateFromRgb(nextRgb);
  };

  // Adiciona a cor atual à paleta personalizada de 16 slots
  const handleAddCustomColor = () => {
    const currentHex = rgbToHex(rgb.r, rgb.g, rgb.b);
    setCustomColors((prev) => {
      const filtered = prev.filter((c) => c.toLowerCase() !== currentHex.toLowerCase());
      const next = [currentHex, ...filtered].slice(0, 16);
      try {
        localStorage.setItem(STORAGE_CUSTOM_COLORS_KEY, JSON.stringify(next));
      } catch (err) {
        // Ignora
      }
      return next;
    });
  };

  if (!isOpen) return null;

  const currentHex = rgbToHex(rgb.r, rgb.g, rgb.b);
  const isLight = isColorVeryLight(currentHex);

  // Posição visual do cursor no espectro
  const spectrumXPercent = (hsv.h / 360) * 100;
  const spectrumYPercent = (1 - hsv.s / 100) * 100;

  // Posição visual do ponteiro no slider de luminosidade
  const luminanceYPercent = (1 - hsv.v / 100) * 100;

  // Cor pura de base para o gradiente de luminosidade
  const pureRgb = hsvToRgb(hsv.h, hsv.s, 100);
  const pureHex = rgbToHex(pureRgb.r, pureRgb.g, pureRgb.b);

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div
        className="w-full max-w-[540px] bg-[#1c1c1c] border border-neutral-750 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-neutral-200 animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho no estilo Paint */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-800 bg-[#222222]">
          <div className="flex items-center gap-2">
            <div className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: currentHex }} />
            <h2 className="text-sm sm:text-base font-bold text-white tracking-wide">Editar cores</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo do Editor de Cores */}
        <div className="p-4 sm:p-5 space-y-4 max-h-[85vh] overflow-y-auto">
          {/* Topo: Espectro 2D + Slider de Brilho + Painel de Valores */}
          <div className="flex flex-col sm:flex-row gap-4 items-stretch">
            {/* Espectro 2D + Slider de Luminosidade */}
            <div className="flex gap-2.5 flex-1 min-h-[170px] sm:min-h-[190px]">
              {/* Espectro 2D (Matiz x Saturação) */}
              <div
                className="relative flex-1 rounded-xl overflow-hidden border border-neutral-700 shadow-inner cursor-crosshair select-none touch-none"
                onPointerDown={(e) => {
                  isDraggingSpectrum.current = true;
                  handleSpectrumPointer(e);
                }}
              >
                <canvas
                  ref={spectrumRef}
                  width={240}
                  height={190}
                  className="w-full h-full object-cover block pointer-events-none"
                />
                {/* Cursor do seletor */}
                <div
                  className="absolute w-4 h-4 rounded-full border-2 border-white shadow-[0_0_4px_rgba(0,0,0,0.9)] pointer-events-none -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
                  style={{
                    left: `${spectrumXPercent}%`,
                    top: `${spectrumYPercent}%`,
                    backgroundColor: currentHex,
                  }}
                />
              </div>

              {/* Slider de Luminosidade Vertical com Ponteiro */}
              <div
                ref={luminanceBarRef}
                className="relative w-8 rounded-xl overflow-hidden border border-neutral-700 shadow-inner cursor-ns-resize select-none touch-none"
                style={{
                  background: `linear-gradient(to bottom, #ffffff 0%, ${pureHex} 50%, #000000 100%)`,
                }}
                onPointerDown={(e) => {
                  isDraggingLuminance.current = true;
                  handleLuminancePointer(e);
                }}
              >
                {/* Indicador ponteiro estilo Paint */}
                <div
                  className="absolute left-0 right-0 h-2 bg-white border border-black shadow-md pointer-events-none -translate-y-1/2 rounded-xs"
                  style={{ top: `${luminanceYPercent}%` }}
                />
              </div>
            </div>

            {/* Coluna Direita: Código Hex + Campos RGB + Preview */}
            <div className="w-full sm:w-44 flex flex-col justify-between gap-3 bg-[#161616] p-3 rounded-xl border border-neutral-800 shrink-0">
              {/* Preview da Cor Selecionada */}
              <div className="flex items-center gap-2.5">
                <div
                  className="w-12 h-12 rounded-xl border border-white/20 shadow-md shrink-0 flex items-center justify-center overflow-hidden transition-colors"
                  style={{ backgroundColor: currentHex }}
                >
                  {/* Pequena logo miniatura para demonstrar visualmente */}
                  <img
                    src={isLight ? '/arenadocompetidor.webp' : '/logo-branca.webp'}
                    alt="Logo preview"
                    className="w-8 h-8 object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 text-left">
                  <span className="text-[10px] text-neutral-400 font-semibold block uppercase">Cor Ativa</span>
                  <span className="text-xs font-mono font-bold text-white block truncate">{currentHex}</span>
                </div>
              </div>

              {/* Campo Hexadecimal */}
              <div className="text-left">
                <label className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold block mb-1">
                  Hex
                </label>
                <input
                  type="text"
                  value={hexInput}
                  onChange={handleHexChange}
                  maxLength={7}
                  className="w-full bg-[#202020] border border-neutral-700 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-white focus:outline-none focus:border-orange-500 transition"
                  placeholder="#000000"
                />
              </div>

              {/* Campos RGB (Vermelho, Verde, Azul) */}
              <div className="space-y-1.5 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-neutral-400 font-medium">Vermelho</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgb.r}
                    onChange={(e) => handleRgbChannelChange('r', e.target.value)}
                    className="w-16 bg-[#202020] border border-neutral-700 rounded-lg px-2 py-0.5 text-xs text-right font-mono text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-neutral-400 font-medium">Verde</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgb.g}
                    onChange={(e) => handleRgbChannelChange('g', e.target.value)}
                    className="w-16 bg-[#202020] border border-neutral-700 rounded-lg px-2 py-0.5 text-xs text-right font-mono text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-neutral-400 font-medium">Azul</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgb.b}
                    onChange={(e) => handleRgbChannelChange('b', e.target.value)}
                    className="w-16 bg-[#202020] border border-neutral-700 rounded-lg px-2 py-0.5 text-xs text-right font-mono text-white focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Destaque da Regra do Logotipo solicitada pelo usuário */}
          <div
            className={`p-2.5 rounded-xl border flex items-center gap-2.5 text-left transition-colors ${
              isLight
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-blue-500/10 border-blue-500/30 text-blue-200'
            }`}
          >
            <div
              className="w-8 h-8 rounded-lg p-1 shrink-0 flex items-center justify-center border shadow-sm"
              style={{ backgroundColor: currentHex }}
            >
              <img
                src={isLight ? '/arenadocompetidor.webp' : '/logo-branca.webp'}
                alt="Logo mode"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="text-[11px] leading-tight">
              <span className="font-bold block">
                {isLight ? 'Cor Muito Clara Detectada' : 'Contraste Escuro/Médio Detectado'}
              </span>
              <span className="opacity-90">
                {isLight
                  ? 'O sistema aplicará a logo colorida (/arenadocompetidor.webp) para máximo destaque.'
                  : 'O sistema aplicará a logo branca (/logo-branca.webp) com contraste nítido.'}
              </span>
            </div>
          </div>

          {/* Grade de Cores Básicas (estilo Paint) */}
          <div className="text-left">
            <span className="text-xs font-bold text-neutral-300 block mb-2">Cores básicas</span>
            <div className="grid grid-cols-10 gap-1.5 sm:gap-2">
              {PAINT_BASIC_COLORS.map((colorHex, idx) => {
                const isSelected = currentHex.toLowerCase() === colorHex.toLowerCase();
                return (
                  <button
                    key={`${colorHex}-${idx}`}
                    type="button"
                    onClick={() => {
                      const nextRgb = hexToRgb(colorHex);
                      updateFromRgb(nextRgb);
                    }}
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full border transition cursor-pointer hover:scale-110 flex items-center justify-center ${
                      isSelected ? 'ring-2 ring-orange-500 ring-offset-2 ring-offset-[#1c1c1c] border-white' : 'border-neutral-700/60'
                    }`}
                    style={{ backgroundColor: colorHex }}
                    title={colorHex}
                  >
                    {isSelected && (
                      <Check
                        className={`w-3 h-3 ${isColorVeryLight(colorHex) ? 'text-neutral-900' : 'text-white'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cores Personalizadas salvas com botão "+" (estilo Paint) */}
          <div className="text-left pt-1">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-neutral-300">Cores personalizadas</span>
              <button
                type="button"
                onClick={handleAddCustomColor}
                className="flex items-center gap-1 text-[11px] font-bold text-orange-400 hover:text-orange-300 bg-orange-500/10 hover:bg-orange-500/20 px-2 py-0.5 rounded-md border border-orange-500/30 transition cursor-pointer"
                title="Salvar cor atual nas cores personalizadas"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar Cor
              </button>
            </div>

            <div className="grid grid-cols-8 gap-2">
              {Array.from({ length: 16 }).map((_, slotIdx) => {
                const savedHex = customColors[slotIdx];
                if (savedHex) {
                  const isSelected = currentHex.toLowerCase() === savedHex.toLowerCase();
                  return (
                    <button
                      key={`custom-${slotIdx}`}
                      type="button"
                      onClick={() => {
                        const nextRgb = hexToRgb(savedHex);
                        updateFromRgb(nextRgb);
                      }}
                      className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border transition cursor-pointer hover:scale-110 flex items-center justify-center ${
                        isSelected ? 'ring-2 ring-orange-500 ring-offset-2 ring-offset-[#1c1c1c] border-white' : 'border-neutral-700'
                      }`}
                      style={{ backgroundColor: savedHex }}
                      title={savedHex}
                    >
                      {isSelected && (
                        <Check
                          className={`w-3.5 h-3.5 ${isColorVeryLight(savedHex) ? 'text-neutral-900' : 'text-white'}`}
                        />
                      )}
                    </button>
                  );
                }

                return (
                  <button
                    key={`empty-${slotIdx}`}
                    type="button"
                    onClick={handleAddCustomColor}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-dashed border-neutral-750 hover:border-neutral-500 flex items-center justify-center text-neutral-600 hover:text-neutral-400 transition cursor-pointer"
                    title="Vazio (clique para preencher com a cor atual)"
                  >
                    <Plus className="w-3 h-3 opacity-60" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Rodapé com botões OK e Cancelar */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-neutral-800 bg-[#222222]">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 rounded-xl text-xs font-bold text-neutral-400 hover:text-white bg-[#2a2a2a] hover:bg-[#333333] border border-neutral-750 transition cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectColor(currentHex);
              onClose();
            }}
            className="py-2 px-6 rounded-xl text-xs font-bold text-white shadow-lg transition active:scale-95 cursor-pointer"
            style={{
              backgroundColor: currentHex,
              color: isLight ? '#141414' : '#ffffff',
            }}
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
};
