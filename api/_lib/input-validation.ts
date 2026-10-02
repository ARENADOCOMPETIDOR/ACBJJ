/**
 * Input sanitization and validation helpers to prevent corrupted, orphan, or placeholder records.
 */

export interface ValidationResult {
  isValid: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export function validatePersonName(name?: string | null): ValidationResult {
  if (!name || String(name).trim() === '') {
    return {
      isValid: false,
      errorCode: 'INVALID_NAME',
      errorMessage: 'O nome é obrigatório e não pode ser vazio.',
    };
  }

  const trimmed = String(name).trim();
  const upper = trimmed.toUpperCase();

  if (
    upper === 'UNDEFINED' ||
    upper === 'NULL' ||
    upper === '[OBJECT OBJECT]' ||
    upper === 'NAN' ||
    upper.includes('CORRUPTED') ||
    upper.includes('CORROMPIDO')
  ) {
    return {
      isValid: false,
      errorCode: 'CORRUPTED_NAME',
      errorMessage: `Nome inválido ou corrompido detectado: "${trimmed}".`,
    };
  }

  if (trimmed.length < 2) {
    return {
      isValid: false,
      errorCode: 'NAME_TOO_SHORT',
      errorMessage: 'O nome deve conter no mínimo 2 caracteres válidos.',
    };
  }

  return { isValid: true };
}

export function validateCPF(cpf?: string | null, isProvisorioAllowed = true, isMasterAdminCanonicalReservedAllowed = false): ValidationResult {
  if (!cpf) return { isValid: true }; // optional if not provided
  const raw = String(cpf).trim();
  if (!raw) return { isValid: true };

  // Allow provisional IDs for minors (e.g. INF-..., IIP-...)
  if (isProvisorioAllowed && (raw.startsWith('INF-') || raw.startsWith('IIP-') || raw.startsWith('INF') || raw.startsWith('IIP'))) {
    return { isValid: true };
  }

  const digits = raw.replace(/\D/g, '');
  if (digits.length === 0) {
    return {
      isValid: false,
      errorCode: 'INVALID_CPF_FORMAT',
      errorMessage: 'CPF não pode conter apenas caracteres não numéricos.',
    };
  }

  // Master Admin canonical reserved system CPF (00000000000 ONLY when explicitly verified for canonical master admin)
  if (isMasterAdminCanonicalReservedAllowed && digits === '00000000000') {
    return { isValid: true };
  }

  // Reject repeated sequences (00000000000, 11111111111, etc.) for all other accounts
  if (/^(\d)\1{10}$/.test(digits)) {
    return {
      isValid: false,
      errorCode: 'CORRUPTED_CPF_SEQUENCE',
      errorMessage: `CPF inválido / sequência repetida (${digits}) não é permitida.`,
    };
  }

  if (digits.length !== 11) {
    return {
      isValid: false,
      errorCode: 'INVALID_CPF_LENGTH',
      errorMessage: `CPF deve conter exatamente 11 dígitos numéricos (recebido ${digits.length}).`,
    };
  }

  // Checksum calculation
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(digits.charAt(i), 10) * (10 - i);
  }
  let rest = 11 - (sum % 11);
  let digit1 = rest === 10 || rest === 11 ? 0 : rest;
  if (digit1 !== parseInt(digits.charAt(9), 10)) {
    return {
      isValid: false,
      errorCode: 'INVALID_CPF_CHECKSUM',
      errorMessage: 'CPF inválido (dígito verificador não confere).',
    };
  }

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(digits.charAt(i), 10) * (11 - i);
  }
  rest = 11 - (sum % 11);
  let digit2 = rest === 10 || rest === 11 ? 0 : rest;
  if (digit2 !== parseInt(digits.charAt(10), 10)) {
    return {
      isValid: false,
      errorCode: 'INVALID_CPF_CHECKSUM',
      errorMessage: 'CPF inválido (dígito verificador não confere).',
    };
  }

  return { isValid: true };
}

/**
 * Normaliza um e-mail garantindo:
 * 1. Letras minúsculas sempre;
 * 2. Remoção de espaços acidentais;
 * 3. Prevenção de múltiplos '@' duplicados.
 */
