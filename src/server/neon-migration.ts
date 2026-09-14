import { createPool } from '../../api/_lib/db.js';
import { ensureTablesCreated } from '../../api/_lib/ensure-schema.js';
import pkg from 'pg';
const { Pool } = pkg;

export const NEON_CONNECTION_STRING = 
  process.env.NEON_DATABASE_URL || 
  "postgresql://neondb_owner:npg_CjRZNX6Iz1Mk@ep-plain-mouse-ayk3tcnz-pooler.c-5.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

export interface MigrationTableResult {
  tableName: string;
  sourceCount: number;
  targetCount: number;
  match: boolean;
  error?: string;
}

export interface MigrationSummary {
  startedAt: string;
  finishedAt: string;
  totalTables: number;
  successfulTables: number;
  failedTables: number;
  totalSourceRows: number;
  totalTargetRows: number;
  results: MigrationTableResult[];
  errors: { tableName: string; error: string }[];
}

// Recommended topological order for dependency preservation
const ORDERED_TABLES = [
  'users',
  'alunos',
  'professores',
  'turmas',
  'usuario_turmas',
  'turma_professores',
  'training_schedules',
  'carteirinhas',
  'carteirinha_logs',
  'checkin_locations',
  'checkins',
  'presencas',
  'justificativas_faltas',
  'justificativas_faltas_professor',
  'aulas_experimentais',
  'aulas_canceladas',
  'certificados',
  'provas_enviadas',
  'contratos_oficiais',
  'contrato_aceites',
  'digital_contracts',
  'user_digital_documents',
  'student_documents',
  'student_document_files',
  'notificacoes',
  'publicidades',
  'noticias',
  'videos',
  'live_streams',
  'campeonatos',
  'campeonato_inscricoes',
  'audit_logs',
  'health_records',
  'anti_evasion_alerts',
  'timeline_events',
  'teacher_ai_analyses',
  'student_goals',
  'student_achievements',
  'crm_interactions',
  'backup_records',
  'system_configs',
  'calendar_events',
  'contacts',
  'evaluation_cycles',
  'evaluation_settings',
  'student_evaluations',
  'mensalidades_alunos',
  'gratificacoes_recompensas',
  'resgates_recompensas',
  'metas_alunos',
  'conquistas_alunos',
  'historico_medalhas',
  'xp_ledger',
  'categorias_financeiras',
  'centros_custo',
  'concessoes_financeiras',
  'despesas',
  'pagamentos_registros',
  'password_resets',
  'planos_treino',
  'sessions',
  'teste',
  'backup_history',
  '_backup_gamificacao_orphans_20260910',
];

