/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * ETAPA 4: INTENT CLASSIFIER & TOPIC DETECTOR
 *
 * Classifica rigorosamente a intenção do usuário em:
 * - KNOWLEDGE: Pergunta sobre regras, conceitos e funcionamento do sistema (não requer tools de banco).
 * - ENTITY_LOOKUP: Localização/identificação de uma pessoa, turma, campeonato ou recurso.
 * - DATA_LOOKUP: Consulta a dados reais de uma entidade ou do próprio usuário.
 * - AGGREGATION: Consulta analítica com contagem, ordenação, mínimo/máximo (ex: quem tem menos treinos/mais presenças/faltas).
 * - COMPARISON: Comparação direta entre duas ou mais entidades.
 * - HYBRID: Combina regra oficial + dados reais + análise.
 * - ACTION: Ação mutável solicitada explicitamente (ex: abrir chamado).
 *
 * Mantém compatibilidade total com QuestionType (TIPO_A_CONCEITUAL, TIPO_B_DADOS_REAIS, TIPO_C_HIBRIDA).
 */

import type { CanonicalContext } from '../../canonical-context-service.js';
import {
  resolveConversationContext,
  type ChatHistoryMessage,
  type ResolvedConversationContext,
} from './conversation-context.js';

export type { ChatHistoryMessage };

export type QuestionType = 'TIPO_A_CONCEITUAL' | 'TIPO_B_DADOS_REAIS' | 'TIPO_C_HIBRIDA';

export type SupportIntent =
  | 'KNOWLEDGE'
  | 'ENTITY_LOOKUP'
  | 'DATA_LOOKUP'
  | 'AGGREGATION'
  | 'COMPARISON'
  | 'HYBRID'
  | 'ACTION';

export type TargetEntity = 'aluno' | 'turma' | 'campeonato' | 'ticket' | 'professor' | 'general';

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

export interface AggregationParameters {
  metric: 'treinos' | 'presencas' | 'faltas' | 'frequencia';
  order: 'asc' | 'desc';
  period?: 'mes_atual' | 'total';
  limit?: number;
}

