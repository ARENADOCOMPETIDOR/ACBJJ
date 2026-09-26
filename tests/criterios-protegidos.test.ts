import {
  CRITERIOS_OFICIAIS,
  sanitizarEProtegerCriterios,
  isCriterioOficial,
  isCriterioExpurgado,
  criarCriterioManual,
  restaurarCriteriosOficiais,
} from '../src/components/avaliacoes/criteriosProtegidos';
import { DEFAULT_EVALUATION_SETTINGS, calculateMediaFinal } from '../src/components/avaliacoes/evaluationUtils';

function runCriteriosProtectionTests() {
  console.log('--- Testando Proteção dos Critérios de Avaliação (ACBJJ) ---');

  // Teste 1: DEFAULT_EVALUATION_SETTINGS contém EXATAMENTE os 3 critérios oficiais
  if (DEFAULT_EVALUATION_SETTINGS.criterios.length !== 3) {
    throw new Error(`Esperado exatamente 3 critérios padrão, recebido: ${DEFAULT_EVALUATION_SETTINGS.criterios.length}`);
  }
  const idsPadrao = DEFAULT_EVALUATION_SETTINGS.criterios.map(c => c.id);
  if (!idsPadrao.includes('tecnica') || !idsPadrao.includes('desenvolvimento') || !idsPadrao.includes('disciplina')) {
    throw new Error(`Critérios oficiais incompletos no padrão: ${idsPadrao.join(', ')}`);
  }
  if (idsPadrao.includes('defesa') || idsPadrao.includes('pratica')) {
    throw new Error(`Critérios expurgados ainda presentes no padrão: ${idsPadrao.join(', ')}`);
  }
  console.log('✓ Teste 1: DEFAULT_EVALUATION_SETTINGS possui exclusivamente os 3 critérios oficiais (tecnica, desenvolvimento, disciplina)');

  // Teste 2: isCriterioExpurgado identifica corretamente os 2 critérios errados
  if (!isCriterioExpurgado({ id: 'defesa', nome: 'Defesa Pessoal & Tática' })) {
    throw new Error('isCriterioExpurgado deveria identificar "defesa"');
  }
  if (!isCriterioExpurgado({ id: 'pratica', nome: 'Prática & Sparring / Luta' })) {
    throw new Error('isCriterioExpurgado deveria identificar "pratica"');
  }
  if (isCriterioExpurgado({ id: 'tecnica', nome: 'Média Técnica & Posições' })) {
    throw new Error('isCriterioExpurgado não deveria identificar "tecnica"');
  }
  console.log('✓ Teste 2: isCriterioExpurgado identifica com precisão os critérios proibidos');

  // Teste 3: Sanitização expurga os 2 critérios antigos vindos de atualização ou banco
  const inputLegado5 = [
    { id: 'tecnica', nome: 'Média Técnica & Posições', peso: 1, descricao: 'Técnica' },
    { id: 'defesa', nome: 'Defesa Pessoal & Tática', peso: 1, descricao: 'Defesa' },
    { id: 'desenvolvimento', nome: 'Desenvolvimento & Postura', peso: 1, descricao: 'Postura' },
    { id: 'disciplina', nome: 'Disciplina & Assiduidade', peso: 1, descricao: 'Disciplina' },
    { id: 'pratica', nome: 'Prática & Sparring / Luta', peso: 1, descricao: 'Luta' },
  ];

  const sanitizado = sanitizarEProtegerCriterios(inputLegado5);
  if (sanitizado.length !== 3) {
    throw new Error(`Esperado 3 critérios sanitizados, recebido: ${sanitizado.length}`);
  }
  const sanitizadoIds = sanitizado.map(c => c.id);
  if (sanitizadoIds.includes('defesa') || sanitizadoIds.includes('pratica')) {
    throw new Error(`Critérios expurgados não foram removidos: ${sanitizadoIds.join(', ')}`);
  }
  console.log('✓ Teste 3: Array legado de 5 critérios foi higienizado com sucesso para os 3 oficiais');

  // Teste 4: Critérios criados MANUALMENTE pelo usuário são preservados
  const manual = criarCriterioManual('Flexibilidade & Mobilidade', 'Avaliação de alongamento e mobilidade articular', 2);
  const inputComManual = [
    ...inputLegado5,
    manual,
  ];
  const resultadoComManual = sanitizarEProtegerCriterios(inputComManual);
  if (resultadoComManual.length !== 4) {
    throw new Error(`Esperado 4 critérios (3 oficiais + 1 manual), recebido: ${resultadoComManual.length}`);
  }
  const itemManual = resultadoComManual.find(c => c.id === manual.id);
  if (!itemManual || itemManual.nome !== 'Flexibilidade & Mobilidade' || itemManual.peso !== 2) {
    throw new Error('Critério manual não foi preservado corretamente');
  }
  console.log('✓ Teste 4: Critérios adicionados MANUALMENTE são preservados com seus pesos e atributos');

  // Teste 5: Tentativa de atualização injetando critérios expurgados é bloqueada
  const tentativaInjecao = [
    { id: 'crit-manual-1', nome: 'Defesa Pessoal & Tática', peso: 1 },
    { id: 'crit-manual-2', nome: 'Sparring / Luta Aberta', peso: 1 },
  ];
  const resultadoInjecao = sanitizarEProtegerCriterios(tentativaInjecao);
  if (resultadoInjecao.some(c => c.nome.includes('Defesa Pessoal') || c.nome.includes('Sparring / Luta'))) {
    throw new Error('Injeção maliciosa de critérios expurgados não foi bloqueada');
  }
  if (resultadoInjecao.length !== 3) {
    throw new Error('Deveria manter apenas os 3 critérios oficiais');
  }
  console.log('✓ Teste 5: Bloqueio estrito contra reintrodução dos critérios incorretos sob outros IDs');

  // Teste 6: restaurarCriteriosOficiais retorna cópia limpa
  const oficiaisFresco = restaurarCriteriosOficiais();
  if (oficiaisFresco.length !== 3) {
    throw new Error('restaurarCriteriosOficiais deve retornar 3 critérios');
  }
  console.log('✓ Teste 6: restaurarCriteriosOficiais funciona perfeitamente');

  // Teste 7: calculateMediaFinal ignora notas de critérios errados
  const mediaFinalComNotasExtras = calculateMediaFinal(
    {
      tecnica: 10,
      desenvolvimento: 10,
      disciplina: 10,
      defesa: 0,   // Deve ser ignorado
      pratica: 0,  // Deve ser ignorado
    },
    { notaMinima: 7, frequenciaMinima: 75, criterios: inputLegado5 }
  );
  if (mediaFinalComNotasExtras !== 10) {
    throw new Error(`Esperado média 10 (ignorando defesa e prática), recebido: ${mediaFinalComNotasExtras}`);
  }
  console.log('✓ Teste 7: calculateMediaFinal ignora notas de critérios expurgados e calcula média 10,00');

  console.log('\nTODOS OS 7 TESTES DE PROTEÇÃO DE CRITÉRIOS PASSARAM COM SUCESSO!');
}

runCriteriosProtectionTests();
