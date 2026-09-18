export const MESES_NOMES: Record<string, string> = {
  '1': 'JAN', '01': 'JAN', 'JAN': 'JAN', 'JANEIRO': 'JAN',
  '2': 'FEV', '02': 'FEV', 'FEV': 'FEV', 'FEVEREIRO': 'FEV',
  '3': 'MAR', '03': 'MAR', 'MAR': 'MAR', 'MARCO': 'MAR', 'MARÇO': 'MAR',
  '4': 'ABR', '04': 'ABR', 'ABR': 'ABR', 'ABRIL': 'ABR',
  '5': 'MAI', '05': 'MAI', 'MAI': 'MAI', 'MAIO': 'MAI',
  '6': 'JUN', '06': 'JUN', 'JUN': 'JUN', 'JUNHO': 'JUN',
  '7': 'JUL', '07': 'JUL', 'JUL': 'JUL', 'JULHO': 'JUL',
  '8': 'AGO', '08': 'AGO', 'AGO': 'AGO', 'AGOSTO': 'AGO',
  '9': 'SET', '09': 'SET', 'SET': 'SET', 'SETEMBRO': 'SET',
  '10': 'OUT', 'OUT': 'OUT', 'OUTUBRO': 'OUT',
  '11': 'NOV', 'NOV': 'NOV', 'NOVEMBRO': 'NOV',
  '12': 'DEZ', 'DEZ': 'DEZ', 'DEZEMBRO': 'DEZ',
};

export const MESES_NUMEROS: Record<string, number> = {
  JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6,
  JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12,
  '01': 1, '1': 1, '02': 2, '2': 2, '03': 3, '3': 3,
  '04': 4, '4': 4, '05': 5, '5': 5, '06': 6, '6': 6,
  '07': 7, '7': 7, '08': 8, '8': 8, '09': 9, '9': 9,
  '10': 10, '11': 11, '12': 12,
};

/**
 * Normaliza qualquer formato de validade (ex: "DEZ/2060", "12/2060", "2060", "dez/2027")
 * para o formato canônico estrito "MES/AAAA" (ex: "DEZ/2060").
 */
export function normalizeValidadeString(input: string | any): string {
  if (!input) return 'DEZ/2027';
  const str = String(input).trim().toUpperCase();
  if (!str) return 'DEZ/2027';

  // Se já estiver no formato MES/AAAA (ex: DEZ/2060)
  const regexMesAno = /^([A-Z]{3,10})\/(\d{4})$/;
  const matchMesAno = str.match(regexMesAno);
  if (matchMesAno) {
    const mes = matchMesAno[1];
    const ano = matchMesAno[2];
    const canonicalMes = MESES_NOMES[mes] || 'DEZ';
    return `${canonicalMes}/${ano}`;
  }

  // Se estiver no formato MM/AAAA (ex: 12/2060 ou 1/2028)
  const regexNumAno = /^(\d{1,2})\/(\d{4})$/;
  const matchNumAno = str.match(regexNumAno);
  if (matchNumAno) {
    const num = matchNumAno[1].padStart(2, '0');
    const ano = matchNumAno[2];
    const canonicalMes = MESES_NOMES[num] || 'DEZ';
    return `${canonicalMes}/${ano}`;
  }

  // Se for apenas o ano (ex: 2060)
  const regexAnoPuro = /^(\d{4})$/;
  if (regexAnoPuro.test(str)) {
    return `DEZ/${str}`;
  }

  return str;
}

/**
 * Faz parse da validade e avalia se expirou com base na data atual de São Paulo / Brasil.
 */
export function parseValidadeDate(input: string | any): { month: number; year: number; isExpired: boolean } {
  const norm = normalizeValidadeString(input);
  const parts = norm.split('/');
  const mesStr = parts[0] || 'DEZ';
  const anoStr = parts[1] || '2027';

  const month = MESES_NUMEROS[mesStr] || 12;
  const year = parseInt(anoStr, 10) || 2027;

  const now = new Date();
  const currYear = now.getFullYear();
  const currMonth = now.getMonth() + 1;

  const isExpired = currYear > year || (currYear === year && currMonth > month);
  return { month, year, isExpired };
}

/**
 * Resolve a chave canônica do titular para deduplicação (ex: 'user:1', 'user:349', 'student:5').
 */
export function resolveCanonicalOwnerKey(item: any): string {
  const raw = item.rawCarteirinha || item;
  const entityType = item.entityType || raw.entityType || (item.id?.startsWith('student-') ? 'student' : 'user');
  const entityId = String(item.entityId || raw.entityId || item.userId || raw.userId || item.id || '').replace(/^(user-|student-|cart-admin-)/, '');
  const userId = String(item.userId || raw.userId || '');

  // Caso especial Master Admin Yuri Cruz (ID 349 ou UID '1' ou cart-admin-349)
  if (
    entityId === '349' ||
    entityId === '1' ||
    userId === '1' ||
    userId === '349' ||
    item.id === 'cart-admin-349' ||
    item.id === 'user-349' ||
    item.id === 'user-1'
  ) {
    return 'user:1';
  }

  if (userId && userId !== 'null' && userId !== 'undefined') {
    return `${entityType}:${userId}`;
  }

  return `${entityType}:${entityId}`;
}

/**
 * Deduplica uma lista de carteirinhas preservando estritamente a mais recente (ou mais autoritativa)
 * para cada titular canônico.
 */
export function deduplicateCarteirinhasList(list: any[]): any[] {
  if (!Array.isArray(list) || list.length === 0) return [];

  // 1. Agrupar por titular canônico
  const groups = new Map<string, any[]>();
  for (const item of list) {
    const ownerKey = resolveCanonicalOwnerKey(item);
    if (!groups.has(ownerKey)) {
      groups.set(ownerKey, []);
    }
    groups.get(ownerKey)!.push(item);
  }

  // 2. Para cada titular, selecionar o melhor registro
  const result: any[] = [];
  for (const [, items] of groups.entries()) {
    if (items.length === 1) {
      result.push(items[0]);
      continue;
    }

    // Ordenar pelo mais recente e autoritativo
    items.sort((a, b) => {
      // Prioridade 1: Id canônico especial (ex: cart-admin-349)
      const aIsCartAdmin = String(a.id || '').startsWith('cart-admin-');
      const bIsCartAdmin = String(b.id || '').startsWith('cart-admin-');
      if (aIsCartAdmin && !bIsCartAdmin) return -1;
      if (!aIsCartAdmin && bIsCartAdmin) return 1;

      // Prioridade 2: data de atualização (updatedAt)
      const timeA = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const timeB = new Date(b.updatedAt || b.createdAt || 0).getTime();
      if (timeA !== timeB) {
        return timeB - timeA;
      }

      // Prioridade 3: viasEmitidas maior
      const viasA = Number(a.viasEmitidas || a.rawCarteirinha?.viasEmitidas || 1);
      const viasB = Number(b.viasEmitidas || b.rawCarteirinha?.viasEmitidas || 1);
      if (viasA !== viasB) {
        return viasB - viasA;
      }

      return 0;
    });

    result.push(items[0]);
  }

  return result;
}
