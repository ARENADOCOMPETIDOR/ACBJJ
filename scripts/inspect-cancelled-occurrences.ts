import { db } from '../src/db/index.js';
import * as schema from '../src/db/schema.js';
import { eq, or, sql } from 'drizzle-orm';

async function main() {
  console.log('=== Checking Checkins for 07/09 and 08/09 ===');
  const allCheckins = await db.select().from(schema.checkins);
  const targetCheckins = allCheckins.filter((c: any) => {
    const d = c.data || c.dataStr || (c.createdAt ? new Date(c.createdAt).toISOString().slice(0, 10) : '');
    return d === '2026-09-07' || d === '2026-09-08';
  });
  console.log(`Found ${targetCheckins.length} checkins on 2026-09-07 and 2026-09-08:`);
  console.log(JSON.stringify(targetCheckins, null, 2));

  console.log('\n=== Checking Justificativas for 07/09 and 08/09 ===');
  const allJustificativas = await db.select().from(schema.justificativasFaltas);
  const targetJustificativas = allJustificativas.filter((j: any) => {
    const d = j.data || j.dataStr || j.dataFalta;
    return d === '2026-09-07' || d === '2026-09-08';
  });
  console.log(`Found ${targetJustificativas.length} justificativas on 2026-09-07 and 2026-09-08:`);
  console.log(JSON.stringify(targetJustificativas, null, 2));

  console.log('\n=== Checking Presencas table (if any) ===');
  try {
    const allPresencas = await db.select().from(schema.presencas);
    const targetPresencas = allPresencas.filter((p: any) => {
      const d = p.data || p.dataStr;
      return d === '2026-09-07' || d === '2026-09-08';
    });
    console.log(`Found ${targetPresencas.length} in presencas table:`, JSON.stringify(targetPresencas, null, 2));
  } catch (e: any) {
    console.log('presencas table query error or empty:', e.message);
  }

  console.log('\n=== Checking Alunos checkinsConfirmados / checkinsPendentes for 07/09 and 08/09 ===');
  const allAlunos = await db.select().from(schema.alunos);
  const affectedAlunos: any[] = [];
  for (const a of allAlunos) {
    const raw = (a.rawAluno && typeof a.rawAluno === 'object') ? a.rawAluno : a;
    const confirmados = raw.checkinsConfirmados || a.checkinsConfirmados || [];
    const pendentes = raw.checkinsPendentes || a.checkinsPendentes || [];
    const justs = raw.justificativasFaltas || a.justificativasFaltas || [];

    const hasConf = confirmados.some((c: any) => {
      const d = typeof c === 'string' ? c : (c.data || c.dataStr);
      return d === '2026-09-07' || d === '2026-09-08';
    });
    const hasPend = pendentes.some((c: any) => {
      const d = typeof c === 'string' ? c : (c.data || c.dataStr);
      return d === '2026-09-07' || d === '2026-09-08';
    });
    const hasJust = justs.some((j: any) => {
      const d = typeof j === 'string' ? j : (j.data || j.dataStr || j.dataFalta);
      return d === '2026-09-07' || d === '2026-09-08';
    });

    if (hasConf || hasPend || hasJust) {
      affectedAlunos.push({
        id: a.id,
        nome: a.nome,
        turmaId: a.turmaId,
        turma: a.turma,
        turmas: a.turmas,
        turmaIds: a.turmaIds,
        confirmados: confirmados.filter((c: any) => {
          const d = typeof c === 'string' ? c : (c.data || c.dataStr);
          return d === '2026-09-07' || d === '2026-09-08';
        }),
        pendentes: pendentes.filter((c: any) => {
          const d = typeof c === 'string' ? c : (c.data || c.dataStr);
          return d === '2026-09-07' || d === '2026-09-08';
        }),
        justificativas: justs.filter((j: any) => {
          const d = typeof j === 'string' ? j : (j.data || j.dataStr || j.dataFalta);
          return d === '2026-09-07' || d === '2026-09-08';
        }),
      });
    }
  }
  console.log(`Found ${affectedAlunos.length} affected alunos in database:`);
  console.log(JSON.stringify(affectedAlunos, null, 2));

  console.log('\n=== Checking system_configs / state ===');
  const configs = await db.select().from(schema.systemConfigs);
  for (const c of configs) {
    if (c.key === 'app_state' || c.key.includes('state')) {
      const val = c.value as any;
      console.log(`Config key: ${c.key}, has checkins: ${Array.isArray(val?.checkins)}, has alunos: ${Array.isArray(val?.alunos)}`);
    }
  }
}

main().catch(console.error).finally(() => process.exit(0));
