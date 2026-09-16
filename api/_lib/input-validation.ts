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
