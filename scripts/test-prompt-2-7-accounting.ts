import { db, ensureSchema, isDatabaseUrlConfigured } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import {
  registerLedgerEntry,
  registerLedgerReversal,
  calculateAlunoBalances,
  processRedemptionRequest,
  transitionRedemptionStatus,
} from '../api/_lib/gamification-ledger-service.js';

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
    console.log(`  ✅ [TESTE ${num}/16 PASS] ${name}`);
  } else {
    testResults.push({ num, name, passed: false, error: 'Assertion failed', details });
    console.error(`  ❌ [TESTE ${num}/16 FAIL] ${name}`, details || '');
  }
}

async function runPrompt27Validation() {
  console.log(`\n======================================================`);
  console.log(`[PROMPT 2.7] VALIDAÇÃO COMPLETA: CONTABILIDADE & REVERSÕES DO LEDGER`);
  console.log(`======================================================\n`);

  await ensureSchema();

  const testAlunoId = `test-aluno-prompt-2-7-${Date.now()}`;
  console.log(`Aluno de Teste Isolado: ${testAlunoId}`);

  // Base inicial: concede 500 XP de progressão (simulando check-ins)
  await registerLedgerEntry({
    alunoId: testAlunoId,
    tipoEvento: 'CHECKIN_CONFIRMADO',
    categoria: 'frequencia',
    deltaXp: 500,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `base:checkin:${testAlunoId}`,
    descricao: 'Presença base para testes',
  });

  const baseBalances = await calculateAlunoBalances(testAlunoId);
  console.log('Saldo Base Inicial:', baseBalances);

  // -------------------------------------------------------------------------
  // TESTE 1: Resgate pendente reserva XP sem reduzir progressão
  // -------------------------------------------------------------------------
  const redemption1 = await processRedemptionRequest({
    alunoId: testAlunoId,
    recompensaId: 'rew-test-1',
    custoXp: 200,
    recompensaTitulo: 'Camiseta ACBJJ',
    idempotencyKey: `resgate:${testAlunoId}:1`,
  });

  const r1 = redemption1 as any;
  const b1 = await calculateAlunoBalances(testAlunoId);
  assert(
    1,
    b1.xpProgressaoValido === 500 &&
    b1.xpReservado === 200 &&
    b1.xpGasto === 0 &&
    b1.xpDisponivel === 300 &&
    b1.nivel === baseBalances.nivel,
    'Resgate pendente reserva XP sem reduzir progressão',
    { b1, baseNivel: baseBalances.nivel }
  );

  // -------------------------------------------------------------------------
  // TESTE 2: Resgate aprovado não subtrai XP em duplicidade
  // -------------------------------------------------------------------------
  await transitionRedemptionStatus(
    r1.resgate.id,
    'aprovado',
    'admin-1',
    'Admin Teste',
    'Aprovado para entrega'
  );

  const b2 = await calculateAlunoBalances(testAlunoId);
  assert(
    2,
    b2.xpProgressaoValido === 500 &&
    b2.xpReservado === 200 &&
    b2.xpGasto === 0 &&
    b2.xpDisponivel === 300,
    'Resgate aprovado não subtrai XP em duplicidade',
    b2
  );

  // -------------------------------------------------------------------------
  // TESTE 3: Resgate recusado devolve XP disponível
  // -------------------------------------------------------------------------
  await transitionRedemptionStatus(
    r1.resgate.id,
    'recusado',
    'admin-1',
    'Admin Teste',
    'Estoque indisponível'
  );

  const b3 = await calculateAlunoBalances(testAlunoId);
  assert(
    3,
    b3.xpProgressaoValido === 500 &&
    b3.xpReservado === 0 &&
    b3.xpGasto === 0 &&
    b3.xpDisponivel === 500,
    'Resgate recusado devolve XP disponível',
    b3
  );

  // -------------------------------------------------------------------------
  // TESTE 4: Resgate cancelado devolve XP disponível
  // -------------------------------------------------------------------------
  const redemption2 = await processRedemptionRequest({
    alunoId: testAlunoId,
    recompensaId: 'rew-test-2',
    custoXp: 150,
    recompensaTitulo: 'Faixa ACBJJ',
    idempotencyKey: `resgate:${testAlunoId}:2`,
  });

  const r2 = redemption2 as any;
  const b4Pre = await calculateAlunoBalances(testAlunoId);
  await transitionRedemptionStatus(
    r2.resgate.id,
    'cancelado',
    'admin-1',
    'Admin Teste',
    'Cancelamento a pedido do aluno'
  );

  const b4 = await calculateAlunoBalances(testAlunoId);
  assert(
    4,
    b4Pre.xpDisponivel === 350 &&
    b4.xpReservado === 0 &&
    b4.xpGasto === 0 &&
    b4.xpDisponivel === 500,
    'Resgate cancelado devolve XP disponível',
    { b4Pre, b4 }
  );

  // -------------------------------------------------------------------------
  // TESTE 5: Resgate entregue consome XP definitivamente sem afetar nível
  // -------------------------------------------------------------------------
  const redemption3 = await processRedemptionRequest({
    alunoId: testAlunoId,
    recompensaId: 'rew-test-3',
    custoXp: 100,
    recompensaTitulo: 'Chaveiro ACBJJ',
    idempotencyKey: `resgate:${testAlunoId}:3`,
  });

  const r3 = redemption3 as any;
  await transitionRedemptionStatus(r3.resgate.id, 'aprovado', 'admin-1', 'Admin');
  await transitionRedemptionStatus(r3.resgate.id, 'entregue', 'admin-1', 'Admin', 'Entregue em mãos');

  const b5 = await calculateAlunoBalances(testAlunoId);
  assert(
    5,
    b5.xpProgressaoValido === 500 &&
    b5.xpReservado === 0 &&
    b5.xpGasto === 100 &&
    b5.xpDisponivel === 400 &&
    b5.nivel === baseBalances.nivel,
    'Resgate entregue consome XP definitivamente sem afetar nível',
    b5
  );

  // -------------------------------------------------------------------------
  // TESTE 6: Concessão de medalha gera crédito no ledger
  // -------------------------------------------------------------------------
  const numericAlunoId = Math.floor(100000 + Math.random() * 800000);
  const [medalha] = await db.insert(schema.historicoMedalhas).values({
    alunoId: numericAlunoId,
    tipo: 'ouro',
    evento: 'Open Rio 2026',
    pontosXP: 300,
    concedidoPor: 'Professor Yuri Cruz',
    status: 'ativa',
  }).returning();

  const medalLedger: any = await registerLedgerEntry({
    alunoId: String(numericAlunoId),
    tipoEvento: 'MEDALHA_OURO',
    categoria: 'competicao',
    deltaXp: 300,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `medalha:${numericAlunoId}:${medalha.id}`,
    referenciaTipo: 'historico_medalha',
    referenciaId: String(medalha.id),
    descricao: 'Medalha de OURO no Open Rio 2026',
  });

  await db.update(schema.historicoMedalhas)
    .set({ transacaoLedgerId: medalLedger.entry?.id })
    .where(eq(schema.historicoMedalhas.id, medalha.id));

  const b6 = await calculateAlunoBalances(String(numericAlunoId));
  assert(
    6,
    b6.xpProgressaoValido === 300 &&
    b6.xpDisponivel === 300 &&
    medalLedger.isNew === true &&
    medalLedger.entry?.tipoEvento === 'MEDALHA_OURO',
    'Concessão de medalha gera crédito no ledger',
    b6
  );

  // -------------------------------------------------------------------------
  // TESTE 7: Revogação de medalha gera estorno no ledger
  // -------------------------------------------------------------------------
  const medalEstorno: any = await registerLedgerReversal({
    alunoId: String(numericAlunoId),
    tipoEventoEstorno: 'ESTORNO_MEDALHA',
    categoria: 'competicao',
    deltaXp: -300,
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey: `medalha:estorno:${numericAlunoId}:${medalha.id}`,
    referenciaTipo: 'historico_medalha',
    referenciaId: String(medalha.id),
    transacaoOrigemId: medalLedger.entry?.id,
    descricao: 'Estorno de medalha por correção de categoria',
    motivo: 'Inscrição cancelada na federação',
  });

  await db.update(schema.historicoMedalhas)
    .set({
      status: 'revogada',
      revogadoEm: new Date(),
      revogadoPor: 'Admin Yuri',
      motivoRevogacao: 'Inscrição cancelada na federação',
    })
    .where(eq(schema.historicoMedalhas.id, medalha.id));

  const b7 = await calculateAlunoBalances(String(numericAlunoId));
  assert(
    7,
    b7.xpProgressaoValido === 0 &&
    b7.xpDisponivel === 0 &&
    medalEstorno.isNew === true &&
    medalEstorno.entry?.natureza === 'ESTORNO_PROGRESSAO',
    'Revogação de medalha gera estorno no ledger',
    b7
  );

  // -------------------------------------------------------------------------
  // TESTE 8: Histórico de medalhas nunca é apagado fisicamente
  // -------------------------------------------------------------------------
  const medalRows = await db.select().from(schema.historicoMedalhas).where(eq(schema.historicoMedalhas.id, medalha.id));
  assert(
    8,
    medalRows.length === 1 &&
    medalRows[0].status === 'revogada' &&
    medalRows[0].revogadoEm !== null,
    'Histórico de medalhas nunca é apagado fisicamente',
    medalRows[0]
  );

  // -------------------------------------------------------------------------
  // TESTE 9: Desbloqueio de conquista gera crédito no ledger
  // -------------------------------------------------------------------------
  const achId = `ach_${Date.now()}`;
  const achRecId = `${testAlunoId}_${achId}`;
  await db.insert(schema.studentAchievements).values({
    id: achRecId,
    alunoId: testAlunoId,
    rawAchievement: { id: achId, titulo: 'Primeiro Raspagem', pontosXP: 100, status: 'desbloqueada' },
  });

  const achLedger: any = await registerLedgerEntry({
    alunoId: testAlunoId,
    tipoEvento: 'CONQUISTA_DESBLOQUEADA',
    categoria: 'conquista',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `conquista:${testAlunoId}:${achId}`,
    referenciaTipo: 'conquista',
    referenciaId: achId,
    descricao: 'Conquista: Primeira Raspagem',
  });

  const b9 = await calculateAlunoBalances(testAlunoId);
  // Antes b5 tinha 500 progressão e 400 disponível. Com +100 conquista: 600 e 500.
  assert(
    9,
    b9.xpProgressaoValido === 600 &&
    b9.xpDisponivel === 500 &&
    achLedger.isNew === true,
    'Desbloqueio de conquista gera crédito no ledger',
    b9
  );

  // -------------------------------------------------------------------------
  // TESTE 10: Revogação de conquista gera estorno no ledger
  // -------------------------------------------------------------------------
  const achEstorno: any = await registerLedgerReversal({
    alunoId: testAlunoId,
    tipoEventoEstorno: 'ESTORNO_CONQUISTA',
    categoria: 'conquista',
    deltaXp: -100,
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey: `conquista:estorno:${testAlunoId}:${achId}`,
    referenciaTipo: 'conquista',
    referenciaId: achId,
    transacaoOrigemId: achLedger.entry?.id,
    descricao: 'Estorno da conquista Primeira Raspagem',
  });

  await db.update(schema.studentAchievements)
    .set({
      rawAchievement: {
        id: achId,
        titulo: 'Primeiro Raspagem',
        status: 'revogada',
        desbloqueado: false,
        revogadoEm: new Date().toISOString(),
      },
    })
    .where(eq(schema.studentAchievements.id, achRecId));

  const b10 = await calculateAlunoBalances(testAlunoId);
  assert(
    10,
    b10.xpProgressaoValido === 500 &&
    b10.xpDisponivel === 400 &&
    achEstorno.isNew === true &&
    achEstorno.entry?.natureza === 'ESTORNO_PROGRESSAO',
    'Revogação de conquista gera estorno no ledger',
    b10
  );

  // -------------------------------------------------------------------------
  // TESTE 11: Histórico de conquista nunca é apagado fisicamente
  // -------------------------------------------------------------------------
  const achRows = await db.select().from(schema.studentAchievements).where(eq(schema.studentAchievements.id, achRecId));
  const rawAch = achRows[0]?.rawAchievement as any;
  assert(
    11,
    achRows.length === 1 &&
    rawAch?.status === 'revogada' &&
    rawAch?.desbloqueado === false,
    'Histórico de conquista nunca é apagado fisicamente',
    rawAch
  );

  // -------------------------------------------------------------------------
  // TESTE 12: Conclusão de meta gera crédito no ledger
  // -------------------------------------------------------------------------
  const goalId = `meta_treinos_semanal`;
  const ciclo1 = '2026-W36';
  const goalLedger1: any = await registerLedgerEntry({
    alunoId: testAlunoId,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${testAlunoId}:${goalId}:${ciclo1}`,
    referenciaTipo: 'meta',
    referenciaId: `${goalId}:${ciclo1}`,
    descricao: `Meta 3 treinos concluída (${ciclo1})`,
  });

  const b12 = await calculateAlunoBalances(testAlunoId);
  assert(
    12,
    b12.xpProgressaoValido === 600 &&
    b12.xpDisponivel === 500 &&
    goalLedger1.isNew === true,
    'Conclusão de meta gera crédito no ledger',
    b12
  );

  // -------------------------------------------------------------------------
  // TESTE 13: Revogação de conclusão de meta gera estorno no ledger
  // -------------------------------------------------------------------------
  const goalEstorno: any = await registerLedgerReversal({
    alunoId: testAlunoId,
    tipoEventoEstorno: 'ESTORNO_META',
    categoria: 'meta',
    deltaXp: -100,
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey: `goal:estorno:${testAlunoId}:${goalId}:${ciclo1}`,
    referenciaTipo: 'meta',
    referenciaId: `${goalId}:${ciclo1}`,
    transacaoOrigemId: goalLedger1.entry?.id,
    descricao: `Estorno de meta (${ciclo1})`,
  });

  const b13 = await calculateAlunoBalances(testAlunoId);
  assert(
    13,
    b13.xpProgressaoValido === 500 &&
    b13.xpDisponivel === 400 &&
    goalEstorno.isNew === true &&
    goalEstorno.entry?.natureza === 'ESTORNO_PROGRESSAO',
    'Revogação de conclusão de meta gera estorno no ledger',
    b13
  );

  // -------------------------------------------------------------------------
  // TESTE 14: Metas com mesmo ID em ciclos diferentes têm idempotência isolada
  // -------------------------------------------------------------------------
  const cicloA = '2026-W37';
  const cicloB = '2026-W38';

  const gA: any = await registerLedgerEntry({
    alunoId: testAlunoId,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${testAlunoId}:${goalId}:${cicloA}`,
    referenciaTipo: 'meta',
    referenciaId: `${goalId}:${cicloA}`,
    descricao: `Meta semanal (${cicloA})`,
  });

  const gB: any = await registerLedgerEntry({
    alunoId: testAlunoId,
    tipoEvento: 'META_CONCLUIDA',
    categoria: 'meta',
    deltaXp: 100,
    natureza: 'CREDITO_PROGRESSAO',
    idempotencyKey: `goal:${testAlunoId}:${goalId}:${cicloB}`,
    referenciaTipo: 'meta',
    referenciaId: `${goalId}:${cicloB}`,
    descricao: `Meta semanal (${cicloB})`,
  });

  const b14 = await calculateAlunoBalances(testAlunoId);
  assert(
    14,
    gA.isNew === true &&
    gB.isNew === true &&
    b14.xpProgressaoValido === 700 && // 500 + 100 + 100
    b14.xpDisponivel === 600, // 700 - 100 gasto
    'Metas com mesmo ID em ciclos diferentes têm idempotência isolada',
    { gA: gA.isNew, gB: gB.isNew, b14 }
  );

  // -------------------------------------------------------------------------
  // TESTE 15: Resgate com idempotencyKey repetida não duplica débito
  // -------------------------------------------------------------------------
  const repetidoKey = `resgate:${testAlunoId}:repetido-teste`;
  const resgateTentativa1: any = await processRedemptionRequest({
    alunoId: testAlunoId,
    recompensaId: 'rew-repeat',
    custoXp: 50,
    recompensaTitulo: 'Garrafa ACBJJ',
    idempotencyKey: repetidoKey,
  });

  const resgateTentativa2: any = await processRedemptionRequest({
    alunoId: testAlunoId,
    recompensaId: 'rew-repeat',
    custoXp: 50,
    recompensaTitulo: 'Garrafa ACBJJ',
    idempotencyKey: repetidoKey,
  });

  const b15 = await calculateAlunoBalances(testAlunoId);
  assert(
    15,
    resgateTentativa1.resgate.id === resgateTentativa2.resgate.id &&
    b15.xpReservado === 50, // Reservou apenas 50 uma única vez, NÃO 100!
    'Resgate com idempotencyKey repetida não duplica débito',
    { id1: resgateTentativa1.resgate.id, id2: resgateTentativa2.resgate.id, b15 }
  );

  // -------------------------------------------------------------------------
  // TESTE 16: Estorno com idempotencyKey repetida não duplica estorno
  // -------------------------------------------------------------------------
  const estornoKey = `estorno:repetido:${testAlunoId}`;
  const estorno1: any = await registerLedgerReversal({
    alunoId: testAlunoId,
    tipoEventoEstorno: 'AJUSTE_ADMINISTRATIVO',
    categoria: 'ajuste',
    deltaXp: -50,
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey: estornoKey,
    descricao: 'Ajuste manual com teste de idempotência',
  });

  const estorno2: any = await registerLedgerReversal({
    alunoId: testAlunoId,
    tipoEventoEstorno: 'AJUSTE_ADMINISTRATIVO',
    categoria: 'ajuste',
    deltaXp: -50,
    natureza: 'ESTORNO_PROGRESSAO',
    idempotencyKey: estornoKey,
    descricao: 'Ajuste manual com teste de idempotência repetido',
  });

  const b16 = await calculateAlunoBalances(testAlunoId);
  assert(
    16,
    estorno1.isNew === true &&
    estorno2.isNew === false &&
    estorno1.entry?.id === estorno2.entry?.id,
    'Estorno com idempotencyKey repetida não duplica estorno',
    { e1Id: estorno1.entry?.id, e2Id: estorno2.entry?.id, isNew2: estorno2.isNew }
  );

  console.log(`\n======================================================`);
  const totalPassed = testResults.filter((r) => r.passed).length;
  console.log(`RESULTADO FINAL: ${totalPassed}/16 TESTES PASSARAM COM SUCESSO`);
  console.log(`======================================================\n`);

  if (totalPassed === 16) {
    console.log(`🎉 Todos os 16 testes de contabilidade e reversão foram concluídos com 100% de sucesso!`);
    process.exit(0);
  } else {
    console.error(`❌ Alguns testes falharam.`);
    process.exit(1);
  }
}

runPrompt27Validation().catch((err) => {
  console.error('Fatal error in Prompt 2.7 suite:', err);
  process.exit(1);
});
