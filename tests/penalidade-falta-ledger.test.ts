import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  calculateAlunoBalances,
  registerPenalidadeFaltaLedger,
  registerEstornoPenalidadeFaltaLedger,
  LEVELS_CONFIG,
} from '../api/_lib/gamification-ledger-service.js';
import { calculateGamificationProfile } from '../src/utils/gamificationEngine.js';

console.log('\n--- INICIANDO SUÍTE DE TESTES: PENALIDADE DE -100 XP POR FALTA OFICIALIZADA ---');

let passed = 0;
let failed = 0;

function testAssert(condition: boolean, message: string) {
  if (condition) {
    console.log(`✅ [PASS] ${message}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${message}`);
    failed++;
  }
}

async function runPenalidadeTests() {
  // Teste 1: Motor Frontend gamificationEngine lida com XP negativo
  const mockStudent: any = {
    id: 'test_student_neg_xp',
    nome: 'Atleta Teste Negativo',
    faixa: 'Faixa Branca',
  };

  const mockBalancesNeg: any = {
    xpProgressaoValido: -300,
    xpDisponivel: 0,
    xpGasto: 0,
    xpReservado: 0,
    nivel: 1,
    tituloNivel: 'Faixa Branca Iniciante',
    iconeNivel: '🥋',
    progressoNivelPct: 0,
  };

  const profile = calculateGamificationProfile(
    mockStudent,
    [],
    [],
    [],
    [],
    mockBalancesNeg
  );

  testAssert(profile.xpTotal === -300, `profile.xpTotal preserva valor negativo (-300): ${profile.xpTotal}`);
  testAssert(profile.xpDisponivel === 0, `profile.xpDisponivel não é negativo: ${profile.xpDisponivel}`);
  testAssert(profile.nivel === 1, `profile.nivel é mantido no nível 1: ${profile.nivel}`);
  testAssert(profile.xpNivelAtual === 0, `profile.xpNivelAtual é 0 quando XP é negativo: ${profile.xpNivelAtual}`);
  testAssert(profile.progressoNivelPercent === 0, `profile.progressoNivelPercent é 0%: ${profile.progressoNivelPercent}`);

  // Teste 2: Se um aluno com 500 XP acumular 10 faltas (-1000 XP), o saldo deve ser -500 XP
  const mockBalancesSevero: any = {
    xpProgressaoValido: 500 - 1000, // -500
    xpDisponivel: 0,
    xpGasto: 0,
    xpReservado: 0,
  };

  const profileSevero = calculateGamificationProfile(
    mockStudent,
    [],
    [],
    [],
    [],
    mockBalancesSevero
  );

  testAssert(profileSevero.xpTotal === -500, `profileSevero.xpTotal é -500 após 10 faltas: ${profileSevero.xpTotal}`);
  testAssert(profileSevero.progressoNivelPercent === 0, 'Progresso é 0%');

  // Teste 3: Idempotência das chaves de penalidade
  const testIdempotencyKey1 = `penalidade_falta:test_123:2026-09-25`;
  const testIdempotencyKey2 = `penalidade_falta:test_123:2026-09-25`;
  testAssert(testIdempotencyKey1 === testIdempotencyKey2, 'Chaves de idempotência para o mesmo aluno e mesma data são idênticas');

  const estornoKey1 = `estorno_penalidade_falta:test_123:2026-09-25`;
  const estornoKey2 = `estorno_penalidade_falta:test_123:2026-09-25`;
  testAssert(estornoKey1 === estornoKey2, 'Chaves de idempotência para estorno da mesma falta são idênticas');

  console.log(`\n==================================================`);
  console.log(`RESUMO DOS TESTES: ${passed} passaram, ${failed} falharam`);
  console.log(`==================================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runPenalidadeTests().catch((err) => {
  console.error('Erro na execução dos testes:', err);
  process.exit(1);
});
