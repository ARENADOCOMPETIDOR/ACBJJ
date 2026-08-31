import { runContaminatedStudentsScan } from '../api/_lib/contaminated-students-service.js';

export * from '../api/_lib/contaminated-students-service.js';

// CLI Direct Runner
if (process.argv[1]?.endsWith('reconcile-contaminated-students.ts') || process.argv[1]?.endsWith('reconcile-contaminated-students.js')) {
  const isExecute = process.argv.includes('--execute');
  const mode = isExecute ? 'EXECUTE' : 'DRY_RUN';

  console.log(`\n======================================================`);
  console.log(`[AUDITORIA] SCAN E LIMPEZA DE ALUNOS CONTAMINADOS (${mode})`);
  console.log(`======================================================\n`);

  runContaminatedStudentsScan(mode).then((report) => {
    console.log(`\n--- RESUMO DO SCAN ---`);
    console.log(`Timestamp: ${report.timestamp}`);
    console.log(`Modo: ${report.mode}`);
    console.log(`Total de Alunos Analisados: ${report.totalAlunosAnalisados}`);
    console.log(`Total de Alunos Contaminados: ${report.totalAlunosContaminados}`);
    console.log(`Total de Justificativas Fantasmas a Remover: ${report.totalJustificativasFantasmasASeremRemovidas}`);
    console.log(`Total de Check-ins Anteriores a Remover: ${report.totalCheckinsASeremRemovidos}`);
    console.log(`Total de Presenças Anteriores a Remover: ${report.totalPresencasASeremRemovidas}`);
    
    console.log(`\n--- AMOSTRA DE ALUNOS CONTAMINADOS (AMOSTRA 5-10) ---`);
    if (report.amostraContaminados.length === 0) {
      console.log(`Nenhum aluno contaminado encontrado.`);
    } else {
      report.amostraContaminados.forEach((a, idx) => {
        console.log(`\n[${idx + 1}] Aluno: ${a.nome} (ID: ${a.alunoId})`);
        console.log(`    CPF: ${a.cpf || 'N/A'} | Email: ${a.email || 'N/A'}`);
        console.log(`    UserId: ${a.userId || 'N/A'} | Data Criação User: ${a.userCreatedAt}`);
        console.log(`    dataCadastro: ${a.dataCadastroAntiga} -> ${a.dataCadastroCorrigida}`);
        console.log(`    dataInicioTreino: ${a.dataInicioTreinoAntiga} -> ${a.dataInicioTreinoCorrigida}`);
        console.log(`    Faixa: ${a.faixaAntiga} -> ${a.faixaCorrigida}`);
        console.log(`    Foto Perfil Antiga: ${a.fotoPerfilAntigaRemovida ? 'Sim (será limpa)' : 'Não'}`);
        console.log(`    Justificativas Fantasmas: ${a.justificativasFantasmasCount}`);
        console.log(`    Check-ins Anteriores: ${a.checkinsAnterioresCount}`);
        console.log(`    Motivos: ${a.motivosContaminacao.join('; ')}`);
      });
    }

    if (report.alteracoesExecutadas) {
      console.log(`\n--- ALTERAÇÕES EXECUTADAS (MODO EXECUTE) ---`);
      console.log(JSON.stringify(report.alteracoesExecutadas, null, 2));
    } else {
      console.log(`\nℹ️ Modo Dry Run finalizado. Para aplicar as alterações, execute com --execute.`);
    }

    console.log(`\n======================================================\n`);
  }).catch((err) => {
    console.error('Falha no scan de alunos contaminados:', err);
    process.exit(1);
  });
}
