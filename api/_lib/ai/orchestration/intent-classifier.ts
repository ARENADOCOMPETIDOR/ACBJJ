/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 4: INTENT CLASSIFIER & TOPIC DETECTOR
 *
 * Classifica rigorosamente a intenção do usuário em:
 * - TIPO A: Pergunta conceitual / Conhecimento Oficial (não requer tools de banco)
 * - TIPO B: Pergunta sobre dados reais do usuário (requer tools específicas)
 * - TIPO C: Pergunta híbrida (combina regras oficiais + dados reais + análise)
 *
 * Também detecta pedidos explícitos de mutação (ex: abrir ticket) para evitar
 * ações involuntárias geradas por inferência fraca.
 */

import type { CanonicalContext } from '../../canonical-context-service.js';

export type QuestionType = 'TIPO_A_CONCEITUAL' | 'TIPO_B_DADOS_REAIS' | 'TIPO_C_HIBRIDA';

export type DetectedTopic =
  | 'attendance'
  | 'ranking'
  | 'graduation'
  | 'championship'
  | 'class'
  | 'certificate'
  | 'ticket'
  | 'financial'
  | 'account'
  | 'general';

export interface IntentClassificationResult {
  questionType: QuestionType;
  primaryTopic: DetectedTopic;
  secondaryTopics: DetectedTopic[];
  requiresTools: boolean;
  recommendedTools: string[];
  isMutableActionRequested: boolean;
  mutableActionTarget?: 'create_ticket' | 'approve_checkin';
  isBlockedAction: boolean;
  blockedReason?: string;
  reasoning: string;
}

