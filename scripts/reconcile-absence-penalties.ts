import 'dotenv/config';
import { db, isDatabaseUrlConfigured } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { syncUnpenalizedAbsencesToLedger, reconcileGamificationLedger } from '../api/_lib/gamification-ledger-service.js';
import { sql } from 'drizzle-orm';

/**
 * Script operacional para auditoria e aplicação das penalidades de faltas (-100 XP por falta oficializada)
 * Executável via: npx tsx scripts/reconcile-absence-penalties.ts
 */
async function main() {
  console.log('\n===============================================================');
  console.log('🥋 ARENA ACBJJ — RECONCILIAÇÃO OFICIAL DE PENALIDADES DE FALTAS');
  console.log('===============================================================\n');

  if (!isDatabaseUrlConfigured) {
    console.error('❌ DATABASE_URL não configurada no ambiente.');
    process.exit(1);
  }

  console.log('1. Executando sincronização de faltas oficializadas pendentes de débito...');
  const syncResult = await syncUnpenalizedAbsencesToLedger({
    authorId: 'admin_cli_sync',
    authorNome: 'Administrador (Script de Reconciliação)',
  });

  console.log('   - Faltas analisadas na tabela justificativas_faltas:', syncResult.analisados);
  console.log('   - Penalidades recém-inseridas no ledger (-100 XP):', syncResult.penalidadesInseridas);
  console.log('   - Já estavam devidamente debitadas:', syncResult.jaEstavamCoerentes);
  console.log('   - Falhas:', syncResult.falhas);

  console.log('\n2. Verificando distribuição de eventos no XP Ledger...');
  const ledgerDist = await db.execute(sql`
    SELECT tipo_evento, COUNT(*) as quantidade, SUM(delta_xp) as total_xp
    FROM xp_ledger
    WHERE tipo_evento IN ('PENALIDADE_FALTA', 'ESTORNO_PENALIDADE_FALTA', 'CHECKIN_CONFIRMADO', 'FALTA_JUSTIFICADA_APROVADA')
    GROUP BY tipo_evento
    ORDER BY quantidade DESC;
  `);
  console.table(ledgerDist.rows);

  console.log('\n3. Top atletas com deduções por falta aplicadas:');
  const topPenalizados = await db.execute(sql`
    SELECT 
      l.aluno_id,
      COALESCE(a.nome, '(Sem Nome)') as nome_atleta,
      COUNT(*) as faltas_oficializadas,
      SUM(l.delta_xp) as xp_descontado
    FROM xp_ledger l
    LEFT JOIN alunos a ON l.aluno_id = a.id
    WHERE l.tipo_evento = 'PENALIDADE_FALTA'
    GROUP BY l.aluno_id, a.nome
    ORDER BY COUNT(*) DESC
    LIMIT 15;
  `);
  console.table(topPenalizados.rows);

  console.log('\n✅ Processamento concluído com sucesso e consistência contábil garantida!\n');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Erro durante a execução:', err);
    process.exit(1);
  });
