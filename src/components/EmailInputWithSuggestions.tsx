import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Mail, AtSign, Check } from 'lucide-react';

export const POPULAR_EMAIL_DOMAINS = [
  'gmail.com',
  'outlook.com',
  'hotmail.com',
  'yahoo.com',
  'outlook.com.br',
  'hotmail.com.br',
];

/**
 * Normaliza um e-mail garantindo:
 * 1. Letras minúsculas sempre;
 * 2. Remoção de espaços acidentais;
 * 3. Prevenção de múltiplos '@' duplicados.
 */
export function normalizeEmail(raw: string): string {
  if (!raw) return '';
  let clean = raw.toLowerCase().replace(/\s+/g, '');
  const atCount = (clean.match(/@/g) || []).length;
  if (atCount > 1) {
    const firstAtIdx = clean.indexOf('@');
    const local = clean.substring(0, firstAtIdx);
    const rest = clean.substring(firstAtIdx + 1).replace(/@/g, '');
    clean = `${local}@${rest}`;
  }
  return clean;
}

/**
 * Retorna a parte local, o filtro de domínio e a lista de sugestões relevantes.
 */
export function getEmailDomainSuggestions(emailValue: string): {
  localPart: string;
  domainQuery: string;
  suggestions: string[];
} {
  const normalized = normalizeEmail(emailValue);
  if (!normalized) {
    return { localPart: '', domainQuery: '', suggestions: [] };
  }

  const atIndex = normalized.indexOf('@');
  let localPart = '';
  let domainQuery = '';

  if (atIndex === -1) {
    localPart = normalized;
    domainQuery = '';
  } else {
    localPart = normalized.slice(0, atIndex);
    domainQuery = normalized.slice(atIndex + 1);
  }

  if (!localPart) {
    return { localPart: '', domainQuery: '', suggestions: [] };
  }

  // Se o usuário já digitou um domínio completo exato e não há variantes maiores
  if (domainQuery) {
    const isExactMatch = POPULAR_EMAIL_DOMAINS.includes(domainQuery);
    const hasLongerMatches = POPULAR_EMAIL_DOMAINS.some(
      (d) => d.startsWith(domainQuery) && d !== domainQuery
    );
    if (isExactMatch && !hasLongerMatches) {
      return { localPart, domainQuery, suggestions: [] };
    }

    // Se já contém ponto e não tem prefixo de match
    if (domainQuery.includes('.')) {
      const matchingPrefix = POPULAR_EMAIL_DOMAINS.filter((d) => d.startsWith(domainQuery));
      if (matchingPrefix.length === 0) {
        return { localPart, domainQuery, suggestions: [] };
      }
    }
  }

  // Priorização de domínios
  let filtered: string[] = [];
  if (!domainQuery) {
    filtered = [...POPULAR_EMAIL_DOMAINS];
  } else {
    const startsWithMatches = POPULAR_EMAIL_DOMAINS.filter((d) =>
      d.toLowerCase().startsWith(domainQuery.toLowerCase())
    );
    const containsMatches = POPULAR_EMAIL_DOMAINS.filter(
      (d) =>
        !d.toLowerCase().startsWith(domainQuery.toLowerCase()) &&
        d.toLowerCase().includes(domainQuery.toLowerCase())
    );
    filtered = [...startsWithMatches, ...containsMatches];
  }

  return {
    localPart,
    domainQuery,
    suggestions: filtered.slice(0, 6),
  };
}

interface EmailInputWithSuggestionsProps {
  id?: string;
  value: string;
  onChange: (normalizedValue: string) => void;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void;
  autoComplete?: string;
}