export function classifyUserIntent(
  message: string,
  context: CanonicalContext
): IntentClassificationResult {
  const text = (message || '').trim().toLowerCase();

  // 1. Detecção de Bloqueio por Escopo (ex: tentativa de aprovação de check-in via IA)
  const isApproveAttempt =
    (text.includes('aprova') || text.includes('confirmar') || text.includes('homologar')) &&
    (text.includes('presenca') || text.includes('presença') || text.includes('checkin') || text.includes('check-in'));

  if (isApproveAttempt) {
    return {
      questionType: 'TIPO_A_CONCEITUAL',
      primaryTopic: 'attendance',
      secondaryTopics: [],
      requiresTools: false,
      recommendedTools: [],
      isMutableActionRequested: true,
      mutableActionTarget: 'approve_checkin',
      isBlockedAction: true,
      blockedReason:
        'A ferramenta de aprovação/homologação de check-ins via IA (approve_checkin) está desativada por escopo de segurança. A homologação deve ser feita diretamente pelo Professor ou Administrador no Painel de Presenças da aplicação.',
      reasoning: 'Tentativa de homologação de check-in bloqueada por diretriz de segurança permanente.',
    };
  }

  // 2. Detecção de Pedido Explícito de Abertura de Chamado (Mutável)
  const isExplicitTicketRequest =
    (text.includes('abra um chamado') ||
      text.includes('abrir um chamado') ||
      text.includes('crie um chamado') ||
      text.includes('criar um chamado') ||
      text.includes('abrir ticket') ||
      text.includes('abra um ticket') ||
      text.includes('crie um ticket') ||
      text.includes('abrir protocolo') ||
      text.includes('abra um protocolo') ||
      text.includes('gerar protocolo') ||
      text.includes('gere um protocolo')) &&
    text.length >= 10;

  // 3. Detecção de Indicadores Pessoais / Fatuais de Dados Reais
  const personalDataIndicators = [
    'minha',
    'meu',
    'meus',
    'minhas',
    'eu tenho',
    'quantas presenças eu',
    'quantos treinos eu',
    'qual minha faixa',
    'qual meu grau',
    'qual minha próxima luta',
    'qual meu proximo combate',
    'minha situação financeira',
    'meus chamados',
    'minhas turmas',
    'meus certificados',
    'estou devendo',
    'estou em dia',
    'meu saldo',
    'minha pontuação',
    'minha posição',
  ];

  const hasPersonalIndicator = personalDataIndicators.some((ind) => text.includes(ind));

  // 4. Detecção de Indicadores Conceituais e Procedimentais
  const conceptualIndicators = [
    'como funciona',
    'como registrar',
    'como justificar',
    'como é calculado',
    'como e calculado',
    'como o ranking',
    'quais são as regras',
    'quais as regras',
    'o que é',
    'como abrir',
    'como emitir',
    'quem pode',
    'qual é o critério',
    'qual o critério',
    'explica como',
    'me explica',
    'qual a regra',
    'quais sao os criterios',
    'quais são os critérios',
  ];

  const hasConceptualIndicator = conceptualIndicators.some((ind) => text.includes(ind));

  // Padrão de "como [fazer ação]" (ex: "como registrar minha presença", "como justificar minha ausência")
  const isHowToProcedure =
    text.startsWith('como ') ||
    text.includes('como registrar') ||
    text.includes('como justificar') ||
    text.includes('como funciona') ||
    text.includes('como abrir') ||
    text.includes('como emitir');

  // Indicador de correlação híbrida (ex: "com a minha frequência", "com as minhas presenças", "pelas minhas medalhas")
  const hasCorrelationIndicator =
    text.includes('com a minha') ||
    text.includes('com o meu') ||
    text.includes('com as minhas') ||
    text.includes('com os meus') ||
    text.includes('pela minha') ||
    text.includes('pelo meu');

  // 5. Mapeamento de Tópicos
  const matchedTopics: DetectedTopic[] = [];

  if (
    text.includes('presenca') ||
    text.includes('presença') ||
    text.includes('checkin') ||
    text.includes('check-in') ||
    text.includes('falta') ||
    text.includes('justificativa') ||
    text.includes('treino')
  ) {
    matchedTopics.push('attendance');
  }

  if (
    text.includes('ranking') ||
    text.includes('xp') ||
    text.includes('pontuação') ||
    text.includes('pontuacao') ||
    text.includes('gamificação') ||
    text.includes('gamificacao') ||
    text.includes('nível') ||
    text.includes('nivel') ||
    text.includes('recompensa')
  ) {
    matchedTopics.push('ranking');
  }

  if (
    text.includes('graduacao') ||
    text.includes('graduação') ||
    text.includes('faixa') ||
    text.includes('grau') ||
    text.includes('carencia') ||
    text.includes('carência')
  ) {
    matchedTopics.push('graduation');
  }

  if (
    text.includes('campeonato') ||
    text.includes('torneio') ||
    text.includes('inscricao') ||
    text.includes('inscrição') ||
    text.includes('luta') ||
    text.includes('chave') ||
    text.includes('tatame') ||
    text.includes('medalha')
  ) {
    matchedTopics.push('championship');
  }

  if (text.includes('turma') || text.includes('horario') || text.includes('horário')) {
    matchedTopics.push('class');
  }

  if (text.includes('certificado') || text.includes('diploma')) {
    matchedTopics.push('certificate');
  }

  if (
    text.includes('chamado') ||
    text.includes('ticket') ||
    text.includes('protocolo') ||
    text.includes('suporte')
  ) {
    matchedTopics.push('ticket');
  }

  if (
    text.includes('financeiro') ||
    text.includes('mensalidade') ||
    text.includes('fatura') ||
    text.includes('pagamento')
  ) {
    matchedTopics.push('financial');
  }

  if (text.includes('senha') || text.includes('login') || text.includes('conta')) {
    matchedTopics.push('account');
  }

  if (matchedTopics.length === 0) {
    matchedTopics.push('general');
  }

  const primaryTopic = matchedTopics[0];
  const secondaryTopics = matchedTopics.slice(1);

  // 6. Mapeamento de Tools Recomendadas com base nos tópicos
  const recommendedTools: string[] = [];

  if (matchedTopics.includes('attendance')) {
    recommendedTools.push('get_my_attendance');
  }
  if (matchedTopics.includes('graduation') || matchedTopics.includes('attendance')) {
    recommendedTools.push('get_my_graduation');
  }
  if (matchedTopics.includes('championship')) {
    recommendedTools.push('get_my_championships');
    recommendedTools.push('get_my_matches');
  }
  if (matchedTopics.includes('class')) {
    recommendedTools.push('get_my_classes');
  }
  if (matchedTopics.includes('certificate')) {
    recommendedTools.push('get_my_certificates');
  }
  if (matchedTopics.includes('ticket')) {
    if (isExplicitTicketRequest) {
      recommendedTools.push('create_ticket');
    }
    recommendedTools.push('get_my_tickets');
  }
  if (matchedTopics.includes('financial')) {
    recommendedTools.push('get_my_financial_status');
  }

  // 7. Determinação do Tipo de Pergunta
  let questionType: QuestionType = 'TIPO_A_CONCEITUAL';
  let requiresTools = false;

  if (isExplicitTicketRequest) {
    questionType = 'TIPO_B_DADOS_REAIS';
    requiresTools = true;
  } else if (hasCorrelationIndicator) {
    // Exemplo: "Com a minha frequência atual de presenças, como funciona a regra de graduação para a faixa azul?"
    questionType = 'TIPO_C_HIBRIDA';
    requiresTools = true;
  } else if (isHowToProcedure) {
    // Exemplo: "Como registrar minha presença no treino?", "Como funciona o cálculo do ranking?", "Como justificar minha falta?"
    questionType = 'TIPO_A_CONCEITUAL';
    requiresTools = false;
  } else if (hasPersonalIndicator) {
    // Exemplo: "Quantas presenças eu tenho confirmadas este mês?", "Qual minha faixa?", "Minhas mensalidades"
    questionType = 'TIPO_B_DADOS_REAIS';
    requiresTools = true;
  } else if (hasConceptualIndicator) {
    // Exemplo: "O que é o ranking?", "Quais as regras do campeonato?"
    questionType = 'TIPO_A_CONCEITUAL';
    requiresTools = false;
  } else {
    // Frases curtas ou ambíguas: se mencionar dados pessoais, consulta dados; senão, responde conceitualmente
    if (text.includes('meu') || text.includes('minha')) {
      questionType = 'TIPO_B_DADOS_REAIS';
      requiresTools = true;
    } else {
      questionType = 'TIPO_A_CONCEITUAL';
      requiresTools = false;
    }
  }

  return {
    questionType,
    primaryTopic,
    secondaryTopics,
    requiresTools,
    recommendedTools,
    isMutableActionRequested: isExplicitTicketRequest,
    mutableActionTarget: isExplicitTicketRequest ? 'create_ticket' : undefined,
    isBlockedAction: false,
    reasoning: `Classificado como ${questionType} (Tópico principal: ${primaryTopic}, Requer Tools: ${requiresTools}).`,
  };
}
