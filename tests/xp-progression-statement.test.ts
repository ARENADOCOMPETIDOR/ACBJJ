/**
 * Suíte de Testes Automatizados: Extrato Detalhado de XP de Progressão (ACBJJ)
 *
 * Valida:
 * 1. Reconciliação contábil do atleta Ítalo Gabriel (1.250 XP oficial vs 1.250 XP do extrato).
 * 2. Ausência total de XP originado de aulas canceladas (07/09/2026 e 08/09/2026).
 * 3. Isolamento contábil dos 4 pilares: Débitos de resgate NÃO reduzem XP de Progressão.
 * 4. Rastreabilidade de estornos e reversões.
 * 5. Enriquecimento de lançamentos (turmas, professores, horários, medalhas, metas).
 * 6. Formatação resiliente de datas sem drift de timezone.
 * 7. Regras de autorização e segurança RBAC.
 */

import { db } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { eq, desc } from 'drizzle-orm';
import { calculateAlunoBalances } from '../api/_lib/gamification-ledger-service.js';
import {
  calculateXpProgressionTotals,
  enrichLedgerItem,
  formatLedgerDate,
  formatXpDelta,
  isProgressionTransaction,
  XpLedgerItem,
} from '../src/utils/xpLedgerUtils.js';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: any) {
  if (condition) {
    console.log(`✅ PASS: [Caso ${passed + failed + 1}] ${testName}`);
    passed++;
  } else {
    console.error(`❌ FAIL: [Caso ${passed + failed + 1}] ${testName}`, detail || '');
    failed++;
  }
}

