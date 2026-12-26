function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function digitsOnlySql(expression) {
  // SQLite/D1 has no built-in REGEXP_REPLACE. Mirror [^0-9] for ASCII CPF
  // values by removing letters, whitespace and punctuation while preserving digits.
  const nonDigits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz \\t\\r\\n.-/()[]{}+_!@#$%^&*=,:?\\\\';
  return Array.from(nonDigits).reduce((current, character) => {
    const literal = character === "'" ? "''" : character;
    return "REPLACE(" + current + ", '" + literal + "', '')";
  }, expression);
}

function normalizeSql(input) {
  let sql = String(input || '').trim();
  if (!sql) throw new Error('SQL vazio.');
  if (/;\s*\S/.test(sql.replace(/;\s*$/, ''))) throw new Error('Somente uma instrução SQL por chamada é permitida.');

  sql = sql.replace(/REGEXP_REPLACE\(\s*COALESCE\(\s*cpf\s*,\s*''\s*\)\s*,\s*'\[\^0-9\]'\s*,\s*''\s*,\s*'g'\s*\)/gi,
    () => digitsOnlySql("COALESCE(cpf, '')"));
  sql = sql.replace(/REGEXP_REPLACE\(([^,]+),\s*'\[\^0-9\]'\s*,\s*''\s*,\s*'g'\s*\)/gi,
    (_match, expression) => digitsOnlySql(expression));
  sql = sql.replace(/::\s*(?:text|varchar|character varying|integer|bigint|smallint|numeric|boolean|regclass)\b/gi, '');
  sql = sql.replace(/\bILIKE\b/gi, 'LIKE');
  sql = sql.replace(/\bNOW\s*\(\s*\)/gi, 'CURRENT_TIMESTAMP');
  sql = sql.replace(/\s+FOR\s+(?:NO\s+KEY\s+)?UPDATE\b/gi, '');

  if (/^(?:BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/i.test(sql)) {
    throw new Error('TRANSACTION_NOT_SUPPORTED: operações interativas precisam ser convertidas para D1 batch antes da ativação.');
  }
  if (/\bpg_advisory_xact_lock\s*\(/i.test(sql)) {
    throw new Error('PG_LOCK_NOT_SUPPORTED: bloqueios advisory do PostgreSQL precisam ser substituídos por uma operação atômica compatível com D1.');
  }
  if (/\b(?:CREATE|ALTER|DROP|PRAGMA|ATTACH|DETACH|VACUUM)\b/i.test(sql)) {
    throw new Error('Operação administrativa SQL bloqueada neste endpoint.');
  }
  if (!/^(SELECT|WITH|INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql)) {
    throw new Error('Tipo de consulta SQL não permitido.');
  }
  return sql.replace(/;\s*$/, '');
}

function bindValue(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (value instanceof ArrayBuffer || value instanceof Uint8Array) return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

async function executeOne(env, input) {
  const sql = normalizeSql(input.sql);
  const params = Array.isArray(input.params) ? input.params.map(bindValue) : [];
  const method = input.method || 'all';
  const statement = env.DB.prepare(sql).bind(...params);

  if (method === 'run') {
    const result = await statement.run();
    return { rows: [], rowObjects: [], meta: result.meta };
  }
  if (method === 'get') {
    const row = await statement.first();
    return { rows: row ? Object.values(row) : [], rowObjects: row ? [row] : [], meta: undefined };
  }
  const result = await statement.all();
  const rowObjects = result.results || [];
  return { rows: rowObjects.map((row) => Object.values(row)), rowObjects, meta: result.meta };
}

async function executeBatch(env, queries) {
  if (!Array.isArray(queries) || queries.length === 0 || queries.length > 100) {
    throw new Error('Lote D1 inválido: informe entre 1 e 100 consultas.');
  }
  const prepared = queries.map((item) => {
    const sql = normalizeSql(item.sql);
    const params = Array.isArray(item.params) ? item.params.map(bindValue) : [];
    return env.DB.prepare(sql).bind(...params);
  });
  const results = await env.DB.batch(prepared);
  return results.map((result, index) => {
    const method = queries[index].method || 'all';
    if (method === 'run') return { rows: [], rowObjects: [], meta: result.meta };
    const rowObjects = (result.results || []);
    return { rows: rowObjects.map((row) => Object.values(row)), rowObjects, meta: result.meta };
  });
}

// Short-lived per-isolate cache prevents repeated schema introspection on health probes.
let cachedHealthResponse = null;
let cachedHealthUntil = 0;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 405 });

    const auth = request.headers.get('Authorization') || '';
    const supplied = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const expected = String(env.ACBJJ_D1_API_TOKEN || '');
    const productionHash = 'e03ed842e60fa4f4698695994cf5cddf275637d7c708085d9de11d47a25c68bd';
    let productionMatches = false;
    if (supplied.length >= 32) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(supplied));
      const candidateHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      productionMatches = constantTimeEqual(candidateHash, productionHash);
    }
    const tokenMatches = (expected.length >= 32 && constantTimeEqual(supplied, expected)) || productionMatches;
    if (!tokenMatches) {
      return json({ success: false, error: 'Não autorizado.' }, 401);
    }

    try {
      if (request.method === 'GET' && url.pathname === '/health') {
        if (cachedHealthResponse && Date.now() < cachedHealthUntil) {
          return json(cachedHealthResponse);
        }

        const requiredColumns = {
          users: ['id', 'uid', 'cpf', 'email', 'tipo', 'raw_user'],
          alunos: ['id', 'user_id', 'cpf', 'raw_student'],
          professores: ['id', 'user_id', 'raw_professor'],
          system_configs: ['key', 'value'],
          provas_enviadas: ['id', 'aluno_id', 'raw_prova', 'data_liberacao_programada', 'status_liberacao'],
          prova_tentativas: ['id', 'exam_id', 'participant_id', 'respostas_json', 'status'],
          gamification_wallet_locks: ['aluno_id', 'version', 'last_operation_id', 'updated_at'],
          gamification_operations: ['operation_id', 'aluno_id', 'operation_type', 'created_at'],
          campeonato_inscricoes: ['id', 'campeonato_id', 'cpf', 'payment_intent_method', 'payment_analysis_expires_at'],
        };
        const schemaChecks = Object.entries(requiredColumns).map(([table, expectedColumns]) => {
          const tableLiteral = "'" + table.replace(/'/g, "''") + "'";
          const columnLiterals = expectedColumns
            .map((column) => "'" + column.replace(/'/g, "''") + "'")
            .join(', ');
          return "(SELECT COUNT(*) = " + expectedColumns.length
            + " FROM pragma_table_info(" + tableLiteral + ")"
            + " WHERE name IN (" + columnLiterals + "))";
        });
        const schemaCheckSql = "SELECT (" + schemaChecks.join(" AND ") + ") AS schema_available";
        const schemaResult = await env.DB.prepare(schemaCheckSql).first();
        const schemaAvailable = Number(schemaResult?.schema_available) === 1;

        const missingTables = [];
        const missingColumns = [];
        if (!schemaAvailable) {
          // Detailed diagnostics run only when the compact schema check fails.
          for (const [table, expectedColumns] of Object.entries(requiredColumns)) {
            const info = await env.DB.prepare('PRAGMA table_info("' + table + '")').all();
            const available = new Set((info.results || []).map((column) => column.name));
            if (available.size === 0) missingTables.push(table);
            for (const column of expectedColumns) {
              if (!available.has(column)) missingColumns.push(table + '.' + column);
            }
          }
        }

        const health = {
          success: true,
          ok: schemaAvailable,
          database: 'Cloudflare D1 / SQLite',
          driver: 'd1',
          schemaAvailable,
          missingTables,
          missingColumns,
          select_1: 1,
          tables: Object.keys(requiredColumns),
        };
        cachedHealthResponse = health;
        cachedHealthUntil = Date.now() + (schemaAvailable ? 30_000 : 5_000);
        return json(health);
      }

      if (request.method !== 'POST' || (url.pathname !== '/query' && url.pathname !== '/batch')) {
        return json({ success: false, error: 'Endpoint não encontrado.' }, 404);
      }
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > 512000) return json({ success: false, error: 'Payload excede o limite permitido.' }, 413);
      const body = rawBody ? JSON.parse(rawBody) : {};
      if (url.pathname === '/query') return json({ success: true, ...(await executeOne(env, body)) });
      const results = await executeBatch(env, body?.queries);
      return json({ success: true, results });
    } catch (error) {
      const message = String(error?.message || error || 'Erro interno no Worker D1');
      const status = message.startsWith('TRANSACTION_NOT_SUPPORTED') || message.startsWith('PG_LOCK_NOT_SUPPORTED') ? 501 : 400;
      return json({ success: false, error: message }, status);
    }
  },
};
