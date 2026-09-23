import { pool } from '../api/_lib/db.js';
import { runTurmasDedupScan } from '../api/_lib/turmas-dedup-service.js';

async function main() {
  console.log('======================================================');
  console.log('[TEST] TURMAS DEDUP SERVICE (DRY-RUN & EXECUTE)');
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

  const client = await pool.connect();
  try {
    // 1. Initial State: should have 0 duplicate groups
    const initialReport = await runTurmasDedupScan('DRY_RUN');
    assert(initialReport.mode === 'DRY_RUN', 'Initial mode is DRY_RUN');
    assert(initialReport.totalTurmasAnalisadas === 6, `Analyzed exactly 6 turmas (found: ${initialReport.totalTurmasAnalisadas})`);
    assert(initialReport.totalGruposDuplicados === 0, `Initial duplicate groups is 0 (found: ${initialReport.totalGruposDuplicados})`);

    // 2. Insert a temporary duplicate of 'TREINO DE COMPETIÇÃO' (1787925027577, Segunda a Sexta, 18:00)
    const testDupId = 'test-dup-competicao-' + Date.now();
    await client.query(`
      INSERT INTO turmas (id, nome, modulo, horario, dias, professor, professor_id, status, raw_turma, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
    `, [
      testDupId,
      'TREINO DE COMPETIÇÃO',
      null,
      '18:00',
      'Segunda a Sexta',
      null,
      null,
      'ativa',
      JSON.stringify({ id: testDupId, nome: 'TREINO DE COMPETIÇÃO', horario: '18:00', dias: 'Segunda a Sexta' })
    ]);

    // Add a test usuario_turmas link to the duplicate using an existing user uid
    const userRes = await client.query('SELECT uid FROM users LIMIT 1');
    const existingUid = userRes.rows[0]?.uid || '1';

    const testUtRes = await client.query(`
      INSERT INTO usuario_turmas (usuario_id, turma_id)
      VALUES ($1, $2)
      RETURNING id
    `, [existingUid, testDupId]);
    const testUtId = testUtRes.rows[0].id;

    console.log('\n[TEST 1] DRY_RUN ON ARTIFICIAL DUPLICATE');
    const dryRunReport = await runTurmasDedupScan('DRY_RUN');
    assert(dryRunReport.totalGruposDuplicados === 1, `Detected 1 duplicate group (found: ${dryRunReport.totalGruposDuplicados})`);
    assert(dryRunReport.totalDuplicatasEncontradas === 1, `Detected 1 duplicate to remove (found: ${dryRunReport.totalDuplicatasEncontradas})`);

    const group = dryRunReport.gruposDuplicados[0];
    assert(group.turmaCanonicaId === '1787925027577', `Selected correct canonical ID 1787925027577 (selected: ${group.turmaCanonicaId})`);
    assert(group.duplicatas[0].id === testDupId, `Identified duplicate ID ${testDupId}`);
    assert(group.duplicatas[0].vinculosEncontrados.some(v => v.tabela === 'usuario_turmas' && v.quantidade === 1), 'Reported 1 usuario_turmas link on duplicate');
    assert(group.pontuacaoCanonica > group.duplicatas[0].pontuacao, `Canonical score (${group.pontuacaoCanonica}) > duplicate score (${group.duplicatas[0].pontuacao})`);

    console.log('\n[TEST 2] EXECUTE RECONCILIATION');
    const execReport = await runTurmasDedupScan('EXECUTE');
    assert(execReport.mode === 'EXECUTE', 'Report mode is EXECUTE');
    assert(execReport.alteracoesExecutadas?.turmasRemovidas === 1, `Removed exactly 1 redundant turma (removed: ${execReport.alteracoesExecutadas?.turmasRemovidas})`);
    assert(Number(execReport.alteracoesExecutadas?.vinculosMigrados?.usuario_turmas || 0) >= 1, 'Migrated at least 1 usuario_turmas link');

    // Verify database state after EXECUTE
    const utCheck = await client.query(`SELECT turma_id FROM usuario_turmas WHERE id = $1`, [testUtId]);
    assert(utCheck.rows.length === 1 && utCheck.rows[0].turma_id === '1787925027577', `usuario_turmas link was migrated to canonical ID 1787925027577 (current: ${utCheck.rows[0]?.turma_id})`);

    const dupTurmaCheck = await client.query(`SELECT id FROM turmas WHERE id = $1`, [testDupId]);
    assert(dupTurmaCheck.rows.length === 0, `Duplicate turma ${testDupId} was deleted from database`);

    // Clean up test link
    await client.query(`DELETE FROM usuario_turmas WHERE id = $1`, [testUtId]);

    console.log('\n[TEST 3] DRY_RUN POST-EXECUTE CLEAN STATE');
    const postExecReport = await runTurmasDedupScan('DRY_RUN');
    assert(postExecReport.totalGruposDuplicados === 0, `Post-execute duplicate groups is 0 (found: ${postExecReport.totalGruposDuplicados})`);
    assert(postExecReport.totalTurmasAnalisadas === 6, `Post-execute total canonical turmas is 6 (found: ${postExecReport.totalTurmasAnalisadas})`);

  } finally {
    client.release();
  }

  console.log('======================================================');
  console.log(`TOTAL: ${total} | APROVADOS: ${passed} | FALHAS: ${total - passed}`);
  console.log('======================================================');
  process.exit(total === passed ? 0 : 1);
}

main();
