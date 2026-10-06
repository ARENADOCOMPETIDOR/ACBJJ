// [ACBJJ Oficial] Shield Central de Isolamento e Governança de Campeonatos
// Este arquivo é a referência canônica ÚNICA para ownership, isolamento e auditoria.
// Política estrita: FAIL-CLOSED. Nunca liberar visão global para Organizador Terceiro.

export interface CanonicalOwnerResolution {
  ownerId: string | null;
  isGeneralAdmin: boolean;
  isAmbiguous: boolean;
  source: 'direct' | 'raw' | 'general' | 'none';
  motivo?: string;
}

export interface InconsistencyRecord {
  id: string;
  tipo: 'OWNER_INVALIDO' | 'DIVERGENCIA_RAW' | 'SEM_OWNER' | 'NOME_DIVERGENTE' | 'INSCRICAO_ORFÃ';
  descricao: string;
  corrigivel: boolean;
  detalhe?: any;
}

export interface IsolationAuditResult {
  totalOrganizadores: number;
  totalCampeonatos: number;
  campeonatosCorretamenteVinculados: number;
  campeonatosSemOwner: number;
  ownersInvalidos: Array<{ champId: string; nome: string; ownerId: string; motivo: string }>;
  divergenciasFieldRaw: Array<{ champId: string; nome: string; campoPrincipal: any; campoRaw: any; tipo: string }>;
  campeonatosAdminGeral: number;
  inscricoesForaDeEscopo: Array<{ inscId: string; atletaNome: string; campeonatoId: string; motivo: string }>;
  inconsistencias: InconsistencyRecord[];
  statusGeral: 'INTEGRO' | 'INCONSISTENCIAS';
  resumo: string;
}

export interface IsolationRepairItem {
  champId: string;
  nome: string;
  alteracoes: Record<string, { antes: any; depois: any }>;
  descricao: string;
}

export interface IsolationRepairResult {
  sucesso: boolean;
  totalCorrigidos: number;
  totalBloqueados: number;
  correcoes: IsolationRepairItem[];
  bloqueados: Array<{ champId: string; motivo: string }>;
}

/**
 * 1. Resolução canônica de propriedade do campeonato.
 * Regras:
 * - Se criadoPorAdminGeral === true (no registro ou no raw), pertence exclusivamente à Administração Geral.
 * - Prioridade absoluta: campo principal `campeonatoAdminId`.
 * - Fallback de compatibilidade: `rawCampeonato.campeonatoAdminId`.
 * - Se ambos existirem com valores divergentes não-nulos, detecta ambiguidade (FAIL-CLOSED).
 * - NUNCA infere owner por nome de campeonato, nome de organizador, projeto ou email.
 */
export function resolveCanonicalChampionshipOwner(champ: any): CanonicalOwnerResolution {
  if (!champ) {
    return { ownerId: null, isGeneralAdmin: true, isAmbiguous: false, source: 'none' };
  }

  const raw = (champ.rawCampeonato as any) || champ;
  const isGeralFlag = champ.criadoPorAdminGeral === true || raw.criadoPorAdminGeral === true;

  if (isGeralFlag) {
    return {
      ownerId: null,
      isGeneralAdmin: true,
      isAmbiguous: false,
      source: 'general',
      motivo: 'Marcado explicitamente como criadoPorAdminGeral',
    };
  }

  const directId = champ.campeonatoAdminId ? String(champ.campeonatoAdminId).trim() : '';
  const rawId = raw.campeonatoAdminId ? String(raw.campeonatoAdminId).trim() : '';

  // Se ambos foram definidos e diferem entre si
  if (directId && rawId && directId !== rawId) {
    return {
      ownerId: directId, // Prioriza directId mas acusa ambiguidade
      isGeneralAdmin: false,
      isAmbiguous: true,
      source: 'direct',
      motivo: `Divergência entre campeonatoAdminId ('${directId}') e rawCampeonato.campeonatoAdminId ('${rawId}')`,
    };
  }

  if (directId) {
    if (directId === 'admin_geral') {
      return { ownerId: null, isGeneralAdmin: true, isAmbiguous: false, source: 'general' };
    }
    return { ownerId: directId, isGeneralAdmin: false, isAmbiguous: false, source: 'direct' };
  }

  if (rawId) {
    if (rawId === 'admin_geral') {
      return { ownerId: null, isGeneralAdmin: true, isAmbiguous: false, source: 'general' };
    }
    return { ownerId: rawId, isGeneralAdmin: false, isAmbiguous: false, source: 'raw' };
  }

  // Sem owner definido -> pertence à Administração Geral por padrão
  return {
    ownerId: null,
    isGeneralAdmin: true,
    isAmbiguous: false,
    source: 'general',
    motivo: 'Nenhum campeonatoAdminId definido no registro principal nem no raw',
  };
}

