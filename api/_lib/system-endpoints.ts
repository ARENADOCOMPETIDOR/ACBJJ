// [ACBJJ Oficial] Proteções de Estado Global e Bloqueio de Gravação Direta de Aceites
import type { Request, Response } from 'express';
import crypto from 'crypto';
import { pool, isDatabaseUrlConfigured, checkSchemaExists } from './db.js';
import { fetchStateFromCloudSQL, defaultState } from './cloudsql-state.js';
import { migrateDataToCloudSQL } from './migration.js';
import { resolveRequestAuth } from './campeonato-admin-service.js';
import {
  filterChampionshipsForOrganizer,
  filterInscricoesForOrganizer,
} from './campeonato-isolation-shield.js';
import { resolveExamCaller, sanitizeExamsForCaller } from './exam-schedule-service.js';
import { applyVerifiedGeneralAdminScope } from './system-state-auth.js';
import { isStrictAdmin } from './auth.js';
import { filterGlobalCalendarCancellations } from './global-calendar-scope.js';

type SystemStateCaller = Awaited<ReturnType<typeof resolveExamCaller>>;

const PUBLIC_STATE_KEYS = [
  'grade',
  'noticias',
  'videos',
  'carouselFotos',
  // liveStreams é carregado pelo endpoint próprio, que filtra a audiência e remove os dados SFU.
  'contratosOficiais',
  'recompensas',
  'gratificacoesRecompensas',
  'publicidades',
  'confrontoCampeonatos',
  'confrontoModalidades',
  'confrontoManutencao',
  'evaluationSettings',
  'themeKey',
  'logoApp',
];

const IDENTITY_FIELDS = [
  'id', 'uid', 'userId', 'usuarioId', 'alunoId', 'studentId', 'professorId',
  'ownerId', 'destinatarioId', 'createdById', 'userUid', 'cpf', 'email',
  'user_id', 'aluno_id', 'atletaId', 'atleta_id', 'competidorId', 'competidor_id',
];

function collectIdentityValues(row: any): Set<string> {
  const values = new Set<string>();
  if (!row || typeof row !== 'object') return values;
  const add = (value: any) => {
    if (value === undefined || value === null || value === '') return;
    const normalized = String(value).trim().toLowerCase();
    if (normalized) values.add(normalized);
  };
  for (const field of IDENTITY_FIELDS) add(row[field]);
  for (const nestedKey of ['rawUser', 'rawStudent', 'rawProfessor', 'rawData', 'raw', 'data']) {
    const nested = row[nestedKey];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      for (const field of IDENTITY_FIELDS) add(nested[field]);
    }
  }
  return values;
}

function intersects(left: Set<string>, right: Set<string>): boolean {
  for (const value of left) if (right.has(value)) return true;
  return false;
}

function collectClassValues(row: any): Set<string> {
  const values = new Set<string>();
  if (!row || typeof row !== 'object') return values;
  const add = (value: any) => {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) {
      for (const item of value) add(item);
      return;
    }
    const normalized = String(value).trim().toLowerCase();
    if (normalized) values.add(normalized);
  };
  for (const field of ['turmaId', 'turma_id', 'classId', 'class_id', 'turma', 'turmas', 'turmaIds']) {
    add(row[field]);
  }
  for (const nestedKey of ['rawUser', 'rawStudent', 'rawData', 'raw']) {
    const nested = row[nestedKey];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      for (const field of ['turmaId', 'turma_id', 'classId', 'class_id', 'turma', 'turmas', 'turmaIds']) {
        add(nested[field]);
      }
    }
  }
  return values;
}

function belongsToClasses(row: any, classValues: Set<string>): boolean {
  return classValues.size > 0 && intersects(collectClassValues(row), classValues);
}

