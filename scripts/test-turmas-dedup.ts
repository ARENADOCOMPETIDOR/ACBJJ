import { db, isDatabaseUrlConfigured } from '../api/_lib/db.js';
import * as schema from '../api/_lib/schema.js';
import { eq, or, and } from 'drizzle-orm';
import {
  normalizeTurmaName,
  normalizeDaysSignature,
  normalizeTimeSignature,
  getTurmaBusinessSignature,
} from '../src/utils/scheduleUtils.js';

async function main() {
  console.log('======================================================');
  console.log('[TEST] TURMAS & HORÁRIOS DEDUPLICATION & RECONCILIATION');
  console.log('======================================================');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, desc: string) {
    if (condition) {
      console.log(`  ✅ [PASS] ${desc}`);
      passed++;
    } else {
      console.error(`  ❌ [FAIL] ${desc}`);
      failed++;
    }
  }

  // 1. Test Normalization Functions
  console.log('\n[TEST 1] NORMALIZATION UTILITIES');
  assert(
    normalizeTurmaName('ADULTO GI E NO-GI') === 'adulto gi e no gi',
    'normalizeTurmaName handles uppercase and hyphens'
  );
  assert(
    normalizeTurmaName('adulto  gi   e no-gi') === 'adulto gi e no gi',
    'normalizeTurmaName trims multiple spaces'
  );
  assert(
    normalizeTurmaName('TREINO DE COMPETIÇÃO') === 'treino de competicao',
    'normalizeTurmaName removes accents (Ç -> C, Ã -> A)'
  );

  assert(
    normalizeDaysSignature('Segunda a Sexta') === '1,2,3,4,5',
    'normalizeDaysSignature converts Segunda a Sexta to 1,2,3,4,5'
  );
  assert(
    normalizeDaysSignature(['Segunda-feira', 'Quarta-feira', 'Sexta-feira']) === '1,3,5',
    'normalizeDaysSignature converts array of days to ordered indices'
  );
  assert(
    normalizeDaysSignature('Sábado') === '6',
    'normalizeDaysSignature handles weekend days'
  );

  assert(
    normalizeTimeSignature('16:30') === '16:30',
    'normalizeTimeSignature preserves HH:mm'
  );
  assert(
    normalizeTimeSignature('20:00 - 21:30') === '20:00',
    'normalizeTimeSignature extracts start time'
  );

  const sig1 = getTurmaBusinessSignature({
    nome: 'ADULTO GI E NO-GI',
    dias: 'Segunda a Sexta',
    horario: '16:30',
  });
  const sig2 = getTurmaBusinessSignature({
    nome: 'adulto gi e no-gi',
    dias: ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira'],
    horario: '16:30',
  });
  assert(sig1 === sig2, `Identical business signatures generated: ${sig1}`);

  // 2. Database Live Audit
  console.log('\n[TEST 2] DATABASE AUDIT: CURRENT TURMAS AND DUPLICATES');
  if (isDatabaseUrlConfigured) {
    const allTurmas = await db.select().from(schema.turmas);
    console.log(`  Found ${allTurmas.length} turmas in database`);

    const signatures = new Map<string, any[]>();
    for (const t of allTurmas) {
      const raw = (t.rawTurma as any) || {};
      const sig = getTurmaBusinessSignature({
        nome: t.nome || raw.nome || raw.disciplina,
        dias: t.dias || raw.dias || raw.diaSemana || t.diaSemana,
        horario: t.horario || raw.horario,
      });
      if (!signatures.has(sig)) signatures.set(sig, []);
      signatures.get(sig)!.push(t);
    }

    let duplicateGroups = 0;
    signatures.forEach((list, sig) => {
      if (list.length > 1) {
        duplicateGroups++;
        console.error(`  ⚠️ Duplicate group found for signature "${sig}": IDs [${list.map((x) => x.id).join(', ')}]`);
      }
    });

    assert(duplicateGroups === 0, `Zero duplicate turma signatures in database (duplicates: ${duplicateGroups})`);

    // Verify 6 active turmas exist
    assert(allTurmas.length === 6, `Exact 6 canonical turmas exist in database (found: ${allTurmas.length})`);

    // 3. Training Schedules Audit
    console.log('\n[TEST 3] TRAINING SCHEDULES AUDIT');
    const allSchedules = await db.select().from(schema.trainingSchedules);
    console.log(`  Found ${allSchedules.length} training schedules in database`);

    // Check each schedule points to a valid turma
    const turmaIds = new Set(allTurmas.map((t) => String(t.id)));
    let orphanedSchedules = 0;
    for (const s of allSchedules) {
      if (s.turmaId && !turmaIds.has(String(s.turmaId))) {
        orphanedSchedules++;
      }
    }
    assert(orphanedSchedules === 0, `Zero orphaned training_schedules (orphans: ${orphanedSchedules})`);

    // 4. Usuario_Turmas Audit
    console.log('\n[TEST 4] USUARIO_TURMAS INTEGRITY');
    const allUsuarioTurmas = await db.select().from(schema.usuarioTurmas);
    const seenPairs = new Set<string>();
    let duplicateLinks = 0;
    let orphanedLinks = 0;
    for (const ut of allUsuarioTurmas) {
      const key = `${ut.usuarioId}_${ut.turmaId}`;
      if (seenPairs.has(key)) duplicateLinks++;
      else seenPairs.add(key);

      if (!turmaIds.has(String(ut.turmaId))) {
        orphanedLinks++;
      }
    }
    assert(duplicateLinks === 0, `Zero duplicate usuario_turmas links (duplicates: ${duplicateLinks})`);
    assert(orphanedLinks === 0, `Zero orphaned usuario_turmas pointing to deleted turmas (orphans: ${orphanedLinks})`);

    // 5. Turma_Professores Audit
    console.log('\n[TEST 5] TURMA_PROFESSORES INTEGRITY');
    const allTurmaProfessores = await db.select().from(schema.turmaProfessores);
    console.log(`  Found ${allTurmaProfessores.length} turma_professores records`);
    let orphanedProfLinks = 0;
    for (const tp of allTurmaProfessores) {
      if (!turmaIds.has(String(tp.turmaId))) {
        orphanedProfLinks++;
      }
    }
    assert(orphanedProfLinks === 0, `Zero orphaned turma_professores records (orphans: ${orphanedProfLinks})`);

    // 6. Test Backend Anti-Duplicate Protection via API
    console.log('\n[TEST 6] BACKEND ANTI-DUPLICATE INTERCEPTION VIA POST /turmas/save');
    const existingTurma = allTurmas[0];
    const testNewId = `test-duplicate-${Date.now()}`;
    const res = await fetch('http://localhost:3000/api/cloudsql/turmas/save', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer token-1',
      },
      body: JSON.stringify({
        turma: {
          id: testNewId,
          nome: existingTurma.nome,
          horario: existingTurma.horario,
          dias: existingTurma.dias,
          status: 'ativa',
        },
      }),
    });
    const data: any = await res.json();
    assert(res.status === 200, `API request succeeds with 200 (status: ${res.status})`);
    assert(
      String(data.turma?.id) === String(existingTurma.id),
      `Backend reconciled duplicate attempt to canonical ID ${existingTurma.id} instead of creating ${testNewId}`
    );

    // Verify testNewId was NOT inserted
    const verifyNotInserted = await db.select().from(schema.turmas).where(eq(schema.turmas.id, testNewId));
    assert(verifyNotInserted.length === 0, `Duplicate ID ${testNewId} was not created in database`);
  }

  console.log('\n======================================================');
  console.log(`RESULTADO: ${failed === 0 ? 'SUCESSO TOTAL' : 'FALHAS DETECTADAS'}`);
  console.log(`Total: ${passed + failed} | Aprovados: ${passed} | Falhas: ${failed}`);
  console.log('======================================================');

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal error running tests:', err);
  process.exit(1);
});