/**
 * 2. Verifica se um campeonato pertence à Administração Geral (Yuri Cruz / admin)
 */
export function isChampionshipOwnedByGeneralAdmin(champ: any): boolean {
  const resolution = resolveCanonicalChampionshipOwner(champ);
  return resolution.isGeneralAdmin;
}

/**
 * 3. Valida se o campeonato pertence estritamente ao organizador terceiro especificado.
 * FAIL-CLOSED: Se adminId for nulo, indefinido ou vazio, retorna false.
 */
export function isChampionshipOwnedBy(champ: any, adminId: string | null | undefined): boolean {
  if (!adminId || typeof adminId !== 'string') return false;
  const cleanAdminId = adminId.trim();
  if (!cleanAdminId) return false;

  const resolution = resolveCanonicalChampionshipOwner(champ);
  if (resolution.isGeneralAdmin || !resolution.ownerId) {
    return false;
  }

  return resolution.ownerId === cleanAdminId;
}

/**
 * 4. Filtra uma lista de campeonatos para um organizador específico.
 * FAIL-CLOSED: Se adminId não for informado e não for isGeneralAdmin, retorna array vazio [].
 */
export function filterChampionshipsForOrganizer<T = any>(
  championships: T[],
  adminId: string | null | undefined,
  isGeneralAdmin: boolean = false
): T[] {
  if (!Array.isArray(championships)) return [];

  // Administrador Geral tem acesso a todos
  if (isGeneralAdmin) {
    return championships;
  }

  // Organizador Terceiro SEM ID -> Fail-closed imediato
  if (!adminId || typeof adminId !== 'string' || !adminId.trim()) {
    return [];
  }

  const cleanAdminId = adminId.trim();
  return championships.filter((c) => isChampionshipOwnedBy(c, cleanAdminId));
}

/**
 * 5. Filtra uma lista de inscrições para conter somente inscrições pertencentes
 * aos campeonatos autorizados do organizador.
 * FAIL-CLOSED: Se a coleção de campeonatos for vazia, retorna array vazio [].
 */
export function filterInscricoesForOrganizer<T = any>(
  inscricoes: T[],
  authorizedChampIdsOrList: Array<any> | Set<string>
): T[] {
  if (!Array.isArray(inscricoes)) return [];

  let allowedIds: Set<string>;
  if (authorizedChampIdsOrList instanceof Set) {
    allowedIds = authorizedChampIdsOrList;
  } else if (Array.isArray(authorizedChampIdsOrList)) {
    allowedIds = new Set(
      authorizedChampIdsOrList
        .map((c) => (typeof c === 'string' ? c : c?.id))
        .filter(Boolean)
        .map(String)
    );
  } else {
    return [];
  }

  if (allowedIds.size === 0) {
    return [];
  }

  return inscricoes.filter((ins: any) => {
    if (!ins || !ins.campeonatoId) return false;
    return allowedIds.has(String(ins.campeonatoId));
  });
}

/**
 * 6. Normaliza e sincroniza nome e título do campeonato, garantindo que
 * campeonatos.nome e rawCampeonato.title permaneçam estritamente idênticos.
 */
export function normalizeChampionshipNames(champ: any): { nome: string; title: string } {
  const raw = (champ?.rawCampeonato as any) || champ || {};
  const cand = champ?.nome || raw?.title || raw?.nome || champ?.titulo || 'Campeonato Arena';
  const clean = String(cand).trim();
  return { nome: clean, title: clean };
}

/**
 * 7. Executa auditoria completa de integridade e isolamento de campeonatos.
 */
