/**
 * Utilitários para CPF Oficial e CPF Provisório de Menores (INF- / IIP-)
 * e tratamento de e-mails sintéticos / placeholders (@arena.com).
 * 
 * Regra Permanente:
 * - Nenhuma máscara ou validação de CPF deve destruir ou invalidar CPFs provisórios (INF- / IIP-).
 * - Todo e-mail que termina em @arena.com é um identificador técnico sintético e deve ser mascarado na UI.
 */

export function isProvisionalCpf(cpf: string | null | undefined): boolean {
  if (!cpf) return false;
  const raw = String(cpf).trim().toUpperCase();
  return (
    raw.startsWith('INF-') ||
    raw.startsWith('IIP-') ||
    raw.startsWith('INF') ||
    raw.startsWith('IIP')
  );
}

export function isSyntheticEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = String(email).trim().toLowerCase();
  return clean.endsWith('@arena.com');
}

export function getCleanDisplayEmail(email: string | null | undefined, naoPossuiEmail?: boolean): string {
  if (naoPossuiEmail || !email) return '';
  if (isSyntheticEmail(email)) return '';
  return String(email).trim();
}

export function formatUserDisplayEmail(email: string | null | undefined, naoPossuiEmail?: boolean): string {
  const clean = getCleanDisplayEmail(email, naoPossuiEmail);
  return clean || 'Sem e-mail cadastrado';
}

export function maskCPF(value: string | null | undefined): string {
  if (!value) return '';
  const valStr = String(value).trim();
  if (isProvisionalCpf(valStr)) {
    return valStr.toUpperCase();
  }
  const clean = valStr.replace(/\D/g, '');
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 3)}.${clean.slice(3)}`;
  if (clean.length <= 9) return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6)}`;
  return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6, 9)}-${clean.slice(9, 11)}`;
}

export function formatCPF(value: string | null | undefined): string {
  return maskCPF(value);
}

export function isValidCPF(cpf: string | null | undefined): boolean {
  if (!cpf) return false;
  const raw = String(cpf).trim();
  if (isProvisionalCpf(raw)) return true;
  const clean = raw.replace(/\D/g, '');
  if (clean === '00000000000') return true; // Identificador Especial de Administrador Geral
  if (clean.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(clean)) return false;

  let sum = 0;
  for (let i = 1; i <= 9; i++) {
    sum += parseInt(clean.substring(i - 1, i), 10) * (11 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  if (remainder !== parseInt(clean.substring(9, 10), 10)) return false;

  sum = 0;
  for (let i = 1; i <= 10; i++) {
    sum += parseInt(clean.substring(i - 1, i), 10) * (12 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  if (remainder !== parseInt(clean.substring(10, 11), 10)) return false;

  return true;
}

export function validarCPF(cpf: string | null | undefined): boolean {
  return isValidCPF(cpf);
}

/**
 * Gera o próximo CPF Provisório sequencial único no formato INF-00000000001
 * garantindo a mesma numeração ininterrupta global em todo o sistema.
 */
export function generateProvisionalCPF(
  usuariosList: any[] = [],
  alunosList: any[] = [],
  aulasExperimentaisList: any[] = []
): string {
  let maxNum = 0;
  const parseNum = (cpfStr?: string) => {
    if (!cpfStr) return;
    const clean = String(cpfStr).trim().toUpperCase();
    if (!clean.startsWith('INF-') && !clean.startsWith('IIP-') && !clean.startsWith('INF') && !clean.startsWith('IIP')) return;
    const digitsOnly = clean.replace(/\D/g, '');
    const num = parseInt(digitsOnly, 10);
    if (!isNaN(num) && num > maxNum) {
      maxNum = num;
    }
  };

  (usuariosList || []).forEach((u) => parseNum(u?.cpf));
  (alunosList || []).forEach((a) => parseNum(a?.cpf));
  (aulasExperimentaisList || []).forEach((e) => parseNum(e?.cpf));

  const nextNum = maxNum + 1;
  return `INF-${String(nextNum).padStart(11, '0')}`;
}