function scopeSystemStateForCaller(state: Record<string, any>, caller: SystemStateCaller): Record<string, any> {
  if (caller.isStrictAdmin) return state;

  const isStaff = caller.tipo === 'professor' || caller.tipo === 'instrutor';
  const callerIds = new Set<string>();
  for (const value of [caller.userId, caller.userUid, caller.userNumericId, caller.alunoId]) {
    if (value !== undefined && value !== null && String(value).trim()) callerIds.add(String(value).trim().toLowerCase());
  }

  const allTurmas = Array.isArray(state.turmas) ? state.turmas : [];
  const allTurmaProfessores = Array.isArray(state.turmaProfessores) ? state.turmaProfessores : [];
  const assignedClassIds = new Set<string>();
  const assignedClassNames = new Set<string>();

  if (isStaff) {
    for (const link of allTurmaProfessores) {
      const professorId = String(link?.professorId || '').trim().toLowerCase();
      if (professorId && callerIds.has(professorId) && link?.turmaId != null) {
        assignedClassIds.add(String(link.turmaId).trim().toLowerCase());
      }
    }
    for (const turma of allTurmas) {
      const teacherIds = [turma?.professorId, turma?.instrutorId].filter(Boolean).map((v: any) => String(v).trim().toLowerCase());
      if (teacherIds.some((id: string) => callerIds.has(id))) {
        if (turma?.id != null) assignedClassIds.add(String(turma.id).trim().toLowerCase());
      }
    }
  }

  const ownStudentRows = (Array.isArray(state.alunos) ? state.alunos : []).filter((row: any) =>
    intersects(collectIdentityValues(row), callerIds)
  );
  for (const student of ownStudentRows) {
    for (const classValue of collectClassValues(student)) {
      if (allTurmas.some((turma: any) =>
        String(turma?.id || '').trim().toLowerCase() === classValue ||
        String(turma?.nome || '').trim().toLowerCase() === classValue
      )) {
        assignedClassIds.add(classValue);
        assignedClassNames.add(classValue);
      }
    }
  }

  const relatedTurmas = allTurmas.filter((turma: any) => {
    const id = String(turma?.id || '').trim().toLowerCase();
    const name = String(turma?.nome || '').trim().toLowerCase();
    return assignedClassIds.has(id) || assignedClassNames.has(name) || (
      !isStaff && collectClassValues(turma).size > 0 && intersects(collectClassValues(turma), assignedClassIds)
    );
  });
  for (const turma of relatedTurmas) {
    if (turma?.id != null) assignedClassIds.add(String(turma.id).trim().toLowerCase());
    if (turma?.nome) assignedClassNames.add(String(turma.nome).trim().toLowerCase());
  }

  const relatedStudents = isStaff
    ? (Array.isArray(state.alunos) ? state.alunos : []).filter((row: any) => belongsToClasses(row, new Set([...assignedClassIds, ...assignedClassNames])))
    : ownStudentRows;

  const relatedIds = new Set<string>(callerIds);
  for (const row of relatedStudents) {
    for (const value of collectIdentityValues(row)) relatedIds.add(value);
  }

  const relatedUsers = (Array.isArray(state.usuarios) ? state.usuarios : []).filter((row: any) =>
    intersects(collectIdentityValues(row), relatedIds)
  );
  const relatedProfessors = (Array.isArray(state.professores) ? state.professores : []).filter((row: any) => {
    if (intersects(collectIdentityValues(row), callerIds)) return true;
    const id = String(row?.id || '').trim().toLowerCase();
    return allTurmaProfessores.some((link: any) =>
      assignedClassIds.has(String(link?.turmaId || '').trim().toLowerCase()) &&
      String(link?.professorId || '').trim().toLowerCase() === id
    );
  });

  const scoped: Record<string, any> = {};
  for (const key of PUBLIC_STATE_KEYS) {
    if (state[key] !== undefined) scoped[key] = state[key];
  }

  const scopedArray = (key: string, classScoped = true) => {
    const rows = Array.isArray(state[key]) ? state[key] : [];
    scoped[key] = rows.filter((row: any) =>
      intersects(collectIdentityValues(row), relatedIds) ||
      (isStaff && classScoped && belongsToClasses(row, new Set([...assignedClassIds, ...assignedClassNames])))
    );
  };

  scoped.usuarios = relatedUsers;
  scoped.alunos = relatedStudents;
  scoped.professores = relatedProfessors;
  scoped.turmas = relatedTurmas;
  scoped.trainingSchedules = (Array.isArray(state.trainingSchedules) ? state.trainingSchedules : []).filter((row: any) =>
    belongsToClasses(row, new Set([...assignedClassIds, ...assignedClassNames]))
  );
  scoped.turmaProfessores = allTurmaProfessores.filter((row: any) =>
    assignedClassIds.has(String(row?.turmaId || '').trim().toLowerCase()) &&
    (isStaff ? true : relatedProfessors.some((p: any) => String(p.id) === String(row?.professorId)))
  );
  scoped.usuarioTurmas = (Array.isArray(state.usuarioTurmas) ? state.usuarioTurmas : []).filter((row: any) =>
    relatedIds.has(String(row?.usuarioId || '').trim().toLowerCase()) &&
    assignedClassIds.has(String(row?.turmaId || '').trim().toLowerCase())
  );

  for (const key of [
    'checkinsPendentes', 'checkinsConfirmados', 'professorCheckins',
    'justificativasFaltas', 'justificativasFaltasProfessor', 'presencas',
    'registroPresencas', 'certificados', 'provasEnviadas', 'contratoAceites',
    'studentDocuments', 'studentDocumentFiles', 'userDigitalDocuments',
    'digitalContracts', 'studentEvaluations', 'studentGoals', 'studentAchievements',
    'metasAlunos', 'conquistasAlunos', 'historicoMedalhas', 'xpLedger',
    'resgatesRecompensas', 'confrontoInscricoes',
  ]) {
    scopedArray(key);
  }

  // O calendário global é regra operacional da academia, não dado privado
  // de uma turma/aluno. Compartilha ciclos gerais sem expor cancelamentos
  // específicos de outras turmas.
  const calendarRows = Array.isArray(state.aulasCanceladas) ? state.aulasCanceladas : [];
  const callerClassValues = new Set([...assignedClassIds, ...assignedClassNames]);
  scoped.aulasCanceladas = filterGlobalCalendarCancellations(
    calendarRows,
    (row: any) =>
      intersects(collectIdentityValues(row), relatedIds) ||
      (isStaff && belongsToClasses(row, callerClassValues))
  );

  // Dados financeiros individuais nunca são expostos ao corpo docente.
  scoped.mensalidades = isStaff
    ? []
    : (Array.isArray(state.mensalidades) ? state.mensalidades : []).filter((row: any) =>
        intersects(collectIdentityValues(row), relatedIds)
      );

  scoped.notificacoes = (Array.isArray(state.notificacoes) ? state.notificacoes : []).filter((row: any) => {
    const para = String(row?.para || row?.destinatario || '').trim().toLowerCase();
    return ['todos', 'geral', 'todos os alunos', 'todos os professores'].includes(para) ||
      intersects(collectIdentityValues(row), relatedIds) ||
      (caller.name && para === String(caller.name).trim().toLowerCase());
  });

  const carteirinhasMap = state.carteirinhasMap && typeof state.carteirinhasMap === 'object' ? state.carteirinhasMap : {};
  scoped.carteirinhasMap = Object.fromEntries(Object.entries(carteirinhasMap).filter(([key, value]: [string, any]) =>
    relatedIds.has(String(key).trim().toLowerCase()) ||
    intersects(collectIdentityValues(value), relatedIds)
  ));

  // Dados financeiros, saúde, auditoria, backups e cadastro de terceiros permanecem somente no painel administrativo.
  for (const key of [
    'auditLogs', 'healthRecords', 'antiEvasionAlerts', 'backupRecords',
    'crmInteractions', 'contacts', 'calendarEvents', 'teacherAiAnalyses',
    'aulasExperimentais', 'carteirinhasCoringa', 'competidoresExperimentais',
    'confrontoCupons', 'confrontoPixKey', 'campanhas', 'messageTemplates',
    'registrosRenovacao', 'registrosRetencao', 'operationalTasks',
  ]) {
    if (state[key] !== undefined) scoped[key] = [];
  }

  return scoped;
}

