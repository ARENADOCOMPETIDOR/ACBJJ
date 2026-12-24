import pkg from 'pg';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { Pool } = pkg;

const RESET_TABLES = new Set([
  'presencas',
  'checkins',
  'justificativas_faltas',
  'justificativas_faltas_professor',
  'xp_ledger',
  'conquistas_alunos',
  'student_achievements',
  'metas_alunos',
  'student_goals',
  'historico_medalhas',
  'prova_tentativas',
  'student_evaluations',
  'evaluation_cycles',
  '_backup_gamificacao_orphans_20260910',
  'sessions',
  'password_resets',
]);

const RAW_ACADEMIC_HISTORY_KEYS = [
  'checkins',
  'presencas',
  'historicoProvas',
  'historicoMedalhas',
  'medalhasBronze',
  'medalhasOuro',
  'medalhasPrata',
  'mediaGeral',
  'notaAvaliacao',
  'pontosCompeticao',
  'xpTotal',
];

const RESET_CONFIG_ARRAY_KEYS = new Set(['presencas', 'registroPresencas', 'studentAchievements', 'studentGoals', 'provasEnviadas', 'antiEvasionAlerts']);

const EXAM_RESULT_KEYS = [
  'respostas',
  'notas',
  'pontuacaoTotal',
  'antifraudeFlags',
  'alunoId',
  'cicloId',
  'refazerLiberadoFlags',
];

const MAX_BATCH_BYTES = 400_000;
const MAX_BATCH_QUERIES = 75;