export function auditChampionshipIsolation(
  championships: any[],
  organizers: any[],
  inscricoes: any[] = []
): IsolationAuditResult {
  const validOrganizerIds = new Set<string>();
  const organizerMap = new Map<string, any>();

  for (const org of organizers || []) {
    if (org && org.id) {
      const cleanId = String(org.id).trim();
      validOrganizerIds.add(cleanId);
      organizerMap.set(cleanId, org);
    }
  }

  let totalCampeonatos = 0;
  let campeonatosCorretamenteVinculados = 0;
  let campeonatosSemOwner = 0;
  let campeonatosAdminGeral = 0;
  const ownersInvalidos: Array<{ champId: string; nome: string; ownerId: string; motivo: string }> = [];
  const divergenciasFieldRaw: Array<{ champId: string; nome: string; campoPrincipal: any; campoRaw: any; tipo: string }> = [];
  const inconsistencias: InconsistencyRecord[] = [];

  const champMap = new Map<string, any>();

  for (const c of championships || []) {
    if (!c || !c.id) continue;
    totalCampeonatos++;
    const champId = String(c.id);
    champMap.set(champId, c);

    const raw = (c.rawCampeonato as any) || {};
    const nome = c.nome || raw.title || raw.nome || champId;

    // Checagem de nome divergente (ex: c.nome vs raw.title)
    if (c.nome && raw.title && String(c.nome).trim() !== String(raw.title).trim()) {
      divergenciasFieldRaw.push({
        champId,
        nome,
        campoPrincipal: c.nome,
        campoRaw: raw.title,
        tipo: 'NOME_VS_TITLE',
      });
      inconsistencias.push({
        id: champId,
        tipo: 'NOME_DIVERGENTE',
        descricao: `Nome na tabela principal ('${c.nome}') difere do title no JSON raw ('${raw.title}').`,
        corrigivel: true,
        detalhe: { nome: c.nome, title: raw.title },
      });
    }

    const resolution = resolveCanonicalChampionshipOwner(c);

    // Ambiguidade entre direct e raw
    if (resolution.isAmbiguous) {
      divergenciasFieldRaw.push({
        champId,
        nome,
        campoPrincipal: c.campeonatoAdminId,
        campoRaw: raw.campeonatoAdminId,
        tipo: 'OWNER_ID_DIVERGENTE',
      });
      inconsistencias.push({
        id: champId,
        tipo: 'DIVERGENCIA_RAW',
        descricao: resolution.motivo || 'Divergência entre campeonatoAdminId e rawCampeonato.campeonatoAdminId.',
        corrigivel: false, // Ambíguo: requer decisão humana
        detalhe: { direct: c.campeonatoAdminId, raw: raw.campeonatoAdminId },
      });
    }

    if (resolution.isGeneralAdmin) {
      campeonatosAdminGeral++;
    } else if (resolution.ownerId) {
      if (validOrganizerIds.has(resolution.ownerId)) {
        campeonatosCorretamenteVinculados++;
        // Se o owner é válido, mas o raw está desatualizado em relação ao principal
        if (c.campeonatoAdminId && (!raw.campeonatoAdminId || raw.campeonatoAdminId !== c.campeonatoAdminId)) {
          inconsistencias.push({
            id: champId,
            tipo: 'DIVERGENCIA_RAW',
            descricao: `rawCampeonato.campeonatoAdminId desatualizado em relação a campeonatoAdminId canônico ('${c.campeonatoAdminId}').`,
            corrigivel: true,
            detalhe: { canonical: c.campeonatoAdminId, raw: raw.campeonatoAdminId },
          });
        }
      } else {
        ownersInvalidos.push({
          champId,
          nome,
          ownerId: resolution.ownerId,
          motivo: `ID '${resolution.ownerId}' não encontrado na tabela de organizadores cadastrados.`,
        });
        inconsistencias.push({
          id: champId,
          tipo: 'OWNER_INVALIDO',
          descricao: `campeonatoAdminId aponta para organizador inexistente '${resolution.ownerId}'.`,
          corrigivel: false,
          detalhe: { ownerId: resolution.ownerId },
        });
      }
    } else {
      campeonatosSemOwner++;
    }
  }

  // Checagem de inscrições fora de escopo (órfãs de campeonato)
  const inscricoesForaDeEscopo: Array<{ inscId: string; atletaNome: string; campeonatoId: string; motivo: string }> = [];
  for (const ins of inscricoes || []) {
    if (!ins || !ins.id) continue;
    const champId = ins.campeonatoId ? String(ins.campeonatoId) : null;
    if (!champId || !champMap.has(champId)) {
      inscricoesForaDeEscopo.push({
        inscId: String(ins.id),
        atletaNome: ins.atletaNome || ins.nome || 'Desconhecido',
        campeonatoId: champId || 'NENHUM',
        motivo: champId ? 'Campeonato ID não existe na tabela de campeonatos.' : 'Inscrição sem campeonatoId.',
      });
      inconsistencias.push({
        id: String(ins.id),
        tipo: 'INSCRICAO_ORFÃ',
        descricao: `Inscrição vinculada a campeonato inexistente '${champId || 'NENHUM'}'.`,
        corrigivel: false,
        detalhe: { inscId: ins.id, campeonatoId: champId },
      });
    }
  }

  const statusGeral = inconsistencias.length === 0 ? 'INTEGRO' : 'INCONSISTENCIAS';
  const resumo =
    statusGeral === 'INTEGRO'
      ? `Todos os ${totalCampeonatos} campeonatos estão com escopo e propriedade estritamente íntegros.`
      : `Detectadas ${inconsistencias.length} inconsistência(s) em ${totalCampeonatos} campeonato(s).`;

  return {
    totalOrganizadores: validOrganizerIds.size,
    totalCampeonatos,
    campeonatosCorretamenteVinculados,
    campeonatosSemOwner,
    ownersInvalidos,
    divergenciasFieldRaw,
    campeonatosAdminGeral,
    inscricoesForaDeEscopo,
    inconsistencias,
    statusGeral,
    resumo,
  };
}