/**
 * Handler consolidado para /api/health e /api/cloudsql/health
 */
export async function handleHealthRoute(req: Request, res: Response) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const environment = process.env.VERCEL_ENV || process.env.NODE_ENV || 'production';

  if (!isDatabaseUrlConfigured) {
    return res.status(503).json({
      ok: false,
      code: 'MISSING_DATABASE_URL',
      environment,
      databaseConfigured: false,
      databaseReachable: false,
      schemaAvailable: false,
      stateApi: false,
    });
  }

  try {
    const healthCheckPromise = (async () => {
      const client = await pool.connect();
      try {
        await client.query('SELECT 1;');
        const schemaAvailable = await checkSchemaExists(client);
        return {
          ok: true,
          environment,
          databaseConfigured: true,
          databaseReachable: true,
          schemaAvailable,
          stateApi: true,
        };
      } finally {
        client.release();
      }
    })();

    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        const err: any = new Error('Database connection check timed out (4s).');
        err.code = 'CONNECTION_TIMEOUT';
        reject(err);
      }, 4000);
    });

    const result: any = await Promise.race([healthCheckPromise, timeoutPromise]);
    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(503).json({
      ok: false,
      code: err?.code || 'CONNECTION_FAILED',
      environment,
      databaseConfigured: true,
      databaseReachable: false,
      schemaAvailable: false,
      stateApi: false,
    });
  }
}

