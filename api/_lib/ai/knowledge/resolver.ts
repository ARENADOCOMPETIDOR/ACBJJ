/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 4: RESOLVEDOR DE CONHECIMENTO OFICIAL (RESOLVER)
 *
 * Responsável por buscar, selecionar e formatar as regras oficiais pertinentes
 * à mensagem do usuário, sem alucinação e com indicação explícita de fonte.
 */

import { OFFICIAL_KNOWLEDGE_ENTRIES } from './knowledge-base.js';
import type { KnowledgeCategory, KnowledgeResolutionResult, OfficialKnowledgeEntry } from './types.js';

interface KeywordMapping {
  keywords: string[];
  topics: string[];
}

const TOPIC_KEYWORDS: KeywordMapping[] = [
  {
    topics: ['attendance'],
    keywords: [
      'presença',
      'presenca',
      'presenças',
      'check-in',
      'checkin',
      'check ins',
      'falta',
      'faltas',
      'justificar',
      'justificativa',
      'justificativas',
      'ausencia',
      'ausência',
      'terminal',
      'catraca',
      'portaria',
      'qr code',
      'abono',
      'abonar',
    ],
  },
  {
    topics: ['ranking', 'gamification'],
    keywords: [
      'ranking',
      'pontuação',
      'pontuacao',
      'xp',
      'experiência',
      'experiencia',
      'desempate',
      'pontos',
      'ledger',
      'livro-razão',
      'gamificação',
      'gamificacao',
      'nível',
      'nivel',
      'niveis',
      'níveis',
      'recompensa',
      'recompensas',
      'resgate',
      'resgatar',
      'streak',
      'streak semanal',
    ],
  },
  {
    topics: ['graduation'],
    keywords: [
      'graduação',
      'graduacao',
      'faixa',
      'faixas',
      'grau',
      'graus',
      'carência',
      'carencia',
      'exame de faixa',
      'promover',
      'promoção',
      'promocao',
      'subir de faixa',
      'pegar grau',
    ],
  },
  {
    topics: ['championship'],
    keywords: [
      'campeonato',
      'campeonatos',
      'torneio',
      'competição',
      'competicao',
      'inscrição',
      'inscricao',
      'inscrições',
      'luta',
      'lutas',
      'chave',
      'chaves',
      'tatame',
      'chaveamento',
      'confronto',
      'confrontos',
      'categoria',
      'peso',
      'pesagem',
      'medalha',
      'medalhas',
      'ouro',
      'prata',
      'bronze',
    ],
  },
  {
    topics: ['class'],
    keywords: [
      'turma',
      'turmas',
      'horário',
      'horario',
      'horários',
      'horarios',
      'aula',
      'aulas',
      'grade',
      'professor',
      'professores',
      'instrutor',
      'instrutores',
    ],
  },
  {
    topics: ['certificate'],
    keywords: [
      'certificado',
      'certificados',
      'diploma',
      'autenticidade',
      'homologação',
      'homologacao',
    ],
  },
  {
    topics: ['ticket'],
    keywords: [
      'chamado',
      'chamados',
      'ticket',
      'tickets',
      'protocolo',
      'protocolos',
      'suporte',
      'abrir chamado',
      'abrir ticket',
      'atendimento',
    ],
  },
  {
    topics: ['financial'],
    keywords: [
      'financeiro',
      'mensalidade',
      'mensalidades',
      'pagamento',
      'pagamentos',
      'fatura',
      'faturas',
      'boleto',
      'pix',
      'atraso',
      'inadimplente',
      'valor',
      'cobrança',
      'cobranca',
    ],
  },
  {
    topics: ['account'],
    keywords: [
      'senha',
      'login',
      'acesso',
      'conta',
      'recuperar',
      'redefinir',
      'perfil',
      'cadastro',
    ],
  },
];

export function resolveOfficialKnowledge(
  query: string,
  categoriesFilter?: KnowledgeCategory[]
): KnowledgeResolutionResult {
  if (!query || typeof query !== 'string') {
    return {
      hasMatch: false,
      entries: [],
      formattedKnowledgeText: '',
      isGap: false,
    };
  }

  const normalizedQuery = query.toLowerCase();

  // Coleta tópicos correspondentes baseados em keywords
  const matchedTopics = new Set<string>();

  for (const item of TOPIC_KEYWORDS) {
    for (const kw of item.keywords) {
      if (normalizedQuery.includes(kw)) {
        for (const t of item.topics) {
          matchedTopics.add(t);
        }
      }
    }
  }

  let entries = OFFICIAL_KNOWLEDGE_ENTRIES.filter((entry) => matchedTopics.has(entry.topic));

  if (categoriesFilter && categoriesFilter.length > 0) {
    entries = entries.filter((e) => categoriesFilter.includes(e.category));
  }

  // Se a consulta contém termos claros de pedido conceitual sobre a plataforma mas nenhum tópico bateu
  const isPlatformQuestion =
    normalizedQuery.includes('como funciona') ||
    normalizedQuery.includes('qual é a regra') ||
    normalizedQuery.includes('qual a regra') ||
    normalizedQuery.includes('como o arena') ||
    normalizedQuery.includes('como o sistema');

  const isGap = entries.length === 0 && isPlatformQuestion;

  if (entries.length === 0) {
    return {
      hasMatch: false,
      entries: [],
      formattedKnowledgeText: '',
      isGap,
      gapDetails: isGap
        ? 'A consulta refere-se a uma suposta regra do sistema, mas não há definição oficial catalogada no código para este tema específico. A IA não deve inventar regras não existentes.'
        : undefined,
    };
  }

  // Formata o conhecimento oficial de maneira limpa para o prompt do sistema / orquestrador
  const formattedSections: string[] = [];

  for (const entry of entries) {
    const rulesList = entry.rules
      .map((r) => `  - **${r.name}** (${r.id}): ${r.description}\n    *Detalhes:* ${r.details.join('; ')}`)
      .join('\n');

    const workflowList = entry.workflow.map((w) => `  ${w}`).join('\n');
    const restrictionsList = entry.restrictions.map((res) => `  - ⚠️ ${res}`).join('\n');

    formattedSections.push(
      `### [CONHECIMENTO OFICIAL ARENA] ${entry.title.toUpperCase()}\n` +
        `**Fontes no Código:** ${entry.sourceFiles.join(' | ')}\n` +
        `**Resumo:** ${entry.summary}\n` +
        `**Fluxo Oficial:**\n${workflowList}\n` +
        `**Regras Canônicas:**\n${rulesList}\n` +
        (entry.restrictions.length > 0 ? `**Restrições:**\n${restrictionsList}\n` : '')
    );
  }

  return {
    hasMatch: true,
    entries,
    formattedKnowledgeText: formattedSections.join('\n\n---\n\n'),
    isGap: false,
  };
}
