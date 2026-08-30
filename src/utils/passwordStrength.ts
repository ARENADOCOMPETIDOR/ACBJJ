export interface PasswordStrengthResult {
  bits: number;
  tier: 0 | 1 | 2 | 3 | 4;
  label: string;
  iconTitle: string;
  crackTimeLabel: string;
  isStrongEnough: boolean;
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  hasUpper: boolean;
}

// Senhas/padrões triviais que nunca devem passar do Tier 1, independente do
// comprimento ou da variedade de caracteres usada.
const COMMON_WEAK_PASSWORDS = [
  '123456', '12345678', '123456789', '1234567890', 'password', 'senha',
  'qwerty', 'asdfgh', 'abcdefgh', '11111111', '00000000', 'letmein',
  'admin123', 'senha123', 'brasil123', 'acbjj123', 'jiujitsu',
];

// Detecta senha formada por um único caractere repetido: "4444444444444444"
function isAllSameCharacter(password: string): boolean {
  return /^(.)\1+$/.test(password);
}

// Detecta senha formada pela repetição de um bloco curto: "abcabcabc", "121212"
function isRepeatingCycle(password: string): boolean {
  for (let cycle = 1; cycle <= Math.floor(password.length / 2); cycle++) {
    const chunk = password.slice(0, cycle);
    const repeated = chunk.repeat(Math.ceil(password.length / cycle)).slice(0, password.length);
    if (repeated === password) return true;
  }
  return false;
}

// Maior sequência ascendente ou descendente de códigos de caractere consecutivos:
// "12345", "edcba", "wxyz"
function longestSequentialRun(password: string): number {
  let maxRun = 1;
  let currentRun = 1;
  for (let i = 1; i < password.length; i++) {
    const diff = password.charCodeAt(i) - password.charCodeAt(i - 1);
    if (diff === 1 || diff === -1) {
      currentRun += 1;
      maxRun = Math.max(maxRun, currentRun);
    } else {
      currentRun = 1;
    }
  }
  return maxRun;
}

// Maior sequência do mesmo caractere repetido em qualquer trecho da senha,
// mesmo que o resto da senha seja variado: ex. "abc4444xy"
function longestCharacterRun(password: string): number {
  let maxRun = 1;
  let currentRun = 1;
  for (let i = 1; i < password.length; i++) {
    if (password[i] === password[i - 1]) {
      currentRun += 1;
      maxRun = Math.max(maxRun, currentRun);
    } else {
      currentRun = 1;
    }
  }
  return maxRun;
}

/**
 * Calcula a entropia da senha em bits, já penalizando padrões previsíveis.
 *
 * A fórmula ingênua (bits = comprimento * log2(tamanho do conjunto de caracteres))
 * trata "4444444444444444" como equivalente a um PIN de 16 dígitos verdadeiramente
 * aleatório, porque só olha "quantos caracteres possíveis existem" e "quantos
 * caracteres a senha tem" — nunca se o conteúdo é previsível. Por isso, antes de
 * classificar o tier, aplicamos uma penalidade quando a senha:
 *  - é uma senha/padrão comum e conhecido (lista acima);
 *  - é um único caractere repetido ("aaaaaaaa", "4444444444444444");
 *  - é um ciclo curto se repetindo ("abcabcabc", "121212121212");
 *  - contém uma sequência ascendente/descendente longa ("12345678", "edcba");
 *  - contém uma repetição longa do mesmo caractere em algum trecho.
 *
 * NOTA DE ARQUITETURA: Esta heurística é rápida e eficiente para padrões comuns.
 * Caso futuramente seja necessária análise profunda de leetspeak (ex: P4ssw0rd)
 * ou trajetórias espaciais de teclado (ex: qwerty123, 1qaz2wsx), pode-se avaliar
 * a integração da biblioteca 'zxcvbn-ts'.
 *
 * Tiers:
 * - Tier 0: 0 bits (vazio) -> "Porta aberta"
 * - Tier 1: < 30 bits, OU qualquer padrão previsível grave detectado -> "Clipe de papel"
 * - Tier 2: 30–49 bits -> "Cadeado" / "Quebrada em 2 segundos"
 * - Tier 3: 50–69 bits -> "Fechadura (Deadbolt)" / "Quebrada em 5 dias"
 * - Tier 4: >= 70 bits -> "Cofre de banco" / "Levaria milhares de anos"
 */
