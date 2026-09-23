import 'dotenv/config';
import { pool } from '../api/_lib/db.js';
import { parseScheduleDayIndices, parseStartTime } from '../src/utils/scheduleUtils.js';

export function normalizeTurmaName(name: string): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDaysSignature(rawDays: string | string[] | undefined | null): string {
  if (!rawDays) return '';
  const dayIndices = parseScheduleDayIndices(rawDays);
  if (dayIndices.size === 0) {
    const clean = String(rawDays).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    return clean;
  }
  return Array.from(dayIndices).sort((a, b) => a - b).join(',');
}

export function normalizeTimeSignature(rawHorario: string | undefined | null): string {
  if (!rawHorario) return '';
  const parsed = parseStartTime(rawHorario);
  if (!parsed) {
    const clean = String(rawHorario).replace(/\s+/g, '').trim();
    return clean;
  }
  return `${String(parsed.hour).padStart(2, '0')}:${String(parsed.minute).padStart(2, '0')}`;
}

export interface TurmaAuditGroup {
  signature: string;
  nomeNormalizado: string;
  diasNormalizado: string;
  horarioNormalizado: string;
  totalRecords: number;
  canonicalId: string;
  canonicalRecord: any;
  duplicateIds: string[];
  duplicateRecords: any[];
  linksToMigrate: {
    usuarioTurmas: number;
    turmaProfessores: number;
    trainingSchedules: number;
    checkins: number;
    justificativas: number;
  };
}