/**
 * Handler consolidado para /api/data e /api/cloudsql/data
 */
export async function handleDataRoute(req: Request, res: Response) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, If-None-Match, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!isDatabaseUrlConfigured) {
    return res.status(503).json({
      success: false,
      code: 'MISSING_DATABASE_URL',
      error: 'Banco de dados não configurado. Defina NEON_DATABASE_URL ou DATABASE_URL no ambiente.',
    });
  }

  try {
    // Timeout guard: 8.5s max (Vercel serverless default timeout is 10s)
    const statePromise = fetchStateFromCloudSQL();
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => {
        const timeoutErr: any = new Error('Tempo limite de conexão ao banco de dados excedido.');
        timeoutErr.code = 'DATABASE_TIMEOUT';
        reject(timeoutErr);
      }, 8500);
    });

    const state: any = await Promise.race([statePromise, timeoutPromise]);

    if (state && Array.isArray(state.usuarios)) {
      state.usuarios = state.usuarios.map((u: any) => {
        if (!u || typeof u !== 'object') return u;
        const { password, senha, secret, token, ...safeUser } = u;
        return safeUser;
      });
    }
 
    // [ACBJJ Oficial] Proteção de Isolamento em /api/data para Campeonatos e Inscrições
    // FAIL-CLOSED: Organizador Terceiro recebe estritamente seus campeonatos e inscrições autorizadas.
    const auth = await resolveRequestAuth(req);

    if (auth.isGeneralAdmin) {
      // Administrador Geral (Yuri Cruz / admin): Mantém visão global autorizada
    } else if (auth.isThirdPartyAdmin && auth.campeonatoAdminId) {
      // Organizador Terceiro Aprovado: Retorna SOMENTE campeonatos e inscrições autorizadas do seu escopo
      const allChamps = Array.isArray(state.confrontoCampeonatos) ? state.confrontoCampeonatos : [];
      const ownedChamps = filterChampionshipsForOrganizer(allChamps, auth.campeonatoAdminId);
      
      const allInscs = Array.isArray(state.confrontoInscricoes) ? state.confrontoInscricoes : [];
      const ownedInscs = filterInscricoesForOrganizer(allInscs, ownedChamps);

      state.confrontoCampeonatos = ownedChamps;
      state.confrontoInscricoes = ownedInscs;
    } else {
      // Requisição sem autenticação ou com credencial de organizador inválida/em análise
      const rawAuthHeader = String(req.headers.authorization || (req.headers as any).Authorization || '');
      const hasCampAdminAttempt = rawAuthHeader.includes('campadmin') || req.query?.scope === 'admin';

      if (hasCampAdminAttempt) {
        // FAIL-CLOSED: Tentativa de escopo organizador com credencial não validada/pendente
        state.confrontoCampeonatos = [];
        state.confrontoInscricoes = [];
      } else {
        // Público (Visitante/Competidor):
        // Preserva a visualização dos campeonatos vigentes para inscrições públicas e chaves públicas,
        // mas sanitiza dados administrativos e dados sensíveis de inscrições
        if (Array.isArray(state.confrontoCampeonatos)) {
          state.confrontoCampeonatos = state.confrontoCampeonatos.map((c: any) => {
            if (!c || typeof c !== 'object') return c;
            const { campeonatoAdminId, ...publicChamp } = c;
            return publicChamp;
          });
        }
        if (Array.isArray(state.confrontoInscricoes)) {
          state.confrontoInscricoes = state.confrontoInscricoes.map((ins: any) => {
            if (!ins || typeof ins !== 'object') return ins;
            const { cpf, telefone, ...safeIns } = ins;
            return safeIns;
          });
        }
      }
    }

    // [ACBJJ Oficial] Proteção de Provas Programadas em /api/data
    // Antes do horário de liberação, questões e gabaritos são ocultados para alunos/visitantes/instrutores
    const resolvedExamCaller = await resolveExamCaller(req);
    const examCaller = applyVerifiedGeneralAdminScope(auth, resolvedExamCaller);
    if (state && Array.isArray(state.provasEnviadas)) {
      state.provasEnviadas = sanitizeExamsForCaller(state.provasEnviadas, examCaller);
    }

    if (auth.isThirdPartyAdmin) {
      const publicKeys = [
        'noticias', 'videos', 'carouselFotos', 'publicidades',
        'confrontoCampeonatos', 'confrontoInscricoes',
        'confrontoModalidades', 'confrontoManutencao',
      ];
      const publicScoped: Record<string, any> = {};
      for (const key of publicKeys) {
        if (state[key] !== undefined) publicScoped[key] = state[key];
      }
      for (const key of Object.keys(state)) delete state[key];
      Object.assign(state, publicScoped);
    } else {
      // O escopo administrativo retorna o próprio objeto por referência.
      // Clonar antes da limpeza evita apagar o estado original e perder todas
      // as coleções ao executar Object.assign.
      const scopedState = { ...scopeSystemStateForCaller(state, examCaller) };
      // A lista já foi filtrada pelo ciclo, turma e identidade em sanitizeExamsForCaller.
      if (Array.isArray(state.provasEnviadas)) scopedState.provasEnviadas = state.provasEnviadas;
      for (const key of Object.keys(state)) delete state[key];
      Object.assign(state, scopedState);
    }

    const bodyStr = JSON.stringify(state);
    const callerKey = `${examCaller.isStrictAdmin ? 'adm' : examCaller.isProfessorOrAdmin ? 'prof' : examCaller.tipo || 'pub'}:${examCaller.userId || 'anon'}`;
    const etag = `"${crypto.createHash('md5').update(`${callerKey}:${bodyStr}`).digest('hex')}"`;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.setHeader('Vary', 'Authorization');
    res.setHeader('ETag', etag);

    const clientEtag = req.headers['if-none-match'];
    if (clientEtag) {
      const cleanClient = String(clientEtag).trim().replace(/^W\//, '');
      const cleanServer = etag.replace(/^W\//, '');
      if (cleanClient === cleanServer || cleanClient === '*') {
        return res.status(304).end();
      }
    }

    return res.status(200).send(bodyStr);
  } catch (err: any) {
    const isTimeout = err?.code === 'DATABASE_TIMEOUT';
    const errCode = isTimeout ? 'DATABASE_TIMEOUT' : (err?.code || 'DATABASE_UNAVAILABLE');
    console.error(`[API data] Database error (${errCode}):`, err?.message || err);

    return res.status(503).json({
      success: false,
      code: errCode,
      error: isTimeout
        ? 'Tempo limite de conexão ao banco de dados excedido.'
        : 'Banco de dados temporariamente indisponível.',
    });
  }
}

