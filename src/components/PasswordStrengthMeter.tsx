import React, { useMemo, useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { calculatePasswordStrength } from '../utils/passwordStrength';
import { ShieldCheck, ShieldAlert, Check, X, Info, HelpCircle } from 'lucide-react';

interface PasswordStrengthMeterProps {
  password?: string;
  showRequirements?: boolean;
  className?: string;
}

export const PasswordStrengthMeter: React.FC<PasswordStrengthMeterProps> = ({
  password = '',
  showRequirements = true,
  className = '',
}) => {
  const strength = useMemo(() => calculatePasswordStrength(password), [password]);
  const isEmpty = !password || password.length === 0;
  const [showEntropyInfo, setShowEntropyInfo] = useState(false);
  const infoRef = useRef<HTMLDivElement>(null);

  // Close info popover when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (infoRef.current && !infoRef.current.contains(event.target as Node)) {
        setShowEntropyInfo(false);
      }
    }
    if (showEntropyInfo) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showEntropyInfo]);

  // Colors based on tier
  const tierColor = useMemo(() => {
    switch (strength.tier) {
      case 1:
        return {
          text: 'text-red-400',
          bg: 'bg-red-500',
          border: 'border-red-500/30',
          glow: 'shadow-red-500/20',
        };
      case 2:
        return {
          text: 'text-orange-400',
          bg: 'bg-orange-500',
          border: 'border-orange-500/30',
          glow: 'shadow-orange-500/20',
        };
      case 3:
        return {
          text: 'text-yellow-400',
          bg: 'bg-yellow-400',
          border: 'border-yellow-400/40',
          glow: 'shadow-yellow-400/25',
        };
      case 4:
        return {
          text: 'text-emerald-400',
          bg: 'bg-emerald-500',
          border: 'border-emerald-500/30',
          glow: 'shadow-emerald-500/20',
        };
      default:
        return {
          text: 'text-neutral-500',
          bg: 'bg-neutral-800',
          border: 'border-neutral-800',
          glow: '',
        };
    }
  }, [strength.tier]);

  return (
    <div
      className={`w-full max-w-full box-border overflow-hidden rounded-2xl border bg-[#121212] p-3 sm:p-3.5 transition-all duration-300 ${
        isEmpty ? 'border-neutral-850 opacity-75' : `${tierColor.border} shadow-lg ${tierColor.glow}`
      } ${className}`}
    >
      <div className="flex items-center gap-3 sm:gap-3.5 w-full min-w-0">
        {/* ANIMATED LOCK VAULT ICON CHAMBER */}
        <div className="w-14 h-14 sm:w-16 sm:h-16 md:w-18 md:h-18 rounded-xl bg-[#181818] border border-neutral-800 flex items-center justify-center relative overflow-hidden shrink-0 shadow-inner">
          <AnimatePresence mode="wait">
            {strength.tier === 0 && (
              <motion.div
                key="tier-0"
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ duration: 0.25 }}
                className="w-full h-full flex items-center justify-center"
              >
                {/* Stage 0: Open doors / No lock */}
                <svg viewBox="0 0 100 100" className="w-12 h-12">
                  <defs>
                    <linearGradient id="doorGrad0" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#2e3138" />
                      <stop offset="100%" stopColor="#1e2025" />
                    </linearGradient>
                  </defs>
                  {/* Left Door Ajar */}
                  <rect x="14" y="16" width="28" height="68" rx="3" fill="url(#doorGrad0)" stroke="#454954" strokeWidth="1.5" />
                  <circle cx="36" cy="50" r="3" fill="#606675" />
                  {/* Right Door Ajar */}
                  <rect x="58" y="16" width="28" height="68" rx="3" fill="url(#doorGrad0)" stroke="#454954" strokeWidth="1.5" />
                  <circle cx="64" cy="50" r="3" fill="#606675" />
                  {/* Open Gap */}
                  <line x1="50" y1="16" x2="50" y2="84" stroke="#0f1012" strokeWidth="10" />
                </svg>
              </motion.div>
            )}

            {strength.tier === 1 && (
              <motion.div
                key="tier-1"
                initial={{ opacity: 0, scale: 0.85, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85, y: -6 }}
                transition={{ duration: 0.25 }}
                className="w-full h-full flex items-center justify-center"
              >
                {/* Stage 1: Bent Paperclip */}
                <svg viewBox="0 0 100 100" className="w-12 h-12">
                  <defs>
                    <linearGradient id="doorGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#30333d" />
                      <stop offset="100%" stopColor="#22252c" />
                    </linearGradient>
                  </defs>
                  {/* Doors closed */}
                  <rect x="16" y="16" width="33" height="68" rx="2" fill="url(#doorGrad1)" stroke="#ef4444" strokeWidth="1" />
                  <rect x="51" y="16" width="33" height="68" rx="2" fill="url(#doorGrad1)" stroke="#ef4444" strokeWidth="1" />
                  <line x1="50" y1="16" x2="50" y2="84" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.6" />
                  
                  {/* Bent Paperclip Loop */}
                  <motion.path
                    d="M 40 60 L 40 40 C 40 32, 60 32, 60 40 L 60 62 C 60 69, 45 69, 45 62 L 45 45 C 45 42, 55 42, 55 45 L 55 58"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.4 }}
                  />
                  <circle cx="34" cy="50" r="2.5" fill="#ef4444" />
                  <circle cx="66" cy="50" r="2.5" fill="#ef4444" />
                </svg>
              </motion.div>
            )}

            {strength.tier === 2 && (
              <motion.div
                key="tier-2"
                initial={{ opacity: 0, scale: 0.85, rotate: -8 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.85, rotate: 8 }}
                transition={{ duration: 0.25 }}
                className="w-full h-full flex items-center justify-center"
              >
                {/* Stage 2: Classic Padlock */}
                <svg viewBox="0 0 100 100" className="w-12 h-12">
                  <defs>
                    <linearGradient id="doorGrad2" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#2d3038" />
                      <stop offset="100%" stopColor="#1e2025" />
                    </linearGradient>
                    <linearGradient id="lockBodyGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#fb923c" />
                      <stop offset="100%" stopColor="#ea580c" />
                    </linearGradient>
                  </defs>
                  {/* Steel background doors */}
                  <rect x="16" y="16" width="33" height="68" rx="2" fill="url(#doorGrad2)" stroke="#f97316" strokeWidth="1.2" />
                  <rect x="51" y="16" width="33" height="68" rx="2" fill="url(#doorGrad2)" stroke="#f97316" strokeWidth="1.2" />
                  <line x1="50" y1="16" x2="50" y2="84" stroke="#f97316" strokeWidth="1.5" />

                  {/* Padlock Shackle */}
                  <motion.path
                    d="M 37 42 L 37 32 C 37 22, 63 22, 63 32 L 63 42"
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="4"
                    strokeLinecap="round"
                    initial={{ y: -6 }}
                    animate={{ y: 0 }}
                    transition={{ duration: 0.3 }}
                  />
                  {/* Padlock Solid Body */}
                  <rect x="30" y="40" width="40" height="32" rx="6" fill="url(#lockBodyGrad)" stroke="#c2410c" strokeWidth="1.5" />
                  <circle cx="50" cy="53" r="3.5" fill="#1e1e1e" />
                  <path d="M 48.5 53 L 51.5 53 L 52.5 63 L 47.5 63 Z" fill="#1e1e1e" />
                </svg>
              </motion.div>
            )}

            {strength.tier === 3 && (
              <motion.div
                key="tier-3"
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ duration: 0.25 }}
                className="w-full h-full flex items-center justify-center"
              >
                {/* Stage 3: Heavy Deadbolt Security */}
                <svg viewBox="0 0 100 100" className="w-12 h-12">
                  <defs>
                    <linearGradient id="deadboltPlate" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#475569" />
                      <stop offset="100%" stopColor="#1e293b" />
                    </linearGradient>
                    <linearGradient id="deadboltGold" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#fde047" />
                      <stop offset="100%" stopColor="#ca8a04" />
                    </linearGradient>
                  </defs>
                  {/* Steel Door Frame */}
                  <rect x="15" y="16" width="34" height="68" rx="2" fill="#1e2128" stroke="#eab308" strokeWidth="1.2" />
                  <rect x="51" y="16" width="34" height="68" rx="2" fill="#1e2128" stroke="#eab308" strokeWidth="1.2" />
                  
                  {/* Heavy Cross Locking Bar */}
                  <motion.rect
                    x="22"
                    y="38"
                    width="56"
                    height="24"
                    rx="4"
                    fill="url(#deadboltPlate)"
                    stroke="#facc15"
                    strokeWidth="1.5"
                    initial={{ scaleX: 0.5 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.3 }}
                  />
                  {/* Golden Key Cylinder Core */}
                  <circle cx="50" cy="50" r="8" fill="url(#deadboltGold)" stroke="#854d0e" strokeWidth="1" />
                  <rect x="48.5" y="46" width="3" height="8" rx="1.5" fill="#0f172a" />
                  
                  {/* Steel locking bolts */}
                  <circle cx="28" cy="50" r="2.5" fill="#94a3b8" />
                  <circle cx="72" cy="50" r="2.5" fill="#94a3b8" />
                </svg>
              </motion.div>
            )}

            {strength.tier === 4 && (
              <motion.div
                key="tier-4"
                initial={{ opacity: 0, scale: 0.8, rotate: -45 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.8, rotate: 45 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="w-full h-full flex items-center justify-center"
              >
                {/* Stage 4: Bank Vault Door */}
                <svg viewBox="0 0 100 100" className="w-12 h-12">
                  <defs>
                    <linearGradient id="vaultOuter" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#334155" />
                      <stop offset="50%" stopColor="#1e293b" />
                      <stop offset="100%" stopColor="#0f172a" />
                    </linearGradient>
                    <linearGradient id="vaultWheel" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#047857" />
                    </linearGradient>
                  </defs>
                  {/* Bank Vault Outer Round Rim */}
                  <circle cx="50" cy="50" r="38" fill="url(#vaultOuter)" stroke="#10b981" strokeWidth="2.5" />
                  
                  {/* Vault Heavy Locking Spokes / Bolts */}
                  <line x1="50" y1="8" x2="50" y2="20" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
                  <line x1="50" y1="80" x2="50" y2="92" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
                  <line x1="8" y1="50" x2="20" y2="50" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />
                  <line x1="80" y1="50" x2="92" y2="50" stroke="#34d399" strokeWidth="3.5" strokeLinecap="round" />

                  {/* Inner Safe Wheel */}
                  <motion.g
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 16, ease: 'linear' }}
                    style={{ transformOrigin: '50px 50px' }}
                  >
                    <circle cx="50" cy="50" r="22" fill="#0f172a" stroke="#10b981" strokeWidth="1.5" />
                    <circle cx="50" cy="50" r="10" fill="url(#vaultWheel)" stroke="#065f46" strokeWidth="1" />
                    {/* Wheel Handles */}
                    <line x1="50" y1="34" x2="50" y2="66" stroke="#6ee7b7" strokeWidth="2" />
                    <line x1="34" y1="50" x2="66" y2="50" stroke="#6ee7b7" strokeWidth="2" />
                  </motion.g>

                  {/* Security Status LED */}
                  <circle cx="50" cy="80" r="2.5" fill="#34d399" className="animate-pulse" />
                </svg>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* DETAILS & 4-SEGMENT PROGRESS BAR */}
        <div className="flex-1 min-w-0 space-y-1.5 text-left">
          {/* 4-SEGMENT PROGRESS BAR */}
          <div className="grid grid-cols-4 gap-1.5 w-full">
            {[1, 2, 3, 4].map((seg) => {
              const isActive = strength.tier >= seg;
              let segColorClass = 'bg-neutral-800';
              if (isActive) {
                if (seg === 1) segColorClass = 'bg-red-500 shadow-sm shadow-red-500/50';
                if (seg === 2) segColorClass = 'bg-orange-500 shadow-sm shadow-orange-500/50';
                if (seg === 3) segColorClass = 'bg-yellow-400 shadow-sm shadow-yellow-400/60';
                if (seg === 4) segColorClass = 'bg-emerald-500 shadow-sm shadow-emerald-500/50';
              }

              return (
                <div key={seg} className="h-1.5 sm:h-2 bg-neutral-850 rounded-full overflow-hidden">
                  <motion.div
                    className={`h-full rounded-full ${segColorClass}`}
                    initial={{ width: '0%' }}
                    animate={{ width: isActive ? '100%' : '0%' }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                  />
                </div>
              );
            })}
          </div>

          {/* LABELS & METRICS */}
          <div className="min-w-0 w-full">
            <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
              <h5 className={`text-[11px] sm:text-xs font-black uppercase tracking-wider truncate min-w-0 ${isEmpty ? 'text-neutral-400' : tierColor.text}`}>
                {isEmpty ? 'Nenhuma proteção' : strength.iconTitle}
              </h5>
              <div className="flex items-center gap-1.5 relative flex-wrap min-w-0" ref={infoRef}>
                <span className="text-[9px] sm:text-[10px] font-mono text-neutral-400 shrink-0">
                  {strength.bits} bits de entropia
                </span>
                <button
                  type="button"
                  onClick={() => setShowEntropyInfo(!showEntropyInfo)}
                  onMouseEnter={() => setShowEntropyInfo(true)}
                  className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] text-orange-400 hover:text-orange-300 font-semibold px-1.5 py-0.5 rounded-md bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/20 transition cursor-pointer shrink-0"
                  title="Clique ou passe o mouse para saber o que é Entropia"
                >
                  <Info className="w-3 h-3 shrink-0 text-orange-400" />
                  <span className="whitespace-nowrap">O que é Entropia?</span>
                </button>
              </div>
            </div>

            <p className="text-[11px] text-neutral-400 mt-0.5 leading-snug break-words">
              {isEmpty ? 'A porta está totalmente aberta.' : strength.crackTimeLabel}
            </p>
          </div>
        </div>
      </div>

      {/* EXPLANATION PANEL (O QUE É ENTROPIA) */}
      <AnimatePresence>
        {showEntropyInfo && (
          <motion.div
            initial={{ opacity: 0, height: 0, marginTop: 0 }}
            animate={{ opacity: 1, height: 'auto', marginTop: 10 }}
            exit={{ opacity: 0, height: 0, marginTop: 0 }}
            transition={{ duration: 0.25 }}
            className="w-full max-w-full overflow-hidden"
          >
            <div className="w-full max-w-full box-border rounded-xl bg-[#181818] border border-orange-500/30 p-2.5 sm:p-3 text-left space-y-2 shadow-xl min-w-0 overflow-hidden">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-orange-400 min-w-0">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">O que é Entropia de Senha?</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEntropyInfo(false)}
                  className="text-neutral-500 hover:text-neutral-300 p-0.5 rounded-md hover:bg-neutral-800 transition shrink-0"
                  aria-label="Fechar explicação"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-[11px] text-neutral-300 leading-relaxed break-words">
                <strong className="text-white">Entropia</strong> é a medida matemática (em bits) da aleatoriedade, imprevisibilidade e força de uma senha. Quanto maior o número de bits, mais combinações um invasor precisa testar:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] w-full min-w-0">
                <div className="flex items-start gap-1.5 bg-neutral-900/90 p-1.5 rounded-lg border border-neutral-800 min-w-0 overflow-hidden">
                  <span className="w-2 h-2 rounded-full bg-red-500 mt-1 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-red-400 block truncate">&lt; 30 bits (Fraca):</span>
                    <span className="text-neutral-400 block break-words">Quebrada em milissegundos.</span>
                  </div>
                </div>

                <div className="flex items-start gap-1.5 bg-neutral-900/90 p-1.5 rounded-lg border border-neutral-800 min-w-0 overflow-hidden">
                  <span className="w-2 h-2 rounded-full bg-orange-500 mt-1 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-orange-400 block truncate">30–49 bits (Razoável):</span>
                    <span className="text-neutral-400 block break-words">Quebrada em segundos.</span>
                  </div>
                </div>

                <div className="flex items-start gap-1.5 bg-neutral-900/90 p-1.5 rounded-lg border border-neutral-800 min-w-0 overflow-hidden">
                  <span className="w-2 h-2 rounded-full bg-yellow-400 mt-1 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-yellow-400 block truncate">50–69 bits (Boa):</span>
                    <span className="text-neutral-400 block break-words">Leva dias a semanas.</span>
                  </div>
                </div>

                <div className="flex items-start gap-1.5 bg-neutral-900/90 p-1.5 rounded-lg border border-neutral-800 min-w-0 overflow-hidden">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 mt-1 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-emerald-400 block truncate">≥ 70 bits (Cofre):</span>
                    <span className="text-neutral-400 block break-words">Levaria milhares de anos.</span>
                  </div>
                </div>
              </div>

              <p className="text-[10px] text-neutral-400 bg-orange-500/5 border border-orange-500/15 rounded-lg p-2 leading-relaxed break-words">
                💡 <strong className="text-orange-300">Dica:</strong> Misture letras maiúsculas, minúsculas, números e símbolos sem repetir padrões para atingir a proteção máxima.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* REQUIREMENTS CHECKLIST */}
      {showRequirements && (
        <div className="mt-3 pt-2.5 border-t border-neutral-850/80 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px]">
          <div className="flex items-center gap-1.5">
            {strength.hasMinLength ? (
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            )}
            <span className={strength.hasMinLength ? 'text-emerald-300 font-medium' : 'text-neutral-400'}>
              Mínimo de 8 caracteres
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {strength.hasLetter && strength.hasNumber ? (
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            )}
            <span
              className={
                strength.hasLetter && strength.hasNumber ? 'text-emerald-300 font-medium' : 'text-neutral-400'
              }
            >
              Conter letras e números
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export default PasswordStrengthMeter;
