import { calculateMultiCriteriaRankings } from '../src/utils/gamificationEngine.js';
import { Student } from '../src/types.js';

function runTests() {
  console.log('======================================================');
  console.log('[TEST] GAMIFICATION RANKINGS TIE-BREAK & UNIQUE POSITIONS');
  console.log('======================================================');

  let passed = 0;
  let total = 0;

  const assert = (cond: boolean, desc: string) => {
    total++;
    if (cond) {
      console.log(`  ✅ [PASS] ${desc}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${desc}`);
      process.exitCode = 1;
    }
  };

  // Mock students for testing
  const mockStudents: Student[] = [
    {
      id: 1,
      nome: 'Aluno A (Ouro)',
      faixa: 'Azul',
      graus: 1,
      medalhas: { ouro: 2, prata: 0, bronze: 0 },
      historicoPresenca: ['2026-09-01', '2026-09-02'],
      mesesFrequencia: { '2026-09': 2 },
    },
    {
      id: 2,
      nome: 'Aluno B (Prata)',
      faixa: 'Azul',
      graus: 1,
      medalhas: { ouro: 1, prata: 3, bronze: 0 },
      historicoPresenca: ['2026-09-01', '2026-09-02', '2026-09-03'],
      mesesFrequencia: { '2026-09': 3 },
    },
    {
      id: 3,
      nome: 'Aluno C (Bronze)',
      faixa: 'Azul',
      graus: 1,
      medalhas: { ouro: 1, prata: 2, bronze: 5 },
      historicoPresenca: ['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04'],
      mesesFrequencia: { '2026-09': 4 },
    },
    {
      id: 4,
      nome: 'Aluno D (Mais Treinos)',
      faixa: 'Azul',
      graus: 1,
      medalhas: { ouro: 1, prata: 2, bronze: 1 },
      historicoPresenca: ['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06'],
      mesesFrequencia: { '2026-09': 6 },
    },
    {
      id: 5,
      nome: 'Aluno E (Menos Treinos)',
      faixa: 'Azul',
      graus: 1,
      medalhas: { ouro: 1, prata: 2, bronze: 1 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    },
    {
      id: 6,
      nome: 'Aluno F (Empate Total Nome A)',
      faixa: 'Azul',
      graus: 1,
      medalhas: { ouro: 0, prata: 0, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    },
    {
      id: 7,
      nome: 'Aluno G (Empate Total Nome B)',
      faixa: 'Azul',
      graus: 1,
      medalhas: { ouro: 0, prata: 0, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    }
  ];

  console.log('\n[TEST 1] TIE-BREAK CASCADE IN GERAL POR XP (criterio === "xp")');
  const rankingsXp = calculateMultiCriteriaRankings(mockStudents, 'xp', 'todas', 1);

  // Check positions are unique and strictly 1..N
  const positionsXp = rankingsXp.map(r => r.posicao);
  const expectedPositionsXp = rankingsXp.map((_, i) => i + 1);
  assert(
    JSON.stringify(positionsXp) === JSON.stringify(expectedPositionsXp),
    `Positions are strictly unique and sequential: [${positionsXp.join(', ')}]`
  );

  // Aluno A has 2 Gold medals -> should be ahead of Aluno B (1 Gold)
  const rankA = rankingsXp.find(r => r.alunoId === 1)!.posicao;
  const rankB = rankingsXp.find(r => r.alunoId === 2)!.posicao;
  assert(rankA < rankB, `Aluno A (2 gold) rank (${rankA}) < Aluno B (1 gold) rank (${rankB})`);

  // Aluno B has 1 Gold, 3 Silver -> should be ahead of Aluno C (1 Gold, 2 Silver)
  const rankC = rankingsXp.find(r => r.alunoId === 3)!.posicao;
  assert(rankB < rankC, `Aluno B (3 silver) rank (${rankB}) < Aluno C (2 silver) rank (${rankC})`);

  // Aluno C has 1 Gold, 2 Silver, 5 Bronze -> ahead of Aluno D (1 Gold, 2 Silver, 1 Bronze)
  const rankD = rankingsXp.find(r => r.alunoId === 4)!.posicao;
  assert(rankC < rankD, `Aluno C (5 bronze) rank (${rankC}) < Aluno D (1 bronze) rank (${rankD})`);

  // Aluno D has 6 treinos -> ahead of Aluno E (1 treino) with same medals
  const rankE = rankingsXp.find(r => r.alunoId === 5)!.posicao;
  assert(rankD < rankE, `Aluno D (6 treinos) rank (${rankD}) < Aluno E (1 treino) rank (${rankE})`);

  // Aluno F vs Aluno G: same xp, medals, treinos -> alphabetical name decides
  const rankF = rankingsXp.find(r => r.alunoId === 6)!.posicao;
  const rankG = rankingsXp.find(r => r.alunoId === 7)!.posicao;
  assert(rankF < rankG, `Aluno F ('Nome A') rank (${rankF}) < Aluno G ('Nome B') rank (${rankG})`);

  console.log('\n[TEST 2] STRICTLY SEQUENTIAL POSITIONS ACROSS ALL 4 CRITERIA TABS');
  const criteria = ['xp', 'competicao', 'frequencia_mes', 'frequencia_total'] as const;

  for (const c of criteria) {
    const list = calculateMultiCriteriaRankings(mockStudents, c, 'todas', 1);
    const positions = list.map(r => r.posicao);
    const expected = list.map((_, i) => i + 1);

    // Check for duplicates
    const hasDuplicates = new Set(positions).size !== positions.length;
    assert(!hasDuplicates, `Criterion '${c}': Zero duplicate positions (positions: ${positions.join(', ')})`);
    assert(
      JSON.stringify(positions) === JSON.stringify(expected),
      `Criterion '${c}': Strictly 1..${list.length} without gaps`
    );
  }

  console.log('\n[TEST 3] DIRECT XP TIE SCENARIO (550 XP EACH)');
  // Construct two students with equal XP but different medals
  const tiedStudents: Student[] = [
    {
      id: 101,
      nome: 'Helena',
      faixa: 'Branca',
      graus: 0,
      medalhas: { ouro: 1, prata: 0, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    },
    {
      id: 102,
      nome: 'Ítalo',
      faixa: 'Branca',
      graus: 0,
      medalhas: { ouro: 0, prata: 1, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    }
  ];

  const tiedRankings = calculateMultiCriteriaRankings(tiedStudents, 'xp', 'todas', 101);
  assert(tiedRankings.length === 2, 'Ranked 2 students');
  assert(tiedRankings[0].posicao === 1, `First place is position 1 (was: ${tiedRankings[0].posicao})`);
  assert(tiedRankings[1].posicao === 2, `Second place is position 2 (was: ${tiedRankings[1].posicao})`);
  assert(tiedRankings[0].alunoId === 101, `Helena (1 gold) took 1st place`);
  assert(tiedRankings[1].alunoId === 102, `Ítalo took 2nd place`);
  assert(tiedRankings[0].posicao !== tiedRankings[1].posicao, 'Positions are NOT duplicate (no 1º and 1º)');

  console.log('\n[TEST 4] AGE CATEGORY FILTERING & STRICT SEQUENTIAL RANKING (INFANTIL <= 10, ADULTO >= 11)');
  const ageStudents: Student[] = [
    {
      id: 201,
      nome: 'Criança 1 (8 anos)',
      faixa: 'Branca',
      graus: 0,
      dataNascimento: '2018-05-15',
      idade: 8,
      medalhas: { ouro: 2, prata: 0, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    },
    {
      id: 202,
      nome: 'Criança 2 (10 anos)',
      faixa: 'Branca',
      graus: 0,
      dataNascimento: '2016-01-10',
      idade: 10,
      medalhas: { ouro: 1, prata: 0, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    },
    {
      id: 203,
      nome: 'Jovem 1 (11 anos)',
      faixa: 'Azul',
      graus: 0,
      dataNascimento: '2015-02-01',
      idade: 11,
      medalhas: { ouro: 3, prata: 0, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    },
    {
      id: 204,
      nome: 'Adulto 1 (25 anos)',
      faixa: 'Azul',
      graus: 1,
      dataNascimento: '2001-07-20',
      idade: 25,
      medalhas: { ouro: 0, prata: 2, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    },
    {
      id: 205,
      nome: 'Adulto 2 (35 anos)',
      faixa: 'Preta',
      graus: 2,
      dataNascimento: '1991-03-12',
      idade: 35,
      medalhas: { ouro: 1, prata: 1, bronze: 0 },
      historicoPresenca: ['2026-09-01'],
      mesesFrequencia: { '2026-09': 1 },
    },
  ];

  // Test Infantil (<= 10 years)
  const rankingInfantil = calculateMultiCriteriaRankings(ageStudents, 'xp', 'todas', 201, {
    faixaEtariaFilter: 'infantil',
  });
  assert(rankingInfantil.length === 2, `Infantil filter returned 2 students (got ${rankingInfantil.length})`);
  assert(
    rankingInfantil.every((s) => s.alunoId === 201 || s.alunoId === 202),
    'Infantil contains only students with age <= 10 (ids 201, 202)'
  );
  assert(rankingInfantil[0].posicao === 1, 'Infantil 1st place has posicao 1');
  assert(rankingInfantil[1].posicao === 2, 'Infantil 2nd place has posicao 2 (strictly sequential)');

  // Test Adulto (>= 11 years)
  const rankingAdulto = calculateMultiCriteriaRankings(ageStudents, 'xp', 'todas', 203, {
    faixaEtariaFilter: 'adulto',
  });
  assert(rankingAdulto.length === 3, `Adulto filter returned 3 students (got ${rankingAdulto.length})`);
  assert(
    rankingAdulto.every((s) => s.alunoId === 203 || s.alunoId === 204 || s.alunoId === 205),
    'Adulto contains only students with age >= 11 (ids 203, 204, 205)'
  );
  const posAdulto = rankingAdulto.map((s) => s.posicao);
  assert(
    JSON.stringify(posAdulto) === JSON.stringify([1, 2, 3]),
    `Adulto positions are strictly sequential [1, 2, 3] (got [${posAdulto.join(', ')}])`
  );

  // Test Todos (no age filter)
  const rankingTodos = calculateMultiCriteriaRankings(ageStudents, 'xp', 'todas', 201, {
    faixaEtariaFilter: 'todos',
  });
  assert(rankingTodos.length === 5, `Todos filter returned all 5 students (got ${rankingTodos.length})`);
  const posTodos = rankingTodos.map((s) => s.posicao);
  assert(
    JSON.stringify(posTodos) === JSON.stringify([1, 2, 3, 4, 5]),
    `Todos positions are strictly sequential [1, 2, 3, 4, 5] (got [${posTodos.join(', ')}])`
  );

  console.log('======================================================');
  console.log(`TOTAL: ${total} | APROVADOS: ${passed} | FALHAS: ${total - passed}`);
  console.log('======================================================');
  process.exit(total === passed ? 0 : 1);
}

runTests();
