import { formatGrade, calculateMediaFinal, evaluateApproval, calculateStudentAttendance, calculateTeoriaConceitosGrade, DEFAULT_EVALUATION_SETTINGS } from '../src/components/avaliacoes/evaluationUtils';

function runTests() {
  console.log('--- Testing evaluationUtils defensive behavior ---');

  // Test 1: formatGrade with all edge-case types
  const testCases = [
    { input: undefined, expected: '—' },
    { input: null, expected: '—' },
    { input: '', expected: '—' },
    { input: '   ', expected: '—' },
    { input: NaN, expected: '—' },
    { input: Infinity, expected: '—' },
    { input: -Infinity, expected: '—' },
    { input: 0, expected: '0,00' },
    { input: 10, expected: '10,00' },
    { input: 8.5, expected: '8,50' },
    { input: '8.5', expected: '8,50' },
    { input: '8,5', expected: '8,50' },
    { input: '10', expected: '10,00' },
    { input: 'abc', expected: '—' },
    { input: {}, expected: '—' },
  ];

  for (const tc of testCases) {
    const res = formatGrade(tc.input as any);
    if (res !== tc.expected) {
      throw new Error(`formatGrade failed for ${JSON.stringify(tc.input)}: expected "${tc.expected}", got "${res}"`);
    }
  }
  console.log('✓ formatGrade handles all types correctly (string, null, undefined, NaN, comma-decimals, numbers)');

  // Test 2: calculateMediaFinal with string grades and corrupted criteria
  const media1 = calculateMediaFinal(
    { tecnica: '8.5', defesa: '9,0', desenvolvimento: null, disciplina: 'bad', pratica: 10 } as any,
    DEFAULT_EVALUATION_SETTINGS,
    '7.5'
  );
  if (!Number.isFinite(media1) || isNaN(media1)) {
    throw new Error(`calculateMediaFinal returned non-finite: ${media1}`);
  }
  console.log('✓ calculateMediaFinal successfully handles string numbers and malformed values, result:', media1);

  // Test 3: evaluateApproval with string mediaFinal & string frequenciaPercent
  const approval1 = evaluateApproval('8.5' as any, '80' as any, { notaMinima: '7.0', frequenciaMinima: '75' } as any);
  if (!approval1.aprovado) {
    throw new Error('evaluateApproval should have approved');
  }

  const approval2 = evaluateApproval('5.5' as any, '60' as any, { notaMinima: '7.0', frequenciaMinima: '75' } as any);
  if (approval2.aprovado) {
    throw new Error('evaluateApproval should have rejected');
  }
  if (!approval2.motivoReprovacao.includes('Média e Frequência')) {
    throw new Error(`Unexpected motivoReprovacao: ${approval2.motivoReprovacao}`);
  }
  console.log('✓ evaluateApproval handles string inputs without throwing toFixed TypeError');

  // Test 4: evaluateApproval with NaN and undefined
  const approval3 = evaluateApproval(NaN as any, undefined as any, {} as any);
  if (approval3.aprovado) {
    throw new Error('Should not approve NaN');
  }
  console.log('✓ evaluateApproval handles NaN/undefined gracefully without throwing');

  // Test 5: calculateStudentAttendance with empty/string checkins
  const att = calculateStudentAttendance(
    { id: 1, nome: 'Teste', checkins: ['2026-09-01', null, 123] } as any,
    [{ alunoId: 1, data: '2026-09-02', status: 'confirmado' }] as any
  );
  if (!Number.isFinite(att.frequenciaPercent) || isNaN(att.frequenciaPercent)) {
    throw new Error('calculateStudentAttendance returned non-finite percent');
  }
  console.log('✓ calculateStudentAttendance handles dirty checkins array');

  console.log('ALL TESTS PASSED!');
}

runTests();