/**
 * Handler consolidado para /api/reset e /api/cloudsql/reset
 */
export async function handleResetRoute(req: Request, res: Response) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const result = await migrateDataToCloudSQL(defaultState);
    if (!result.success) {
      return res.status(503).json({ success: false, error: result.error || 'Erro ao redefinir estado no Cloud SQL' });
    }
    return res.status(200).json({ success: true, dbState: defaultState });
  } catch (e: any) {
    return res.status(503).json({ success: false, error: e?.message || String(e) });
  }
}

/**
 * Handler consolidado para /api/update-state e /api/cloudsql/update-state
 */
const PROTECTED_KEYS = new Set([
  'usuarios',
  'alunos',
  'professores',
  'noticias',
  'notificacoes',
  'videos',
  'liveStreams',
  'mensalidades',
  'auditLogs',
  'contratosOficiais',
  'contratoAceites',
  'provasEnviadas',
]);

const CRITICAL_COLLECTIONS = new Set([
  'usuarios',
  'alunos',
  'professores',
  'turmas',
  'trainingSchedules',
  'justificativasFaltas',
]);

export async function handleUpdateStateRoute(req: Request, res: Response) {
  try {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
    );
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    if (req.method === 'OPTIONS') {
      return res.status(200).end();
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (e) {
        // ignore parse error
      }
    }

    const { key, data } = body || {};

    if (!key || data === undefined) {
      return res.status(400).json({ error: 'Key and data are required' });
    }

    // Rejeição explícita de contratoAceites: aceites são server-owned e devem usar /api/cloudsql/contracts/accept
    if (key === 'contratoAceites' || key === 'contrato_aceites') {
      return res.status(403).json({
        success: false,
        error: 'Gravação genérica de contratoAceites rejeitada. Aceites oficiais devem ser registrados exclusivamente via /api/cloudsql/contracts/accept.',
        code: 'CANONICAL_ACCEPTANCE_REQUIRED',
      });
    }

    // Rejeição de gravação genérica de campeonatos: operações devem passar pelo endpoint canônico /api/cloudsql/campeonatos/save
    if (key === 'confrontoCampeonatos' || key === 'campeonatos') {
      return res.status(403).json({
        success: false,
        error: 'Sincronização genérica de campeonatos rejeitada. A criação, edição e exclusão de campeonatos devem utilizar exclusivamente o endpoint canônico protegido /api/cloudsql/campeonatos/save.',
        code: 'CANONICAL_CHAMPIONSHIP_ENDPOINT_REQUIRED',
      });
    }

    // Rejeição de gravação genérica de provas teóricas: operações devem usar /api/cloudsql/exams/*
    if (key === 'provasEnviadas' || key === 'arena_provas' || key === 'provas') {
      return res.status(403).json({
        success: false,
        error: 'Sincronização genérica de provas rejeitada. Utilize exclusivamente os endpoints oficiais /api/cloudsql/exams/*.',
        code: 'CANONICAL_EXAM_ENDPOINT_REQUIRED',
      });
    }

    // Safeguard against wiping critical collections with empty arrays
    if (CRITICAL_COLLECTIONS.has(String(key)) && Array.isArray(data) && data.length === 0) {
      console.warn(`[update-state] Refusing to wipe critical collection '${key}' with empty array`);
      return res.status(400).json({
        success: false,
        error: `Operação rejeitada: não é permitido zerar a coleção crítica '${key}' via sincronização genérica.`,
        code: 'PROTECTED_COLLECTION_WIPE_PREVENTED',
      });
    }

    // Collection-level authorization is evaluated from the server-validated session,
    // never from the presence of a client-supplied Authorization header alone.
    const caller = (req as any).user || null;
    const isAdmin = isStrictAdmin(caller) || String(caller?.tipo || '').toLowerCase() === 'admin';
    const role = String(caller?.tipo || '').toLowerCase();

    const adminOnlyKeys = new Set([
      'usuarios', 'alunos', 'professores', 'noticias', 'videos',
      'liveStreams', 'auditLogs', 'contratosOficiais',
    ]);
    if (adminOnlyKeys.has(String(key)) && !isAdmin) {
      return res.status(403).json({
        success: false,
        error: 'A coleção solicitada só pode ser alterada pelo administrador.',
        code: 'ADMIN_REQUIRED_FOR_STATE_KEY',
      });
    }

    if (key === 'mensalidades' && !isAdmin && role !== 'financeiro') {
      return res.status(403).json({
        success: false,
        error: 'A alteração de mensalidades exige permissão financeira.',
        code: 'FINANCIAL_ROLE_REQUIRED',
      });
    }

    if (key === 'notificacoes' && !isAdmin && role !== 'professor' && role !== 'instrutor') {
      return res.status(403).json({
        success: false,
        error: 'A alteração global de notificações não está autorizada para este perfil.',
        code: 'NOTIFICATION_ROLE_REQUIRED',
      });
    }

    if ((key === 'turmas' || key === 'trainingSchedules') &&
        !isAdmin && role !== 'professor' && role !== 'instrutor') {
      return res.status(403).json({
        success: false,
        error: 'A alteração de turmas e horários exige perfil de equipe autorizado.',
        code: 'CLASS_ROLE_REQUIRED',
      });
    }

    const result = await migrateDataToCloudSQL({ [key]: data });
    if (!result.success) {
      return res.status(503).json({ success: false, error: result.error || 'Erro ao persistir no Cloud SQL' });
    }
    return res.status(200).json({ success: true, key, cloudSynced: true });
  } catch (e: any) {
    console.error('Error in update-state handler:', e);
    return res.status(503).json({ success: false, error: 'Erro ao persistir no Cloud SQL', details: String(e?.message || e) });
  }
}