/**
 * 8. Executa reparo determinístico seguro de inconsistências.
 * Regras estritas:
 * - Corrige APENAS sincronizações onde o dado canônico é 100% conhecido e comprovável.
 * - Sincroniza raw com o principal (ou principal com raw quando principal está nulo e raw aponta para organizador comprovadamente existente).
 * - Sincroniza nome e title.
 * - Sincroniza criadoPorAdminGeral (se tiver ownerId válido de terceiro, criadoPorAdminGeral = false).
 * - NUNCA inventa ou adivinha dono por nome, email ou projeto.
 * - Casos ambíguos são explicitamente bloqueados.
 */
export function computeDeterministicRepairs(
  championships: any[],
  organizers: any[]
): IsolationRepairResult {
  const validOrganizerIds = new Set<string>();
  for (const org of organizers || []) {
    if (org && org.id) {
      validOrganizerIds.add(String(org.id).trim());
    }
  }

  const correcoes: IsolationRepairItem[] = [];
  const bloqueados: Array<{ champId: string; motivo: string }> = [];

  for (const c of championships || []) {
    if (!c || !c.id) continue;
    const champId = String(c.id);
    const raw = (c.rawCampeonato as any) || {};
    const nome = c.nome || raw.title || raw.nome || champId;

    const directOwner = c.campeonatoAdminId ? String(c.campeonatoAdminId).trim() : null;
    const rawOwner = raw.campeonatoAdminId ? String(raw.campeonatoAdminId).trim() : null;

    // Checagem de ambiguidade direta: direct != raw e ambos não nulos
    if (directOwner && rawOwner && directOwner !== rawOwner) {
      bloqueados.push({
        champId,
        motivo: `Ambiguidade de proprietário: campeonatoAdminId='${directOwner}' difere de rawCampeonato.campeonatoAdminId='${rawOwner}'. Correção automática bloqueada por segurança.`,
      });
      continue;
    }

    const alteracoes: Record<string, { antes: any; depois: any }> = {};

    // 1. Sincronização determinística de owner
    let targetOwner: string | null = null;
    if (directOwner && validOrganizerIds.has(directOwner)) {
      targetOwner = directOwner;
      if (rawOwner !== directOwner) {
        alteracoes['rawCampeonato.campeonatoAdminId'] = { antes: rawOwner, depois: directOwner };
      }
    } else if (!directOwner && rawOwner && validOrganizerIds.has(rawOwner)) {
      // Direct está nulo, mas rawOwner aponta para organizador comprovado
      targetOwner = rawOwner;
      alteracoes['campeonatoAdminId'] = { antes: null, depois: rawOwner };
    } else if (directOwner && !validOrganizerIds.has(directOwner)) {
      bloqueados.push({
        champId,
        motivo: `Organizador ID '${directOwner}' não existe no cadastro de organizadores. Correção requer intervenção manual.`,
      });
      continue;
    } else if (c.criadoPorAdminGeral === true || raw.criadoPorAdminGeral === true) {
      targetOwner = null;
    }

    // 2. Sincronização determinística de criadoPorAdminGeral
    const isTargetGeral = targetOwner === null;
    if (c.criadoPorAdminGeral !== isTargetGeral) {
      alteracoes['criadoPorAdminGeral'] = { antes: c.criadoPorAdminGeral, depois: isTargetGeral };
    }
    if (raw.criadoPorAdminGeral !== isTargetGeral) {
      alteracoes['rawCampeonato.criadoPorAdminGeral'] = { antes: raw.criadoPorAdminGeral, depois: isTargetGeral };
    }

    // 3. Sincronização determinística de Nome vs Title
    const finalName = String(c.nome || raw.title || raw.nome || 'Campeonato Arena').trim();
    if (c.nome !== finalName) {
      alteracoes['nome'] = { antes: c.nome, depois: finalName };
    }
    if (raw.title !== finalName) {
      alteracoes['rawCampeonato.title'] = { antes: raw.title, depois: finalName };
    }
    if (raw.nome !== finalName) {
      alteracoes['rawCampeonato.nome'] = { antes: raw.nome, depois: finalName };
    }

    if (Object.keys(alteracoes).length > 0) {
      correcoes.push({
        champId,
        nome,
        alteracoes,
        descricao: `Sincronizados determinística e seguramente campos de isolamento para '${nome}'.`,
      });
    }
  }

  return {
    sucesso: true,
    totalCorrigidos: correcoes.length,
    totalBloqueados: bloqueados.length,
    correcoes,
    bloqueados,
  };
}
