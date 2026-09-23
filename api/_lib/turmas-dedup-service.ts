import { pool } from './db.js';
import { getTurmaBusinessSignature, normalizeTurmaName } from './turma-dedup.js';

export interface TurmaDuplicateItem {
  id: string;
  nome: string;
  pontuacao: number;
  vinculosEncontrados: { tabela: string; quantidade: number }[];
  dadosCompletos: any; // snapshot completo da linha para backup/auditoria
}

export interface TurmaDuplicateGroup {
  assinatura: string;
  turmaCanonicaId: string;
  turmaCanonicaNome: string;
  pontuacaoCanonica: number;
  empateManual?: boolean;
  duplicatas: TurmaDuplicateItem[];
}

export interface TurmasDedupReport {
  timestamp: string;
  mode: 'DRY_RUN' | 'EXECUTE';
  totalTurmasAnalisadas: number;
  totalGruposDuplicados: number;
  totalDuplicatasEncontradas: number;
  empateManualDetectado: boolean;
  gruposDuplicados: TurmaDuplicateGroup[];
  alteracoesExecutadas?: {
    turmasRemovidas: number;
    vinculosMigrados: Record<string, number>;
  };
}

/**
 * Calcula a pontuação determinística para eleger a turma canônica.
 * Regra:
 * pontuacao = (linhas em turma_professores) * 1000
 *           + (linhas em usuario_turmas) * 10
 *           + (linhas em checkins) * 1
 *           + (1 se professorId OU instrutorId estiver preenchido, senão 0)
 */
export function calculateTurmaScore(
  t: any,
  counts: {
    tpCount: number;
    utCount: number;
    checkinsCount: number;
  }
): number {
  const raw = t.raw_turma || t.rawTurma || {};
  const hasProfOrInst =
    Boolean(t.professor_id || t.professorId || raw.professorId || t.instrutor_id || t.instrutorId || raw.instrutorId) ? 1 : 0;

  return counts.tpCount * 1000 + counts.utCount * 10 + counts.checkinsCount * 1 + hasProfOrInst;
}

