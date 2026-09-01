import { runComprehensiveContaminationScan, runOrphanIntegrityAudit } from '../api/_lib/contaminated-students-service.js';

export * from '../api/_lib/contaminated-students-service.js';

// CLI Direct Runner
if (process.argv[1]?.endsWith('reconcile-contaminated-students.ts') || process.argv[1]?.endsWith('reconcile-contaminated-students.js')) {
  const isExecute = process.argv.includes('--execute');
  const mode = isExecute ? 'EXECUTE' : 'DRY_RUN';

  async function runAll() {
    console.log(`\n========================================================================`);
    console.log(`[PARTE A] SCAN MULTI-TABELAS DE CONTAMINAÇÃO HISTÓRICA / DATAS (${mode})`);
    console.log(`========================================================================\n`);

    const reportA = await runComprehensiveContaminationScan(mode);
    console.log(`--- RESUMO GERAL (SCAN TEMPORAL) ---`);
    console.log(`Timestamp: ${reportA.timestamp}`);
    console.log(`Total de Alunos Analisados: ${reportA.estatisticasGerais.totalAlunosAnalisados}`);
    console.log(`Total de Professores/Instrutores Analisados: ${reportA.estatisticasGerais.totalProfessoresAnalisados}`);
    console.log(`Casos Confirmados: ${reportA.estatisticasGerais.totalCasosConfirmados}`);
    console.log(`Casos Suspeitos: ${reportA.estatisticasGerais.totalCasosSuspeitos}`);
    console.log(`Total de Registros Filhos Contaminados: ${reportA.estatisticasGerais.totalRegistrosFilhosContaminados}`);
    
    if (Object.keys(reportA.estatisticasGerais.contaminacoesPorTabela).length === 0) {
      console.log(`Nenhuma contaminação em tabelas filhas detectada.`);
    } else {
      for (const [tabela, count] of Object.entries(reportA.estatisticasGerais.contaminacoesPorTabela)) {
        console.log(`- ${tabela}: ${count} registro(s) fantasma(s)`);
      }
    }

    console.log(`\n========================================================================`);
    console.log(`[PARTE B] AUDITORIA ESTRUTURAL DE REGISTROS ÓRFÃOS E INTEGRIDADE (${mode})`);
    console.log(`========================================================================\n`);

    const reportB = await runOrphanIntegrityAudit(mode);
    console.log(`--- RESUMO GERAL (SCAN ESTRUTURAL DE ÓRFÃOS) ---`);
    console.log(`Timestamp: ${reportB.timestamp}`);
    console.log(`Total de Usuários (users): ${reportB.estatisticasGerais.totalUsers}`);
    console.log(`Total de Alunos (alunos): ${reportB.estatisticasGerais.totalAlunos}`);
    console.log(`Total de Professores (professores): ${reportB.estatisticasGerais.totalProfessores}`);
    console.log(`Alunos Órfãos (sem user correspondente): ${reportB.estatisticasGerais.alunosOrfaosSemUser}`);
    console.log(`Professores Órfãos (sem user correspondente): ${reportB.estatisticasGerais.professoresOrfaosSemUser}`);
    console.log(`Total de Registros Filhos Órfãos (19 tabelas): ${reportB.estatisticasGerais.totalRegistrosFilhosOrfaos}`);

    console.log(`\n--- ÓRFÃOS DETECTADOS POR TABELA FILHA ---`);
    if (Object.keys(reportB.estatisticasGerais.orfaosPorTabela).length === 0) {
      console.log(`Nenhum registro órfão detectado em nenhuma tabela filha.`);
    } else {
      for (const [tabela, count] of Object.entries(reportB.estatisticasGerais.orfaosPorTabela)) {
        console.log(`- ${tabela}: ${count} registro(s) órfão(s)`);
      }
    }

    if (reportB.alunosOrfaos.length > 0) {
      console.log(`\n--- ALUNOS ÓRFÃOS ENCONTRADOS ---`);
      reportB.alunosOrfaos.forEach((a, idx) => {
        console.log(`  (${idx + 1}) ID: ${a.id} | Nome: ${a.nome} | CPF: ${a.cpf || 'N/A'} | Email: ${a.email || 'N/A'} | UserId Inválido: ${a.userId || 'NULL'}`);
      });
    }

    if (reportB.professoresOrfaos.length > 0) {
      console.log(`\n--- PROFESSORES ÓRFÃOS ENCONTRADOS ---`);
      reportB.professoresOrfaos.forEach((p, idx) => {
        console.log(`  (${idx + 1}) ID: ${p.id} | Nome: ${p.nome} | Email: ${p.email || 'N/A'} | UserId Inválido: ${p.userId || 'NULL'}`);
      });
    }

    for (const [tabela, samples] of Object.entries(reportB.amostraOrfaosPorTabela)) {
      console.log(`\n[Amostra de Órfãos em: ${tabela}] (Exibindo ${samples.length}):`);
      samples.forEach((s, idx) => {
        console.log(`  (${idx + 1}) ID: ${s.id} | FK Inválida: ${s.fkReferencia} | ${s.detalhe}`);
      });
    }

    if (reportB.alteracoesExecutadas) {
      console.log(`\n--- ALTERAÇÕES EXECUTADAS NA AUDITORIA DE ÓRFÃOS ---`);
      console.log(JSON.stringify(reportB.alteracoesExecutadas, null, 2));
    } else {
      console.log(`\nℹ️ Auditoria Estrutural concluída.`);
    }

    console.log(`\n========================================================================\n`);
  }

  runAll().catch((err) => {
    console.error('Falha na auditoria:', err);
    process.exit(1);
  });
}