function quoteIdentifier(value: string): string {
  return '"' + value.replace(/"/g, '""') + '"';
}

export type MigrationSanitizerContext = {
  validUserUids?: Set<string>;
  studentUserUidById?: Map<string, string | null>;
  cardFixes?: { remapped: number; unresolved: number };
  auditFixes?: { oversizedProfilePhotosRemoved: number };
};

export function sanitizeMigrationRow(
  tableName: string,
  input: Record<string, any>,
  context: MigrationSanitizerContext = {},
) {
  const row = { ...input };

  if ((tableName === 'alunos' && row.raw_student && typeof row.raw_student === 'object') ||
      (tableName === 'users' && row.raw_user && typeof row.raw_user === 'object')) {
    const raw = { ...(tableName === 'alunos' ? row.raw_student : row.raw_user) };
    for (const key of RAW_ACADEMIC_HISTORY_KEYS) delete raw[key];
    if (tableName === 'alunos') row.raw_student = raw;
    else row.raw_user = raw;
  }

  if (tableName === 'system_configs' && RESET_CONFIG_ARRAY_KEYS.has(String(row.key || ''))) {
    row.value = [];
  }

  if (tableName === 'backup_records' && row.raw_backup && typeof row.raw_backup === 'object') {
    const backup = { ...row.raw_backup };
    for (const key of [
      'snapshots',
      'alunosAfetados',
      'notificacoesParaRemover',
      'justificativasParaRemover',
      'presencasParaRemover',
      'antiEvasionParaRemover',
    ]) delete backup[key];
    row.raw_backup = backup;
  }

  if (tableName === 'audit_logs' && row.raw_log && typeof row.raw_log === 'object') {
    const stripOversizedPhotos = (value: any): any => {
      if (Array.isArray(value)) return value.map(stripOversizedPhotos);
      if (!value || typeof value !== 'object') return value;
      const result: Record<string, any> = {};
      for (const [key, child] of Object.entries(value)) {
        if ((key === 'fotoPerfil' || key === 'foto_perfil') &&
            typeof child === 'string' && Buffer.byteLength(child, 'utf8') > 500_000) {
          result[key] = null;
          if (context.auditFixes) context.auditFixes.oversizedProfilePhotosRemoved += 1;
        } else {
          result[key] = stripOversizedPhotos(child);
        }
      }
      return result;
    };
    row.raw_log = stripOversizedPhotos(row.raw_log);
  }

  if (tableName === 'carteirinhas' && row.user_id !== null && row.user_id !== undefined) {
    const originalUserId = String(row.user_id);
    const validUserUids = context.validUserUids;
    if (validUserUids && !validUserUids.has(originalUserId)) {
      const mappedUid = context.studentUserUidById?.get(originalUserId) || null;
      const raw = row.raw_carteirinha && typeof row.raw_carteirinha === 'object'
        ? { ...row.raw_carteirinha }
        : null;
      if (mappedUid && validUserUids.has(mappedUid)) {
        row.user_id = mappedUid;
        if (raw && String(raw.userId || '') === originalUserId) raw.userId = mappedUid;
        if (context.cardFixes) context.cardFixes.remapped += 1;
      } else {
        // Keep this legacy orphan exactly as recorded. The source PostgreSQL
        // FK is NOT VALID, so D1 intentionally does not enforce it for old rows.
        if (context.cardFixes) context.cardFixes.unresolved += 1;
      }
      if (raw && mappedUid) row.raw_carteirinha = raw;
    }
  }

  if (tableName === 'provas_enviadas') {
    row.aluno_id = null;
    row.user_nome = null;
    row.nota = null;

    if (row.raw_prova && typeof row.raw_prova === 'object') {
      const exam = { ...row.raw_prova };
      for (const key of EXAM_RESULT_KEYS) delete exam[key];
      row.raw_prova = exam;
    }
  }

  return row;
}

function normalizeValue(value: any): any {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  if (typeof value === 'bigint') return value.toString();
  return value;
}

function buildInsertQuery(
  table: string,
  sourceRow: Record<string, any>,
  columns: string[],
  context: MigrationSanitizerContext,
  replaceExisting = false,
) {
  const clean = sanitizeMigrationRow(table, sourceRow, context);
  const params = columns.map((column) => normalizeValue(clean[column]));
  const placeholders = columns.map((_, index) => '?' + (index + 1)).join(', ');
  const conflictMode = replaceExisting ? 'INSERT OR REPLACE' : 'INSERT OR IGNORE';
  const sql = conflictMode + ' INTO ' + quoteIdentifier(table) +
    ' (' + columns.map(quoteIdentifier).join(', ') + ') VALUES (' + placeholders + ')';
  return { sql, params, method: 'run' as const };
}

async function d1Request(baseUrl: string, token: string, endpoint: string, payload?: unknown) {
  const response = await fetch(baseUrl.replace(/\/+$/, '') + '/' + endpoint.replace(/^\/+/, ''), {
    method: payload === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json',
      ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    cache: 'no-store',
  });

  const raw = await response.text();
  let parsed: any;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error('Resposta inválida do Worker D1 (HTTP ' + response.status + ').');
  }
  if (!response.ok || parsed?.success === false) {
    throw new Error(String(parsed?.error || 'Falha no Worker D1') + ' (HTTP ' + response.status + ')');
  }
  return parsed;
}

async function d1Query(baseUrl: string, token: string, sql: string, params: any[] = [], method: 'all' | 'get' | 'run' = 'all') {
  return d1Request(baseUrl, token, 'query', { sql, params, method });
}