export async function runTurmasDedupScan(mode: 'DRY_RUN' | 'EXECUTE'): Promise<TurmasDedupReport> {
  const client = await pool.connect();
  try {
    const timestamp = new Date().toISOString();

    // 1. Buscar todas as turmas
    const turmasRes = await client.query(`SELECT * FROM turmas ORDER BY id`);
    const allTurmas = turmasRes.rows;

    // 2. Coletar contagens de vínculos existentes
    const utRes = await client.query(`SELECT turma_id, count(*)::int as count FROM usuario_turmas GROUP BY turma_id`);
    const utCountMap = new Map<string, number>(utRes.rows.map((r) => [String(r.turma_id), r.count]));

    const tpRes = await client.query(`SELECT turma_id, count(*)::int as count FROM turma_professores GROUP BY turma_id`);
    const tpCountMap = new Map<string, number>(tpRes.rows.map((r) => [String(r.turma_id), r.count]));

    const chRes = await client.query(`SELECT turma_id, count(*)::int as count FROM checkins WHERE turma_id IS NOT NULL GROUP BY turma_id`);
    const chCountMap = new Map<string, number>(chRes.rows.map((r) => [String(r.turma_id), r.count]));

    const schedRes = await client.query(`SELECT turma_id, count(*)::int as count FROM training_schedules WHERE turma_id IS NOT NULL GROUP BY turma_id`);
    const schedCountMap = new Map<string, number>(schedRes.rows.map((r) => [String(r.turma_id), r.count]));

    const expRes = await client.query(`SELECT turma_id, count(*)::int as count FROM aulas_experimentais WHERE turma_id IS NOT NULL GROUP BY turma_id`);
    const expCountMap = new Map<string, number>(expRes.rows.map((r) => [String(r.turma_id), r.count]));

    const cancRes = await client.query(`SELECT turma_id, count(*)::int as count FROM aulas_canceladas WHERE turma_id IS NOT NULL GROUP BY turma_id`);
    const cancCountMap = new Map<string, number>(cancRes.rows.map((r) => [String(r.turma_id), r.count]));

    // Alunos e Users JSONB references
    const alunosRows = await client.query(`SELECT id, raw_student FROM alunos WHERE raw_student IS NOT NULL`);
    const usersRows = await client.query(`SELECT id, raw_user FROM users WHERE raw_user IS NOT NULL`);

    const alunoCountMap = new Map<string, number>();
    for (const a of alunosRows.rows) {
      let raw = a.raw_student;
      if (typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch { raw = {}; }
      }
      const tIds = new Set<string>();
      if (raw?.turmaId) tIds.add(String(raw.turmaId));
      if (Array.isArray(raw?.turmaIds)) {
        raw.turmaIds.forEach((id: any) => { if (id) tIds.add(String(id)); });
      }
      tIds.forEach((tid) => {
        alunoCountMap.set(tid, (alunoCountMap.get(tid) || 0) + 1);
      });
    }

    const userCountMap = new Map<string, number>();
    for (const u of usersRows.rows) {
      let raw = u.raw_user;
      if (typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch { raw = {}; }
      }
      const tIds = new Set<string>();
      if (raw?.turmaId) tIds.add(String(raw.turmaId));
      if (Array.isArray(raw?.turmaIds)) {
        raw.turmaIds.forEach((id: any) => { if (id) tIds.add(String(id)); });
      }
      tIds.forEach((tid) => {
        userCountMap.set(tid, (userCountMap.get(tid) || 0) + 1);
      });
    }

    // 3. Agrupar por assinatura de negócio usando getTurmaBusinessSignature()
    const groupsMap = new Map<string, any[]>();
    for (const t of allTurmas) {
      const raw = t.raw_turma || {};
      const sig = getTurmaBusinessSignature({
        nome: t.nome || raw.nome || raw.disciplina,
        dias: t.dias || raw.dias || raw.diaSemana || t.dia_semana,
        horario: t.horario || raw.horario,
      });

      if (!groupsMap.has(sig)) {
        groupsMap.set(sig, []);
      }
      groupsMap.get(sig)!.push(t);
    }

    // 4. Analisar grupos de duplicidade
    const gruposDuplicados: TurmaDuplicateGroup[] = [];
    let empateManualGlobal = false;
    let totalDuplicatasCount = 0;

    for (const [sig, turmasDoGrupo] of groupsMap.entries()) {
      if (turmasDoGrupo.length <= 1) {
        continue;
      }

      // Calcular pontuação de cada turma
      const scoredList = turmasDoGrupo.map((t) => {
        const idStr = String(t.id);
        const tpCount = tpCountMap.get(idStr) || 0;
        const utCount = utCountMap.get(idStr) || 0;
        const checkinsCount = chCountMap.get(idStr) || 0;
        const pontuacao = calculateTurmaScore(t, { tpCount, utCount, checkinsCount });

        return {
          turma: t,
          id: idStr,
          pontuacao,
          tpCount,
          utCount,
          checkinsCount,
          schedCount: schedCountMap.get(idStr) || 0,
          expCount: expCountMap.get(idStr) || 0,
          cancCount: cancCountMap.get(idStr) || 0,
          alunoCount: alunoCountMap.get(idStr) || 0,
          userCount: userCountMap.get(idStr) || 0,
        };
      });

      // Ordenar:
      // 1. Maior pontuação
      // 2. Data de criação mais antiga (createdAt)
      // 3. Menor ID lexicográfico
      let empateManualNoGrupo = false;

      scoredList.sort((a, b) => {
        if (b.pontuacao !== a.pontuacao) {
          return b.pontuacao - a.pontuacao;
        }

        const dateA = new Date(a.turma.created_at || a.turma.createdAt || 0).getTime();
        const dateB = new Date(b.turma.created_at || b.turma.createdAt || 0).getTime();
        if (dateA !== dateB) {
          return dateA - dateB;
        }

        // Empate perfeito em pontuação e data de criação:
        empateManualNoGrupo = true;
        empateManualGlobal = true;
        return a.id.localeCompare(b.id);
      });

      const canonicaItem = scoredList[0];
      const duplicatasItems = scoredList.slice(1);
      totalDuplicatasCount += duplicatasItems.length;

      const duplicatas: TurmaDuplicateItem[] = duplicatasItems.map((d) => {
        return {
          id: d.id,
          nome: d.turma.nome,
          pontuacao: d.pontuacao,
          vinculosEncontrados: [
            { tabela: 'usuario_turmas', quantidade: d.utCount },
            { tabela: 'turma_professores', quantidade: d.tpCount },
            { tabela: 'training_schedules', quantidade: d.schedCount },
            { tabela: 'checkins', quantidade: d.checkinsCount },
            { tabela: 'aulas_experimentais', quantidade: d.expCount },
            { tabela: 'aulas_canceladas', quantidade: d.cancCount },
            { tabela: 'alunos_raw', quantidade: d.alunoCount },
            { tabela: 'users_raw', quantidade: d.userCount },
          ],
          dadosCompletos: d.turma,
        };
      });

      gruposDuplicados.push({
        assinatura: sig,
        turmaCanonicaId: canonicaItem.id,
        turmaCanonicaNome: canonicaItem.turma.nome,
        pontuacaoCanonica: canonicaItem.pontuacao,
        empateManual: empateManualNoGrupo,
        duplicatas,
      });
    }

    const report: TurmasDedupReport = {
      timestamp,
      mode,
      totalTurmasAnalisadas: allTurmas.length,
      totalGruposDuplicados: gruposDuplicados.length,
      totalDuplicatasEncontradas: totalDuplicatasCount,
      empateManualDetectado: empateManualGlobal,
      gruposDuplicados,
    };

    // 5. Se modo EXECUTE: Executar migração e exclusão de forma transacional por grupo
    if (mode === 'EXECUTE' && gruposDuplicados.length > 0) {
      let turmasRemovidasTotal = 0;
      const vinculosMigrados: Record<string, number> = {
        usuario_turmas: 0,
        usuario_turmas_deduplicados: 0,
        turma_professores: 0,
        turma_professores_deduplicados: 0,
        training_schedules: 0,
        training_schedules_removidos: 0,
        checkins: 0,
        aulas_experimentais: 0,
        aulas_canceladas: 0,
        alunos_raw: 0,
        users_raw: 0,
      };

      for (const grupo of gruposDuplicados) {
        const canonicaId = grupo.turmaCanonicaId;
        const canonicaNome = grupo.turmaCanonicaNome;

        await client.query('BEGIN');
        try {
          for (const dup of grupo.duplicatas) {
            const dupId = dup.id;

            // 1. Migrar usuario_turmas
            const utRows = await client.query(
              `SELECT id, usuario_id FROM usuario_turmas WHERE turma_id = $1`,
              [dupId]
            );
            for (const ut of utRows.rows) {
              const existingLink = await client.query(
                `SELECT id FROM usuario_turmas WHERE usuario_id = $1 AND turma_id = $2`,
                [ut.usuario_id, canonicaId]
              );
              if (existingLink.rows.length === 0) {
                await client.query(
                  `UPDATE usuario_turmas SET turma_id = $1 WHERE id = $2`,
                  [canonicaId, ut.id]
                );
                vinculosMigrados.usuario_turmas++;
              } else {
                // Já matriculado na turma canônica; remover vínculo duplicado redundante
                await client.query(`DELETE FROM usuario_turmas WHERE id = $1`, [ut.id]);
                vinculosMigrados.usuario_turmas_deduplicados++;
              }
            }

            // 2. Migrar turma_professores
            const tpRows = await client.query(
              `SELECT id, professor_id, cargo FROM turma_professores WHERE turma_id = $1`,
              [dupId]
            );
            for (const tp of tpRows.rows) {
              const existingTp = await client.query(
                `SELECT id FROM turma_professores WHERE turma_id = $1 AND professor_id = $2 AND cargo = $3`,
                [canonicaId, tp.professor_id, tp.cargo]
              );
              if (existingTp.rows.length === 0) {
                await client.query(
                  `UPDATE turma_professores SET turma_id = $1 WHERE id = $2`,
                  [canonicaId, tp.id]
                );
                vinculosMigrados.turma_professores++;
              } else {
                await client.query(`DELETE FROM turma_professores WHERE id = $1`, [tp.id]);
                vinculosMigrados.turma_professores_deduplicados++;
              }
            }

            // 3. Migrar training_schedules
            const schedUpdateRes = await client.query(
              `UPDATE training_schedules SET turma_id = $1 WHERE turma_id = $2`,
              [canonicaId, dupId]
            );
            vinculosMigrados.training_schedules += schedUpdateRes.rowCount || 0;

            // Remover schedule redundante que pertencia estritamente à duplicata
            const schedDelRes = await client.query(
              `DELETE FROM training_schedules WHERE (id = $1 OR id = $2) AND turma_id <> $3`,
              [`sched-${dupId}`, dupId, canonicaId]
            );
            vinculosMigrados.training_schedules_removidos += schedDelRes.rowCount || 0;

            // 4. Migrar checkins
            const chUpdateRes = await client.query(
              `UPDATE checkins SET turma_id = $1 WHERE turma_id = $2`,
              [canonicaId, dupId]
            );
            vinculosMigrados.checkins += chUpdateRes.rowCount || 0;

            // 5. Migrar aulas_experimentais
            const expUpdateRes = await client.query(
              `UPDATE aulas_experimentais SET turma_id = $1 WHERE turma_id = $2`,
              [canonicaId, dupId]
            );
            vinculosMigrados.aulas_experimentais += expUpdateRes.rowCount || 0;

            // 6. Migrar aulas_canceladas
            const cancUpdateRes = await client.query(
              `UPDATE aulas_canceladas SET turma_id = $1, turma_nome = $2 WHERE turma_id = $3`,
              [canonicaId, canonicaNome, dupId]
            );
            vinculosMigrados.aulas_canceladas += cancUpdateRes.rowCount || 0;

            // 7. Migrar alunos.raw_student
            const alunosToUpdate = await client.query(
              `SELECT id, raw_student FROM alunos WHERE raw_student::text LIKE $1`,
              [`%${dupId}%`]
            );
            for (const row of alunosToUpdate.rows) {
              let raw = row.raw_student;
              if (typeof raw === 'string') {
                try { raw = JSON.parse(raw); } catch { continue; }
              }
              if (!raw || typeof raw !== 'object') continue;

              let changed = false;
              if (raw.turmaId === dupId) {
                raw.turmaId = canonicaId;
                changed = true;
              }
              if (raw.turma === dupId) {
                raw.turma = canonicaNome;
                changed = true;
              }
              if (Array.isArray(raw.turmaIds) && raw.turmaIds.some((id: any) => String(id) === dupId)) {
                raw.turmaIds = Array.from(
                  new Set(raw.turmaIds.map((id: any) => (String(id) === dupId ? canonicaId : String(id))))
                );
                changed = true;
              }
              if (Array.isArray(raw.turmas) && raw.turmas.some((t: any) => String(t) === dupId || t === dup.nome)) {
                raw.turmas = Array.from(
                  new Set(raw.turmas.map((t: any) => (String(t) === dupId || t === dup.nome ? canonicaNome : String(t))))
                );
                changed = true;
              }

              if (changed) {
                await client.query(`UPDATE alunos SET raw_student = $1 WHERE id = $2`, [JSON.stringify(raw), row.id]);
                vinculosMigrados.alunos_raw++;
              }
            }

            // 8. Migrar users.raw_user
            const usersToUpdate = await client.query(
              `SELECT id, raw_user FROM users WHERE raw_user::text LIKE $1`,
              [`%${dupId}%`]
            );
            for (const row of usersToUpdate.rows) {
              let raw = row.raw_user;
              if (typeof raw === 'string') {
                try { raw = JSON.parse(raw); } catch { continue; }
              }
              if (!raw || typeof raw !== 'object') continue;

              let changed = false;
              if (raw.turmaId === dupId) {
                raw.turmaId = canonicaId;
                changed = true;
              }
              if (raw.turma === dupId) {
                raw.turma = canonicaNome;
                changed = true;
              }
              if (Array.isArray(raw.turmaIds) && raw.turmaIds.some((id: any) => String(id) === dupId)) {
                raw.turmaIds = Array.from(
                  new Set(raw.turmaIds.map((id: any) => (String(id) === dupId ? canonicaId : String(id))))
                );
                changed = true;
              }
              if (Array.isArray(raw.turmas) && raw.turmas.some((t: any) => String(t) === dupId || t === dup.nome)) {
                raw.turmas = Array.from(
                  new Set(raw.turmas.map((t: any) => (String(t) === dupId || t === dup.nome ? canonicaNome : String(t))))
                );
                changed = true;
              }

              if (changed) {
                await client.query(`UPDATE users SET raw_user = $1 WHERE id = $2`, [JSON.stringify(raw), row.id]);
                vinculosMigrados.users_raw++;
              }
            }

            // 9. Excluir a linha duplicada da tabela turmas
            const delRes = await client.query(`DELETE FROM turmas WHERE id = $1`, [dupId]);
            turmasRemovidasTotal += delRes.rowCount || 0;
          }

          // 10. Limpeza residual pós-migração: deduplicar pares que possam ter ficado em usuario_turmas e turma_professores
          await client.query(`
            DELETE FROM usuario_turmas a
            USING usuario_turmas b
            WHERE a.id > b.id
              AND a.usuario_id = b.usuario_id
              AND a.turma_id = b.turma_id
          `);

          await client.query(`
            DELETE FROM turma_professores a
            USING turma_professores b
            WHERE a.id > b.id
              AND a.turma_id = b.turma_id
              AND a.professor_id = b.professor_id
              AND a.cargo = b.cargo
          `);

          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        }
      }

      report.alteracoesExecutadas = {
        turmasRemovidas: turmasRemovidasTotal,
        vinculosMigrados,
      };
    }

    return report;
  } finally {
    client.release();
  }
}
