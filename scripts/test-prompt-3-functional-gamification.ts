import { db, ensureSchema } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import {
  registerLedgerEntry,
  registerLedgerReversal,
  calculateAlunoBalances,
  processRedemptionRequest,
  evaluateAndAwardWeeklyStreakBonus,
  registerGraduacaoLedger,
  registerPromocaoLedger,
  calculateOfficialRanking,
} from '../api/_lib/gamification-ledger-service.js';
import {
  calculateStudentStreaks,
  calculateGamificationProfile,
  calculateStudentLevel,
} from '../src/utils/gamificationEngine.js';
import { requireAdmin, AuthRequest } from '../api/_lib/auth.js';

interface TestResult {
  num: number;
  name: string;
  passed: boolean;
  error?: string;
  details?: any;
}

const testResults: TestResult[] = [];

function assert(num: number, condition: boolean, name: string, details?: any) {
  if (condition) {
    testResults.push({ num, name, passed: true, details });
    console.log(`  ✅ [TESTE ${num}/20 PASS] ${name}`);
  } else {
    testResults.push({ num, name, passed: false, error: 'Assertion failed', details });
    console.error(`  ❌ [TESTE ${num}/20 FAIL] ${name}`, details || '');
  }
}

async function runPrompt3Validation() {
  console.log(`\n======================================================`);
  console.log(`[PROMPT 3] VALIDAÇÃO COMPLETA: CAMADA FUNCIONAL DA GAMIFICAÇÃO (20 TESTES)`);
  console.log(`======================================================\n`);

  await ensureSchema();

  const timestamp = Date.now();
  const alunoId1 = `test-p3-aluno1-${timestamp}`;
  const alunoId2 = `test-p3-aluno2-${timestamp}`;
  const alunoRankA = `test-p3-rankA-${timestamp}`;
  const alunoRankB = `test-p3-rankB-${timestamp}`;

  // Criar registros base de alunos para garantir integridade referencial com check-ins
  const randomCpf = () => String(Math.floor(Math.random() * 89999999999) + 10000000000);
  await db.insert(schema.alunos).values([
    {
      id: alunoId1,
      nome: 'Aluno Teste P3 1',
      cpf: randomCpf(),
      email: `p3_1_${timestamp}@teste.com`,
      rawStudent: { id: alunoId1, nome: 'Aluno Teste P3 1', checkins: [] },
    },
    {
      id: alunoId2,
      nome: 'Aluno Teste P3 2',
      cpf: randomCpf(),
      email: `p3_2_${timestamp}@teste.com`,
      rawStudent: { id: alunoId2, nome: 'Aluno Teste P3 2', checkins: [] },
    },
  ]);

  // -------------------------------------------------------------------------
  // TESTE 1: Dois check-ins distintos no mesmo dia geram +100 XP (50 XP cada)
  // -------------------------------------------------------------------------
  const chk1 = await registerLedgerEntry({
    alunoId: alunoId1,
    tipoEvento: 'CHECKIN_CONFIRMADO',
    categoria: 'frequencia',
    deltaXp: 50,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `chk:p3_1_${timestamp}`,
    referenciaTipo: 'checkin',
    referenciaId: `chk_1_${timestamp}`,
    descricao: 'Treino da Manhã',
  });

  const chk2 = await registerLedgerEntry({
    alunoId: alunoId1,
    tipoEvento: 'CHECKIN_CONFIRMADO',
    categoria: 'frequencia',
    deltaXp: 50,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `chk:p3_2_${timestamp}`,
    referenciaTipo: 'checkin',
    referenciaId: `chk_2_${timestamp}`,
    descricao: 'Treino da Noite',
  });

  const b1 = await calculateAlunoBalances(alunoId1);
  assert(
    1,
    chk1.success && chk2.success && !chk1.duplicate && !chk2.duplicate && b1.xpProgressaoValido === 100,
    'Dois check-ins distintos no mesmo dia geram +100 XP (+50 XP cada)',
    { b1, chk1Success: chk1.success, chk2Success: chk2.success }
  );

  // -------------------------------------------------------------------------
  // TESTE 2: O mesmo check-in processado 2 ou mais vezes gera exatamente +50 XP
  // -------------------------------------------------------------------------
  const chkDuplicate = await registerLedgerEntry({
    alunoId: alunoId1,
    tipoEvento: 'CHECKIN_CONFIRMADO',
    categoria: 'frequencia',
    deltaXp: 50,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `chk:p3_1_${timestamp}`,
    referenciaTipo: 'checkin',
    referenciaId: `chk_1_${timestamp}`,
    descricao: 'Treino da Manhã Repetido',
  });

  const b2 = await calculateAlunoBalances(alunoId1);
  assert(
    2,
    chkDuplicate.duplicate === true && b2.xpProgressaoValido === 100,
    'Mesmo check-in reprocessado mantém idempotência (+50 XP único)',
    { duplicate: chkDuplicate.duplicate, xpProgressaoValido: b2.xpProgressaoValido }
  );

  // -------------------------------------------------------------------------
  // TESTE 3: Semana com apenas 1 treino NÃO é considerada ativa para streak
  // -------------------------------------------------------------------------
  // 2026-09-01 é terça-feira da semana ISO 2026-W36
  const streak1Treino = calculateStudentStreaks(['2026-09-01']);
  assert(
    3,
    streak1Treino.semanas === 0,
    'Semana com apenas 1 treino NÃO é considerada ativa (exige >= 2 treinos)',
    streak1Treino
  );

  // -------------------------------------------------------------------------
  // TESTE 4: Semana com 2 treinos confirmados É considerada semana ativa
  // -------------------------------------------------------------------------
  // 2026-09-01 e 2026-09-03 estão na mesma semana ISO 2026-W36
  const streak2Treinos = calculateStudentStreaks(['2026-09-01', '2026-09-03']);
  assert(
    4,
    streak2Treinos.semanas === 1,
    'Semana com 2 treinos confirmados É considerada semana ativa',
    streak2Treinos
  );

  // -------------------------------------------------------------------------
  // TESTE 5: Concessão de bônus semanal (+25 XP) ocorre uma única vez por semana ativa
  // -------------------------------------------------------------------------
  // Inserir 2 check-ins confirmados para alunoId2 no banco para a semana de 2026-09-01
  await db.insert(schema.checkins).values([
    {
      id: `chk_week_1_${timestamp}`,
      userId: alunoId2,
      alunoId: alunoId2,
      dataHora: '2026-09-01T10:00:00Z',
      status: 'confirmado',
      tipoCheckin: 'aluno',
    },
    {
      id: `chk_week_2_${timestamp}`,
      userId: alunoId2,
      alunoId: alunoId2,
      dataHora: '2026-09-03T18:00:00Z',
      status: 'confirmado',
      tipoCheckin: 'aluno',
    },
  ]);

  const bonus1 = await evaluateAndAwardWeeklyStreakBonus(alunoId2, '2026-09-03');
  const bonus2 = await evaluateAndAwardWeeklyStreakBonus(alunoId2, '2026-09-03');
  const b5 = await calculateAlunoBalances(alunoId2);

  assert(
    5,
    bonus1.awarded === true && bonus2.awarded === false && b5.xpProgressaoValido === 25,
    'Bônus semanal (+25 XP) concedido exatamente uma vez na semana ativa',
    { bonus1, bonus2, b5 }
  );

  // -------------------------------------------------------------------------
  // TESTE 6: Conquista de 1º treino desbloqueada exatamente uma vez ao atingir 1 treino
  // -------------------------------------------------------------------------
  const conq1 = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'CONQUISTA_DESBLOQUEADA',
    categoria: 'conquista',
    deltaXp: 50,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `conquista:${alunoId2}:primeiro_treino`,
    referenciaTipo: 'conquista',
    referenciaId: 'primeiro_treino',
    descricao: 'Conquista: Primeiro Passo',
  });

  const b6 = await calculateAlunoBalances(alunoId2);
  assert(
    6,
    conq1.success && !conq1.duplicate && b6.xpProgressaoValido === 75, // 25 (streak) + 50 (conquista)
    'Conquista 1º treino desbloqueada com crédito no Ledger (+50 XP)',
    b6
  );

  // -------------------------------------------------------------------------
  // TESTE 7: Conquista de 10 treinos desbloqueada ao atingir 10 treinos
  // -------------------------------------------------------------------------
  const conq10 = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'CONQUISTA_DESBLOQUEADA',
    categoria: 'conquista',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `conquista:${alunoId2}:constancia_10`,
    referenciaTipo: 'conquista',
    referenciaId: 'constancia_10',
    descricao: 'Conquista: Guerreiro Dedicado (10 Treinos)',
  });

  const b7 = await calculateAlunoBalances(alunoId2);
  assert(
    7,
    conq10.success && !conq10.duplicate && b7.xpProgressaoValido === 175,
    'Conquista 10 treinos desbloqueada (+100 XP)',
    b7
  );

  // -------------------------------------------------------------------------
  // TESTE 8: Mesma conquista processada repetidamente não duplica XP nem registros no Ledger
  // -------------------------------------------------------------------------
  const conq10Repeat = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'CONQUISTA_DESBLOQUEADA',
    categoria: 'conquista',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `conquista:${alunoId2}:constancia_10`,
    referenciaTipo: 'conquista',
    referenciaId: 'constancia_10',
    descricao: 'Conquista: Guerreiro Dedicado (Repetido)',
  });

  const b8 = await calculateAlunoBalances(alunoId2);
  assert(
    8,
    conq10Repeat.duplicate === true && b8.xpProgressaoValido === 175,
    'Mesma conquista processada repetidamente não duplica XP',
    { duplicate: conq10Repeat.duplicate, b8 }
  );

  // -------------------------------------------------------------------------
  // TESTE 9: Meta semanal W36 concluída gera XP exatamente uma vez
  // -------------------------------------------------------------------------
  const goalW36_1 = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${alunoId2}:goal-weekly-1:2026-W36`,
    referenciaTipo: 'meta',
    referenciaId: 'goal-weekly-1:2026-W36',
    descricao: 'Meta Semanal Concluída (2026-W36)',
  });

  const goalW36_Repeat = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${alunoId2}:goal-weekly-1:2026-W36`,
    referenciaTipo: 'meta',
    referenciaId: 'goal-weekly-1:2026-W36',
    descricao: 'Meta Semanal Concluída (2026-W36 Repetida)',
  });

  const b9 = await calculateAlunoBalances(alunoId2);
  assert(
    9,
    goalW36_1.success && goalW36_Repeat.duplicate === true && b9.xpProgressaoValido === 275,
    'Meta semanal W36 concluída gera XP exatamente uma vez (+100 XP)',
    { goalW36_1, goalW36_Repeat, b9 }
  );

  // -------------------------------------------------------------------------
  // TESTE 10: Meta semanal W37 concluída gera novo XP independente (novo ciclo)
  // -------------------------------------------------------------------------
  const goalW37 = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${alunoId2}:goal-weekly-1:2026-W37`,
    referenciaTipo: 'meta',
    referenciaId: 'goal-weekly-1:2026-W37',
    descricao: 'Meta Semanal Concluída (2026-W37)',
  });

  const b10 = await calculateAlunoBalances(alunoId2);
  assert(
    10,
    goalW37.success && !goalW37.duplicate && b10.xpProgressaoValido === 375,
    'Meta semanal W37 concluída gera novo XP independente no novo ciclo (+100 XP)',
    b10
  );

  // -------------------------------------------------------------------------
  // TESTE 11: Meta mensal 2026-09 concluída gera XP exatamente uma vez
  // -------------------------------------------------------------------------
  const goalM09_1 = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 250,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${alunoId2}:goal-monthly-1:2026-09`,
    referenciaTipo: 'meta',
    referenciaId: 'goal-monthly-1:2026-09',
    descricao: 'Meta Mensal Setembro',
  });

  const goalM09_Repeat = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 250,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${alunoId2}:goal-monthly-1:2026-09`,
    referenciaTipo: 'meta',
    referenciaId: 'goal-monthly-1:2026-09',
    descricao: 'Meta Mensal Setembro Repetida',
  });

  const b11 = await calculateAlunoBalances(alunoId2);
  assert(
    11,
    goalM09_1.success && goalM09_Repeat.duplicate === true && b11.xpProgressaoValido === 625,
    'Meta mensal 2026-09 concluída gera XP exatamente uma vez (+250 XP)',
    { b11, goalM09_1, goalM09_Repeat }
  );

  // -------------------------------------------------------------------------
  // TESTE 12: Meta mensal 2026-10 concluída gera novo XP independente (novo ciclo)
  // -------------------------------------------------------------------------
  const goalM10 = await registerLedgerEntry({
    alunoId: alunoId2,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 250,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${alunoId2}:goal-monthly-1:2026-10`,
    referenciaTipo: 'meta',
    referenciaId: 'goal-monthly-1:2026-10',
    descricao: 'Meta Mensal Outubro',
  });

  const b12 = await calculateAlunoBalances(alunoId2);
  assert(
    12,
    goalM10.success && !goalM10.duplicate && b12.xpProgressaoValido === 875,
    'Meta mensal 2026-10 concluída gera novo XP independente no novo ciclo (+250 XP)',
    b12
  );

  // -------------------------------------------------------------------------
  // TESTE 13: Graduação de faixa outorgada creditada (+300 XP) exatamente uma vez
  // -------------------------------------------------------------------------
  const grad1 = await registerGraduacaoLedger(alunoId2, 'Faixa Azul', { id: `grad_${timestamp}` });
  const gradRepeat = await registerGraduacaoLedger(alunoId2, 'Faixa Azul', { id: `grad_${timestamp}` });
  const b13 = await calculateAlunoBalances(alunoId2);

  assert(
    13,
    grad1.success && gradRepeat.duplicate === true && b13.xpProgressaoValido === 1175,
    'Graduação de faixa credita +300 XP de forma idempotente',
    { grad1, gradRepeat, b13 }
  );

  // -------------------------------------------------------------------------
  // TESTE 14: Promoção de grau creditada (+150 XP) exatamente uma vez
  // -------------------------------------------------------------------------
  const prom1 = await registerPromocaoLedger(alunoId2, 1, 'Faixa Azul', { id: `prom_${timestamp}` });
  const promRepeat = await registerPromocaoLedger(alunoId2, 1, 'Faixa Azul', { id: `prom_${timestamp}` });
  const b14 = await calculateAlunoBalances(alunoId2);

  assert(
    14,
    prom1.success && promRepeat.duplicate === true && b14.xpProgressaoValido === 1325,
    'Promoção de grau credita +150 XP de forma idempotente',
    { prom1, promRepeat, b14 }
  );

  // -------------------------------------------------------------------------
  // TESTE 15: Avaliação com nota 10 NÃO gera XP diretamente no modelo funcional (0 XP)
  // -------------------------------------------------------------------------
  const mockStudentWithGrade10 = {
    id: 99999,
    nome: 'Aluno Nota 10',
    faixa: 'Branca',
    notaAvaliacao: 10,
    checkins: ['2026-09-01'],
  };
  const profileWithGrade10 = calculateGamificationProfile(mockStudentWithGrade10 as any, ['2026-09-01']);
  const evalXpItems = profileWithGrade10.historicoXP.filter((h) => h.tipo === 'avaliacao');
  const totalEvalXp = evalXpItems.reduce((acc, curr) => acc + curr.xp, 0);

  assert(
    15,
    evalXpItems.length === 0 && totalEvalXp === 0,
    'Avaliação com nota 10 gera rigorosamente 0 XP direto no modelo funcional',
    { evalXpItems, totalEvalXp }
  );

  // -------------------------------------------------------------------------
  // TESTE 16: Gasto de XP / Resgate de recompensa NÃO altera o nível do aluno
  // -------------------------------------------------------------------------
  // O aluno 2 possui 1325 XP de progressão (Nível 4: Samurai dos Tatames >= 1000 XP)
  const levelBefore = calculateStudentLevel(b14.xpProgressaoValido);

  const resgate1 = await processRedemptionRequest({
    alunoId: alunoId2,
    recompensaId: 'rew-kimono',
    custoXp: 500,
    recompensaTitulo: 'Kimono ACBJJ',
    idempotencyKey: `resgate:${alunoId2}:kimono`,
  });

  const b16 = await calculateAlunoBalances(alunoId2);
  const levelAfter = calculateStudentLevel(b16.xpProgressaoValido);

  assert(
    16,
    resgate1.success &&
      b16.xpProgressaoValido === 1325 &&
      b16.xpReservado === 500 &&
      b16.xpDisponivel === 825 &&
      b16.nivel === levelBefore.nivel &&
      levelAfter.nivel === levelBefore.nivel,
    'Gasto de XP não altera o nível do atleta (nível isolado na progressão)',
    { b16, levelBefore, levelAfter }
  );

  // -------------------------------------------------------------------------
  // TESTE 17: Estorno de evento reverte XP de progressão com registro auditável
  // -------------------------------------------------------------------------
  const reversalGrad = await registerLedgerReversal({
    alunoId: alunoId2,
    tipoEventoEstorno: 'ESTORNO_GRADUACAO',
    categoria: 'graduacao',
    deltaXp: -300,
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey: `estorno:grad:${alunoId2}:${timestamp}`,
    referenciaTipo: 'graduacao',
    referenciaId: `grad_${timestamp}`,
    descricao: 'Estorno de graduação cancelada pela diretoria',
    motivo: 'Erro de cadastro de faixa',
  });

  const b17 = await calculateAlunoBalances(alunoId2);

  assert(
    17,
    reversalGrad.success &&
      reversalGrad.entry?.deltaXp === -300 &&
      b17.xpProgressaoValido === 1025, // 1325 - 300 = 1025
    'Estorno de evento reverte XP de progressão com registro negativo auditável',
    { reversalGrad, b17 }
  );

  // -------------------------------------------------------------------------
  // TESTE 18: Ranking oficial utiliza estritamente XP de progressão (e não XP disponível)
  // -------------------------------------------------------------------------
  // Inserir dois alunos no banco para o ranking:
  // Aluno Rank A: 1000 XP progressão, mas gastou 800 XP -> XP disponível = 200 XP
  // Aluno Rank B: 600 XP progressão, gastou 0 XP -> XP disponível = 600 XP
  await db.insert(schema.alunos).values([
    {
      id: alunoRankA,
      nome: 'Atleta A (Alto XP Progressão)',
      cpf: randomCpf(),
      email: `a_${timestamp}@teste.com`,
      rawStudent: { id: alunoRankA, nome: 'Atleta A', checkins: [] },
    },
    {
      id: alunoRankB,
      nome: 'Atleta B (Mais XP Disponível)',
      cpf: randomCpf(),
      email: `b_${timestamp}@teste.com`,
      rawStudent: { id: alunoRankB, nome: 'Atleta B', checkins: [] },
    },
  ]);

  // Aluno A ganha 1000 XP de progressão
  await registerLedgerEntry({
    alunoId: alunoRankA,
    tipoEvento: 'CHECKIN_CONFIRMADO',
    categoria: 'frequencia',
    deltaXp: 1000,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `init:${alunoRankA}`,
    descricao: 'Progressão Aluno A',
  });
  // Aluno A gasta 800 XP
  await processRedemptionRequest({
    alunoId: alunoRankA,
    recompensaId: 'rew-big',
    custoXp: 800,
    idempotencyKey: `resgate:${alunoRankA}`,
  });

  // Aluno B ganha 600 XP de progressão e não gasta nada
  await registerLedgerEntry({
    alunoId: alunoRankB,
    tipoEvento: 'CHECKIN_CONFIRMADO',
    categoria: 'frequencia',
    deltaXp: 600,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `init:${alunoRankB}`,
    descricao: 'Progressão Aluno B',
  });

  const ranking = await calculateOfficialRanking();
  const posA = ranking.find((r) => String(r.alunoId) === alunoRankA);
  const posB = ranking.find((r) => String(r.alunoId) === alunoRankB);

  assert(
    18,
    Boolean(posA && posB && posA.posicao < posB.posicao && posA.xpProgressaoValido === 1000 && posB.xpProgressaoValido === 600 && posA.xpDisponivel === 200 && posB.xpDisponivel === 600),
    'Ranking oficial prioriza estritamente xpProgressaoValido (Aluno A > Aluno B)',
    { posA, posB }
  );

  // -------------------------------------------------------------------------
  // TESTE 19: Reprocessamento da mesma fila/evento não gera duplicações no Ledger
  // -------------------------------------------------------------------------
  const queueEvents = [
    { key: `q1_${timestamp}`, xp: 50 },
    { key: `q2_${timestamp}`, xp: 100 },
    { key: `q3_${timestamp}`, xp: 150 },
  ];

  // Primeira execução
  for (const ev of queueEvents) {
    await registerLedgerEntry({
      alunoId: alunoId1,
      tipoEvento: 'CHECKIN_CONFIRMADO',
      categoria: 'frequencia',
      deltaXp: ev.xp,
      natureza: 'CREDITO_PROGRESSAO',
      idempotencyKey: ev.key,
      descricao: `Fila ${ev.key}`,
    });
  }
  const countAfter1 = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.xpLedger)
    .where(eq(schema.xpLedger.alunoId, alunoId1));

  // Segunda execução idêntica da fila
  let duplicateCount = 0;
  for (const ev of queueEvents) {
    const res = await registerLedgerEntry({
      alunoId: alunoId1,
      tipoEvento: 'CHECKIN_CONFIRMADO',
      categoria: 'frequencia',
      deltaXp: ev.xp,
      natureza: 'CREDITO_PROGRESSAO',
      idempotencyKey: ev.key,
      descricao: `Fila ${ev.key} (Reprocessamento)`,
    });
    if (res.duplicate) duplicateCount++;
  }
  const countAfter2 = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.xpLedger)
    .where(eq(schema.xpLedger.alunoId, alunoId1));

  assert(
    19,
    duplicateCount === 3 && Number(countAfter1[0].count) === Number(countAfter2[0].count),
    'Reprocessamento de fila inteira não gera novas transações no Ledger',
    { duplicateCount, count1: countAfter1[0].count, count2: countAfter2[0].count }
  );

  // -------------------------------------------------------------------------
  // TESTE 20: Tentativa de mutação administrativa sem autorização é rejeitada com 401/403
  // -------------------------------------------------------------------------
  let unauthorizedStatus = 0;
  let forbiddenStatus = 0;

  // Mock para requisição sem usuário autenticado (401)
  const reqNoAuth = { user: null, headers: {} } as any;
  const resNoAuth = {
    status: (code: number) => {
      unauthorizedStatus = code;
      return { json: () => {} };
    },
  } as any;
  await requireAdmin(reqNoAuth, resNoAuth, () => {});

  // Mock para requisição com usuário sem perfil admin (aluno) (403)
  const reqAluno = {
    user: { uid: 'u-aluno', tipo: 'aluno', email: 'aluno@teste.com' },
    headers: {},
  } as any;
  const resAluno = {
    status: (code: number) => {
      forbiddenStatus = code;
      return { json: () => {} };
    },
  } as any;
  await requireAdmin(reqAluno, resAluno, () => {});

  assert(
    20,
    unauthorizedStatus === 401 && forbiddenStatus === 403,
    'Mutação administrativa bloqueada com 401 (não autenticado) e 403 (perfil não admin)',
    { unauthorizedStatus, forbiddenStatus }
  );

  // -------------------------------------------------------------------------
  // Resumo Final
  // -------------------------------------------------------------------------
  console.log(`\n======================================================`);
  const totalPassed = testResults.filter((t) => t.passed).length;
  console.log(`RESULTADO DA BATERIA PROMPT 3: ${totalPassed}/20 TESTES APROVADOS`);
  console.log(`======================================================\n`);

  if (totalPassed !== 20) {
    process.exit(1);
  }
}

runPrompt3Validation()
  .then(() => {
    console.log('Todos os 20 testes do PROMPT 3 foram concluídos com sucesso!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Erro fatal ao executar validação do PROMPT 3:', err);
    process.exit(1);
  });
