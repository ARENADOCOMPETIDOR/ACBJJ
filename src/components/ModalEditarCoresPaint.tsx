import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Check } from 'lucide-react';
import {
  hexToRgb,
  rgbToHex,
  rgbToHsl,
  hslToRgb,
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
  // Estado RGB da cor selecionada
  const [rgb, setRgb] = useState(() => hexToRgb(currentColor || '#f97316'));

  // Estado HSL (Hue: 0-360, Sat: 0-100%, Light: 0-100%)
  const [hsl, setHsl] = useState(() => {
    const initRgb = hexToRgb(currentColor || '#f97316');
    return rgbToHsl(initRgb.r, initRgb.g, initRgb.b);
  });

  // Campo de texto Hex
  const [hexInput, setHexInput] = useState(() => {
    const initRgb = hexToRgb(currentColor || '#f97316');
    return rgbToHex(initRgb.r, initRgb.g, initRgb.b);
  });

  // Cores personalizadas do usuário (16 slots do Paint)
  const [customColors, setCustomColors] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CUSTOM_COLORS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.slice(0, 16);
      }
    } catch (e) {
      // Ignora erro
    }
    return [];
  });

  const spectrumBoxRef = useRef<HTMLDivElement | null>(null);
  const luminanceBarRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSpectrum = useRef(false);
  const isDraggingLuminance = useRef(false);

  // Sincroniza cor ao abrir o modal
  useEffect(() => {
    if (isOpen) {
      const initRgb = hexToRgb(currentColor || '#f97316');
      setRgb(initRgb);
      const initHsl = rgbToHsl(initRgb.r, initRgb.g, initRgb.b);
      setHsl(initHsl);
      setHexInput(rgbToHex(initRgb.r, initRgb.g, initRgb.b));
    }
  }, [isOpen, currentColor]);

  // Atualiza representação a partir de HSL
  const updateFromHsl = useCallback((newHsl: { h: number; s: number; l: number }) => {
    const clampedHsl = {
      h: ((newHsl.h % 360) + 360) % 360,
      s: Math.max(0, Math.min(100, newHsl.s)),
      l: Math.max(0, Math.min(100, newHsl.l)),
    };
    setHsl(clampedHsl);
    const newRgb = hslToRgb(clampedHsl.h, clampedHsl.s, clampedHsl.l);
    setRgb(newRgb);
    setHexInput(rgbToHex(newRgb.r, newRgb.g, newRgb.b));
  }, []);

  // Atualiza representação a partir de RGB
  const updateFromRgb = useCallback((newRgb: { r: number; g: number; b: number }) => {
    const clampedRgb = {
      r: Math.max(0, Math.min(255, Math.round(newRgb.r))),
      g: Math.max(0, Math.min(255, Math.round(newRgb.g))),
      b: Math.max(0, Math.min(255, Math.round(newRgb.b))),
    };
    setRgb(clampedRgb);
    const newHsl = rgbToHsl(clampedRgb.r, clampedRgb.g, clampedRgb.b);
    setHsl(newHsl);
    setHexInput(rgbToHex(clampedRgb.r, clampedRgb.g, clampedRgb.b));
  }, []);

  // Handler de clique/arrasto no espectro de cores 2D (Eixo X = Matiz, Eixo Y = Saturação -> Branco)
  const handleSpectrumPointer = useCallback((e: React.PointerEvent | PointerEvent) => {
    const box = spectrumBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const clientX = 'clientX' in e ? e.clientX : (e as any).touches?.[0]?.clientX;
    const clientY = 'clientY' in e ? e.clientY : (e as any).touches?.[0]?.clientY;
    if (clientX === undefined || clientY === undefined) return;

    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));

    // X: Matiz de 0 a 360
    const hue = Math.round((x / rect.width) * 360) % 360;

    // Y: Topo = 100% saturado (Luz ~ 50%), Fundo = branco total (Sat ~ 0%, Luz ~ 100%)
    // Mantém a proporção do modelo do Paint
    const satPercent = Math.round((1 - y / rect.height) * 100);
    const currentLight = hsl.l === 0 ? 50 : hsl.l;

    updateFromHsl({ h: hue, s: satPercent, l: currentLight });
  }, [hsl.l, updateFromHsl]);

  // Handler de clique/arrasto no slider vertical de Luminosidade
  const handleLuminancePointer = useCallback((e: React.PointerEvent | PointerEvent) => {
    const bar = luminanceBarRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const clientY = 'clientY' in e ? e.clientY : (e as any).touches?.[0]?.clientY;
    if (clientY === undefined) return;

    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    // Topo (0px) = 100% Luz (branco), Centro = 50% Luz (cor pura), Base = 0% Luz (preto)
    const lightness = Math.round((1 - y / rect.height) * 100);

    updateFromHsl({ h: hsl.h, s: hsl.s, l: lightness });
  }, [hsl.h, hsl.s, updateFromHsl]);

  // Listeners globais durante o arrasto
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

  // Handler de canais RGB
  const handleRgbChannelChange = (channel: 'r' | 'g' | 'b', valueStr: string) => {
    const num = Math.max(0, Math.min(255, parseInt(valueStr || '0', 10) || 0));
    const nextRgb = { ...rgb, [channel]: num };
    updateFromRgb(nextRgb);
  };

  // Adiciona a cor atual às 16 cores personalizadas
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

  // Posição do cursor no espectro 2D
  const spectrumXPercent = (hsl.h / 360) * 100;
  const spectrumYPercent = (1 - hsl.s / 100) * 100;

  // Posição no slider vertical de Luminosidade (topo = 100%, base = 0%)
  const luminanceYPercent = (1 - hsl.l / 100) * 100;

  // Cor pura do Matiz e Saturação para o centro do slider de luminosidade
  const pureHueRgb = hslToRgb(hsl.h, hsl.s, 50);
  const pureHueHex = rgbToHex(pureHueRgb.r, pureHueRgb.g, pureHueRgb.b);

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999999] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in"
      style={{ isolation: 'isolate' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[560px] bg-[#1c1c1c] border border-neutral-700 rounded-2xl shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden text-neutral-200 animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho estilo Paint */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-800 bg-[#222222]">
          <div className="flex items-center gap-2.5">
            <div
              className="w-4 h-4 rounded-full border border-white/20 shadow-sm"
              style={{ backgroundColor: currentHex }}
            />
            <h2 className="text-sm sm:text-base font-bold text-white tracking-wide">Editar cores</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo do Editor */}
        <div className="p-4 sm:p-5 space-y-4 max-h-[85vh] overflow-y-auto">
          {/* Linha Superior: Espectro 2D + Slider Vertical + Painel de Valores */}
          <div className="flex flex-col sm:flex-row gap-3.5 sm:gap-4 items-stretch">
            {/* Bloco Espectro + Slider */}
            <div className="flex gap-2.5 sm:gap-3 flex-1 min-h-[190px] sm:min-h-[210px]">
              {/* Espectro 2D de Matiz e Saturação (Gama de Cores idêntica ao Paint) */}
              <div
                ref={spectrumBoxRef}
                className="relative flex-1 rounded-xl overflow-hidden border border-neutral-600 shadow-inner cursor-crosshair select-none touch-none h-[190px] sm:h-[210px]"
                style={{
                  // Camada 1 (topo): Transparente para Branco na base
                  // Camada 2 (fundo): Arco-íris contínuo de 0 a 360 graus
                  backgroundImage: `
                    linear-gradient(to bottom, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 1) 100%),
                    linear-gradient(to right, 
                      #ff0000 0%, 
                      #ff8000 8.3%, 
                      #ffff00 16.7%, 
                      #80ff00 25%, 
                      #00ff00 33.3%, 
                      #00ff80 41.7%, 
                      #00ffff 50%, 
                      #0080ff 58.3%, 
                      #0000ff 66.7%, 
                      #8000ff 75%, 
                      #ff00ff 83.3%, 
                      #ff0080 91.7%, 
                      #ff0000 100%
                    )
                  `,
                }}
                onPointerDown={(e) => {
                  isDraggingSpectrum.current = true;
                  handleSpectrumPointer(e);
                }}
              >
                {/* Cursor circular duplo (borda branca externa + aro preto interno) */}
                <div
                  className="absolute w-5 h-5 rounded-full border-2 border-white shadow-[0_0_4px_rgba(0,0,0,1)] pointer-events-none -translate-x-1/2 -translate-y-1/2 transition-transform duration-75 flex items-center justify-center"
                  style={{
                    left: `${spectrumXPercent}%`,
                    top: `${spectrumYPercent}%`,
                  }}
                >
                  <div
                    className="w-2.5 h-2.5 rounded-full border border-black/80"
                    style={{ backgroundColor: currentHex }}
                  />
                </div>
              </div>

              {/* Slider Vertical de Luminosidade (Branco no topo, Cor pura no meio, Preto na base) */}
              <div
                ref={luminanceBarRef}
                className="relative w-8 sm:w-9 rounded-xl overflow-hidden border border-neutral-600 shadow-inner cursor-ns-resize select-none touch-none h-[190px] sm:h-[210px]"
                style={{
                  background: `linear-gradient(to bottom, #ffffff 0%, ${pureHueHex} 50%, #000000 100%)`,
                }}
                onPointerDown={(e) => {
                  isDraggingLuminance.current = true;
                  handleLuminancePointer(e);
                }}
                title="Luminosidade (Luz)"
              >
                {/* Indicador do slider estilo Paint com setas nas extremidades */}
                <div
                  className="absolute left-0 right-0 h-3 pointer-events-none -translate-y-1/2 flex items-center justify-between px-0.5"
                  style={{ top: `${luminanceYPercent}%` }}
                >
                  <div className="w-0 h-0 border-y-[4px] border-y-transparent border-l-[6px] border-l-white drop-shadow" />
                  <div className="flex-1 h-[2px] bg-white border-y border-black" />
                  <div className="w-0 h-0 border-y-[4px] border-y-transparent border-r-[6px] border-r-white drop-shadow" />
                </div>
              </div>
            </div>

            {/* Painel Lateral: Cor Ativa + Hex + RGB */}
            <div className="w-full sm:w-44 flex flex-col justify-between gap-3 bg-[#161616] p-3 rounded-xl border border-neutral-800 shrink-0">
              {/* Prévia da Cor Selecionada com a Logo correspondente */}
              <div className="flex items-center gap-2.5">
                <div
                  className="w-12 h-12 rounded-xl border border-white/20 shadow-md shrink-0 flex items-center justify-center overflow-hidden p-1 transition-colors"
                  style={{ backgroundColor: currentHex }}
                >
                  <img
                    src={isLight ? '/arenadocompetidor.webp' : '/logo-branca.webp'}
                    alt="Logo preview"
                    className="w-full h-full object-contain drop-shadow-sm"
                  />
                </div>
                <div className="min-w-0 flex-1 text-left">
                  <span className="text-[10px] text-neutral-400 font-semibold block uppercase tracking-wider">
                    Cor Ativa
                  </span>
                  <span className="text-xs font-mono font-bold text-white block truncate">
                    {currentHex}
                  </span>
                </div>
              </div>

              {/* Campo Hexadecimal */}
              <div className="text-left">
                <label className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold block mb-1">
                  Código Hex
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

              {/* Campos numéricos RGB */}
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

          {/* Destaque do Logotipo de Contraste Automático */}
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
                  ? 'O sistema aplicará a logo colorida (/arenadocompetidor.webp) para legibilidade.'
                  : 'O sistema aplicará a logo branca (/logo-branca.webp) com contraste nítido.'}
              </span>
            </div>
          </div>

          {/* Cores Básicas (48 cores organizadas em grade estilo Paint) */}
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
                      isSelected
                        ? 'ring-2 ring-orange-500 ring-offset-2 ring-offset-[#1c1c1c] border-white'
                        : 'border-neutral-700/60'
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

          {/* Cores Personalizadas (16 slots com botão para adicionar cor atual) */}
          <div className="text-left pt-1">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-neutral-300">Cores personalizadas</span>
              <button
                type="button"
                onClick={handleAddCustomColor}
                className="flex items-center gap-1 text-[11px] font-bold text-orange-400 hover:text-orange-300 bg-orange-500/10 hover:bg-orange-500/20 px-2.5 py-1 rounded-lg border border-orange-500/30 transition cursor-pointer active:scale-95"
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
                        isSelected
                          ? 'ring-2 ring-orange-500 ring-offset-2 ring-offset-[#1c1c1c] border-white'
                          : 'border-neutral-700'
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
                    title="Vazio (clique para adicionar a cor atual)"
                  >
                    <Plus className="w-3 h-3 opacity-60" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Rodapé com botões Cancelar e OK */}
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

  // Renderiza via Portal no document.body para ficar acima de todos os elementos da página
  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
};
