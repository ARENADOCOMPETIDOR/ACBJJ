/**
 * ARENA DO COMPETIDOR (ACBJJ) - CENTRAL DE ATENDIMENTO COM IA
 * TESTES DE CONTINUIDADE CONVERSACIONAL E MULTI-TURNO
 */

import { classifyUserIntent, type ChatHistoryMessage } from '../api/_lib/ai/orchestration/intent-classifier.js';
import { supportCenterOrchestrator } from '../api/_lib/ai/orchestration/orchestrator.js';
import type { CanonicalContext } from '../api/_lib/ai/types.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`[PASS] ${testName}`);
    passed++;
  } else {
    console.error(`[FAIL] ${testName}${detail ? ` -> ${detail}` : ''}`);
    failed++;
  }
}

// Contexto de Aluno
const alunoContext: CanonicalContext = {
  uid: 'aluno-uid-101',
  userId: 101,
  role: 'aluno',
  displayName: 'Lucas Aluno Teste',
  email: 'lucas@aluno.acbjj.com',
  permissions: {
    isAdmin: false,
    isMasterAdmin: false,
    isProfessor: false,
    isInstrutor: false,
    isAluno: true,
  },
  identity: {
    status: 'ativo',
    alunoId: 101,
    cpf: '12345678900',
    faixa: 'Azul',
  },
  scope: {
    type: 'aluno',
    turmaIds: [1],
    turmaNomes: ['Jiu-Jitsu Noite'],
    alunoIds: [101],
  },
  metadata: {
    isAuthenticated: true,
    tokenIssuedAt: new Date().toISOString(),
  },
};

// Contexto de Administrador
const adminContext: CanonicalContext = {
  uid: 'admin-uid-1',
  userId: 1,
  role: 'admin',
  displayName: 'Admin Master Teste',
  email: 'admin@acbjj.com',
  permissions: {
    isAdmin: true,
    isMasterAdmin: true,
    isProfessor: false,
    isInstrutor: false,
    isAluno: false,
  },
  identity: {
    status: 'ativo',
    alunoId: null,
    cpf: '00000000000',
    faixa: 'Preta',
  },
  scope: {
    type: 'global',
    turmaIds: [],
    turmaNomes: [],
    alunoIds: [],
  },
  metadata: {
    isAuthenticated: true,
    tokenIssuedAt: new Date().toISOString(),
  },
};

// Contexto de Professor
const professorContext: CanonicalContext = {
  uid: 'prof-uid-202',
  userId: 202,
  role: 'professor',
  displayName: 'Professor Yuri Teste',
  email: 'yuri@professor.acbjj.com',
  permissions: {
    isAdmin: false,
    isMasterAdmin: false,
    isProfessor: true,
    isInstrutor: false,
    isAluno: false,
  },
  identity: {
    status: 'ativo',
    alunoId: null,
    cpf: '98765432100',
    faixa: 'Preta',
  },
  scope: {
    type: 'turmas',
    turmaIds: [1],
    turmaNomes: ['Jiu-Jitsu Noite'],
    alunoIds: [101, 102],
  },
  metadata: {
    isAuthenticated: true,
    tokenIssuedAt: new Date().toISOString(),
  },
};

