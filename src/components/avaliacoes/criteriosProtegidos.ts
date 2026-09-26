/**
 * ============================================================================
 * ARQUIVO DE PROTEÇÃO DOS CRITÉRIOS DE AVALIAÇÃO - ACBJJ (Arena do Competidor)
 * Módulo: Configurações & Gestão de Ciclos (Provas e Avaliações)
 * ============================================================================
 * 
 * REGRA PERMANENTE:
 * Somente 3 critérios são OFICIAIS do sistema de avaliação:
 * 1. Média Técnica & Posições (id: 'tecnica')
 * 2. Desenvolvimento & Postura (id: 'desenvolvimento')
 * 3. Disciplina & Assiduidade (id: 'disciplina')
 * 
 * CRITÉRIOS EXPURGADOS E PROIBIDOS (ERRADOS):
 * - Defesa Pessoal & Tática (id: 'defesa') -> REMOVIDO DEFINITIVAMENTE
 * - Prática & Sparring / Luta (id: 'pratica') -> REMOVIDO DEFINITIVAMENTE
 * 
 * FINALIDADE DA PROTEÇÃO:
 * Proteger para que futuras atualizações, sincronizações com banco de dados,
 * caches de localStorage ou respostas de APIs NÃO RECRIEM critérios automáticos
 * ou ressuscitem os critérios incorretos. Novos critérios só podem existir se
 * forem adicionados MANUALMENTE pelo administrador através da interface.
 */

import { EvaluationCriteriaConfig } from '../../types';

/**
 * Definição imutável dos 3 critérios oficiais da Arena do Competidor (ACBJJ)
 */
export const CRITERIOS_OFICIAIS: readonly EvaluationCriteriaConfig[] = Object.freeze([
  {
    id: 'tecnica',
    nome: 'Média Técnica & Posições',
    peso: 1,
    descricao: 'Avaliação de domínio técnico e execução das posições fundamentais',
  },
  {
    id: 'desenvolvimento',
    nome: 'Desenvolvimento & Postura',
    peso: 1,
    descricao: 'Evolução constante, maturidade desportiva e atitude no tatame',
  },
  {
    id: 'disciplina',
    nome: 'Disciplina & Assiduidade',
    peso: 1,
    descricao: 'Respeito à doutrina marcial, colegas, pontualidade e assiduidade',
  },
]);

/**
 * Termos e IDs dos 2 critérios errados/expurgados que devem ser sempre bloqueados e removidos
 */
export const TERMOS_CRITERIOS_EXPURGADOS: readonly string[] = Object.freeze([
  'defesa',
  'defesa pessoal',
  'defesa pessoal & tática',
  'defesa pessoal & tatica',
  'pratica',
  'prática',
  'prática & sparring / luta',
  'pratica & sparring / luta',
  'prática & sparring',
  'pratica & sparring',
  'sparring / luta',
  'sparring',
]);

/**
 * Identifica se um determinado critério corresponde aos critérios incorretos/expurgados
 */
export function isCriterioExpurgado(crit: { id?: string; nome?: string } | null | undefined): boolean {
  if (!crit) return false;
  const idStr = String(crit.id || '').trim().toLowerCase();
  const nomeStr = String(crit.nome || '').trim().toLowerCase();

  // Verificação direta por id canônico
  if (idStr === 'defesa' || idStr === 'pratica' || idStr === 'prática') {
    return true;
  }

  // Verificação por lista de termos e correspondência de nomes
  for (const termo of TERMOS_CRITERIOS_EXPURGADOS) {
    if (idStr === termo || nomeStr === termo) {
      return true;
    }
  }

  if (nomeStr.includes('defesa pessoal') || nomeStr.includes('sparring / luta') || nomeStr.includes('sparring/luta')) {
    return true;
  }

  return false;
}

/**
 * Verifica se um id pertence a um dos 3 critérios oficiais
 */
export function isCriterioOficial(id: string | null | undefined): boolean {
  if (!id) return false;
  const idLower = String(id).trim().toLowerCase();
  return idLower === 'tecnica' || idLower === 'desenvolvimento' || idLower === 'disciplina';
}

/**
 * Construtor seguro para critérios criados MANUALMENTE pelo administrador
 */
export function criarCriterioManual(nome = 'Novo Critério', descricao = '', peso = 1): EvaluationCriteriaConfig {
  const timestamp = Date.now();
  const randomSuffix = Math.random().toString(36).substring(2, 7);
  return {
    id: `crit-manual-${timestamp}-${randomSuffix}`,
    nome: nome.trim() || 'Novo Critério',
    peso: Number.isFinite(Number(peso)) && Number(peso) > 0 ? Number(peso) : 1,
    descricao: String(descricao || '').trim(),
  };
}

