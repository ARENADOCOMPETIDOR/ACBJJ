import { db } from '../src/db/index.js';
import * as schema from '../src/db/schema.js';

function safeParse(val: any): any {
  if (!val) return {};
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return {};
    }
  }
  return {};
}

async function main() {
  console.log('=== 1. AULAS CANCELADAS (07/09/2026 e 08/09/2026) ===');
  const allCancels = await db.select().from(schema.aulasCanceladas);
  const targetCancels = allCancels.filter((c: any) => {
    const d = c.data;
    const isTargetDate = d === '2026-09-07' || d === '2026-09-08';
    const isCancelled = c.status === 'cancelada';
    return isTargetDate && isCancelled;
  });
  console.log(`Found ${targetCancels.length} active cancelled class occurrences on 07/09 and 08/09:`);
  targetCancels.forEach(c => {
    console.log(`  - ID: ${c.id}, Data: ${c.data}, Horario: ${c.horario}, TurmaId: ${c.turmaId}, TurmaNome: "${c.turmaNome}", Motivo: "${c.motivo}"`);
  });

  console.log('\n=== 2. ALL TURMAS IN SYSTEM ===');
  const allTurmas = await db.select().from(schema.turmas);
  console.log(`Found ${allTurmas.length} turmas:`);
  allTurmas.forEach((t: any) => {
    console.log(`  - ID: ${t.id}, Nome: "${t.nome}", Horario: "${t.horario}", Dias: "${t.diaSemana || t.dias}"`);
  });

  console.log('\n=== 3. ALL CHECKINS TABLE (07/09 e 08/09) ===');
  const allCheckins = await db.select().from(schema.checkins);
  console.log(`Total checkins in db: ${allCheckins.length}`);
  const checkins0708 = allCheckins.filter((c: any) => {
    const raw = safeParse(c.rawCheckin);
    const d = c.data || raw.data || (c.createdAt ? new Date(c.createdAt).toISOString().slice(0, 10) : '');
    return d === '2026-09-07' || d === '2026-09-08';
  });
  console.log(`Found ${checkins0708.length} checkins in checkins table on 07/09 or 08/09:`);
  checkins0708.forEach(c => {
    console.log(JSON.stringify(c, null, 2));
  });

  console.log('\n=== 4. ALL JUSTIFICATIVAS TABLE (07/09 e 08/09) ===');
  const allJust = await db.select().from(schema.justificativasFaltas);
  console.log(`Total justificativas in db: ${allJust.length}`);
  const just0708 = allJust.filter((j: any) => {
    const raw = safeParse(j.rawJustificativa);
    const d = j.data || raw.data || raw.dataFalta || j.dataFalta;
    return d === '2026-09-07' || d === '2026-09-08';
  });
  console.log(`Found ${just0708.length} justificativas in justificativas_faltas table on 07/09 or 08/09:`);
  just0708.forEach(j => {
    console.log(JSON.stringify(j, null, 2));
  });

  console.log('\n=== 5. ALL ALUNOS TABLE (checkins, checkinsConfirmados, checkinsPendentes, etc.) ===');
  const allAlunos = await db.select().from(schema.alunos);
  console.log(`Total alunos in db: ${allAlunos.length}`);
  
  for (const a of allAlunos) {
    const raw = safeParse(a.rawStudent);
    const checkinsArr = Array.isArray(raw.checkins) ? raw.checkins : (Array.isArray(a.checkins) ? a.checkins : []);
    const checkinsConfArr = Array.isArray(raw.checkinsConfirmados) ? raw.checkinsConfirmados : (Array.isArray(a.checkinsConfirmados) ? a.checkinsConfirmados : []);
    const checkinsPendArr = Array.isArray(raw.checkinsPendentes) ? raw.checkinsPendentes : (Array.isArray(a.checkinsPendentes) ? a.checkinsPendentes : []);
    const justsArr = Array.isArray(raw.justificativasFaltas) ? raw.justificativasFaltas : (Array.isArray(a.justificativasFaltas) ? a.justificativasFaltas : []);

    const match0708Checkins = checkinsArr.filter((d: any) => typeof d === 'string' && (d === '2026-09-07' || d === '2026-09-08'));
    const match0708Conf = checkinsConfArr.filter((c: any) => {
      const d = typeof c === 'string' ? c : (c.data || c.dataStr);
      return d === '2026-09-07' || d === '2026-09-08';
    });
    const match0708Pend = checkinsPendArr.filter((c: any) => {
      const d = typeof c === 'string' ? c : (c.data || c.dataStr);
      return d === '2026-09-07' || d === '2026-09-08';
    });
    const match0708Just = justsArr.filter((j: any) => {
      const d = typeof j === 'string' ? j : (j.data || j.dataStr || j.dataFalta);
      return d === '2026-09-07' || d === '2026-09-08';
    });

    if (match0708Checkins.length > 0 || match0708Conf.length > 0 || match0708Pend.length > 0 || match0708Just.length > 0) {
      console.log(`\nAluno ID: ${a.id}, Nome: "${a.nome}", Turma: "${a.turma || raw.turma}", TurmaId: "${a.turmaId || raw.turmaId}", Turmas: ${JSON.stringify(a.turmas || raw.turmas)}, TurmaIds: ${JSON.stringify(a.turmaIds || raw.turmaIds)}`);
      if (match0708Checkins.length) console.log(`  checkins:`, match0708Checkins);
      if (match0708Conf.length) console.log(`  checkinsConfirmados:`, match0708Conf);
      if (match0708Pend.length) console.log(`  checkinsPendentes:`, match0708Pend);
      if (match0708Just.length) console.log(`  justificativasFaltas:`, match0708Just);
    }
  }

  console.log('\n=== 6. USERS TABLE (checkins, professorCheckins, etc.) ===');
  const allUsers = await db.select().from(schema.users);
  for (const u of allUsers) {
    const raw = safeParse(u.rawUser);
    const checkinsArr = Array.isArray(raw.checkins) ? raw.checkins : [];
    const profCheckins = Array.isArray(raw.professorCheckins) ? raw.professorCheckins : [];
    const match0708 = checkinsArr.filter((d: any) => typeof d === 'string' && (d === '2026-09-07' || d === '2026-09-08'));
    const matchProf0708 = profCheckins.filter((c: any) => {
      const d = typeof c === 'string' ? c : (c.data || c.dataStr);
      return d === '2026-09-07' || d === '2026-09-08';
    });
    if (match0708.length || matchProf0708.length) {
      console.log(`User ID: ${u.id}, Nome: "${u.nome}", Tipo: "${u.tipo}":`, { match0708, matchProf0708 });
    }
  }

  console.log('\n=== 7. SYSTEM CONFIGS (app_state blob) ===');
  const configs = await db.select().from(schema.systemConfigs);
  for (const cfg of configs) {
    console.log(`Config key: ${cfg.key}`);
    const str = JSON.stringify(cfg.value);
    if (str.includes('2026-09-07') || str.includes('2026-09-08')) {
      console.log(`  -> Key ${cfg.key} contains references to 07/09 or 08/09! Length of value: ${str.length}`);
    }
  }
}

main().catch(console.error).finally(() => process.exit(0));
