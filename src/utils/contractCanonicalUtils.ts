// [ACBJJ Oficial] Utilitários Criptográficos e Canônicos de Contratos Oficiais

export interface CanonicalDocumentPayload {
  id: string;
  versao: string;
  titulo: string;
  subtitulo?: string;
  tipo?: string;
  categoria?: string;
  descricao?: string;
  cabecalhoInstitucional?: string;
  rodapeInstitucional?: string;
  vigencia: {
    inicio?: string;
    fim?: string;
    status?: string;
  };
  capitulos: Array<{
    numero: number;
    id: string;
    titulo: string;
    subtitulo?: string;
    conteudo: string;
  }>;
}

function normalizeText(text?: string | null): string {
  if (!text) return '';
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
}

/**
 * Constrói a representação canônica normalizada do documento.
 * Exclui deliberadamente:
 * - O próprio hash (para evitar recursão/auto-referência);
 * - Timestamps de consulta e auditoria;
 * - Dados dinâmicos de aceites e histórico.
 */
export function buildCanonicalDocumentRepresentation(doc: any): string {
  if (!doc) return '{}';

  const rawCapitulos = Array.isArray(doc.capitulos) ? doc.capitulos : [];
  const sortedCapitulos = [...rawCapitulos]
    .sort((a, b) => (Number(a.numero) || 0) - (Number(b.numero) || 0))
    .map((cap) => ({
      numero: Number(cap.numero) || 0,
      id: String(cap.id || '').trim(),
      titulo: normalizeText(cap.titulo),
      subtitulo: normalizeText(cap.subtitulo),
      conteudo: normalizeText(cap.conteudo),
    }));

  const canonicalObj: CanonicalDocumentPayload = {
    id: String(doc.id || '').trim(),
    versao: String(doc.versao || '1.0').trim(),
    titulo: normalizeText(doc.titulo),
    subtitulo: normalizeText(doc.subtitulo),
    tipo: normalizeText(doc.tipo || 'regulamento'),
    categoria: normalizeText(doc.categoria || 'geral'),
    descricao: normalizeText(doc.descricao),
    cabecalhoInstitucional: normalizeText(doc.cabecalhoInstitucional),
    rodapeInstitucional: normalizeText(doc.rodapeInstitucional),
    vigencia: {
      inicio: normalizeText(doc.vigencia?.inicio),
      fim: normalizeText(doc.vigencia?.fim),
      status: normalizeText(doc.vigencia?.status || 'vigente'),
    },
    capitulos: sortedCapitulos,
  };

  return JSON.stringify(canonicalObj);
}

/**
 * Calcula o hash SHA-256 de forma universal (Web Crypto API / Node.js).
 */
export async function calculateSha256(text: string): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const enc = new TextEncoder().encode(text);
    const buf = await globalThis.crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  try {
    const nodeCrypto = await import('node:crypto');
    return nodeCrypto.createHash('sha256').update(text).digest('hex');
  } catch {
    throw new Error('Ambiente não possui suporte a SHA-256 criptográfico');
  }
}

/**
 * Calcula o hash canônico SHA-256 do documento oficial para publicação e integridade.
 */
export async function computeCanonicalHashAsync(doc: any): Promise<string> {
  const canonical = buildCanonicalDocumentRepresentation(doc);
  return calculateSha256(canonical);
}