async function runContinuityTests() {
  console.log('====================================================');
  console.log('CENTRAL DE IA - SUÍTE DE CONTINUIDADE CONVERSACIONAL');
  console.log('====================================================\n');

  // =========================================================================
  // CENÁRIO 1: Continuidade após solicitação do nome do competidor
  // =========================================================================
  console.log('--- Cenário 1: Resposta direta de Nome após IA pedir ---');

  const history1: ChatHistoryMessage[] = [
    { role: 'user', content: 'Consegue ver sobre um competidor específico?' },
    {
      role: 'assistant',
      content:
        'Sim, consigo consultar os dados cadastrais, frequência e histórico completo de qualquer aluno ou competidor da academia.\n\nPor favor, me informe o nome do competidor que você deseja consultar.',
    },
  ];

  const classif1 = classifyUserIntent('REINALDO JUNIOR', adminContext, history1);
  assert(
    classif1.intent === 'ENTITY_LOOKUP',
    'Cenário 1.1: Deve herdar intent ENTITY_LOOKUP para "REINALDO JUNIOR"',
    `intent obtido: ${classif1.intent}`
  );
  assert(
    classif1.targetEntity === 'aluno' && classif1.entityQuery === 'REINALDO JUNIOR',
    'Cenário 1.2: Deve extrair entityQuery "REINALDO JUNIOR"',
    `entityQuery: ${classif1.entityQuery}`
  );
  assert(
    classif1.requiresTools === true && classif1.recommendedTools.includes('search_students_in_authorized_scope'),
    'Cenário 1.3: Deve recomendar search_students_in_authorized_scope'
  );

  // Executa o orquestrador para verificar se não cai em fallback genérico
  const res1 = await supportCenterOrchestrator.handleRequest({
    message: 'REINALDO JUNIOR',
    history: history1,
    context: adminContext,
  });

  assert(
    !res1.reply.includes('Como posso te ajudar hoje?') &&
      !res1.reply.includes('Sou o assistente oficial do Arena do Competidor (ACBJJ).'),
    'Cenário 1.4: Resposta não deve cair no fallback genérico',
    `reply: ${res1.reply.slice(0, 100)}`
  );
  assert(
    res1.toolsUsed.some((t) => t.name === 'search_students_in_authorized_scope'),
    'Cenário 1.5: Orquestrador deve ter invocado search_students_in_authorized_scope'
  );

  // =========================================================================
  // CENÁRIO 2: Aluno respondendo nome de terceiro (Segurança LGPD)
  // =========================================================================
  console.log('\n--- Cenário 2: Aluno tentando consultar terceiro via continuidade ---');

  const res2 = await supportCenterOrchestrator.handleRequest({
    message: 'REINALDO JUNIOR',
    history: history1,
    context: alunoContext,
  });

  assert(
    res2.reply.includes('LGPD') || res2.reply.includes('próprios registros'),
    'Cenário 2.1: Aluno deve ser orientado cordialmente sobre privacidade/LGPD sem expor dados de terceiros',
    `reply: ${res2.reply.slice(0, 100)}`
  );

  // =========================================================================
  // CENÁRIO 3: Continuidade após solicitação de Turma
  // =========================================================================
  console.log('\n--- Cenário 3: Resposta direta de Turma após IA pedir ---');

  const history3: ChatHistoryMessage[] = [
    { role: 'user', content: 'Mostre os alunos de uma turma.' },
    {
      role: 'assistant',
      content: 'Sim, consigo verificar os alunos matriculados. Por favor, me informe a turma que você deseja consultar.',
    },
  ];

  const classif3 = classifyUserIntent('TREINO DE MEIO DIA', adminContext, history3);
  assert(
    classif3.intent === 'DATA_LOOKUP' && classif3.targetEntity === 'turma',
    'Cenário 3.1: Deve classificar como DATA_LOOKUP de turma para "TREINO DE MEIO DIA"',
    `intent: ${classif3.intent}, entity: ${classif3.targetEntity}`
  );
  assert(
    classif3.entityQuery === 'TREINO DE MEIO DIA',
    'Cenário 3.2: Deve extrair entityQuery "TREINO DE MEIO DIA"',
    `query: ${classif3.entityQuery}`
  );

  // =========================================================================
  // CENÁRIO 4: Refinamento de período em Agregação Analítica (AGGREGATION)
  // =========================================================================
  console.log('\n--- Cenário 4: Refinamento de período após pergunta analítica ---');

  const history4: ChatHistoryMessage[] = [
    { role: 'user', content: 'Quem é o aluno com menos treinos?' },
    {
      role: 'assistant',
      content:
        'Consultei as presenças oficiais. Deseja ver os dados considerando o histórico total ou este mês especificamente?',
    },
  ];

  const classif4 = classifyUserIntent('Este mês', professorContext, history4);
  assert(
    classif4.intent === 'AGGREGATION',
    'Cenário 4.1: "Este mês" deve herdar intent AGGREGATION',
    `intent: ${classif4.intent}`
  );
  assert(
    classif4.aggregationParams?.metric === 'treinos' &&
      classif4.aggregationParams?.order === 'asc' &&
      classif4.aggregationParams?.period === 'mes_atual',
    'Cenário 4.2: Parâmetros analíticos herdados corretamente (treinos / asc / mes_atual)',
    `params: ${JSON.stringify(classif4.aggregationParams)}`
  );

  const classif4b = classifyUserIntent('Histórico total', professorContext, history4);
  assert(
    classif4b.aggregationParams?.period === 'total',
    'Cenário 4.3: "Histórico total" resolve period = total',
    `period: ${classif4b.aggregationParams?.period}`
  );

  // =========================================================================
  // CENÁRIO 5: Resolução de Pronomes Anafóricos ("dele / dela / desse aluno")
  // =========================================================================
  console.log('\n--- Cenário 5: Resolução de Pronomes Anafóricos ("dele / dela") ---');

  const history5: ChatHistoryMessage[] = [
    { role: 'user', content: 'Consegue ver sobre um competidor específico?' },
    { role: 'assistant', content: 'Sim, informe o nome do competidor.' },
    { role: 'user', content: 'REINALDO JUNIOR' },
    {
      role: 'assistant',
      content:
        'Encontrei o atleta Reinaldo Junior (Faixa: Marrom, Turma: Noite). Você pode perguntar sobre frequência ou graduação deste competidor.',
    },
  ];

  const classif5a = classifyUserIntent('E a frequência dele?', adminContext, history5);
  assert(
    classif5a.intent === 'DATA_LOOKUP' && classif5a.targetEntity === 'aluno',
    'Cenário 5.1: "E a frequência dele?" deve resolver DATA_LOOKUP de aluno',
    `intent: ${classif5a.intent}`
  );
  assert(
    classif5a.primaryTopic === 'attendance',
    'Cenário 5.2: Tópico deve ser attendance',
    `topic: ${classif5a.primaryTopic}`
  );
  assert(
    classif5a.entityQuery?.toLowerCase().includes('reinaldo'),
    'Cenário 5.3: Alvo anafórico resolvido para Reinaldo Junior',
    `query: ${classif5a.entityQuery}`
  );

  const classif5b = classifyUserIntent('Qual a faixa dele?', adminContext, history5);
  assert(
    classif5b.primaryTopic === 'graduation',
    'Cenário 5.4: "Qual a faixa dele?" deve resolver topic graduation',
    `topic: ${classif5b.primaryTopic}`
  );

  // =========================================================================
  // CENÁRIO 6: Pronome anafórico sem histórico (Desambiguação obrigatória)
  // =========================================================================
  console.log('\n--- Cenário 6: Pronome anafórico sem entidade no histórico ---');

  const classif6 = classifyUserIntent('Qual é a faixa dele?', adminContext, []);
  assert(
    classif6.needsDisambiguationOrTarget === true,
    'Cenário 6.1: Pergunta "Qual é a faixa dele?" sem histórico deve exigir identificador/alvo',
    `needsDisambiguation: ${classif6.needsDisambiguationOrTarget}`
  );

  // =========================================================================
  // CENÁRIO 7: Nova pergunta explícita substitui o contexto pendente
  // =========================================================================
  console.log('\n--- Cenário 7: Pergunta explícita substitui contexto pendente ---');

  const classif7 = classifyUserIntent(
    'Como funciona a pontuação de XP do ranking da academia?',
    adminContext,
    history1
  );
  assert(
    classif7.intent === 'KNOWLEDGE' && classif7.primaryTopic === 'ranking',
    'Cenário 7.1: Pergunta explícita sobre ranking substitui follow-up de aluno e classifica como KNOWLEDGE',
    `intent: ${classif7.intent}, topic: ${classif7.primaryTopic}`
  );

  // =========================================================================
  // CENÁRIO 8: Pergunta de regra conceitual após pergunta analítica
  // =========================================================================
  console.log('\n--- Cenário 8: Pergunta de regras após pergunta de presença ---');

  const classif8 = classifyUserIntent(
    'Como justificar uma falta no sistema?',
    professorContext,
    history4
  );
  assert(
    classif8.intent === 'KNOWLEDGE' && classif8.primaryTopic === 'attendance',
    'Cenário 8.1: "Como justificar uma falta" tem prioridade e classifica como KNOWLEDGE de attendance',
    `intent: ${classif8.intent}, topic: ${classif8.primaryTopic}`
  );

  console.log('\n====================================================');
  console.log(`RESULTADO FINAL: ${passed} PASSARAM, ${failed} FALHARAM`);
  console.log('====================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runContinuityTests().catch((err) => {
  console.error('Erro ao executar testes de continuidade:', err);
  process.exit(1);
});