export async function runMigration(onProgress?: (msg: string) => void): Promise<MigrationSummary> {
  const log = (msg: string) => {
    console.log(`[CloudSQL -> Neon Migration] ${msg}`);
    if (onProgress) onProgress(msg);
  };

  const startedAt = new Date().toISOString();
  log(`Starting migration process at ${startedAt}`);

  const sourcePool = createPool();
  const targetPool = new Pool({
    connectionString: NEON_CONNECTION_STRING,
    ssl: { rejectUnauthorized: false },
    max: 10,
    connectionTimeoutMillis: 15000,
  });

  const results: MigrationTableResult[] = [];
  const errors: { tableName: string; error: string }[] = [];

  try {
    // 1. Ensure initial schema & tables on Neon
    log('Step 1: Running ensureTablesCreated on Neon...');
    await ensureTablesCreated(targetPool);
    log('ensureTablesCreated on Neon completed.');

    // 2. Fetch all public tables from Cloud SQL
    const sourceTablesRes = await sourcePool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name;
    `);
    const allSourceTables = sourceTablesRes.rows.map(r => r.table_name);
    log(`Found ${allSourceTables.length} tables in Cloud SQL.`);

    // 3. Check for any missing tables in Neon and create them
    const targetTablesRes = await targetPool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
    `);
    const existingTargetTables = new Set(targetTablesRes.rows.map(r => r.table_name));

    for (const tableName of allSourceTables) {
      if (!existingTargetTables.has(tableName)) {
        log(`Creating missing table "${tableName}" on Neon...`);
        await cloneTableStructure(sourcePool, targetPool, tableName);
        existingTargetTables.add(tableName);
      }
    }

    // 3.1. Synchronize columns across ALL tables to ensure any schema extensions in Cloud SQL exist in Neon
    log('Step 1.1: Synchronizing columns between Cloud SQL and Neon for all tables...');
    for (const tableName of allSourceTables) {
      await syncTableColumns(sourcePool, targetPool, tableName, log);
    }
    log('All table columns synchronized.');

    // 4. Temporarily drop FK constraints on Neon to allow clean, unblocked insertion
    log('Step 2: Detecting and temporarily dropping Foreign Key constraints on Neon...');
    const droppedConstraints = await dropAllForeignKeys(targetPool);
    log(`Dropped ${droppedConstraints.length} FK constraints on Neon for the migration duration.`);

    // 5. Disable triggers on Neon for users table if present
    try {
      await targetPool.query('ALTER TABLE users DISABLE TRIGGER trg_protect_master_admin_users;');
      log('Disabled trg_protect_master_admin_users trigger on Neon.');
    } catch (e: any) {
      // Trigger may not exist or already disabled
    }

    // 6. Build the processing order (ordered tables first, then any remaining tables)
    const tablesToMigrate: string[] = [];
    for (const t of ORDERED_TABLES) {
      if (allSourceTables.includes(t)) {
        tablesToMigrate.push(t);
      }
    }
    for (const t of allSourceTables) {
      if (!tablesToMigrate.includes(t)) {
        tablesToMigrate.push(t);
      }
    }

    log(`Step 3: Migrating data for ${tablesToMigrate.length} tables in sequence...`);

    // 7. Migrate data table by table
    for (const tableName of tablesToMigrate) {
      try {
        log(`--- Processing table: ${tableName} ---`);
        
        // Count in source
        const srcCountRes = await sourcePool.query(`SELECT COUNT(*) AS c FROM "${tableName}";`);
        const sourceCount = parseInt(srcCountRes.rows[0].c, 10);

        if (sourceCount === 0) {
          // Truncate target just in case
          await targetPool.query(`TRUNCATE TABLE "${tableName}" CASCADE;`);
          log(`Table ${tableName}: 0 rows in Cloud SQL. Target truncated.`);
          results.push({
            tableName,
            sourceCount: 0,
            targetCount: 0,
            match: true
          });
          continue;
        }

        // Fetch column information from source
        const colsRes = await sourcePool.query(`
          SELECT column_name, data_type, udt_name 
          FROM information_schema.columns 
          WHERE table_schema = 'public' AND table_name = $1
          ORDER BY ordinal_position;
        `, [tableName]);
        const columns = colsRes.rows.map(r => r.column_name);
        const jsonCols = new Set(
          colsRes.rows.filter(r => r.data_type === 'json' || r.data_type === 'jsonb' || r.udt_name === 'json' || r.udt_name === 'jsonb').map(r => r.column_name)
        );

        // Truncate target table
        await targetPool.query(`TRUNCATE TABLE "${tableName}" CASCADE;`);

        // Fetch data from source in batches of 500
        const batchSize = 500;
        let offset = 0;
        let totalInserted = 0;

        while (offset < sourceCount) {
          const rowsRes = await sourcePool.query(`
            SELECT * FROM "${tableName}" 
            LIMIT ${batchSize} OFFSET ${offset};
          `);
          const rows = rowsRes.rows;
          if (rows.length === 0) break;

          // Build batch insert query
          const colList = columns.map(c => `"${c}"`).join(', ');
          const valuePlaceholders: string[] = [];
          const queryParams: any[] = [];
          let paramIdx = 1;

          for (const row of rows) {
            const rowPlaceholders: string[] = [];
            for (const col of columns) {
              rowPlaceholders.push(`$${paramIdx++}`);
              let val = row[col];
              if (val !== null && val !== undefined && jsonCols.has(col)) {
                val = JSON.stringify(val);
              }
              queryParams.push(val);
            }
            valuePlaceholders.push(`(${rowPlaceholders.join(', ')})`);
          }

          const insertSql = `
            INSERT INTO "${tableName}" (${colList})
            VALUES ${valuePlaceholders.join(',\n')};
          `;

          await targetPool.query(insertSql, queryParams);
          totalInserted += rows.length;
          offset += rows.length;
          log(`  [${tableName}] Inserted ${totalInserted}/${sourceCount} rows...`);
        }

        // Verify count on target
        const tgtCountRes = await targetPool.query(`SELECT COUNT(*) AS c FROM "${tableName}";`);
        const targetCount = parseInt(tgtCountRes.rows[0].c, 10);
        const match = sourceCount === targetCount;

        log(`Table ${tableName} complete: Cloud SQL=${sourceCount} | Neon=${targetCount} | Match=${match}`);
        results.push({
          tableName,
          sourceCount,
          targetCount,
          match
        });

      } catch (err: any) {
        const errorMsg = err?.message || String(err);
        log(`ERROR migrating table "${tableName}": ${errorMsg}`);
        errors.push({ tableName, error: errorMsg });

        // Get count on target anyway to report
        let targetCount = -1;
        try {
          const tgt = await targetPool.query(`SELECT COUNT(*) AS c FROM "${tableName}";`);
          targetCount = parseInt(tgt.rows[0].c, 10);
        } catch {}

        let sourceCount = -1;
        try {
          const src = await sourcePool.query(`SELECT COUNT(*) AS c FROM "${tableName}";`);
          sourceCount = parseInt(src.rows[0].c, 10);
        } catch {}

        results.push({
          tableName,
          sourceCount,
          targetCount,
          match: false,
          error: errorMsg
        });
      }
    }

    // 8. Reset sequences for all SERIAL / BIGSERIAL primary keys on Neon
    log('Step 4: Synchronizing sequences on Neon...');
    await synchronizeSequences(targetPool);
    log('Sequences synchronized.');

    // 9. Re-enable triggers on Neon
    try {
      await targetPool.query('ALTER TABLE users ENABLE TRIGGER trg_protect_master_admin_users;');
      log('Re-enabled trg_protect_master_admin_users trigger on Neon.');
    } catch (e: any) {
      log(`Trigger re-enable notice: ${e.message}`);
    }

    // 10. Re-add dropped Foreign Key constraints on Neon
    log('Step 5: Restoring Foreign Key constraints on Neon...');
    const restoredCount = await restoreForeignKeys(targetPool, droppedConstraints);
    log(`Restored ${restoredCount}/${droppedConstraints.length} FK constraints on Neon.`);

  } finally {
    await sourcePool.end();
    await targetPool.end();
  }

  const finishedAt = new Date().toISOString();
  const successfulTables = results.filter(r => r.match && !r.error).length;
  const failedTables = results.filter(r => !r.match || !!r.error).length;
  const totalSourceRows = results.reduce((acc, r) => acc + (r.sourceCount > 0 ? r.sourceCount : 0), 0);
  const totalTargetRows = results.reduce((acc, r) => acc + (r.targetCount > 0 ? r.targetCount : 0), 0);

  log(`Migration finished at ${finishedAt}. Success: ${successfulTables}/${results.length} tables, Failures: ${failedTables}`);

  return {
    startedAt,
    finishedAt,
    totalTables: results.length,
    successfulTables,
    failedTables,
    totalSourceRows,
    totalTargetRows,
    results,
    errors
  };
}