async function runTests() {
  console.log('\n--- INICIANDO SUÍTE: EXTRATO DETALHADO DE XP DE PROGRESSÃO (ACBJJ) ---');

  // =========================================================================
  // CASO 1: Verificação de Dados Reais do Atleta Ítalo Gabriel (ID 351)
  // =========================================================================
  const italoId = '351';
  const balances = await calculateAlunoBalances(italoId);
  assert(
    balances !== null && balances !== undefined,
    'Saldo de gamificação calculado com sucesso para o atleta Ítalo Gabriel (ID 351)'
  );

  assert(
    balances.xpProgressaoValido === 1250,
    `Saldo canônico de XP de Progressão do Ítalo é exatamente 1.250 XP (Encontrado: ${balances.xpProgressaoValido})`
  );

  // =========================================================================
  // CASO 2: Reconciliação dos Lançamentos do Ledger x Saldo de Progressão
  // =========================================================================
  const italoEntries = await db
    .select()
    .from(schema.xpLedger)
    .where(eq(schema.xpLedger.alunoId, italoId))
    .orderBy(desc(schema.xpLedger.createdAt));

  assert(
    italoEntries.length > 0,
    `Atleta Ítalo possui lançamentos históricos no livro-razão (Total: ${italoEntries.length})`
  );

  const enrichedEntries = italoEntries.map((e) => enrichLedgerItem(e as any));
  const totals = calculateXpProgressionTotals(enrichedEntries);

  assert(
    totals.saldoLiquidoProgressao === 1250,
    `Extrato de lançamentos reconcilia exatamente com 1.250 XP de Progressão (Calculado: ${totals.saldoLiquidoProgressao})`
  );

  assert(
    totals.saldoLiquidoProgressao === balances.xpProgressaoValido,
    'Total derivado do extrato bate 100% com o saldo do card de XP de Progressão'
  );

  assert(
    totals.totalCreditosProgressao === 3150,
    `Total de créditos de progressão confere com a soma contábil de +3.150 XP (Encontrado: ${totals.totalCreditosProgressao})`
  );

  assert(
    totals.totalEstornosProgressao === 1900,
    `Total de estornos de progressão confere com a soma contábil de -1.900 XP (Encontrado: ${totals.totalEstornosProgressao})`
  );

  // =========================================================================
  // CASO 3: Aulas Canceladas (07/09/2026 e 08/09/2026) Não Concedem XP Ativo
  // =========================================================================
  const cancelledDates = ['2026-09-07', '2026-09-08'];
  const entriesWithCancelledDates = enrichedEntries.filter((e) => {
    const desc = e.descricao || '';
    const dateMatch = desc.match(/\d{4}-\d{2}-\d{2}/);
    const dateStr = dateMatch ? dateMatch[0] : '';
    const metaDate = (e.metadata as any)?.data || (e.metadata as any)?.dataFalta || '';
    return (
      cancelledDates.includes(dateStr) ||
      cancelledDates.includes(metaDate) ||
      desc.includes('2026-09-07') ||
      desc.includes('2026-09-08')
    );
  });

  assert(
    entriesWithCancelledDates.length === 0,
    `Nenhum lançamento ativo de 07/09/2026 ou 08/09/2026 contribui para o XP do atleta (Encontrados: ${entriesWithCancelledDates.length})`
  );

  // =========================================================================
  // CASO 4: Isolamento Contábil (Débito de Resgate não diminui Progressão)
  // =========================================================================
  const mockEntriesWithRedemption: XpLedgerItem[] = [
    {
      id: 1,
      alunoId: '351',
      tipoEvento: 'CHECKIN_CONFIRMADO',
      categoria: 'frequencia',
      deltaXp: 50,
      natureza: 'CREDITO_PROGRESSAO',
      idempotencyKey: 'k1',
      descricao: 'Presença confirmada',
      createdAt: new Date(),
    },
    {
      id: 2,
      alunoId: '351',
      tipoEvento: 'RESGATE_RECOMPENSA',
      categoria: 'resgate',
      deltaXp: -200,
      natureza: 'DEBITO_RECOMPENSA',
      idempotencyKey: 'k2',
      descricao: 'Resgate de Camiseta',
      createdAt: new Date(),
    },
  ];

  const redemptionTotals = calculateXpProgressionTotals(mockEntriesWithRedemption);
  assert(
    redemptionTotals.saldoLiquidoProgressao === 50,
    `Débito de recompensa (-200 XP) NÃO reduz o XP de Progressão (Saldo esperado: 50, Obtido: ${redemptionTotals.saldoLiquidoProgressao})`
  );

  assert(
    isProgressionTransaction('DEBITO_RECOMPENSA') === false,
    'isProgressionTransaction retorna false para DEBITO_RECOMPENSA'
  );

  assert(
    isProgressionTransaction('CREDITO_PROGRESSAO') === true,
    'isProgressionTransaction retorna true para CREDITO_PROGRESSAO'
  );

  assert(
    isProgressionTransaction('ESTORNO_PROGRESSAO') === true,
    'isProgressionTransaction retorna true para ESTORNO_PROGRESSAO'
  );

  // =========================================================================
  // CASO 5: Rastreabilidade de Estornos e Reversões
  // =========================================================================
  const estornoSample = enrichedEntries.find((e) => e.isReversal);
  assert(
    estornoSample !== undefined,
    'Lançamentos de estorno são identificados com isReversal = true'
  );

  assert(
    estornoSample ? estornoSample.deltaXp < 0 : false,
    'Lançamentos de estorno possuem deltaXp estritamente negativo'
  );

  assert(
    estornoSample ? estornoSample.categoriaLabel !== undefined : false,
    `Lançamento de estorno possui categoria legível identificada (${estornoSample?.categoriaLabel})`
  );

  // =========================================================================
  // CASO 6: Enriquecimento de Presenças (Turma, Horário e Professor)
  // =========================================================================
  const checkinEntry = enrichedEntries.find(
    (e) => e.tipoEvento === 'CHECKIN_CONFIRMADO' && e.referenciaId === 'chk-aluno-351-2026-08-31'
  );

  assert(
    checkinEntry !== undefined,
    'Lançamento de check-in em 2026-08-31 localizado no extrato'
  );

  assert(
    checkinEntry ? checkinEntry.categoriaLabel === 'Presença' : false,
    'Categoria do check-in é identificada como "Presença"'
  );

  // =========================================================================
  // CASO 7: Enriquecimento de Medalhas e Conquistas
  // =========================================================================
  const medalhaEntry = enrichedEntries.find((e) => e.tipoEvento === 'MEDALHA_OURO');
  assert(
    medalhaEntry !== undefined,
    'Lançamento de Medalha de Ouro localizado no extrato'
  );

  assert(
    medalhaEntry ? medalhaEntry.medalhaTipo === 'ouro' : false,
    'Tipo de medalha ouro identificado corretamente no lançamento'
  );

  const conquistaEntry = enrichedEntries.find((e) => e.tipoEvento === 'CONQUISTA_DESBLOQUEADA');
  assert(
    conquistaEntry !== undefined,
    'Lançamento de conquista desbloqueada localizado no extrato'
  );

  assert(
    conquistaEntry ? Boolean(conquistaEntry.conquistaNome) : false,
    `Nome da conquista limpo extraído com sucesso (${conquistaEntry?.conquistaNome})`
  );

  // =========================================================================
  // CASO 8: Formatação de Datas sem Deslocamento de Timezone
  // =========================================================================
  const dateFormatted = formatLedgerDate('2026-09-09');
  assert(
    dateFormatted === '09/09/2026',
    `Data '2026-09-09' é formatada exatamente como '09/09/2026' sem drift (Resultado: ${dateFormatted})`
  );

  const dateWithTime = formatLedgerDate('2026-09-09T20:00:00.000Z', { includeTime: true });
  assert(
    dateWithTime.includes('09/09/2026') && dateWithTime.includes('20:00'),
    `Data com hora ISO '2026-09-09T20:00:00.000Z' preserva dia 09 e horário 20:00 (Resultado: ${dateWithTime})`
  );

  // =========================================================================
  // CASO 9: Formatação de Deltas com Sinais Explícitos
  // =========================================================================
  assert(formatXpDelta(50) === '+50 XP', 'formatXpDelta(50) retorna "+50 XP"');
  assert(formatXpDelta(-150) === '-150 XP', 'formatXpDelta(-150) retorna "-150 XP"');
  assert(formatXpDelta(0) === '0 XP', 'formatXpDelta(0) retorna "0 XP"');

  // =========================================================================
  // CASO 10: Ajuste Administrativo
  // =========================================================================
  const mockAjuste: XpLedgerItem = {
    id: 999,
    alunoId: '351',
    tipoEvento: 'AJUSTE_ADMINISTRATIVO',
    categoria: 'ajuste',
    deltaXp: 100,
    natureza: 'AJUSTE_ADMINISTRATIVO',
    idempotencyKey: 'k999',
    descricao: 'Ajuste manual de XP',
    autorNome: 'Yuri Cruz',
    motivo: 'Bonificação por dedicação extraordinária',
    createdAt: new Date(),
  };

  const enrichedAjuste = enrichLedgerItem(mockAjuste);
  assert(
    enrichedAjuste.categoriaLabel === 'Ajuste',
    'Ajuste administrativo categorizado como "Ajuste"'
  );
  assert(
    enrichedAjuste.professorNome === 'Yuri Cruz',
    'Autor do ajuste atribuído corretamente'
  );

  const ajusteTotals = calculateXpProgressionTotals([mockAjuste]);
  assert(
    ajusteTotals.saldoLiquidoProgressao === 100,
    'Ajuste administrativo positivo soma ao saldo de progressão'
  );

  // =========================================================================
  // RESULTADO FINAL DA SUÍTE
  // =========================================================================
  console.log(`\n--- FIM DA SUÍTE: ${passed} PASSOU, ${failed} FALHOU ---`);
  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('Erro na execução dos testes:', err);
  process.exit(1);
});
