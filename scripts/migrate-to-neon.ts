import { runMigration } from '../src/server/neon-migration.js';

async function main() {
  console.log('================================================================');
  console.log('       INICIANDO MIGRAÇÃO DE DADOS: CLOUD SQL -> NEON          ');
  console.log('================================================================\n');

  try {
    const summary = await runMigration((msg) => {
      // console.log already handled in runMigration
    });

    console.log('\n================================================================');
    console.log('                 RELATÓRIO FINAL DA MIGRAÇÃO                   ');
    console.log('================================================================');
    console.log(`Início: ${summary.startedAt}`);
    console.log(`Fim:    ${summary.finishedAt}`);
    console.log(`Total de tabelas processadas: ${summary.totalTables}`);
    console.log(`Tabelas migradas com sucesso:  ${summary.successfulTables}`);
    console.log(`Tabelas com falhas ou divergências: ${summary.failedTables}`);
    console.log(`Total de linhas no Cloud SQL (Origem): ${summary.totalSourceRows}`);
    console.log(`Total de linhas no Neon (Destino):     ${summary.totalTargetRows}`);
    console.log('----------------------------------------------------------------');
    console.log(
      'TABELA'.padEnd(38) + 
      'CLOUD SQL'.padStart(12) + 
      'NEON'.padStart(10) + 
      'STATUS'.padStart(12)
    );
    console.log('----------------------------------------------------------------');

    for (const r of summary.results) {
      const statusStr = r.match ? '✅ OK' : '❌ ERRO';
      console.log(
        r.tableName.padEnd(38) + 
        String(r.sourceCount).padStart(12) + 
        String(r.targetCount).padStart(10) + 
        statusStr.padStart(12)
      );
      if (r.error) {
        console.log(`   └─ Erro: ${r.error}`);
      }
    }

    console.log('================================================================\n');

    if (summary.failedTables > 0) {
      console.error(`⚠️ ATENÇÃO: ${summary.failedTables} tabela(s) apresentaram erros ou divergências.`);
      process.exit(1);
    } else {
      console.log('🎉 SUCESSO ABSOLUTO! Todas as tabelas e linhas foram migradas com fidelidade 100% para o Neon!');
      process.exit(0);
    }
  } catch (err: any) {
    console.error('ERRO FATAL NA MIGRAÇÃO:', err);
    process.exit(1);
  }
}

main();
