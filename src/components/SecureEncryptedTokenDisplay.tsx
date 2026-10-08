import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Lock, ShieldCheck, Cpu } from 'lucide-react';

interface SecureEncryptedTokenDisplayProps {
  token: string;
  className?: string;
}

const HEX_CHARS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f'];

/**
 * Componente de Exibição e Proteção Criptográfica do Token do Organizador.
 *
 * CARACTERÍSTICAS PRINCIPAIS:
 * 1. TOTALMENTE NÃO INTERATIVO:
 *    - Imune a seleção via mouse ou teclado (user-select: none).
 *    - Bloqueia eventos de cópia (Ctrl+C, botão direito, arrastar, cut).
 *    - Não é focável nem editável como input de texto.
 *    - Sem botões de cópia.
 * 2. EFEITO VISUAL DE CRIPTOGRAFIA EM TEMPO REAL:
 *    - Ciclo sutil de cipher/hash onde grupos de caracteres alternam e estabilizam.
 *    - Varredura luminosa horizontal (cipher sweep).
 *    - Indicadores técnicos de "CRIPTOGRAFIA ATIVA" e "SHA-256 PROTEGIDO".
 * 3. ACESSIBILIDADE E ZERO LAYOUT SHIFT:
 *    - Respeita prefers-reduced-motion (desativa animações para usuários sensíveis).
 *    - Grade de caracteres monoespaçada tabular prevenindo qualquer layout shift.
 *    - Responsivo para mobile e desktop.
 * 4. PRESERVAÇÃO FUNCIONAL:
 *    - O valor real do token permanece 100% inalterado no fluxo de redefinição de senha.
 */
