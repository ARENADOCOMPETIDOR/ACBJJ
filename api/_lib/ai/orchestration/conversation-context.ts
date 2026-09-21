/**
 * ARENA DO COMPETIDOR (ACBJJ) - AI SUPPORT CENTER
 * MÓDULO DE RESOLUÇÃO DE CONTEXTO CONVERSACIONAL (CONTINUIDADE E DESAMBIGUAÇÃO)
 *
 * Analisa o histórico recente da conversa para resolver:
 * - Respostas a perguntas anteriores da própria IA (ex: informar nome do competidor, turma, período)
 * - Referências pronominais (ele, ela, dele, dela, desse aluno, desse competidor, o mesmo)
 * - Herança de contexto analítico (métricas, ordenações, filtros de período)
 *
 * REGRA FUNDAMENTAL DE SEGURANÇA:
 * Este módulo provê estritamente compreensão conversacional e resolução de alvos semânticos.
 * NUNCA concede permissão ou autorização derivada do texto.
 * Toda operação de dados passa rigorosamente por:
 * CanonicalContext → Authorization Engine → Tool Pipeline
 */

import type { CanonicalContext } from '../../canonical-context-service.js';
import type { SupportIntent, DetectedTopic, AggregationParameters, TargetEntity } from './intent-classifier.js';

export interface ChatHistoryMessage {
  role: 'user' | 'model' | 'assistant';
  content: string;
}

export type ExpectedFollowUpType =
  | 'ASK_STUDENT_NAME'
  | 'ASK_CLASS_NAME'
  | 'ASK_CHAMPIONSHIP'
  | 'ASK_PERIOD'
  | 'ASK_DISAMBIGUATION_STUDENT'
  | 'NONE';

export interface ActiveStudentReference {
  id?: string;
  nome: string;
}

export interface ActiveClassReference {
  id?: string;
  nome: string;
}

export interface ResolvedConversationContext {
  /** O que a última fala do assistente solicitou ao usuário */
  expectedFollowUp: ExpectedFollowUpType;
  /** Referência ao último aluno/competidor ativamente mencionado */
  activeStudent?: ActiveStudentReference;
  /** Referência à última turma ativamente mencionada */
  activeClass?: ActiveClassReference;
  /** Parâmetros de agregação ativos no turno anterior */
  activeAggregation?: AggregationParameters;
  /** Última intenção identificada na conversa */
  previousIntent?: SupportIntent;
  /** Último tópico primário identificado */
  previousTopic?: DetectedTopic;
  /** Se a mensagem atual do usuário contém pronomes anafóricos (ele, ela, dele, etc.) */
  hasAnaphoricPronoun: boolean;
  /** Se a mensagem atual é uma resposta curta (<= 4 palavras ou sem verbo) */
  isShortResponse: boolean;
}

/**
 * Analisa a janela recente de histórico (até 6 mensagens) e extrai o contexto conversacional
 */
