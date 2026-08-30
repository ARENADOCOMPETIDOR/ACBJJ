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

/**
 * Calculates password entropy in bits:
 * bits = length * log2(poolSize)
 *
 * Tiers:
 * - Tier 0: 0 bits (vazio) -> "Porta aberta"
 * - Tier 1: < 30 bits -> "Clipe de papel" / "Quebrada instantaneamente"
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

  const bits = Math.round(password.length * Math.log2(poolSize));

  let tier: 0 | 1 | 2 | 3 | 4 = 1;
  let label = 'Fraca';
  let iconTitle = 'Um clipe de papel';
  let crackTimeLabel = 'Quebrada instantaneamente';

  if (bits < 30) {
    tier = 1;
    label = 'Fraca';
    iconTitle = 'Um clipe de papel';
    crackTimeLabel = 'Quebrada instantaneamente';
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
  const isStrongEnough = hasMinLength && hasLetter && hasNumber;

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