/**
 * Retorna uma cópia limpa e fresca dos 3 critérios oficiais
 */
export function restaurarCriteriosOficiais(): EvaluationCriteriaConfig[] {
  return CRITERIOS_OFICIAIS.map((c) => ({ ...c }));
}

/**
 * Sanitiza e protege a lista de critérios:
 * 1. Remove qualquer ocorrência dos 2 critérios errados ('Defesa Pessoal & Tática' e 'Prática & Sparring / Luta')
 * 2. Garante a integridade e presença dos 3 critérios oficiais (Média Técnica, Desenvolvimento, Disciplina)
 * 3. Preserva fielmente qualquer critério que tenha sido adicionado MANUALMENTE pelo administrador
 * 4. Bloqueia critérios automáticos estranhos criados por scripts ou atualizações não manuais
 * 5. Normaliza os pesos e descrições para valores numéricos finitos
 */
export function sanitizarEProtegerCriterios(
  criteriosEntrada?: any[] | null
): EvaluationCriteriaConfig[] {
  if (!Array.isArray(criteriosEntrada) || criteriosEntrada.length === 0) {
    return restaurarCriteriosOficiais();
  }

  const result: EvaluationCriteriaConfig[] = [];
  const seenIds = new Set<string>();

  // Mapa de referência rápida dos oficiais
  const mapaOficiais = new Map<string, EvaluationCriteriaConfig>();
  CRITERIOS_OFICIAIS.forEach((c) => mapaOficiais.set(c.id, c));

  const oficiaisEncontrados = new Set<string>();

  for (const raw of criteriosEntrada) {
    if (!raw || typeof raw !== 'object') continue;

    // Se for critério expurgado/errado, descarta imediatamente
    if (isCriterioExpurgado(raw)) {
      continue;
    }

    const rawId = String(raw.id || '').trim();
    if (!rawId) continue;

    const idLower = rawId.toLowerCase();
    if (seenIds.has(idLower)) continue;

    if (isCriterioOficial(idLower)) {
      // É um dos 3 critérios oficiais: normaliza e preserva dados legítimos
      const oficial = mapaOficiais.get(idLower)!;
      const rawPeso = Number(raw.peso);
      const pesoValido = Number.isFinite(rawPeso) && rawPeso > 0 ? rawPeso : oficial.peso;

      result.push({
        id: oficial.id,
        nome: oficial.nome, // Mantém o nome oficial blindado
        peso: pesoValido,
        descricao: typeof raw.descricao === 'string' && raw.descricao.trim().length > 0
          ? raw.descricao.trim()
          : oficial.descricao,
      });

      seenIds.add(idLower);
      oficiaisEncontrados.add(idLower);
    } else {
      // Critério adicionado MANUALMENTE pelo usuário: preserva
      const rawNome = String(raw.nome || '').trim();
      // Não aceita critérios vazios ou com nomes de critérios expurgados
      if (!rawNome || isCriterioExpurgado({ id: rawId, nome: rawNome })) {
        continue;
      }

      const rawPeso = Number(raw.peso);
      const pesoValido = Number.isFinite(rawPeso) && rawPeso > 0 ? rawPeso : 1;

      result.push({
        id: rawId,
        nome: rawNome,
        peso: pesoValido,
        descricao: typeof raw.descricao === 'string' ? raw.descricao.trim() : '',
      });

      seenIds.add(idLower);
    }
  }

  // Garante que TODOS os 3 critérios oficiais estejam presentes
  for (const oficial of CRITERIOS_OFICIAIS) {
    if (!oficiaisEncontrados.has(oficial.id)) {
      result.unshift({ ...oficial });
      seenIds.add(oficial.id);
    }
  }

  // Ordena para que os 3 oficiais fiquem na ordem canônica oficial, seguidos dos manuais
  const ordemOficiais: Record<string, number> = {
    tecnica: 1,
    desenvolvimento: 2,
    disciplina: 3,
  };

  result.sort((a, b) => {
    const ordemA = ordemOficiais[a.id] || 999;
    const ordemB = ordemOficiais[b.id] || 999;
    if (ordemA !== ordemB) {
      return ordemA - ordemB;
    }
    return a.id.localeCompare(b.id);
  });

  return result;
}
