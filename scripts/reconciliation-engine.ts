import { runReconciliationAudit } from '../api/_lib/reconciliation-service.js';

export * from '../api/_lib/reconciliation-service.js';

// CLI Direct Runner
if (process.argv[1]?.endsWith('reconciliation-engine.ts') || process.argv[1]?.endsWith('reconciliation-engine.js')) {
  const isExecute = process.argv.includes('--execute');
  const mode = isExecute ? 'EXECUTE' : 'DRY_RUN';

  console.log(`\n======================================================`);
  console.log(`[ETAPA 3] EXECUTANDO AUDITORIA E RECONCILIAÇÃO (${mode})`);
  console.log(`======================================================\n`);

  runReconciliationAudit(mode).then((report) => {
    console.log(`\n--- RESUMO DO RELATÓRIO ---`);
    console.log(`Timestamp: ${report.timestamp}`);
    console.log(`Modo: ${report.mode}`);
    console.log(`Total Usuários Analisados: ${report.totalUsuariosAnalisados}`);
    console.log(`Inconsistências Detectadas:`, JSON.stringify(report.inconsistencias, null, 2));
    
    console.log(`\n--- CASOS CRÍTICOS ---`);
    if (report.casosCriticos.eduardoFelipe) {
      console.log(`EDUARDO FELIPE:`, JSON.stringify(report.casosCriticos.eduardoFelipe, null, 2));
    }
    if (report.casosCriticos.leonardoCorrea) {
      console.log(`LEONARDO CORRÊA:`, JSON.stringify(report.casosCriticos.leonardoCorrea, null, 2));
    }
    if (report.casosCriticos.teste) {
      console.log(`TESTE:`, JSON.stringify(report.casosCriticos.teste, null, 2));
    }

    if (report.alteracoesExecutadas) {
      console.log(`\n--- ALTERAÇÕES EXECUTADAS ---`);
      console.log(JSON.stringify(report.alteracoesExecutadas, null, 2));
    }

    console.log(`\n======================================================\n`);
  }).catch((err) => {
    console.error('Falha na auditoria de reconciliação:', err);
    process.exit(1);
  });
}