export const EmailInputWithSuggestions: React.FC<EmailInputWithSuggestionsProps> = ({
  id,
  value,
  onChange,
  disabled = false,
  required = false,
  placeholder = 'Ex: joao@email.com',
  className,
  onBlur,
  onFocus,
  autoComplete = 'email',
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Calcular sugestões
  const { localPart, domainQuery, suggestions } = useMemo(
    () => getEmailDomainSuggestions(value),
    [value]
  );

  const showDropdown = isFocused && !disabled && suggestions.length > 0 && localPart.length > 0;

  // Resetar índice destacado quando as sugestões mudarem
  useEffect(() => {
    setHighlightedIndex(-1);
  }, [suggestions]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const normalized = normalizeEmail(e.target.value);
    onChange(normalized);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedText = e.clipboardData.getData('text');
    const normalized = normalizeEmail(pastedText);
    onChange(normalized);
  };

  const handleSelectDomain = (domain: string) => {
    if (!localPart) return;
    const completedEmail = `${localPart}@${domain}`;
    onChange(completedEmail);
    setIsFocused(false);
    setHighlightedIndex(-1);
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      if (highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
        e.preventDefault();
        handleSelectDomain(suggestions[highlightedIndex]);
      }
    } else if (e.key === 'Escape') {
      setIsFocused(false);
      setHighlightedIndex(-1);
    }
  };

  return (
    <div className="relative w-full">
      <Mail className="absolute left-3 top-3 text-neutral-500 w-4 h-4 pointer-events-none z-10" />
      <input
        ref={inputRef}
        id={id}
        type="email"
        autoComplete={autoComplete}
        disabled={disabled}
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={handleInputChange}
        onPaste={handlePaste}
        onFocus={(e) => {
          setIsFocused(true);
          if (onFocus) onFocus(e);
        }}
        onBlur={(e) => {
          // Pequeno delay para permitir o onMouseDown na sugestão
          setTimeout(() => {
            setIsFocused(false);
          }, 150);
          if (onBlur) onBlur(e);
        }}
        onKeyDown={handleKeyDown}
        className={
          className ||
          'w-full bg-[#1a1a1a] text-white border border-neutral-800 rounded-xl py-2.5 pl-10 pr-4 text-sm focus:border-orange-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed transition-all lowercase'
        }
      />

      {/* DROPDOWN DE SUGESTÕES DE DOMÍNIO */}
      {showDropdown && (
        <div
          ref={dropdownRef}
          className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-[#161616] border border-neutral-700/80 rounded-xl shadow-2xl overflow-hidden py-1 backdrop-blur-lg animate-in fade-in zoom-in-95 duration-100"
          role="listbox"
          aria-label="Sugestões de domínio de e-mail"
        >
          <div className="px-3 py-1 text-[10px] uppercase font-bold text-neutral-400 border-b border-neutral-800/80 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <AtSign className="w-3 h-3 text-orange-500" />
              Sugestões de Domínio
            </span>
            <span className="text-[9px] text-neutral-500 font-normal">Clique para autocompletar</span>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-neutral-800/40">
            {suggestions.map((domain, index) => {
              const isSelected = index === highlightedIndex;
              const isPartialMatch = domainQuery && domain.toLowerCase().startsWith(domainQuery.toLowerCase());

              return (
                <button
                  key={domain}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault(); // Impede o blur do input
                    handleSelectDomain(domain);
                  }}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  className={`w-full text-left px-3 py-2 flex items-center justify-between transition-colors text-xs cursor-pointer ${
                    isSelected ? 'bg-orange-500/15 text-orange-400' : 'text-neutral-300 hover:bg-neutral-800/60'
                  }`}
                  role="option"
                  aria-selected={isSelected}
                >
                  <div className="flex items-center gap-1.5 truncate font-mono">
                    <span className="text-neutral-400 font-normal truncate max-w-[140px] sm:max-w-[200px]">
                      {localPart}
                    </span>
                    <span className="text-orange-500 font-semibold shrink-0">@</span>
                    <span className={`font-semibold shrink-0 ${isPartialMatch ? 'text-orange-400 font-bold' : 'text-neutral-200'}`}>
                      {domain}
                    </span>
                  </div>

                  <span className="text-[10px] text-neutral-400 bg-neutral-800/80 border border-neutral-700/50 px-1.5 py-0.5 rounded text-right shrink-0 ml-2">
                    +{domain}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
