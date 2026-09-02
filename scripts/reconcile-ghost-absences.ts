import { runGhostAbsencesScan, SYSTEM_LAUNCH_DATE } from '../api/_lib/ghost-absences-service.js';

export * from '../api/_lib/ghost-absences-service.js';

// CLI Direct Runner
if (process.argv[1]?.endsWith('reconcile-ghost-absences.ts') || process.argv[1]?.endsWith('reconcile-ghost-absences.js')) {
  const isExecute = process.argv.includes('--execute');
  const mode = isExecute ? 'EXECUTE' : 'DRY_RUN';

  async function run() {
    console.log(`\n========================================================================`);
    console.log(`[AUDITORIA] SCAN DE FALTAS FANTASMAS E NOTIFICAÇÕES ÓRFÃS (${mode})`);
    console.log(`Data Oficial de Lançamento do Sistema (Corte Base): ${SYSTEM_LAUNCH_DATE}`);
    console.log(`========================================================================\n`);

    const report = await runGhostAbsencesScan(mode);

    console.log(`--- RESUMO GERAL ---`);
    console.log(`Timestamp: ${report.timestamp}`);
    console.log(`Total de Alunos Analisados: ${report.estatisticasGerais.totalAlunosAnalisados}`);
    console.log(`Total de Alunos Afetados com Faltas/Notificações Fantasmas: ${report.estatisticasGerais.totalAlunosAfetados}`);
    console.log(`Total de Justificativas/Faltas Fantasmas Detectadas: ${report.estatisticasGerais.totalJustificativasFantasmas}`);
    console.log(`Total de Notificações Órfãs de Falta/Ausência Detectadas: ${report.estatisticasGerais.totalNotificacoesOrfas}`);
    console.log(`Total de Alertas de Evasão Fantasmas: ${report.estatisticasGerais.totalAlertasEvasaoFantasmas}`);
    console.log(`Total de Presenças Fantasmas (anteriores ao corte): ${report.estatisticasGerais.totalPresencasFantasmas}`);
    console.log(`Total Geral de Registros Contaminados: ${report.estatisticasGerais.totalRegistrosFantasmasGerais}`);

    console.log(`\n--- DETALHAMENTO POR TABELA ---`);
    for (const [tabela, count] of Object.entries(report.estatisticasGerais.fantasmasPorTabela)) {
      console.log(`- ${tabela}: ${count} registro(s) fantasma(s)`);
    }

    if (report.alunosAfetados.length === 0) {
      console.log(`\n✅ Nenhum registro fantasma detectado. A base está íntegra!`);
    } else {
      console.log(`\n========================================================================`);
      console.log(`RELATÓRIO DETALHADO POR ALUNO AFETADO (${report.alunosAfetados.length} ALUNOS)`);
      console.log(`========================================================================`);

      report.alunosAfetados.forEach((aluno, index) => {
        console.log(`\n[Aluno ${index + 1}/${report.alunosAfetados.length}] ----------------------------------------------`);
        console.log(`Nome: ${aluno.alunoNome}`);
        console.log(`ID: ${aluno.alunoId} | UserID: ${aluno.userId || 'N/A'}`);
        console.log(`Data Real de Cadastro: ${aluno.dataCadastroReal}`);
        console.log(`Data Início Treino Informada: ${aluno.dataInicioTreinoOriginal || 'N/A'}`);
        console.log(`Data de Corte Efetiva: ${aluno.dataCorteEfetiva}`);
        console.log(`Faltas Fantasmas (${aluno.totalFaltasFantasmas}): ${aluno.datasFaltasFantasmas.join(', ') || 'Nenhuma'}`);
        console.log(`Notificações Órfãs Associadas: ${aluno.totalNotificacoesOrfas}`);
        
        console.log(`  Registros Filhos Identificados:`);
        aluno.detalhes.forEach((det, dIdx) => {
          console.log(`    (${dIdx + 1}) [${det.tabela}] ID: ${det.recordId} | Data Ref: ${det.dataReferencia} | Ação: ${det.acaoRecomendada}`);
          console.log(`        Conteúdo: ${det.motivoOuTexto}`);
        });
      });
    }

    if (report.alteracoesExecutadas) {
      console.log(`\n========================================================================`);
      console.log(`ALTERAÇÕES EFETIVAMENTE EXECUTADAS NO BANCO DE DADOS:`);
      console.log(`========================================================================`);
      console.log(`Justificativas/Faltas Removidas: ${report.alteracoesExecutadas.justificativasRemovidas}`);
      console.log(`Notificações Removidas: ${report.alteracoesExecutadas.notificacoesRemovidasOuArquivadas}`);
      console.log(`Alertas Removidos: ${report.alteracoesExecutadas.alertasRemovidos}`);
      console.log(`Presenças Anteriores ao Corte Removidas: ${report.alteracoesExecutadas.presencasRemovidas}`);
      console.log(`Total de Registros Excluídos: ${report.alteracoesExecutadas.totalRegistrosRemovidos}`);
      console.log(`========================================================================\n`);
    } else {
      console.log(`\nℹ️ Modo DRY_RUN concluído. Nenhuma alteração foi realizada no banco de dados.`);
      console.log(`Para aplicar as correções, execute com a flag: --execute\n`);
    }
  }

  run().catch((err) => {
    console.error('Erro na execução do script:', err);
    process.exit(1);
  });
}