export interface IntentClassificationResult {
  questionType: QuestionType;
  intent: SupportIntent;
  targetEntity?: TargetEntity;
  entityQuery?: string;
  needsDisambiguationOrTarget?: boolean;
  aggregationParams?: AggregationParameters;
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
  context: CanonicalContext,
  history: ChatHistoryMessage[] = []
): IntentClassificationResult {
  const rawText = (message || '').trim();
  const text = rawText.toLowerCase();

  // Resolve o contexto conversacional a partir do histórico recente
  const conv = resolveConversationContext(history, rawText);

  // =========================================================================
  // 1. DETECÇÃO DE AÇÃO BLOQUEADA POR SEGURANÇA (ex: aprovação de check-in)
  // =========================================================================
  const isApproveAttempt =
    (text.includes('aprova') || text.includes('confirmar') || text.includes('homologar')) &&
    (text.includes('presenca') || text.includes('presença') || text.includes('checkin') || text.includes('check-in'));

  if (isApproveAttempt) {
    return {
      questionType: 'TIPO_A_CONCEITUAL',
      intent: 'ACTION',
      targetEntity: 'aluno',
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

  // =========================================================================
  // 2. DETECÇÃO DE AÇÃO MUTÁVEL EXPLÍCITA (ex: abrir chamado)
  // =========================================================================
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

  if (isExplicitTicketRequest) {
    return {
      questionType: 'TIPO_B_DADOS_REAIS',
      intent: 'ACTION',
      targetEntity: 'ticket',
      primaryTopic: 'ticket',
      secondaryTopics: [],
      requiresTools: true,
      recommendedTools: ['create_ticket', 'get_my_tickets'],
      isMutableActionRequested: true,
      mutableActionTarget: 'create_ticket',
      isBlockedAction: false,
      reasoning: 'Pedido explícito de abertura de chamado pelo usuário.',
    };
  }

  // =========================================================================
  // 3. DETECÇÃO DE CONTINUIDADE CONVERSACIONAL (FOLLOW-UP MULTI-TURNO)
  // =========================================================================
  // Executado antes das classificações estáticas para evitar que respostas
  // curtas (como "REINALDO JUNIOR" ou "Este mês") caiam no fallback genérico.
  const isExplicitConceptualQuestion =
    text.startsWith('como funciona') ||
    text.startsWith('o que é') ||
    text.startsWith('o que e') ||
    text.startsWith('quais são as regras') ||
    text.startsWith('quais sao as regras') ||
    text.startsWith('como é calculado') ||
    text.startsWith('como e calculado');

  if (!isExplicitConceptualQuestion) {
    // 3.1 Resposta direta a pedido de nome de competidor/aluno
    // Ex: Assistente disse "Me informe o nome do competidor." -> Usuário: "REINALDO JUNIOR"
    if (conv.expectedFollowUp === 'ASK_STUDENT_NAME') {
      const isLikelyName =
        rawText.length >= 2 &&
        rawText.length <= 50 &&
        !text.includes('como ') &&
        !text.includes('qual ') &&
        !text.includes('quem ');

      if (isLikelyName) {
        return {
          questionType: 'TIPO_B_DADOS_REAIS',
          intent: 'ENTITY_LOOKUP',
          targetEntity: 'aluno',
          entityQuery: rawText,
          primaryTopic: 'attendance',
          secondaryTopics: ['graduation'],
          requiresTools: true,
          recommendedTools: ['search_students_in_authorized_scope', 'get_student'],
          isMutableActionRequested: false,
          isBlockedAction: false,
          reasoning: `Follow-up conversacional: resposta fornecendo o nome do competidor/aluno "${rawText}" após solicitação do assistente.`,
        };
      }
    }

    // 3.2 Resposta direta a pedido de turma
    // Ex: Assistente disse "Qual turma você deseja consultar?" -> Usuário: "TREINO DE MEIO DIA"
    if (conv.expectedFollowUp === 'ASK_CLASS_NAME') {
      return {
        questionType: 'TIPO_B_DADOS_REAIS',
        intent: 'DATA_LOOKUP',
        targetEntity: 'turma',
        entityQuery: rawText,
        primaryTopic: 'class',
        secondaryTopics: ['attendance'],
        requiresTools: true,
        recommendedTools: ['search_students_in_authorized_scope', 'getClassStudentsTool'],
        isMutableActionRequested: false,
        isBlockedAction: false,
        reasoning: `Follow-up conversacional: resposta fornecendo a turma "${rawText}" após solicitação do assistente.`,
      };
    }

    // 3.3 Resposta direta de período após pergunta analítica (AGGREGATION)
    // Ex: IA perguntou período ou usuário responde "Este mês" após "Quem tem menos treinos?"
    const isPeriodAnswer =
      text === 'este mês' ||
      text === 'este mes' ||
      text === 'deste mês' ||
      text === 'deste mes' ||
      text === 'mês atual' ||
      text === 'mes atual' ||
      text === 'total' ||
      text === 'histórico total' ||
      text === 'historico total' ||
      text === 'geral';

    if (isPeriodAnswer || (conv.expectedFollowUp === 'ASK_PERIOD' && conv.isShortResponse)) {
      const isMonth = text.includes('mês') || text.includes('mes');
      const prevAgg = conv.activeAggregation || { metric: 'treinos', order: 'asc' };

      return {
        questionType: 'TIPO_B_DADOS_REAIS',
        intent: 'AGGREGATION',
        targetEntity: 'aluno',
        aggregationParams: {
          metric: prevAgg.metric || 'treinos',
          order: prevAgg.order || 'asc',
          period: isMonth ? 'mes_atual' : 'total',
          limit: 10,
        },
        primaryTopic: 'attendance',
        secondaryTopics: ['ranking'],
        requiresTools: true,
        recommendedTools: ['get_authorized_student_training_stats'],
        isMutableActionRequested: false,
        isBlockedAction: false,
        reasoning: `Follow-up conversacional: especificação de período ("${isMonth ? 'mes_atual' : 'total'}") herdando agregação analítica (${prevAgg.metric}/${prevAgg.order}).`,
      };
    }

    // 3.4 Resolução de pronomes anafóricos de terceira pessoa ("dele", "dela", "desse aluno", etc.)
    // Ex: "E a frequência dele?", "Qual a faixa dele?", "Em qual turma ele está?", "Quantas presenças ele tem?"
    if (conv.hasAnaphoricPronoun) {
      if (conv.activeStudent) {
        let topic: DetectedTopic = 'attendance';
        const recTools: string[] = [];

        if (text.includes('faixa') || text.includes('grau') || text.includes('gradua')) {
          topic = 'graduation';
          recTools.push('get_student_graduation', 'search_students_in_authorized_scope');
        } else if (text.includes('certificado') || text.includes('diploma')) {
          topic = 'certificate';
          recTools.push('get_student_certificates');
        } else if (text.includes('campeonato') || text.includes('luta') || text.includes('inscri')) {
          topic = 'championship';
          recTools.push('getMyChampionshipsTool');
        } else if (text.includes('turma')) {
          topic = 'class';
          recTools.push('get_student', 'search_students_in_authorized_scope');
        } else {
          // Default: frequência / treinos / presenças / faltas
          topic = 'attendance';
          recTools.push('get_student_attendance', 'search_students_in_authorized_scope');
        }

        return {
          questionType: 'TIPO_B_DADOS_REAIS',
          intent: 'DATA_LOOKUP',
          targetEntity: 'aluno',
          entityQuery: conv.activeStudent.nome,
          primaryTopic: topic,
          secondaryTopics: [],
          requiresTools: true,
          recommendedTools: recTools,
          isMutableActionRequested: false,
          isBlockedAction: false,
          reasoning: `Follow-up conversacional anafórico: consulta de ${topic} para o aluno "${conv.activeStudent.nome}" identificado no histórico recente.`,
        };
      } else {
        // Usuário usou pronome anafórico ("dele/dela"), mas não há aluno no histórico
        return {
          questionType: 'TIPO_B_DADOS_REAIS',
          intent: 'ENTITY_LOOKUP',
          targetEntity: 'aluno',
          needsDisambiguationOrTarget: true,
          primaryTopic: 'attendance',
          secondaryTopics: [],
          requiresTools: false,
          recommendedTools: ['search_students_in_authorized_scope'],
          isMutableActionRequested: false,
          isBlockedAction: false,
          reasoning: 'Uso de pronome anafórico ("dele/dela") sem entidade referenciada no histórico. Necessário solicitar identificação do aluno.',
        };
      }
    }
  }

  // =========================================================================
  // 3. DETECÇÃO DE AGGREGATION / CONSULTA ANALÍTICA (Métricas, Ordenação)
  // =========================================================================
  // Exemplos:
  // - "Quem é o aluno ou alunos com menos treinos?"
  // - "Quais alunos treinam menos?"
  // - "Quem tem mais presenças?"
  // - "Qual aluno tem menos treinos?"
  // - "Quais são os alunos com mais faltas?"
  // - "Quem está com frequência mais baixa?"
  // - "Quem treina menos?", "Quem treinou menos?", "Alunos mais frequentes"

  const hasAggregationIndicator =
    // Menos treinos / menor frequência
    text.includes('menos treino') ||
    text.includes('menos treinos') ||
    text.includes('treinam menos') ||
    text.includes('treina menos') ||
    text.includes('treinou menos') ||
    text.includes('menos presen') ||
    text.includes('frequência mais baixa') ||
    text.includes('frequencia mais baixa') ||
    text.includes('frequência mais baixa') ||
    text.includes('menor frequência') ||
    text.includes('menor frequencia') ||
    text.includes('menor presença') ||
    text.includes('menores presenças') ||
    text.includes('menos aulas') ||
    text.includes('pior frequência') ||
    text.includes('frequência baixa') ||
    text.includes('frequencia baixa') ||
    // Mais treinos / maior frequência
    text.includes('mais treino') ||
    text.includes('mais treinos') ||
    text.includes('treinam mais') ||
    text.includes('treina mais') ||
    text.includes('treinou mais') ||
    text.includes('mais presen') ||
    text.includes('frequência mais alta') ||
    text.includes('frequencia mais alta') ||
    text.includes('maior frequência') ||
    text.includes('maior frequencia') ||
    text.includes('maior presença') ||
    text.includes('mais frequente') ||
    text.includes('mais aulas') ||
    // Faltas
    text.includes('mais falta') ||
    text.includes('mais faltas') ||
    text.includes('faltam mais') ||
    text.includes('faltou mais') ||
    text.includes('menos falta') ||
    text.includes('menos faltas') ||
    text.includes('faltam menos');

  // Verifica se a pergunta está buscando identificar "quem" ou "quais"
  const isWhoOrWhichQuestion =
    text.includes('quem ') ||
    text.startsWith('quem') ||
    text.includes('quais ') ||
    text.startsWith('quais') ||
    text.includes('qual aluno') ||
    text.includes('quais alunos') ||
    text.includes('quais competidores') ||
    text.includes('qual competidor') ||
    text.includes('top ') ||
    text.includes('lista de alunos') ||
    text.includes('ranking de presença') ||
    text.includes('ranking de treinos');

  if (hasAggregationIndicator && (isWhoOrWhichQuestion || text.includes('aluno') || text.includes('alunos') || text.includes('competidor'))) {
    // Determina a métrica
    let metric: 'treinos' | 'presencas' | 'faltas' | 'frequencia' = 'treinos';
    if (text.includes('falta') || text.includes('faltas')) {
      metric = 'faltas';
    } else if (text.includes('presen')) {
      metric = 'presencas';
    } else if (text.includes('frequenc') || text.includes('frequênc')) {
      metric = 'frequencia';
    }

    // Determina a direção da ordenação
    let order: 'asc' | 'desc' = 'desc';
    if (
      text.includes('menos') ||
      text.includes('menor') ||
      text.includes('baixa') ||
      text.includes('baixo') ||
      text.includes('treinam menos') ||
      text.includes('treina menos') ||
      text.includes('treinou menos') ||
      text.includes('pior')
    ) {
      order = 'asc';
    }

    // Determina o período
    const period: 'mes_atual' | 'total' =
      text.includes('este mês') ||
      text.includes('deste mês') ||
      text.includes('neste mês') ||
      text.includes('no mês') ||
      text.includes('mes atual') ||
      text.includes('mês atual')
        ? 'mes_atual'
        : 'total';

    return {
      questionType: 'TIPO_B_DADOS_REAIS',
      intent: 'AGGREGATION',
      targetEntity: 'aluno',
      aggregationParams: {
        metric,
        order,
        period,
        limit: 10,
      },
      primaryTopic: 'attendance',
      secondaryTopics: ['ranking'],
      requiresTools: true,
      recommendedTools: ['get_authorized_student_training_stats'],
      isMutableActionRequested: false,
      isBlockedAction: false,
      reasoning: `Consulta analítica (AGGREGATION) sobre ${metric} com ordenação ${order} no período ${period}.`,
    };
  }

  // =========================================================================
  // 4. DETECÇÃO DE CAPACIDADE / CONSULTA DE ENTIDADE ESPECÍFICA (ENTITY_LOOKUP)
  // =========================================================================
  // Exemplos:
  // 4. DETECÇÃO DE PERGUNTA SOBRE CAPACIDADE DE CONSULTA DE ENTIDADE (ENTITY_LOOKUP DISAMBIGUATION)
  // Exemplos:
  // - "quero saber se existe um competidor aqui"
  // - "quero saber se tem algum competidor inscrito"
  // - "tem algum competidor aqui?"
  // - "existe competidor cadastrado?"
  // - "Consegue ver sobre um competidor específico?"
  // - "Consigo consultar um competidor específico?"
  // - "Você pode ver um aluno?"
  // - "Dá para consultar um competidor?"
  // - "Consigo ver dados de um atleta?"

  const hasInquiryVerb =
    text.includes('consegue') ||
    text.includes('consigo') ||
    text.includes('pode') ||
    text.includes('posso') ||
    text.includes('da para') ||
    text.includes('dá para') ||
    text.includes('tem como') ||
    text.includes('é possível') ||
    text.includes('e possivel') ||
    text.includes('quero saber') ||
    text.includes('queria saber') ||
    text.includes('gostaria de saber') ||
    text.includes('preciso saber') ||
    text.includes('quero ver') ||
    text.includes('gostaria de ver') ||
    text.includes('saber se') ||
    text.includes('ver se') ||
    text.includes('existe') ||
    text.includes('tem algum') ||
    text.includes('tem alguma') ||
    text.includes('há algum') ||
    text.includes('ha algum') ||
    text.includes('há alguma') ||
    text.includes('ha alguma');

  const hasActionVerb =
    text.includes('ver ') ||
    text.includes('consultar') ||
    text.includes('buscar') ||
    text.includes('pesquisar') ||
    text.includes('achar') ||
    text.includes('localizar') ||
    text.includes('olhar') ||
    text.includes('encontrar') ||
    text.includes('listar') ||
    text.includes('existe') ||
    text.includes('tem ');

  const hasEntityNoun =
    text.includes('competidor') ||
    text.includes('aluno') ||
    text.includes('atleta') ||
    text.includes('pessoa') ||
    text.includes('inscrito') ||
    text.includes('matriculado') ||
    text.includes('cadastrado') ||
    text.includes('específico') ||
    text.includes('especifico');

  const isEntityCapabilityQuestion =
    (hasInquiryVerb && hasActionVerb && hasEntityNoun) ||
    text.includes('competidor específico') ||
    text.includes('competidor especifico') ||
    text.includes('aluno específico') ||
    text.includes('aluno especifico') ||
    text.includes('existe um competidor') ||
    text.includes('existe competidor') ||
    text.includes('tem competidor aqui') ||
    text.includes('tem competidor inscrito') ||
    text.includes('tem aluno inscrito');

  if (isEntityCapabilityQuestion) {
    return {
      questionType: 'TIPO_B_DADOS_REAIS',
      intent: 'ENTITY_LOOKUP',
      targetEntity: 'aluno',
      needsDisambiguationOrTarget: true,
      primaryTopic: 'attendance',
      secondaryTopics: ['account'],
      requiresTools: true,
      recommendedTools: ['search_students_in_authorized_scope', 'get_student'],
      isMutableActionRequested: false,
      isBlockedAction: false,
      reasoning: 'Pergunta sobre capacidade de consulta de competidor/aluno específico. Requer solicitação de identificador.',
    };
  }

  // =========================================================================
  // 5. DETECÇÃO DE CONSULTA DE ALUNOS DE UMA TURMA (ENTITY / DATA LOOKUP)
  // =========================================================================
  // Exemplos:
  // - "Mostre os alunos da turma X."
  // - "Quais são os alunos da turma noite?"
  // - "Alunos da turma competição"

  const isClassStudentsQuery =
    (text.includes('alunos da turma') ||
      text.includes('alunos de turma') ||
      text.includes('competidores da turma') ||
      text.includes('mostrar os alunos da turma') ||
      text.includes('mostre os alunos da turma') ||
      text.includes('listar alunos da turma') ||
      text.includes('quem está na turma') ||
      text.includes('quem faz parte da turma')) &&
    text.includes('turma');

  if (isClassStudentsQuery) {
    // Extrai o identificador ou nome da turma após "turma"
    const turmaMatch = rawText.match(/turma\s+([A-Za-z0-9À-ÿ\-_ ]+)/i);
    const rawClassQuery = turmaMatch ? turmaMatch[1].replace(/[.?!,;].*$/, '').trim() : '';

    return {
      questionType: 'TIPO_B_DADOS_REAIS',
      intent: 'DATA_LOOKUP',
      targetEntity: 'turma',
      entityQuery: rawClassQuery,
      primaryTopic: 'class',
      secondaryTopics: ['attendance'],
      requiresTools: true,
      recommendedTools: ['getClassStudentsTool', 'get_class_students', 'search_students_in_authorized_scope'],
      isMutableActionRequested: false,
      isBlockedAction: false,
      reasoning: `Consulta de alunos da turma "${rawClassQuery}".`,
    };
  }

  // =========================================================================
  // 6. DETECÇÃO DE BUSCA DIRETA DE ALUNO/COMPETIDOR POR NOME (ENTITY_LOOKUP)
  // =========================================================================
  const isDirectStudentLookup =
    (text.startsWith('consultar aluno') ||
      text.startsWith('consultar competidor') ||
      text.startsWith('buscar aluno') ||
      text.startsWith('buscar competidor') ||
      text.startsWith('ver aluno') ||
      text.startsWith('ver competidor') ||
      text.startsWith('pesquisar aluno') ||
      text.startsWith('pesquisar competidor') ||
      text.startsWith('achar aluno') ||
      text.startsWith('achar competidor') ||
      text.startsWith('localizar aluno') ||
      text.startsWith('localizar competidor') ||
      text.startsWith('encontrar aluno') ||
      text.startsWith('encontrar competidor') ||
      text.startsWith('quem é o aluno') ||
      text.startsWith('quem e o aluno') ||
      text.startsWith('quem é o competidor') ||
      text.startsWith('ficha do aluno') ||
      text.startsWith('ficha do competidor') ||
      text.includes('quero consultar o aluno') ||
      text.includes('quero consultar o competidor') ||
      text.includes('quero ver o aluno') ||
      text.includes('quero ver o competidor') ||
      text.includes('dados do aluno') ||
      text.includes('dados do competidor') ||
      text.includes('tem o aluno') ||
      text.includes('tem o competidor') ||
      text.includes('tem algum aluno chamado') ||
      text.includes('tem algum competidor chamado')) &&
    !text.includes('como ') &&
    !text.includes('como funciona');

  if (isDirectStudentLookup) {
    // Tenta extrair o nome pesquisado
    const match = rawText.match(/(?:aluno|competidor|atleta)\s+(?:chamado\s+|com o nome\s+|de nome\s+)?([A-Za-zÀ-ÿ ]+)/i);
    const studentQuery = match ? match[1].replace(/[.?!,;].*$/, '').trim() : '';

    return {
      questionType: 'TIPO_B_DADOS_REAIS',
      intent: 'ENTITY_LOOKUP',
      targetEntity: 'aluno',
      entityQuery: studentQuery,
      needsDisambiguationOrTarget: !studentQuery || studentQuery.length < 2,
      primaryTopic: 'attendance',
      secondaryTopics: ['graduation'],
      requiresTools: true,
      recommendedTools: ['search_students_in_authorized_scope', 'get_student'],
      isMutableActionRequested: false,
      isBlockedAction: false,
      reasoning: studentQuery
        ? `Busca nominal direta de aluno/competidor: "${studentQuery}".`
        : 'Busca direta de aluno/competidor sem nome especificado.',
    };
  }

  // =========================================================================
  // 7. DETECÇÃO DE DADOS PESSOAIS PRÓPRIOS DO USUÁRIO LOGADO
  // =========================================================================
  const personalDataIndicators = [
    'quantas presenças eu',
    'quantos treinos eu',
    'minha presença',
    'minhas presenças',
    'meus treinos',
    'meu treino',
    'qual minha faixa',
    'qual meu grau',
    'qual é a minha faixa',
    'quantos graus eu tenho',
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
    'eu tenho confirmadas',
    'eu tenho',
  ];

  const hasPersonalIndicator = personalDataIndicators.some((ind) => text.includes(ind));

  // =========================================================================
  // 8. DETECÇÃO DE PERGUNTAS CONCEITUAIS / CONHECIMENTO OFICIAL (KNOWLEDGE)
  // =========================================================================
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
    'o que e',
    'como abrir',
    'como emitir',
    'quem pode',
    'qual é o critério',
    'qual o critério',
    'qual e o criterio',
    'explica como',
    'me explica',
    'qual a regra',
    'quais sao os criterios',
    'quais são os critérios',
  ];

  const hasConceptualIndicator = conceptualIndicators.some((ind) => text.includes(ind));

  const isHowToProcedure =
    text.startsWith('como ') ||
    text.includes('como registrar') ||
    text.includes('como justificar') ||
    text.includes('como funciona') ||
    text.includes('como abrir') ||
    text.includes('como emitir');

  // Indicador de correlação híbrida (ex: "com a minha frequência...", "com as minhas presenças...")
  const hasCorrelationIndicator =
    text.includes('com a minha') ||
    text.includes('com o meu') ||
    text.includes('com as minhas') ||
    text.includes('com os meus') ||
    text.includes('pela minha') ||
    text.includes('pelo meu') ||
    text.includes('com base na minha') ||
    text.includes('com base no meu');

  // =========================================================================
  // 9. MAPEAMENTO DE TÓPICOS
  // =========================================================================
  const matchedTopics: DetectedTopic[] = [];

  if (
    text.includes('presenca') ||
    text.includes('presença') ||
    text.includes('checkin') ||
    text.includes('check-in') ||
    text.includes('falta') ||
    text.includes('justificativa') ||
    text.includes('treino') ||
    text.includes('frequencia') ||
    text.includes('frequência')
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

  // =========================================================================
  // 10. RECOMENDAÇÃO DE TOOLS PARA DADOS DO USUÁRIO
  // =========================================================================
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
    recommendedTools.push('get_my_tickets');
  }
  if (matchedTopics.includes('financial')) {
    recommendedTools.push('get_my_financial_status');
  }

  // =========================================================================
  // 11. DECISÃO FINAL DE TIPO DE PERGUNTA E INTENÇÃO
  // =========================================================================
  let questionType: QuestionType = 'TIPO_A_CONCEITUAL';
  let intent: SupportIntent = 'KNOWLEDGE';
  let requiresTools = false;

  if (hasCorrelationIndicator) {
    // Exemplo: "Com a minha frequência atual, como funciona a regra de graduação para a faixa roxa?"
    questionType = 'TIPO_C_HIBRIDA';
    intent = 'HYBRID';
    requiresTools = true;
  } else if (isHowToProcedure || hasConceptualIndicator) {
    // Exemplo: "Como registrar minha presença no treino?", "Como funciona o cálculo do ranking?", "Como justificar minha falta?"
    questionType = 'TIPO_A_CONCEITUAL';
    intent = 'KNOWLEDGE';
    requiresTools = false;
  } else if (hasPersonalIndicator) {
    // Exemplo: "Quantas presenças eu tenho confirmadas este mês?", "Qual minha faixa?"
    questionType = 'TIPO_B_DADOS_REAIS';
    intent = 'DATA_LOOKUP';
    requiresTools = true;
  } else {
    // Caso padrão: se tiver indicador pessoal, vai para dados reais; senão, conceitual
    if (text.includes('meu') || text.includes('minha')) {
      questionType = 'TIPO_B_DADOS_REAIS';
      intent = 'DATA_LOOKUP';
      requiresTools = true;
    } else {
      questionType = 'TIPO_A_CONCEITUAL';
      intent = 'KNOWLEDGE';
      requiresTools = false;
    }
  }

  return {
    questionType,
    intent,
    targetEntity: 'general',
    primaryTopic,
    secondaryTopics,
    requiresTools,
    recommendedTools: requiresTools ? recommendedTools : [],
    isMutableActionRequested: false,
    isBlockedAction: false,
    reasoning: `Classificado como ${intent} (${questionType}, Tópico: ${primaryTopic}, Requer Tools: ${requiresTools}).`,
  };
}