export function resolveConversationContext(
  history: ChatHistoryMessage[] = [],
  currentMessage: string = ''
): ResolvedConversationContext {
  const recentHistory = history.slice(-6);

  let expectedFollowUp: ExpectedFollowUpType = 'NONE';
  let activeStudent: ActiveStudentReference | undefined = undefined;
  let activeClass: ActiveClassReference | undefined = undefined;
  let activeAggregation: AggregationParameters | undefined = undefined;
  let previousIntent: SupportIntent | undefined = undefined;
  let previousTopic: DetectedTopic | undefined = undefined;

  // Analisa as mensagens do histórico da mais recente para a mais antiga
  for (let i = recentHistory.length - 1; i >= 0; i--) {
    const msg = recentHistory[i];
    const content = (msg.content || '').trim();
    const contentLower = content.toLowerCase();
    const isAssistant = msg.role === 'model' || msg.role === 'assistant';

    // Se for a mensagem imediatamente anterior e veio do assistente, detecta a pergunta pendente
    if (isAssistant && expectedFollowUp === 'NONE' && i === recentHistory.length - 1) {
      if (
        contentLower.includes('informe o nome do competidor') ||
        contentLower.includes('informe o nome do aluno') ||
        contentLower.includes('me informe o nome') ||
        contentLower.includes('qual o nome do competidor') ||
        contentLower.includes('qual é o nome do aluno') ||
        contentLower.includes('qual o nome do aluno') ||
        contentLower.includes('qual aluno você deseja') ||
        contentLower.includes('qual competidor você deseja') ||
        contentLower.includes('qual competidor voce deseja')
      ) {
        expectedFollowUp = 'ASK_STUDENT_NAME';
      } else if (
        contentLower.includes('qual turma') ||
        contentLower.includes('informe a turma') ||
        contentLower.includes('nome da turma') ||
        contentLower.includes('qual é a turma') ||
        contentLower.includes('alunos da turma')
      ) {
        expectedFollowUp = 'ASK_CLASS_NAME';
      } else if (
        contentLower.includes('qual campeonato') ||
        contentLower.includes('informe o campeonato') ||
        contentLower.includes('nome do campeonato')
      ) {
        expectedFollowUp = 'ASK_CHAMPIONSHIP';
      } else if (
        contentLower.includes('histórico total ou este mês') ||
        contentLower.includes('total ou este mês') ||
        contentLower.includes('qual período') ||
        contentLower.includes('qual periodo') ||
        contentLower.includes('este mês ou total')
      ) {
        expectedFollowUp = 'ASK_PERIOD';
      } else if (
        contentLower.includes('encontrei mais de um') ||
        contentLower.includes('mais de um competidor') ||
        contentLower.includes('qual deles você deseja')
      ) {
        expectedFollowUp = 'ASK_DISAMBIGUATION_STUDENT';
      }
    }

    // Procura extrair referências de aluno no histórico
    if (!activeStudent) {
      // Padrões do assistente: "Encontrei [Nome]", "Competidor: [Nome]", "Aluno: [Nome]"
      const foundMatch = content.match(
        /(?:encontrei|competidor|aluno|atleta)\s+([A-ZÁ-Ú][a-zá-ú]+(?:\s+[A-ZÁ-Ú][a-zá-ú]+)+)/i
      );
      if (foundMatch && foundMatch[1]) {
        const candidate = foundMatch[1].trim();
        if (
          !candidate.toLowerCase().includes('específico') &&
          !candidate.toLowerCase().includes('especifico') &&
          !candidate.toLowerCase().includes('autorizado')
        ) {
          activeStudent = { nome: candidate };
        }
      }

      // Se o usuário digitou anteriormente um nome em maiúsculas ou composto
      if (!isAssistant && !activeStudent) {
        const isNameLike =
          content.length >= 3 &&
          content.length <= 45 &&
          /^[A-Za-zÀ-ÿ\s'-]+$/.test(content) &&
          !contentLower.includes('como') &&
          !contentLower.includes('qual') &&
          !contentLower.includes('quem') &&
          !contentLower.includes('consegue') &&
          !contentLower.includes('posso') &&
          !contentLower.includes('sim') &&
          !contentLower.includes('não');

        if (isNameLike && i >= recentHistory.length - 3) {
          activeStudent = { nome: content };
        }
      }
    }

    // Procura parâmetros de agregação anteriores no histórico
    if (!activeAggregation) {
      if (contentLower.includes('menos treinos') || contentLower.includes('treinam menos') || contentLower.includes('menor número de treinos')) {
        activeAggregation = { metric: 'treinos', order: 'asc', period: 'total' };
      } else if (contentLower.includes('mais presenças') || contentLower.includes('mais treinos') || contentLower.includes('maior frequência')) {
        activeAggregation = { metric: 'presencas', order: 'desc', period: 'total' };
      } else if (contentLower.includes('mais faltas') || contentLower.includes('maior número de faltas')) {
        activeAggregation = { metric: 'faltas', order: 'desc', period: 'total' };
      } else if (contentLower.includes('frequência mais baixa') || contentLower.includes('menor frequência')) {
        activeAggregation = { metric: 'frequencia', order: 'asc', period: 'total' };
      }
    }
  }

  // Análise da mensagem atual
  const currentTrimmed = currentMessage.trim();
  const currentLower = currentTrimmed.toLowerCase();

  // Detecção de pronomes anafóricos de 3ª pessoa
  const anaphoricTokens = [
    ' dele',
    ' dela',
    ' dele?',
    ' dela?',
    ' dele.',
    ' dela.',
    ' ele ',
    ' ela ',
    'esse aluno',
    'esse competidor',
    'essa competidora',
    'este aluno',
    'este competidor',
    'o mesmo',
    'a mesma',
    'desse aluno',
    'desse competidor',
    'deste aluno',
    'deste competidor',
    'daquele',
    'daquela',
    'sua frequência',
    'seu treino',
    'seus treinos',
    'suas presenças',
  ];

  const hasAnaphoricPronoun = anaphoricTokens.some((token) => currentLower.includes(token));

  // Detecção de resposta curta (até 4 palavras e <= 40 caracteres, ex: "REINALDO JUNIOR", "Este mês", "Sim", "TREINO DE MEIO DIA")
  const wordCount = currentTrimmed.split(/\s+/).filter(Boolean).length;
  const isShortResponse = wordCount > 0 && wordCount <= 5 && currentTrimmed.length <= 50;

  return {
    expectedFollowUp,
    activeStudent,
    activeClass,
    activeAggregation,
    previousIntent,
    previousTopic,
    hasAnaphoricPronoun,
    isShortResponse,
  };
}