/**
 * Clones a table structure from source to target when it does not exist in target.
 */
async function cloneTableStructure(sourcePool: any, targetPool: any, tableName: string) {
  const colRes = await sourcePool.query(`
    SELECT 
      column_name, 
      data_type, 
      udt_name,
      is_nullable, 
      column_default, 
      character_maximum_length
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = $1
    ORDER BY ordinal_position;
  `, [tableName]);

  const pkRes = await sourcePool.query(`
    SELECT kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
    WHERE tc.constraint_type = 'PRIMARY KEY' 
      AND tc.table_schema = 'public' 
      AND tc.table_name = $1;
  `, [tableName]);

  const pkCols = pkRes.rows.map((r: any) => `"${r.column_name}"`);

  const colDefs: string[] = [];
  for (const c of colRes.rows) {
    let typeDef = c.data_type;
    if (c.data_type === 'USER-DEFINED') {
      typeDef = c.udt_name;
    } else if (c.data_type === 'character varying') {
      typeDef = c.character_maximum_length ? `VARCHAR(${c.character_maximum_length})` : 'VARCHAR';
    } else if (c.data_type === 'timestamp without time zone') {
      typeDef = 'TIMESTAMP';
    } else if (c.data_type === 'timestamp with time zone') {
      typeDef = 'TIMESTAMPTZ';
    } else if (c.data_type === 'ARRAY') {
      typeDef = `${c.udt_name.replace(/^_/, '')}[]`;
    }

    // Check serial
    let isSerial = false;
    if (c.column_default && c.column_default.includes('nextval(')) {
      if (c.data_type === 'integer') {
        typeDef = 'SERIAL';
        isSerial = true;
      } else if (c.data_type === 'bigint') {
        typeDef = 'BIGSERIAL';
        isSerial = true;
      }
    }

    let colLine = `"${c.column_name}" ${typeDef}`;
    if (c.is_nullable === 'NO' && !isSerial) {
      colLine += ' NOT NULL';
    }
    if (c.column_default && !isSerial && !c.column_default.includes('nextval(')) {
      colLine += ` DEFAULT ${c.column_default}`;
    }
    colDefs.push(colLine);
  }

  if (pkCols.length > 0) {
    colDefs.push(`PRIMARY KEY (${pkCols.join(', ')})`);
  }

  const createSql = `
    CREATE TABLE IF NOT EXISTS "${tableName}" (
      ${colDefs.join(',\n      ')}
    );
  `;
  await targetPool.query(createSql);
}

