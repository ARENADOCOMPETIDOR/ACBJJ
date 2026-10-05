export function maskPhone(value: string): string {
  const clean = value.replace(/\D/g, '');
  if (clean.length === 0) return '';
  if (clean.length <= 2) return `(${clean}`;
  if (clean.length <= 6) return `(${clean.slice(0, 2)}) ${clean.slice(2)}`;
  if (clean.length <= 10) return `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`;
  return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7, 11)}`;
}

/**
 * Formata telefone/WhatsApp no padrão canônico do sistema:
 * (99) 9 9999-9999 para números com 11 dígitos, ou (99) 9999-9999 para 10 dígitos.
 */
export function formatWhatsApp(value: string): string {
  let nums = (value || '').replace(/\D/g, '');
  // Se o número foi colado com código do Brasil (+55 ou 55), remove para manter os 11 dígitos
  if ((nums.startsWith('55') && nums.length > 11) || (nums.startsWith('055') && nums.length > 12)) {
    nums = nums.replace(/^0?55/, '');
  }
  const limited = nums.slice(0, 11);
  if (limited.length === 0) return '';
  if (limited.length <= 2) return `(${limited}`;
  
  // Se o 3º dígito for 9 (celular/WhatsApp padrão brasileiro de 11 dígitos)
  if (limited.length > 2 && limited[2] === '9') {
    if (limited.length === 3) {
      return `(${limited.slice(0, 2)}) 9`;
    }
    if (limited.length <= 7) {
      return `(${limited.slice(0, 2)}) 9 ${limited.slice(3)}`;
    }
    return `(${limited.slice(0, 2)}) 9 ${limited.slice(3, 7)}-${limited.slice(7)}`;
  }
  
  // Fallback para telefones fixos (10 dígitos)
  if (limited.length <= 6) return `(${limited.slice(0, 2)}) ${limited.slice(2)}`;
  if (limited.length <= 10) return `(${limited.slice(0, 2)}) ${limited.slice(2, 6)}-${limited.slice(6)}`;
  return `(${limited.slice(0, 2)}) 9 ${limited.slice(3, 7)}-${limited.slice(7)}`;
}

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

export function formatUppercase(value: string): string {
  return (value || '').toUpperCase();
}

export function maskCPF(value: string): string {
  const clean = (value || '').replace(/\D/g, '').slice(0, 11);
  if (clean === '00000000000') return '00000000000';
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 3)}.${clean.slice(3)}`;
  if (clean.length <= 9) return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6)}`;
  return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6, 9)}-${clean.slice(9)}`;
}

export function formatDateBR(dateInput?: string | Date | null, fallback: string = ''): string {
  if (!dateInput) return fallback;
  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return fallback;
    const day = String(dateInput.getDate()).padStart(2, '0');
    const month = String(dateInput.getMonth() + 1).padStart(2, '0');
    const year = dateInput.getFullYear();
    return `${day}/${month}/${year}`;
  }

  const str = String(dateInput).trim();
  if (!str) return fallback;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str) || /^\d{2}\/\d{2}\/\d{4}/.test(str)) {
    return str;
  }

  const datePart = str.split('T')[0].split(' ')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const [year, month, day] = datePart.split('-');
    const rest = str.includes(' ') ? str.substring(datePart.length) : (str.includes('T') ? ' ' + str.split('T')[1].slice(0, 5) : '');
    return `${day}/${month}/${year}${rest}`;
  }

  return str;
}