function topologicalOrder(tables: string[], foreignKeys: Array<{ child_table: string; parent_table: string }>) {
  const tableSet = new Set(tables);
  const parents = new Map<string, Set<string>>();
  for (const table of tables) parents.set(table, new Set());
  for (const edge of foreignKeys) {
    if (tableSet.has(edge.child_table) && tableSet.has(edge.parent_table) && edge.child_table !== edge.parent_table) {
      parents.get(edge.child_table)!.add(edge.parent_table);
    }
  }

  const ordered: string[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (table: string) => {
    if (visited.has(table)) return;
    if (visiting.has(table)) throw new Error('Dependência circular entre tabelas: ' + table);
    visiting.add(table);
    for (const parent of parents.get(table) || []) visit(parent);
    visiting.delete(table);
    visited.add(table);
    ordered.push(table);
  };
  for (const table of tables) visit(table);
  return ordered;
}

async function sendBatch(baseUrl: string, token: string, queries: any[]) {
  let batch: any[] = [];
  let size = 0;

  const flush = async () => {
    if (!batch.length) return;
    await d1Request(baseUrl, token, 'batch', { queries: batch });
    batch = [];
    size = 0;
  };

  for (const query of queries) {
    const querySize = Buffer.byteLength(JSON.stringify(query), 'utf8') + 1;
    if (querySize > MAX_BATCH_BYTES) {
      throw new Error('Um registro excede o limite seguro de lote D1 (' + querySize + ' bytes).');
    }
    if (batch.length >= MAX_BATCH_QUERIES || size + querySize > MAX_BATCH_BYTES) await flush();
    batch.push(query);
    size += querySize;
  }
  await flush();
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  const resume = args.has('--resume');
  const sourceUrl = String(process.env.NEON_DATABASE_URL || '').trim();
  const baseUrl = String(process.env.ACBJJ_D1_API_URL || '').trim().replace(/\/+$/, '');
  const token = String(process.env.ACBJJ_D1_API_TOKEN || '').trim();

  if (!sourceUrl || !/^https:\/\//i.test(baseUrl) || token.length < 32) {
    throw new Error('Defina NEON_DATABASE_URL, ACBJJ_D1_API_URL e ACBJJ_D1_API_TOKEN no ambiente privado do servidor.');
  }
  if (args.has('--help')) {
    console.log('Uso: tsx scripts/migrate-neon-to-d1.ts [--apply] [--resume]');
    console.log('Sem --apply, executa somente prévia. --resume permite concluir lotes interrompidos.');
    return;
  }

  const sourceUrlObject = new URL(sourceUrl);
  const sslMode = sourceUrlObject.searchParams.get('sslmode');
  const pool = new Pool({
    connectionString: sourceUrl,
    ssl: sslMode === 'disable' ? false : { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 15000,
  });

  let sourceClient: any;
  try {
    sourceClient = await pool.connect();
    await sourceClient.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');

    const sourceTablesResult = await sourceClient.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name"
    );
    const sourceTables = sourceTablesResult.rows.map((r: any) => String(r.table_name));
    const schemaRows = await sourceClient.query(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position"
    );
    const sourceColumns = new Map<string, Set<string>>();
    for (const row of schemaRows.rows) {
      if (!sourceColumns.has(row.table_name)) sourceColumns.set(row.table_name, new Set());
      sourceColumns.get(row.table_name)!.add(row.column_name);
    }

    const sourceCredentialAudit = await sourceClient.query(`
      SELECT
        COUNT(*)::bigint AS users,
        COUNT(*) FILTER (WHERE raw_user ? 'senha')::bigint AS users_with_password,
        (SELECT COUNT(*)::bigint FROM public.alunos) AS alunos,
        (SELECT COUNT(*) FILTER (WHERE raw_student ? 'senha')::bigint FROM public.alunos) AS alunos_with_password
      FROM public.users
    `);
    const sourceExamAudit = await sourceClient.query(`
      SELECT
        COUNT(*)::bigint AS exams,
        COALESCE(SUM(CASE WHEN jsonb_typeof(raw_prova->'questoes')='array' THEN jsonb_array_length(raw_prova->'questoes') ELSE 0 END),0)::bigint AS questions
      FROM public.provas_enviadas
    `);

    const userUidRows = await sourceClient.query("SELECT uid FROM public.users WHERE uid IS NOT NULL");
    const validUserUids = new Set<string>(userUidRows.rows.map((r: any) => String(r.uid)));
    const studentLinkRows = await sourceClient.query("SELECT id, user_id FROM public.alunos");
    const studentUserUidById = new Map<string, string | null>(
      studentLinkRows.rows.map((r: any) => [String(r.id), r.user_id ? String(r.user_id) : null])
    );
    const cardFixes = { remapped: 0, cleared: 0 };
    const auditFixes = { oversizedProfilePhotosRemoved: 0 };
    const sanitizerContext = { validUserUids, studentUserUidById, cardFixes, auditFixes };

    const health = await d1Request(baseUrl, token, 'health');
    if (health?.ok !== true || health?.schemaAvailable !== true) {
      throw new Error('O health check do D1 não aprovou o esquema. Verifique missingTables/missingColumns antes de migrar.');
    }

    const destinationSchema = await d1Query(
      baseUrl,
      token,
      "SELECT m.name AS table_name, p.name AS column_name FROM sqlite_master AS m JOIN pragma_table_info(m.name) AS p WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%' ORDER BY m.name, p.cid"
    );
    const destinationColumns = new Map<string, Set<string>>();
    for (const row of destinationSchema.rowObjects || []) {
      if (!destinationColumns.has(row.table_name)) destinationColumns.set(row.table_name, new Set());
      destinationColumns.get(row.table_name)!.add(row.column_name);
    }

    const missingTables = sourceTables.filter((table) => !destinationColumns.has(table));
    const missingColumns: string[] = [];
    for (const table of sourceTables) {
      const target = destinationColumns.get(table);
      if (!target) continue;
      for (const column of sourceColumns.get(table) || []) {
        if (!target.has(column)) missingColumns.push(table + '.' + column);
      }
    }
    if (missingTables.length || missingColumns.length) {
      throw new Error('Estrutura incompatível. Tabelas ausentes: ' + missingTables.join(', ') + '; colunas ausentes: ' + missingColumns.join(', '));
    }

    const countQueries = sourceTables.map((table) => ({
      sql: 'SELECT COUNT(*) AS total FROM ' + quoteIdentifier(table),
      params: [],
      method: 'get',
    }));
    const sourceCountResults = new Map<string, number>();
    for (const table of sourceTables) {
      const result = await sourceClient.query('SELECT COUNT(*)::bigint AS total FROM public.' + quoteIdentifier(table));
      sourceCountResults.set(table, Number(result.rows[0]?.total || 0));
    }

    const targetCountsResult = await d1Request(baseUrl, token, 'batch', { queries: countQueries });
    const targetCountResults = new Map<string, number>();
    (targetCountsResult.results || []).forEach((result: any, index: number) => {
      targetCountResults.set(sourceTables[index], Number(result.rowObjects?.[0]?.total || 0));
    });

    const nonEmptyTables = [...targetCountResults.entries()].filter(([, count]) => count > 0);
    if (nonEmptyTables.length && !resume) {
      throw new Error('O D1 já contém dados. Para continuar uma importação interrompida, use --resume. Nenhuma linha foi alterada.');
    }
    for (const [table, targetCount] of nonEmptyTables) {
      if (targetCount > (sourceCountResults.get(table) || 0)) {
        throw new Error('A tabela ' + table + ' tem mais linhas no D1 que no Neon; interrompido para não sobrescrever dados.');
      }
    }

    const fkRows = await d1Query(
      baseUrl,
      token,
      "SELECT m.name AS child_table, fk.\"table\" AS parent_table FROM sqlite_master AS m JOIN pragma_foreign_key_list(m.name) AS fk WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%'"
    );
    const orderedTables = topologicalOrder(sourceTables, fkRows.rowObjects || []);
    const importTables = orderedTables.filter((table) => !RESET_TABLES.has(table));
    const resetCounts = sourceTables
      .filter((table) => RESET_TABLES.has(table))
      .map((table) => ({ table, sourceRows: sourceCountResults.get(table) || 0, destinationRows: targetCountResults.get(table) || 0 }));
    const dirtyResetTables = resetCounts.filter((entry) => entry.destinationRows > 0);
    if (dirtyResetTables.length) {
      throw new Error('Tabelas que deveriam iniciar zeradas já possuem dados no D1: ' + dirtyResetTables.map((entry) => entry.table + '=' + entry.destinationRows).join(', '));
    }

    const preflightMetrics = { maxBatchStatementBytes: 0, oversizedProfilePhotosRemoved: 0, cardLinksRemapped: 0, cardLinksCleared: 0 };
    const preflightContext = {
      validUserUids,
      studentUserUidById,
      cardFixes: { remapped: 0, unresolved: 0 },
      auditFixes: { oversizedProfilePhotosRemoved: 0 },
    };
    for (const table of importTables) {
      const result = await sourceClient.query('SELECT * FROM public.' + quoteIdentifier(table));
      for (const sourceRow of result.rows) {
        const columns = [...(sourceColumns.get(table) || [])];
        const query = buildInsertQuery(table, sourceRow, columns, preflightContext, resume);
        const queryBytes = Buffer.byteLength(JSON.stringify(query), 'utf8') + 1;
        preflightMetrics.maxBatchStatementBytes = Math.max(preflightMetrics.maxBatchStatementBytes, queryBytes);
        if (queryBytes > MAX_BATCH_BYTES) {
          throw new Error('Um registro sanitizado da tabela ' + table + ' excede o limite seguro de payload do Worker D1 (' + queryBytes + ' bytes). Nenhuma gravação foi iniciada.');
        }
      }
    }
    preflightMetrics.oversizedProfilePhotosRemoved = preflightContext.auditFixes.oversizedProfilePhotosRemoved;
    preflightMetrics.cardLinksRemapped = preflightContext.cardFixes.remapped;
    preflightMetrics.cardLinksCleared = preflightContext.cardFixes.cleared;

    console.log(JSON.stringify({
      mode: apply ? 'APPLY' : 'DRY_RUN',
      sourceTables: sourceTables.length,
      sourceColumns: schemaRows.rows.length,
      importTableCount: importTables.length,
      resetTables: resetCounts,
      nonEmptyDestinationTables: nonEmptyTables.length,
      sourceRowsToImport: importTables.reduce((sum, table) => sum + (sourceCountResults.get(table) || 0), 0),
      sourceRowsPreservedInNeon: [...sourceCountResults.values()].reduce((sum, count) => sum + count, 0),
      credentialPolicy: 'Preserva users.raw_user e alunos.raw_student; nenhuma senha é exibida ou transformada.',
      examPolicy: 'Preserva questões e configuração; remove respostas, notas, pontuação, antifraude e vínculo/nota do aluno.',
      cardLinkPolicy: 'Normaliza carteirinhas.user_id para users.uid quando vier apontando para alunos.id; preserva sem alteração os vínculos legados sem usuário válido, pois o FK original no PostgreSQL é NOT VALID.',
      duplicateHistoryPolicy: 'Zera caches JSON redundantes de presença/metas/conquistas/provas que já estão vazios na origem.',
      auditLogPolicy: 'Remove somente fotoPerfil/foto_perfil base64 acima de 500 KB de snapshots de auditoria; mantém os dados do evento e as fotos atuais nas tabelas de perfil.',
      backupPolicy: 'Preserva metadados de backup; remove snapshots embutidos do ciclo anterior para impedir a restauração acidental do histórico limpo.',
      preflightMetrics,
    }, null, 2));

    if (!apply) {
      console.log('Prévia concluída. Nenhuma linha foi gravada no D1.');
      return;
    }

    for (const table of importTables) {
      const result = await sourceClient.query('SELECT * FROM public.' + quoteIdentifier(table));
      const rows = result.rows;
      if (!rows.length) continue;

      const columns = [...(sourceColumns.get(table) || [])];
      const statements = rows.map((sourceRow: any) =>
        buildInsertQuery(table, sourceRow, columns, sanitizerContext, resume)
      );

      await sendBatch(baseUrl, token, statements);
      console.log('Tabela processada:', table, 'linhas de origem:', rows.length);
    }

    const finalCountQueries = importTables.map((table) => ({
      sql: 'SELECT COUNT(*) AS total FROM ' + quoteIdentifier(table),
      params: [],
      method: 'get',
    }));
    const finalCounts = await d1Request(baseUrl, token, 'batch', { queries: finalCountQueries });
    const mismatches: Array<{ table: string; expected: number; actual: number }> = [];
    (finalCounts.results || []).forEach((result: any, index: number) => {
      const table = importTables[index];
      const expected = sourceCountResults.get(table) || 0;
      const actual = Number(result.rowObjects?.[0]?.total || 0);
      if (actual !== expected) mismatches.push({ table, expected, actual });
    });
    if (mismatches.length) {
      throw new Error('Contagens não conferem após a importação: ' + JSON.stringify(mismatches));
    }

    const credentialAudit = await d1Query(
      baseUrl,
      token,
      "SELECT COUNT(*) AS users, SUM(CASE WHEN json_type(raw_user, '$.senha') IS NOT NULL THEN 1 ELSE 0 END) AS users_with_password, (SELECT COUNT(*) FROM alunos) AS alunos, (SELECT SUM(CASE WHEN json_type(raw_student, '$.senha') IS NOT NULL THEN 1 ELSE 0 END) FROM alunos) AS alunos_with_password FROM users"
    );
    const examAudit = await d1Query(
      baseUrl,
      token,
      "SELECT COUNT(*) AS exams, COALESCE(SUM(CASE WHEN json_type(raw_prova, '$.questoes')='array' THEN json_array_length(json_extract(raw_prova, '$.questoes')) ELSE 0 END),0) AS questions, COALESCE(SUM(CASE WHEN json_type(raw_prova, '$.respostas') IS NULL AND json_type(raw_prova, '$.notas') IS NULL AND nota IS NULL AND aluno_id IS NULL THEN 1 ELSE 0 END),0) AS clean_exam_rows FROM provas_enviadas"
    );
    const foreignKeyAudit = await d1Query(
      baseUrl,
      token,
      'SELECT * FROM pragma_foreign_key_check'
    );
    const foreignKeyViolations = foreignKeyAudit.rowObjects || [];
    if (foreignKeyViolations.length) {
      throw new Error('O D1 contém violações de chave estrangeira após a importação: ' + JSON.stringify(foreignKeyViolations.slice(0, 20)));
    }

    const resetCountQueries = resetCounts.map((entry) => ({
      sql: 'SELECT COUNT(*) AS total FROM ' + quoteIdentifier(entry.table),
      params: [],
      method: 'get',
    }));
    const resetAudit = resetCountQueries.length
      ? await d1Request(baseUrl, token, 'batch', { queries: resetCountQueries })
      : { results: [] };
    const resetTableViolations = (resetAudit.results || [])
      .map((result: any, index: number) => ({
        table: resetCounts[index].table,
        rows: Number(result.rowObjects?.[0]?.total || 0),
      }))
      .filter((entry: any) => entry.rows !== 0);

    const expectedCredentials = sourceCredentialAudit.rows[0] || {};
    const actualCredentials = credentialAudit.rowObjects?.[0] || {};
    const credentialsMatch =
      Number(actualCredentials.users || 0) === Number(expectedCredentials.users || 0) &&
      Number(actualCredentials.users_with_password || 0) === Number(expectedCredentials.users_with_password || 0) &&
      Number(actualCredentials.alunos || 0) === Number(expectedCredentials.alunos || 0) &&
      Number(actualCredentials.alunos_with_password || 0) === Number(expectedCredentials.alunos_with_password || 0);

    const expectedExams = sourceExamAudit.rows[0] || {};
    const actualExams = examAudit.rowObjects?.[0] || {};
    const examsMatch =
      Number(actualExams.exams || 0) === Number(expectedExams.exams || 0) &&
      Number(actualExams.questions || 0) === Number(expectedExams.questions || 0) &&
      Number(actualExams.clean_exam_rows || 0) === Number(expectedExams.exams || 0);

    if (!credentialsMatch) throw new Error('A conferência das contas/senhas no D1 não corresponde ao Neon.');
    if (!examsMatch) throw new Error('A conferência das provas/questões sem respostas antigas não corresponde à origem.');
    if (resetTableViolations.length) throw new Error('Algumas tabelas de histórico não ficaram vazias: ' + JSON.stringify(resetTableViolations));

    console.log(JSON.stringify({
      finalCountsVerified: mismatches.length === 0,
      credentialAudit: { ...actualCredentials, matchesNeon: credentialsMatch },
      examAudit: { ...actualExams, matchesNeonQuestions: examsMatch },
      resetTablesRemainEmpty: resetTableViolations.length === 0,
      foreignKeyViolations: foreignKeyViolations.length,
      cardLinksNormalized: cardFixes,
      oversizedAuditPhotosRemoved: auditFixes.oversizedProfilePhotosRemoved,
      sourceNeonModified: false,
    }, null, 2));
  } finally {
    if (sourceClient) {
      await sourceClient.query('ROLLBACK').catch(() => undefined);
      sourceClient.release();
    }
    await pool.end().catch(() => undefined);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error('[Neon → Cloudflare D1]', error?.message || String(error));
    process.exitCode = 1;
  });
}