interface DroppedFK {
  tableName: string;
  constraintName: string;
  columnName: string;
  foreignTable: string;
  foreignColumn: string;
  deleteRule: string;
}

async function dropAllForeignKeys(pool: any): Promise<DroppedFK[]> {
  const fkQuery = `
    SELECT
      tc.table_name, 
      tc.constraint_name,
      kcu.column_name, 
      ccu.table_name AS foreign_table_name,
      ccu.column_name AS foreign_column_name,
      rc.delete_rule
    FROM information_schema.table_constraints AS tc 
    JOIN information_schema.key_column_usage AS kcu
      ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
    JOIN information_schema.constraint_column_usage AS ccu
      ON ccu.constraint_name = tc.constraint_name
      AND ccu.table_schema = tc.table_schema
    JOIN information_schema.referential_constraints AS rc
      ON rc.constraint_name = tc.constraint_name
    WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public';
  `;

  const res = await pool.query(fkQuery);
  const dropped: DroppedFK[] = [];

  for (const r of res.rows) {
    try {
      await pool.query(`ALTER TABLE "${r.table_name}" DROP CONSTRAINT IF EXISTS "${r.constraint_name}";`);
      dropped.push({
        tableName: r.table_name,
        constraintName: r.constraint_name,
        columnName: r.column_name,
        foreignTable: r.foreign_table_name,
        foreignColumn: r.foreign_column_name,
        deleteRule: r.delete_rule,
      });
    } catch (e: any) {
      console.warn(`Could not drop FK ${r.constraint_name}: ${e.message}`);
    }
  }

  return dropped;
}