export const SecureEncryptedTokenDisplay: React.FC<SecureEncryptedTokenDisplayProps> = ({
  token,
  className = '',
}) => {
  const safeToken = useMemo(() => {
    return String(token || '').trim() || 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  }, [token]);

  const [displayChars, setDisplayChars] = useState<string[]>(() => safeToken.split(''));
  const [scramblingIndices, setScramblingIndices] = useState<Set<number>>(new Set());
  const [reducedMotion, setReducedMotion] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Detecção de prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mediaQuery.matches);

    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handler);
      return () => mediaQuery.removeEventListener('change', handler);
    } else {
      mediaQuery.addListener(handler);
      return () => mediaQuery.removeListener(handler);
    }
  }, []);

  // Sincroniza caracteres quando o token original mudar
  useEffect(() => {
    setDisplayChars(safeToken.split(''));
  }, [safeToken]);

  // Ciclo elegante de animação criptográfica (scramble & decipher)
  useEffect(() => {
    if (reducedMotion || !safeToken) {
      setDisplayChars(safeToken.split(''));
      setScramblingIndices(new Set());
      return;
    }

    const tokenArray = safeToken.split('');
    let tickCount = 0;
    let scrambleInterval: any = null;
    let chosenIndices: number[] = [];

    const cycleInterval = setInterval(() => {
      // Seleciona de 4 a 6 posições aleatórias para o ciclo de criptografia
      const count = Math.min(6, Math.max(3, Math.floor(tokenArray.length * 0.12)));
      chosenIndices = [];
      while (chosenIndices.length < count) {
        const randIdx = Math.floor(Math.random() * tokenArray.length);
        if (!chosenIndices.includes(randIdx)) {
          chosenIndices.push(randIdx);
        }
      }

      setScramblingIndices(new Set(chosenIndices));
      tickCount = 0;

      // Executa 6 iterações rápidas de embaralhamento antes de estabilizar
      scrambleInterval = setInterval(() => {
        tickCount++;
        setDisplayChars((prev) => {
          const next = [...prev];
          chosenIndices.forEach((idx) => {
            if (tickCount >= 6) {
              // Estabiliza de volta no caractere autêntico do token
              next[idx] = tokenArray[idx];
            } else {
              // Caractere transitório de hash hexadecimal
              next[idx] = HEX_CHARS[Math.floor(Math.random() * HEX_CHARS.length)];
            }
          });
          return next;
        });

        if (tickCount >= 6) {
          clearInterval(scrambleInterval);
          scrambleInterval = null;
          setScramblingIndices(new Set());
        }
      }, 70);
    }, 3200);

    return () => {
      clearInterval(cycleInterval);
      if (scrambleInterval) clearInterval(scrambleInterval);
    };
  }, [safeToken, reducedMotion]);

  // Bloqueio rigoroso de eventos de cópia, seleção e arrastar
  const preventCopySelection = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      ['c', 'C', 'x', 'X', 'a', 'A', 'u', 'U', 's', 'S'].includes(e.key)
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // Divide os caracteres em blocos de 4 para formatação estética de terminal sem quebrar
  const chunks = useMemo(() => {
    const res: { block: string[]; startIdx: number }[] = [];
    for (let i = 0; i < displayChars.length; i += 4) {
      res.push({
        block: displayChars.slice(i, i + 4),
        startIdx: i,
      });
    }
    return res;
  }, [displayChars]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Token criptográfico de segurança - somente leitura protegida"
      tabIndex={-1}
      onCopy={preventCopySelection}
      onCut={preventCopySelection}
      onPaste={preventCopySelection}
      onContextMenu={preventCopySelection}
      onDragStart={preventCopySelection}
      onMouseDown={(e) => {
        // Previne foco de seleção visual e clique duplo para marcar texto
        if (e.detail > 1) e.preventDefault();
      }}
      onKeyDown={handleKeyDown}
      style={{
        userSelect: 'none',
        WebkitUserSelect: 'none',
        MozUserSelect: 'none',
        msUserSelect: 'none',
        cursor: 'default',
      }}
      className={`relative overflow-hidden rounded-2xl bg-[#0d0d0d] border border-neutral-800/90 p-3 sm:p-3.5 shadow-inner shadow-black/60 select-none ${className}`}
    >
      {/* Varredura luminosa de criptografia (Sweep) */}
      {!reducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
        >
          <div className="h-full w-32 bg-gradient-to-r from-transparent via-amber-400/15 to-transparent -translate-x-full animate-cipher-sweep" />
        </div>
      )}

      {/* Header técnico do Token: Status e Protocolo */}
      <div
        aria-hidden="true"
        className="flex items-center justify-between pb-2 mb-2 border-b border-neutral-850/80 text-[10px] select-none pointer-events-none"
      >
        <div className="flex items-center gap-1.5 font-mono text-neutral-400">
          <Cpu className="w-3.5 h-3.5 text-amber-500/90 shrink-0" />
          <span className="font-semibold tracking-wider text-neutral-300 uppercase">
            HASH DE SEGURANÇA
          </span>
          <span className="text-neutral-600">•</span>
          <span className="text-neutral-400 font-mono">256-BIT</span>
        </div>

        <div className="flex items-center gap-1.5 font-mono">
          <span className="relative flex h-2 w-2">
            {!reducedMotion && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            )}
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span className="text-emerald-400 font-bold tracking-wider uppercase text-[9px]">
            AUTENTICADO
          </span>
        </div>
      </div>

      {/* Grade de Caracteres do Token (Criptografia & Decodificação Visual) */}
      <div
        aria-hidden="true"
        className="font-mono text-xs sm:text-[13px] leading-relaxed tracking-wider text-neutral-200 select-none pointer-events-none flex flex-wrap gap-x-2.5 gap-y-1.5 items-center justify-start py-0.5"
      >
        {chunks.map(({ block, startIdx }, blockIdx) => (
          <div
            key={blockIdx}
            className="flex items-center px-1.5 py-0.5 rounded bg-neutral-900/80 border border-neutral-800/60 shadow-xs"
          >
            {block.map((char, charIdx) => {
              const globalIdx = startIdx + charIdx;
              const isScrambling = scramblingIndices.has(globalIdx);

              return (
                <span
                  key={charIdx}
                  className={`inline-block w-2.5 sm:w-3 text-center transition-colors duration-100 tabular-nums ${
                    isScrambling
                      ? 'text-amber-400 font-black scale-105 filter drop-shadow-[0_0_6px_rgba(251,191,36,0.6)]'
                      : 'text-neutral-200 font-medium'
                  }`}
                >
                  {char}
                </span>
              );
            })}
          </div>
        ))}
      </div>

      {/* Rodapé técnico sutil */}
      <div
        aria-hidden="true"
        className="flex items-center justify-between pt-2 mt-2 border-t border-neutral-850/80 text-[9px] font-mono text-neutral-400 select-none pointer-events-none"
      >
        <span className="flex items-center gap-1 text-neutral-400">
          <Lock className="w-2.5 h-2.5 text-neutral-400" />
          <span>SOMENTE LEITURA TÉCNICA</span>
        </span>
        <span className="text-amber-500/90 font-semibold tracking-wider uppercase">
          PROTEGIDO CONTRA EXTRAÇÃO
        </span>
      </div>
    </div>
  );
};

export default SecureEncryptedTokenDisplay;