export async function auditTurmas(dryRun: boolean = true) {
  const client = await pool.connect();
  try {
    console.log(`\n======================================================`);
    console.log(`AUDITORIA E RECONCILIAÇÃO DE TURMAS DUPLICADAS (${dryRun ? 'MODO DRY-RUN' : 'MODO APLICAÇÃO'})`);
    console.log(`======================================================\n`);

    const turmasRes = await client.query(`SELECT * FROM turmas ORDER BY id`);
    const allTurmas = turmasRes.rows;

    console.log(`Total de turmas na tabela 'turmas': ${allTurmas.length}`);

    // Fetch relational link counts per turma_id
    const utRes = await client.query(`SELECT turma_id, count(*) as count FROM usuario_turmas GROUP BY turma_id`);
    const utCountMap = new Map<string, number>(utRes.rows.map((r) => [String(r.turma_id), parseInt(r.count, 10)]));

    const tpRes = await client.query(`SELECT turma_id, count(*) as count FROM turma_professores GROUP BY turma_id`);
    const tpCountMap = new Map<string, number>(tpRes.rows.map((r) => [String(r.turma_id), parseInt(r.count, 10)]));

    const tsRes = await client.query(`SELECT turma_id, count(*) as count FROM training_schedules WHERE turma_id IS NOT NULL GROUP BY turma_id`);
    const tsCountMap = new Map<string, number>(tsRes.rows.map((r) => [String(r.turma_id), parseInt(r.count, 10)]));

    // Group turmas by normalized identity: name + days + time
    const groupsMap = new Map<string, any[]>();
    for (const t of allTurmas) {
      const raw = t.raw_turma || {};
      const normName = normalizeTurmaName(t.nome || raw.nome || raw.disciplina);
      const rawDays = t.dias || raw.dias || raw.diaSemana || t.dia_semana || raw.diasSemana;
      const normDays = normalizeDaysSignature(rawDays);
      const rawHorario = t.horario || raw.horario;
      const normTime = normalizeTimeSignature(rawHorario);

      const sig = `${normName}__${normDays}__${normTime}`;
      if (!groupsMap.has(sig)) {
        groupsMap.set(sig, []);
      }
      groupsMap.get(sig)!.push({
        ...t,
        _utCount: utCountMap.get(String(t.id)) || 0,
        _tpCount: tpCountMap.get(String(t.id)) || 0,
        _tsCount: tsCountMap.get(String(t.id)) || 0,
      });
    }

    const auditGroups: TurmaAuditGroup[] = [];
    const ambiguousGroups: any[] = [];

    for (const [sig, members] of groupsMap.entries()) {
      if (members.length === 1) {
        continue; // No duplicate
      }

      // We have duplicates! Rank candidates deterministically
      // Criteria:
      // 1. Most legitimate links (usuario_turmas + turma_professores)
      // 2. Not starting with 'sched-' (prefer canonical numeric ID over synthetic prefix)
      // 3. Most complete fields (professor_id, instrutor_id, dias, horario)
      // 4. Oldest created_at
      const sorted = [...members].sort((a, b) => {
        const linksA = (a._utCount || 0) + (a._tpCount || 0);
        const linksB = (b._utCount || 0) + (b._tpCount || 0);
        if (linksB !== linksA) return linksB - linksA;

        // Prefer numeric ID without 'sched-' prefix
        const aIsSched = String(a.id).startsWith('sched-');
        const bIsSched = String(b.id).startsWith('sched-');
        if (aIsSched !== bIsSched) return aIsSched ? 1 : -1;

        // Completeness
        let compA = 0;
        let compB = 0;
        if (a.professor_id || a.raw_turma?.professorId) compA++;
        if (a.instrutor_id || a.raw_turma?.instrutorId) compA++;
        if (a.dias) compA++;
        if (a.modulo) compA++;
        if (b.professor_id || b.raw_turma?.professorId) compB++;
        if (b.instrutor_id || b.raw_turma?.instrutorId) compB++;
        if (b.dias) compB++;
        if (b.modulo) compB++;
        if (compB !== compA) return compB - compA;

        // Oldest created_at
        const dateA = new Date(a.created_at || 0).getTime();
        const dateB = new Date(b.created_at || 0).getTime();
        return dateA - dateB;
      });

      const canonical = sorted[0];
      const duplicates = sorted.slice(1);

      let usuarioTurmasToMigrate = 0;
      let turmaProfessoresToMigrate = 0;
      let trainingSchedulesToMigrate = 0;

      for (const d of duplicates) {
        usuarioTurmasToMigrate += d._utCount || 0;
        turmaProfessoresToMigrate += d._tpCount || 0;
        trainingSchedulesToMigrate += d._tsCount || 0;
      }

      auditGroups.push({
        signature: sig,
        nomeNormalizado: normalizeTurmaName(canonical.nome),
        diasNormalizado: normalizeDaysSignature(canonical.dias || canonical.raw_turma?.dias),
        horarioNormalizado: normalizeTimeSignature(canonical.horario),
        totalRecords: members.length,
        canonicalId: String(canonical.id),
        canonicalRecord: canonical,
        duplicateIds: duplicates.map((d) => String(d.id)),
        duplicateRecords: duplicates,
        linksToMigrate: {
          usuarioTurmas: usuarioTurmasToMigrate,
          turmaProfessores: turmaProfessoresToMigrate,
          trainingSchedules: trainingSchedulesToMigrate,
          checkins: 0,
          justificativas: 0,
        },
      });
    }

    console.log(`Grupos de duplicidade encontrados: ${auditGroups.length}`);
    for (const g of auditGroups) {
      console.log(`------------------------------------------------------`);
      console.log(`GRUPO: ${g.signature}`);
      console.log(`  Nome Canônico: "${g.canonicalRecord.nome}" | Horário: ${g.canonicalRecord.horario} | Dias: ${g.canonicalRecord.dias || g.canonicalRecord.raw_turma?.diaSemana}`);
      console.log(`  Responsáveis: Prof=${g.canonicalRecord.professor || g.canonicalRecord.professor_id || 'Nenhum'}, Inst=${g.canonicalRecord.instrutor_nome || g.canonicalRecord.instrutor_id || 'Nenhum'}`);
      console.log(`  CANÔNICO ESCOLHIDO: ID=${g.canonicalId} (Alunos: ${g.canonicalRecord._utCount}, Profs: ${g.canonicalRecord._tpCount}, Criado: ${g.canonicalRecord.created_at})`);
      console.log(`  DUPLICATAS A CONSOLIDAR/REMOVER: [${g.duplicateIds.join(', ')}]`);
      for (const d of g.duplicateRecords) {
        console.log(`    -> ID=${d.id} (Alunos=${d._utCount}, Profs=${d._tpCount}, Criado=${d.created_at})`);
      }
      console.log(`  Vínculos a migrar para ${g.canonicalId}:`);
      console.log(`    usuario_turmas: ${g.linksToMigrate.usuarioTurmas}`);
      console.log(`    turma_professores: ${g.linksToMigrate.turmaProfessores}`);
      console.log(`    training_schedules: ${g.linksToMigrate.trainingSchedules}`);
    }

    if (dryRun) {
      console.log(`\n[DRY-RUN CONCLUÍDO] Nenhuma alteração foi persistida no banco.`);
      console.log(`Para aplicar a consolidação e exclusão definitiva, execute com --apply.\n`);
      return { auditGroups, applied: false };
    }

    // APPLY MODE
    console.log(`\n======================================================`);
    console.log(`INICIANDO APLICAÇÃO DA CONSOLIDAÇÃO...`);
    console.log(`======================================================\n`);

    await client.query('BEGIN');

    let migratedUtCount = 0;
    let deletedUtDuplicates = 0;
    let migratedTpCount = 0;
    let deletedTpDuplicates = 0;
    let deletedTurmasCount = 0;

    for (const g of auditGroups) {
      const canonicalId = g.canonicalId;

      for (const dupId of g.duplicateIds) {
        // 1. Migrate usuario_turmas
        const utRows = await client.query(
          `SELECT id, usuario_id FROM usuario_turmas WHERE turma_id = $1`,
          [dupId]
        );
        for (const ut of utRows.rows) {
          // Check if canonical already has this student
          const existing = await client.query(
            `SELECT id FROM usuario_turmas WHERE usuario_id = $1 AND turma_id = $2`,
            [ut.usuario_id, canonicalId]
          );
          if (existing.rows.length === 0) {
            await client.query(
              `UPDATE usuario_turmas SET turma_id = $1 WHERE id = $2`,
              [canonicalId, ut.id]
            );
            migratedUtCount++;
          } else {
            // Already enrolled in canonical; remove redundant duplicate link
            await client.query(`DELETE FROM usuario_turmas WHERE id = $1`, [ut.id]);
            deletedUtDuplicates++;
          }
        }

        // 2. Migrate turma_professores
        const tpRows = await client.query(
          `SELECT id, professor_id, cargo, is_principal FROM turma_professores WHERE turma_id = $1`,
          [dupId]
        );
        for (const tp of tpRows.rows) {
          const existing = await client.query(
            `SELECT id FROM turma_professores WHERE professor_id = $1 AND turma_id = $2`,
            [tp.professor_id, canonicalId]
          );
          if (existing.rows.length === 0) {
            await client.query(
              `UPDATE turma_professores SET turma_id = $1 WHERE id = $2`,
              [canonicalId, tp.id]
            );
            migratedTpCount++;
          } else {
            await client.query(`DELETE FROM turma_professores WHERE id = $1`, [tp.id]);
            deletedTpDuplicates++;
          }
        }

        // 3. Migrate training_schedules: if any training_schedule references dupId as turma_id
        await client.query(
          `UPDATE training_schedules SET turma_id = $1 WHERE turma_id = $2`,
          [canonicalId, dupId]
        );

        // Also if training_schedules has an entry with id = dupId, delete it or harmonize it
        // Check if there is already a schedule for canonicalId
        const existingSched = await client.query(
          `SELECT id FROM training_schedules WHERE turma_id = $1 OR id = $1 OR id = $2`,
          [canonicalId, `sched-${canonicalId}`]
        );
        if (existingSched.rows.length > 0) {
          // Remove orphan duplicate schedule if it has id = dupId
          await client.query(
            `DELETE FROM training_schedules WHERE id = $1`,
            [dupId]
          );
        }

        // 4. Migrate checkins, aulas_canceladas, aulas_experimentais if referencing dupId
        await client.query(`UPDATE checkins SET turma_id = $1 WHERE turma_id = $2`, [canonicalId, dupId]);
        await client.query(`UPDATE aulas_canceladas SET turma_id = $1 WHERE turma_id = $2`, [canonicalId, dupId]);
        await client.query(`UPDATE aulas_experimentais SET turma_id = $1 WHERE turma_id = $2`, [canonicalId, dupId]);

        // 5. Update raw_student jsonb references
        await client.query(`
          UPDATE alunos 
          SET raw_student = jsonb_set(raw_student, '{turmaId}', to_jsonb($1::text))
          WHERE raw_student->>'turmaId' = $2
        `, [canonicalId, dupId]).catch(() => {});

        // 6. Delete the duplicate turma record from turmas table
        const delRes = await client.query(`DELETE FROM turmas WHERE id = $1`, [dupId]);
        deletedTurmasCount += delRes.rowCount || 0;
        console.log(`  -> Excluída turma duplicada ID='${dupId}', canônica mantida ID='${canonicalId}'`);
      }
    }

    // Harmonize training_schedules table so each canonical turma has its schedule properly set
    const remainingTurmas = await client.query(`SELECT * FROM turmas ORDER BY id`);
    for (const t of remainingTurmas.rows) {
      const raw = t.raw_turma || {};
      const schedId = `sched-${t.id}`;
      // Ensure schedule exists for this canonical turma
      const schedExists = await client.query(
        `SELECT id FROM training_schedules WHERE turma_id = $1 OR id = $1 OR id = $2`,
        [String(t.id), schedId]
      );
      if (schedExists.rows.length === 0) {
        await client.query(`
          INSERT INTO training_schedules (id, turma_id, dia_semana, horario_inicio, disciplina, professor, professor_id, instrutor_id, instrutor_nome, raw_schedule)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `, [
          schedId,
          String(t.id),
          t.dias || raw.diaSemana || 'Segunda a Sexta',
          t.horario || '19:00',
          t.nome,
          t.professor || raw.professorNome || null,
          t.professor_id ? String(t.professor_id) : null,
          t.instrutor_id ? String(t.instrutor_id) : null,
          t.instrutor_nome || null,
          JSON.stringify({
            id: schedId,
            turmaId: String(t.id),
            diaSemana: t.dias || raw.diaSemana || 'Segunda a Sexta',
            horario: t.horario || '19:00',
            nomeTurma: t.nome,
            disciplina: t.nome,
            professor: t.professor || raw.professorNome,
            professorId: t.professor_id,
            instrutorId: t.instrutor_id,
            instrutorNome: t.instrutor_nome,
            status: 'confirmado',
          })
        ]);
        console.log(`  -> Criado/sincronizado schedule para turma canônica ID=${t.id}`);
      }
    }

    await client.query('COMMIT');

    console.log(`\n======================================================`);
    console.log(`RESULTADO DA APLICAÇÃO:`);
    console.log(`  Turmas duplicadas excluídas: ${deletedTurmasCount}`);
    console.log(`  Vínculos usuario_turmas migrados: ${migratedUtCount}`);
    console.log(`  Vínculos usuario_turmas duplicados removidos: ${deletedUtDuplicates}`);
    console.log(`  Vínculos turma_professores migrados: ${migratedTpCount}`);
    console.log(`  Vínculos turma_professores duplicados removidos: ${deletedTpDuplicates}`);
    console.log(`  Turmas legítimas remanescentes: ${remainingTurmas.rows.length}`);
    console.log(`======================================================\n`);

    return { auditGroups, applied: true, deletedTurmasCount };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('ERRO na reconciliação de turmas:', err);
    throw err;
  } finally {
    client.release();
  }
}

// CLI Execution
if (import.meta.url === `file://${process.argv[1]}`) {
  const isApply = process.argv.includes('--apply');
  auditTurmas(!isApply)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