async function restoreForeignKeys(pool: any, fks: DroppedFK[]): Promise<number> {
  let restored = 0;
  for (const fk of fks) {
    try {
      const onDel = fk.deleteRule && fk.deleteRule !== 'NO ACTION' ? `ON DELETE ${fk.deleteRule}` : '';
      // We add constraint NOT VALID so any historic orphans do not block constraint recreation, then validate
      await pool.query(`
        ALTER TABLE "${fk.tableName}" 
        ADD CONSTRAINT "${fk.constraintName}" 
        FOREIGN KEY ("${fk.columnName}") 
        REFERENCES "${fk.foreignTable}" ("${fk.foreignColumn}") ${onDel} NOT VALID;
      `);
      try {
        await pool.query(`ALTER TABLE "${fk.tableName}" VALIDATE CONSTRAINT "${fk.constraintName}";`);
      } catch (valErr: any) {
        console.warn(`Constraint ${fk.constraintName} kept NOT VALID due to pre-existing data: ${valErr.message}`);
      }
      restored++;
    } catch (e: any) {
      console.warn(`Could not restore FK ${fk.constraintName}: ${e.message}`);
    }
  }
  return restored;
}

async function synchronizeSequences(pool: any) {
  const seqRes = await pool.query(`
    SELECT 
      t.relname AS table_name,
      a.attname AS column_name,
      s.relname AS sequence_name
    FROM pg_class s
    JOIN pg_depend d ON d.objid = s.oid
    JOIN pg_class t ON d.refobjid = t.oid
    JOIN pg_attribute a ON (d.refobjid = a.attrelid AND d.refobjsubid = a.attnum)
    WHERE s.relkind = 'S' AND t.relkind = 'r';
  `);

  for (const row of seqRes.rows) {
    const { table_name, column_name, sequence_name } = row;
    try {
      const q = `
        SELECT setval(
          '${sequence_name}'::regclass, 
          COALESCE((SELECT MAX("${column_name}") FROM "${table_name}"), 1)
        );
      `;
      await pool.query(q);
      console.log(`[Sequence Synced] ${sequence_name} for ${table_name}.${column_name}`);
    } catch (e: any) {
      console.warn(`Error syncing sequence ${sequence_name}: ${e.message}`);
    }
  }
}

async function syncTableColumns(sourcePool: any, targetPool: any, tableName: string, log?: (m: string) => void) {
  const sColsRes = await sourcePool.query(`
    SELECT column_name, data_type, udt_name, character_maximum_length, is_nullable, column_default
    FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = $1;
  `, [tableName]);

  const tColsRes = await targetPool.query(`
    SELECT column_name 
    FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = $1;
  `, [tableName]);

  const targetColSet = new Set(tColsRes.rows.map((r: any) => r.column_name));

  for (const c of sColsRes.rows) {
    if (!targetColSet.has(c.column_name)) {
      let typeDef = c.data_type;
      if (c.data_type === 'USER-DEFINED') {
        typeDef = c.udt_name;
      } else if (c.data_type === 'character varying') {
        typeDef = c.character_maximum_length ? `VARCHAR(${c.character_maximum_length})` : 'VARCHAR';
      } else if (c.data_type === 'timestamp without time zone') {
        typeDef = 'TIMESTAMP';
      } else if (c.data_type === 'timestamp with time zone') {
        typeDef = 'TIMESTAMPTZ';
      } else if (c.data_type === 'ARRAY') {
        typeDef = `${c.udt_name.replace(/^_/, '')}[]`;
      } else if (c.data_type === 'integer') {
        typeDef = 'INTEGER';
      } else if (c.data_type === 'bigint') {
        typeDef = 'BIGINT';
      } else if (c.data_type === 'real') {
        typeDef = 'REAL';
      } else if (c.data_type === 'text') {
        typeDef = 'TEXT';
      } else if (c.data_type === 'boolean') {
        typeDef = 'BOOLEAN';
      } else if (c.data_type === 'jsonb') {
        typeDef = 'JSONB';
      } else if (c.data_type === 'json') {
        typeDef = 'JSON';
      }

      if (log) log(`  [Schema Sync] Adding missing column "${c.column_name}" ${typeDef} to table "${tableName}" on Neon`);
      await targetPool.query(`ALTER TABLE "${tableName}" ADD COLUMN IF NOT EXISTS "${c.column_name}" ${typeDef};`);
    }
  }
}