export function calculatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password || password.length === 0) {
    return {
      bits: 0,
      tier: 0,
      label: 'Nenhuma proteção',
      iconTitle: 'Porta aberta',
      crackTimeLabel: 'A porta está totalmente aberta',
      isStrongEnough: false,
      hasMinLength: false,
      hasLetter: false,
      hasNumber: false,
      hasSymbol: false,
      hasUpper: false,
    };
  }

  let poolSize = 0;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);

  if (hasLower) poolSize += 26;
  if (hasUpper) poolSize += 26;
  if (hasNumber) poolSize += 10;
  if (hasSymbol) poolSize += 33;

  if (poolSize === 0) poolSize = 1;

  const rawBits = password.length * Math.log2(poolSize);

  // ---- Penalidade por padrão previsível ----
  const lowerPw = password.toLowerCase();
  const isCommonWeak = COMMON_WEAK_PASSWORDS.some((w) => lowerPw === w || lowerPw.includes(w));
  const allSameChar = isAllSameCharacter(password);
  const repeatingCycle = !allSameChar && isRepeatingCycle(password);
  const seqRun = longestSequentialRun(password);
  const charRun = longestCharacterRun(password);

  // Padrões graves: zeram praticamente a entropia real, não importa o comprimento.
  const hasSevereWeakPattern = isCommonWeak || allSameChar || repeatingCycle;

  // Padrões mais brandos (repetição/sequência parcial dentro de uma senha maior):
  // reduzem a entropia calculada proporcionalmente, sem zerar.
  let patternPenaltyFactor = 1;
  if (!hasSevereWeakPattern) {
    if (charRun >= 4) patternPenaltyFactor = Math.min(patternPenaltyFactor, 0.35);
    else if (charRun >= 3) patternPenaltyFactor = Math.min(patternPenaltyFactor, 0.6);

    if (seqRun >= 5) patternPenaltyFactor = Math.min(patternPenaltyFactor, 0.35);
    else if (seqRun >= 4) patternPenaltyFactor = Math.min(patternPenaltyFactor, 0.6);
  }

  const bits = hasSevereWeakPattern
    ? Math.min(10, Math.round(rawBits * 0.1))
    : Math.round(rawBits * patternPenaltyFactor);

  let tier: 0 | 1 | 2 | 3 | 4 = 1;
  let label = 'Fraca';
  let iconTitle = 'Um clipe de papel';
  let crackTimeLabel = 'Quebrada instantaneamente';

  if (hasSevereWeakPattern || bits < 30) {
    tier = 1;
    label = 'Fraca';
    iconTitle = 'Um clipe de papel';
    crackTimeLabel = hasSevereWeakPattern
      ? 'Padrão previsível — quebrada instantaneamente'
      : 'Quebrada instantaneamente';
  } else if (bits < 50) {
    tier = 2;
    label = 'Razoável';
    iconTitle = 'Um cadeado';
    crackTimeLabel = 'Quebrada em 2 segundos';
  } else if (bits < 70) {
    tier = 3;
    label = 'Boa';
    iconTitle = 'Uma fechadura (Deadbolt)';
    crackTimeLabel = 'Quebrada em 5 dias';
  } else {
    tier = 4;
    label = 'Forte';
    iconTitle = 'Cofre de banco';
    crackTimeLabel = 'Levaria 3 mil anos';
  }

  const hasLetter = /[a-zA-Z]/.test(password);
  const hasMinLength = password.length >= 8;
  const isStrongEnough = hasMinLength && hasLetter && hasNumber && !hasSevereWeakPattern;

  return {
    bits,
    tier,
    label,
    iconTitle,
    crackTimeLabel,
    isStrongEnough,
    hasMinLength,
    hasLetter,
    hasNumber,
    hasSymbol,
    hasUpper,
  };
}