export function normalizeEmail(raw?: string | null): string {
  if (!raw) return '';
  let clean = String(raw).toLowerCase().replace(/\s+/g, '');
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
 * Formata telefone/WhatsApp no padrão canônico:
 * Celular: (99) 9 9999-9999 (11 dígitos)
 * Fixo: (99) 9999-9999 (10 dígitos)
 */
export function formatWhatsApp(value?: string | null): string {
  const nums = String(value || '').replace(/\D/g, '');
  const limited = nums.slice(0, 11);
  if (limited.length <= 2) return limited.length > 0 ? `(${limited}` : '';
  if (limited.length <= 6) return `(${limited.slice(0, 2)}) ${limited.slice(2)}`;
  if (limited.length <= 10) {
    if (limited.length > 2 && limited[2] === '9') {
      if (limited.length <= 7) {
        return `(${limited.slice(0, 2)}) 9 ${limited.slice(3)}`;
      }
      return `(${limited.slice(0, 2)}) 9 ${limited.slice(3, 7)}-${limited.slice(7)}`;
    }
    return `(${limited.slice(0, 2)}) ${limited.slice(2, 6)}-${limited.slice(6)}`;
  }
  return `(${limited.slice(0, 2)}) ${limited.slice(2, 3)} ${limited.slice(3, 7)}-${limited.slice(7, 11)}`;
}

export interface PasswordStrengthResult {
  bits: number;
  tier: 0 | 1 | 2 | 3 | 4;
  label: string;
  isStrongEnough: boolean;
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
}

const COMMON_WEAK_PASSWORDS = [
  '123456', '12345678', '123456789', '1234567890', 'password', 'senha',
  'qwerty', 'asdfgh', 'abcdefgh', '11111111', '00000000', 'letmein',
  'admin123', 'senha123', 'brasil123', 'acbjj123', 'jiujitsu',
];

/**
 * Calcula a força da senha server-side de forma idêntica à política de segurança do Criar Conta.
 */
export function calculatePasswordStrength(password?: string | null): PasswordStrengthResult {
  const pwd = String(password || '');
  if (!pwd || pwd.length === 0) {
    return {
      bits: 0,
      tier: 0,
      label: 'Nenhuma proteção',
      isStrongEnough: false,
      hasMinLength: false,
      hasLetter: false,
      hasNumber: false,
    };
  }

  const hasLower = /[a-z]/.test(pwd);
  const hasUpper = /[A-Z]/.test(pwd);
  const hasNumber = /[0-9]/.test(pwd);
  const hasSymbol = /[^a-zA-Z0-9]/.test(pwd);

  let poolSize = 0;
  if (hasLower) poolSize += 26;
  if (hasUpper) poolSize += 26;
  if (hasNumber) poolSize += 10;
  if (hasSymbol) poolSize += 33;
  if (poolSize === 0) poolSize = 1;

  const rawBits = pwd.length * Math.log2(poolSize);

  const lowerPw = pwd.toLowerCase();
  const isCommonWeak = COMMON_WEAK_PASSWORDS.some((w) => lowerPw === w || lowerPw.includes(w));
  const isAllSameChar = /^(.)\1+$/.test(pwd);

  let maxSequential = 1;
  let currentRun = 1;
  for (let i = 1; i < pwd.length; i++) {
    const diff = pwd.charCodeAt(i) - pwd.charCodeAt(i - 1);
    if (diff === 1 || diff === -1) {
      currentRun += 1;
      maxSequential = Math.max(maxSequential, currentRun);
    } else {
      currentRun = 1;
    }
  }

  const hasSevereWeakPattern = isCommonWeak || isAllSameChar || maxSequential >= 6;

  let tier: 0 | 1 | 2 | 3 | 4 = 1;
  let label = 'Fraca';

  const bits = hasSevereWeakPattern ? Math.min(10, Math.round(rawBits * 0.1)) : Math.round(rawBits);

  if (hasSevereWeakPattern || bits < 30) {
    tier = 1;
    label = 'Fraca';
  } else if (bits < 50) {
    tier = 2;
    label = 'Razoável';
  } else if (bits < 70) {
    tier = 3;
    label = 'Boa';
  } else {
    tier = 4;
    label = 'Forte';
  }

  const hasLetter = /[a-zA-Z]/.test(pwd);
  const hasMinLength = pwd.length >= 8;
  const isStrongEnough = hasMinLength && hasLetter && hasNumber && !hasSevereWeakPattern;

  return {
    bits,
    tier,
    label,
    isStrongEnough,
    hasMinLength,
    hasLetter,
    hasNumber,
  };
}
