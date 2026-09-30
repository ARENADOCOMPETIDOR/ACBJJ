import crypto from 'node:crypto';
import { eq, and, or, desc } from 'drizzle-orm';
import { db, isDatabaseUrlConfigured, ensureSchema } from './db.js';
import * as schema from './schema.js';
import { CONTRATOS_INICIAIS } from '../../src/data/contratosOficiais.js';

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
  vigencia?: {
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

/**
 * Normaliza textos removendo variações de quebra de linha (\r\n -> \n)
 * sem alterar o conteúdo textual jurídico do documento.
 */
function normalizeText(text?: string | null): string {
  if (!text) return '';
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
}

/**
 * Constrói a representação canônica determinística do documento oficial.
 * Exclui deliberadamente:
 * - O próprio hash (para evitar recursão/auto-referência);
 * - Timestamps de consulta e auditoria;
 * - IP e User-Agent;
 * - Dados de aceite;
 * - Histórico de versões (que conteria hashes anteriores recursivos).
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
 * Calcula o hash SHA-256 criptográfico real e determinístico
 * sobre a representação canônica do documento oficial.
 */
export function computeDocumentCanonicalHash(doc: any): string {
  const canonicalString = buildCanonicalDocumentRepresentation(doc);
  return crypto.createHash('sha256').update(canonicalString, 'utf8').digest('hex');
}

/**
 * Captura o IP real da requisição considerando proxies da Vercel / Cloud Run / CDN.
 * NUNCA confia em req.body.ip.
 */
export function extractClientIp(req?: any): string {
  if (!req) return 'indisponivel';

  // 1. x-forwarded-for: o primeiro IP da lista separada por vírgulas é o cliente original
  const xForwardedFor = req.headers?.['x-forwarded-for'] || req.headers?.['X-Forwarded-For'];
  if (xForwardedFor) {
    const rawStr = Array.isArray(xForwardedFor) ? xForwardedFor[0] : String(xForwardedFor);
    const firstIp = rawStr.split(',')[0].trim();
    if (firstIp && isValidIpCandidate(firstIp)) {
      return sanitizeIp(firstIp);
    }
  }

  // 2. x-real-ip
  const xRealIp = req.headers?.['x-real-ip'] || req.headers?.['X-Real-IP'];
  if (xRealIp) {
    const realStr = Array.isArray(xRealIp) ? xRealIp[0] : String(xRealIp).trim();
    if (realStr && isValidIpCandidate(realStr)) {
      return sanitizeIp(realStr);
    }
  }

  // 3. Socket / Connection remoteAddress
  const socketIp = req.socket?.remoteAddress || req.connection?.remoteAddress;
  if (socketIp && typeof socketIp === 'string') {
    const cleanSocketIp = sanitizeIp(socketIp);
    if (cleanSocketIp && isValidIpCandidate(cleanSocketIp)) {
      return cleanSocketIp;
    }
  }

  return 'indisponivel';
}

function sanitizeIp(ip: string): string {
  return ip.replace(/^::ffff:/, '').trim();
}

function isValidIpCandidate(ip: string): boolean {
  if (!ip || typeof ip !== 'string') return false;
  const clean = ip.trim();
  if (clean.length < 3) return false;
  // Rejeita valores arbitrários falsificados como "Web Client" ou strings aleatórias
  if (/^[a-zA-Z\s_]+$/.test(clean) && clean !== 'localhost') return false;
  return true;
}

/**
 * Captura o User-Agent real do request server-side.
 * NUNCA confia em req.body.dispositivo.
 */
export function extractUserAgent(req?: any): string {
  if (!req || !req.headers) return 'indisponivel';
  const ua = req.headers['user-agent'] || req.headers['User-Agent'];
  if (Array.isArray(ua)) return ua[0] || 'indisponivel';
  if (typeof ua === 'string' && ua.trim().length > 0) return ua.trim();
  return 'indisponivel';
}

export interface ContractAcceptanceInput {
  documentoId: string;
  // Subject: Titular / Beneficiário do documento
  subjectUserId: string | number;
  subjectNome?: string;
  subjectCpf?: string;
  // Actor: Quem efetivamente clicou e assinou digitalmente
  actorUserId?: string | number;
  actorNome?: string;
  actorCpf?: string;
  // Representante Legal (quando menor de 18 anos ou tutela)
  legalRepresentativeUserId?: string | number | null;
  legalRepresentativeNome?: string | null;
  legalRepresentativeCpf?: string | null;
  representanteRelacao?: 'pai' | 'mae' | 'tutor_legal' | 'responsavel' | 'proprio_titular' | string | null;
  // Contexto
  versaoSolicitada?: string;
  origem: 'cadastro' | 'campeonato' | 'plataforma' | 'central_documentos' | 'area_aluno_documentos' | string;
  termoAceito?: boolean;
  req?: any; // HTTP Request para coleta server-side de IP, timestamp e User-Agent
}

export interface ContractAcceptanceResult {
  success: boolean;
  reused: boolean;
  acceptanceId: string;
  documentoId: string;
  versao: string;
  hashDocumento: string;
  subjectUserId: string;
  actorUserId: string;
  legalRepresentativeUserId: string | null;
  representanteRelacao: string;
  dataHora: string;
  ip: string;
  userAgent: string;
  record: any;
  error?: string;
}

/**
 * Localiza a definição do documento oficial no Neon (contratos_oficiais)
 * com fallback para os CONTRATOS_INICIAIS homologados.
 */
export async function resolveOfficialDocument(documentoId: string): Promise<any | null> {
  if (!documentoId) return null;

  // 1. Tenta buscar no banco de dados primeiro
  if (isDatabaseUrlConfigured) {
    try {
      const rows = await db
        .select()
        .from(schema.contratosOficiais)
        .where(eq(schema.contratosOficiais.id, documentoId))
        .limit(1);

      if (rows.length > 0 && rows[0]) {
        const row = rows[0];
        const raw = (row.rawContrato as any) || {};
        return {
          ...raw,
          id: row.id,
          titulo: row.titulo || raw.titulo,
          versao: row.versao || raw.versao || '1.0',
        };
      }
    } catch (dbErr) {
      console.warn('[AcceptanceEngine] Notice querying contratos_oficiais from DB:', dbErr);
    }
  }

  // 2. Fallback para a lista canônica CONTRATOS_INICIAIS
  const foundInInitial = CONTRATOS_INICIAIS.find((c) => c.id === documentoId);
  if (foundInInitial) {
    return foundInInitial;
  }

  return null;
}

/**
 * MOTOR OFICIAL ÚNICO DE ACEITE DE CONTRATOS E REGULAMENTOS
 * 
 * Executa todas as 12 etapas canônicas:
 * 1. Localiza o documento oficial
 * 2. Determina a versão oficial vigente
 * 3. Constrói a representação canônica
 * 4. Calcula o hash SHA-256 criptográfico real
 * 5. Registra timestamp oficial UTC do servidor
 * 6. Captura IP server-side real (sem confiar no client)
 * 7. Captura User-Agent server-side real (sem confiar no client)
 * 8. Diferencia titular (subject), ator (actor) e representante legal
 * 9. Verifica se já existe aceite daquela versão/hash (idempotência contra duplo-envio)
 * 10. Se a versão mudou, cria novo aceite histórico preservando o anterior
 * 11. Grava raw_aceite enxuto (sem duplicar texto do contrato ou Base64)
 * 12. Persiste no Neon e retorna o registro canônico
 */
export async function registerContractAcceptance(
  input: ContractAcceptanceInput
): Promise<ContractAcceptanceResult> {
  const { documentoId, req } = input;

  if (!documentoId || String(documentoId).trim() === '') {
    throw new Error('documentoId é obrigatório para registrar aceite');
  }

  if (input.subjectUserId == null || String(input.subjectUserId).trim() === '') {
    throw new Error('subjectUserId (titular do contrato) é obrigatório');
  }

  // 1 & 2. Localiza documento oficial e determina versão vigente
  const officialDoc = await resolveOfficialDocument(documentoId);
  if (!officialDoc) {
    throw new Error(`Documento oficial não localizado: ${documentoId}`);
  }

  const versaoOficial = String(officialDoc.versao || '1.0').trim();

  // 3 & 4. Canonicalização e Hash SHA-256 Real
  const hashOficial = computeDocumentCanonicalHash(officialDoc);

  // 5, 6 & 7. Metadados controlados pelo servidor
  const serverTimestamp = new Date().toISOString();
  const clientIp = extractClientIp(req);
  const clientUserAgent = extractUserAgent(req);

  // 8. Separação rigorosa: Titular x Ator x Representante Legal
  const subjectUserIdStr = String(input.subjectUserId).trim();
  const subjectNomeStr = input.subjectNome ? String(input.subjectNome).trim() : '';
  const subjectCpfStr = input.subjectCpf ? String(input.subjectCpf).trim() : '';

  // Ator padrão = próprio titular (quando adulto)
  let actorUserIdStr = input.actorUserId != null ? String(input.actorUserId).trim() : subjectUserIdStr;
  let actorNomeStr = input.actorNome ? String(input.actorNome).trim() : subjectNomeStr;
  let actorCpfStr = input.actorCpf ? String(input.actorCpf).trim() : subjectCpfStr;

  let legalRepresentativeUserIdStr: string | null = null;
  let legalRepresentativeNomeStr: string | null = null;
  let legalRepresentativeCpfStr: string | null = null;
  let representanteRelacaoStr: string = 'proprio_titular';

  if (input.legalRepresentativeUserId != null) {
    legalRepresentativeUserIdStr = String(input.legalRepresentativeUserId).trim();
    legalRepresentativeNomeStr = input.legalRepresentativeNome ? String(input.legalRepresentativeNome).trim() : null;
    legalRepresentativeCpfStr = input.legalRepresentativeCpf ? String(input.legalRepresentativeCpf).trim() : null;
    actorUserIdStr = legalRepresentativeUserIdStr;
    actorNomeStr = legalRepresentativeNomeStr || actorNomeStr;
    actorCpfStr = legalRepresentativeCpfStr || actorCpfStr;
    representanteRelacaoStr = input.representanteRelacao ? String(input.representanteRelacao).trim() : 'responsavel';
  } else if (actorUserIdStr !== subjectUserIdStr) {
    legalRepresentativeUserIdStr = actorUserIdStr;
    legalRepresentativeNomeStr = actorNomeStr;
    legalRepresentativeCpfStr = actorCpfStr;
    representanteRelacaoStr = input.representanteRelacao ? String(input.representanteRelacao).trim() : 'responsavel';
  }

  // 9 & 10. Checagem de Idempotência e Detecção de Reaceite por Mudança de Versão
  if (isDatabaseUrlConfigured) {
    try {
      await ensureSchema().catch(() => {});
      const existingRows = await db
        .select()
        .from(schema.contratoAceites)
        .where(
          and(
            eq(schema.contratoAceites.contratoId, documentoId),
            or(
              eq(schema.contratoAceites.subjectUserId, subjectUserIdStr),
              eq(schema.contratoAceites.userId, subjectUserIdStr)
            )
          )
        )
        .orderBy(desc(schema.contratoAceites.dataAceite));

      if (existingRows.length > 0) {
        // Procura se já existe aceite exatamente para a MESMA VERSÃO e MESMO HASH
        const identicalAcceptance = existingRows.find((r) => {
          const rowVersao = r.versao || (r.rawAceite as any)?.versao;
          const rowHash = r.hashDocumento || (r.rawAceite as any)?.hashDocumento || (r.rawAceite as any)?.hashAssinatura;
          return rowVersao === versaoOficial && rowHash === hashOficial;
        });

        if (identicalAcceptance) {
          // Idempotência: não duplica inserção se já aceito com mesmos parâmetros
          const raw = (identicalAcceptance.rawAceite as any) || {};
          return {
            success: true,
            reused: true,
            acceptanceId: identicalAcceptance.id,
            documentoId,
            versao: versaoOficial,
            hashDocumento: hashOficial,
            subjectUserId: subjectUserIdStr,
            actorUserId: actorUserIdStr,
            legalRepresentativeUserId: legalRepresentativeUserIdStr,
            representanteRelacao: representanteRelacaoStr,
            dataHora: identicalAcceptance.dataAceite || raw.dataHora || serverTimestamp,
            ip: identicalAcceptance.ipAddress || raw.ip || clientIp,
            userAgent: identicalAcceptance.userAgent || raw.userAgent || clientUserAgent,
            record: {
              ...raw,
              id: identicalAcceptance.id,
              documentoId,
              versao: versaoOficial,
              hashDocumento: hashOficial,
              hashAssinatura: hashOficial,
              subjectUserId: subjectUserIdStr,
              actorUserId: actorUserIdStr,
              legalRepresentativeUserId: legalRepresentativeUserIdStr,
              representanteRelacao: representanteRelacaoStr,
              dataHora: identicalAcceptance.dataAceite || raw.dataHora || serverTimestamp,
              ip: identicalAcceptance.ipAddress || raw.ip || clientIp,
              userAgent: identicalAcceptance.userAgent || raw.userAgent || clientUserAgent,
            },
          };
        }
      }
    } catch (checkErr) {
      console.warn('[AcceptanceEngine] Notice querying prior acceptances (continuing):', checkErr);
    }
  }

  // 11. Montagem do raw_aceite enxuto (SEM capítulos, texto ou Base64)
  const acceptanceId = `aceite_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;

  const cleanRawAceite = {
    id: acceptanceId,
    documentoId,
    documentoTitulo: officialDoc.titulo || 'Documento Oficial',
    versao: versaoOficial,
    hashDocumento: hashOficial,
    hashAssinatura: hashOficial,
    subjectUserId: subjectUserIdStr,
    subjectNome: subjectNomeStr,
    subjectCpf: subjectCpfStr,
    actorUserId: actorUserIdStr,
    actorNome: actorNomeStr,
    actorCpf: actorCpfStr,
    legalRepresentativeUserId: legalRepresentativeUserIdStr,
    legalRepresentativeNome: legalRepresentativeNomeStr,
    legalRepresentativeCpf: legalRepresentativeCpfStr,
    representanteRelacao: representanteRelacaoStr,
    origem: input.origem || 'plataforma',
    dataHora: serverTimestamp,
    dataAceite: serverTimestamp,
    ip: clientIp,
    userAgent: clientUserAgent,
    dispositivo: clientUserAgent !== 'indisponivel' ? clientUserAgent : 'Web Client',
    navegador: clientUserAgent !== 'indisponivel' ? clientUserAgent : 'Web Browser',
    status: 'valido',
    termoAceito: input.termoAceito !== false,
    // Aliases para compatibilidade total com código legado
    usuarioId: subjectUserIdStr,
    userId: subjectUserIdStr,
    usuarioNome: subjectNomeStr,
    usuarioCpf: subjectCpfStr,
  };

  // 12. Persistência aditiva no Neon
  if (isDatabaseUrlConfigured) {
    try {
      await db.insert(schema.contratoAceites).values({
        id: acceptanceId,
        contratoId: documentoId,
        userId: subjectUserIdStr,
        dataAceite: serverTimestamp,
        rawAceite: cleanRawAceite,
        versao: versaoOficial,
        hashDocumento: hashOficial,
        subjectUserId: subjectUserIdStr,
        actorUserId: actorUserIdStr,
        legalRepresentativeUserId: legalRepresentativeUserIdStr,
        representanteRelacao: representanteRelacaoStr,
        ipAddress: clientIp,
        userAgent: clientUserAgent,
        origem: input.origem || 'plataforma',
        status: 'valido',
        createdAt: new Date(),
      });
    } catch (persistErr: any) {
      if (persistErr?.code === '42703' || String(persistErr?.message).includes('column')) {
        console.warn('[AcceptanceEngine] Schema migration notice on insert, bootstrapping schema:', persistErr?.message);
        try {
          await ensureSchema(true);
          await db.insert(schema.contratoAceites).values({
            id: acceptanceId,
            contratoId: documentoId,
            userId: subjectUserIdStr,
            dataAceite: serverTimestamp,
            rawAceite: cleanRawAceite,
            versao: versaoOficial,
            hashDocumento: hashOficial,
            subjectUserId: subjectUserIdStr,
            actorUserId: actorUserIdStr,
            legalRepresentativeUserId: legalRepresentativeUserIdStr,
            representanteRelacao: representanteRelacaoStr,
            ipAddress: clientIp,
            userAgent: clientUserAgent,
            origem: input.origem || 'plataforma',
            status: 'valido',
            createdAt: new Date(),
          });
        } catch (retryErr: any) {
          console.warn('[AcceptanceEngine] Fallback to core columns insert:', retryErr?.message);
          await db.insert(schema.contratoAceites).values({
            id: acceptanceId,
            contratoId: documentoId,
            userId: subjectUserIdStr,
            dataAceite: serverTimestamp,
            rawAceite: cleanRawAceite,
          });
        }
      } else {
        console.error('[AcceptanceEngine] Fatal DB insert error:', persistErr);
        throw persistErr;
      }
    }
  }

  return {
    success: true,
    reused: false,
    acceptanceId,
    documentoId,
    versao: versaoOficial,
    hashDocumento: hashOficial,
    subjectUserId: subjectUserIdStr,
    actorUserId: actorUserIdStr,
    legalRepresentativeUserId: legalRepresentativeUserIdStr,
    representanteRelacao: representanteRelacaoStr,
    dataHora: serverTimestamp,
    ip: clientIp,
    userAgent: clientUserAgent,
    record: cleanRawAceite,
  };
}

/**
 * Registra múltiplos aceites em lote (ex.: durante o /register ou matrícula),
 * processando cada documento pelo motor canônico.
 */
export async function registerBatchContractAcceptance(
  items: ContractAcceptanceInput[]
): Promise<ContractAcceptanceResult[]> {
  const results: ContractAcceptanceResult[] = [];
  for (const item of items) {
    try {
      const res = await registerContractAcceptance(item);
      results.push(res);
    } catch (err: any) {
      console.error(`[AcceptanceEngine] Error registering acceptance for ${item.documentoId}:`, err);
      results.push({
        success: false,
        reused: false,
        acceptanceId: '',
        documentoId: item.documentoId,
        versao: '1.0',
        hashDocumento: '',
        subjectUserId: String(item.subjectUserId),
        actorUserId: String(item.actorUserId || item.subjectUserId),
        legalRepresentativeUserId: item.legalRepresentativeUserId ? String(item.legalRepresentativeUserId) : null,
        representanteRelacao: item.representanteRelacao || 'proprio_titular',
        dataHora: new Date().toISOString(),
        ip: extractClientIp(item.req),
        userAgent: extractUserAgent(item.req),
        record: null,
        error: err?.message || String(err),
      });
    }
  }
  return results;
}

/**
 * Consulta o histórico de aceites de um determinado usuário ou documento.
 */
export async function getContractAcceptanceHistory(filter?: {
  documentoId?: string;
  userId?: string | number;
}): Promise<any[]> {
  if (!isDatabaseUrlConfigured) return [];

  try {
    let query = db.select().from(schema.contratoAceites);
    const conditions: any[] = [];

    if (filter?.documentoId) {
      conditions.push(eq(schema.contratoAceites.contratoId, filter.documentoId));
    }

    if (filter?.userId) {
      const uidStr = String(filter.userId);
      conditions.push(
        or(
          eq(schema.contratoAceites.subjectUserId, uidStr),
          eq(schema.contratoAceites.userId, uidStr)
        )
      );
    }

    const rows = conditions.length > 0
      ? await query.where(and(...conditions)).orderBy(desc(schema.contratoAceites.dataAceite))
      : await query.orderBy(desc(schema.contratoAceites.dataAceite));

    return rows.map((r) => {
      const raw = (r.rawAceite as any) || {};
      return {
        id: r.id,
        contratoId: r.contratoId,
        documentoId: r.contratoId,
        userId: r.userId,
        usuarioId: r.userId,
        subjectUserId: r.subjectUserId || r.userId,
        actorUserId: r.actorUserId || r.userId,
        legalRepresentativeUserId: r.legalRepresentativeUserId,
        representanteRelacao: r.representanteRelacao,
        versao: r.versao || raw.versao || '1.0',
        hashDocumento: r.hashDocumento || raw.hashDocumento || raw.hashAssinatura,
        hashAssinatura: r.hashDocumento || raw.hashAssinatura,
        ipAddress: r.ipAddress || raw.ip,
        ip: r.ipAddress || raw.ip,
        userAgent: r.userAgent || raw.userAgent,
        origem: r.origem || raw.origem,
        status: r.status || raw.status || 'valido',
        dataAceite: r.dataAceite || raw.dataHora,
        dataHora: r.dataAceite || raw.dataHora,
        ...raw,
      };
    });
  } catch (err) {
    console.error('[AcceptanceEngine] Error fetching acceptance history:', err);
    return [];
  }
}
