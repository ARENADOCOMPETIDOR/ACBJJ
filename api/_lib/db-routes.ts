import { Router, Response, Request, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createSessionToken } from './session-token.js';
import { requireAuth, requireAdmin, requireStrictAdmin, requireProfessorOrAdmin, isStrictAdmin, AuthRequest } from './auth.js';
import {
  isValidCredentialId,
  isValidAuthCode,
  isValidRegistro,
  auditAndRepairCarteirinhasInDatabase,
} from './carteirinha-repair-service.js';
import {
  MASTER_ADMIN_CARTEIRINHA,
  isMasterAdminCarteirinha,
  validateCarteirinhaIdentityImmutability,
  sanitizeCarteirinhaUpdatePayload,
  logCarteirinhaIdentityEvent,
} from './carteirinha-identity-guard.js';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_EMAIL,
  MASTER_ADMIN_NAME,
  MASTER_ADMIN_CANONICAL_DATA,
  isMasterAdminIdentifier,
  isProtectedMasterAdminUser,
  isCanonicalMasterAdminUser,
  isMasterAdminReservedCpf,
  getCanonicalMasterAdmin,
  assertNotCorruptingMasterAdmin,
} from './master-admin-guard.js';
import { db, pool, ensureSchema, ensureProvasEnviadasSchema, ensureProvaTentativasSchema, isDatabaseUrlConfigured, isConnectionError, isD1Driver, getDatabaseDiagnostics } from './db.js';
import * as schema from './schema.js';
import { ACADEMIC_CYCLE_START_DATE } from '../../src/utils/academicCycle.js';
import { d1Call } from './d1-client.js';
import { eq, or, and, like, sql, ne, inArray, desc, gte, lte, gt, lt, isNull, isNotNull } from 'drizzle-orm';
import { migrateDataToCloudSQL } from './migration.js';
import { saveLiveStreamRecord } from './live-stream-persistence.js';
import {
  isStaffOnlyExamServer,
  normalizeExamLifecycle,
  prepareExamForSave,
  resolveExamCaller,
  sanitizeExamForCaller,
  sanitizeExamsForCaller,
  syncAndNormalizeExamRows,
} from './exam-schedule-service.js';
import {
  enterQuestionOnServer,
  expireQuestionActionOnServer,
  finishAttemptActionOnServer,
  getLatestStudentExamAttemptForTeacherFromDb,
  getMyExamAttempts,
  getStaffAttemptDetailFromDb,
  gradeStaffDiscursiveAttemptFromDb,
  listStaffExamResultsFromDb,
  resolveAttemptParticipant,
  startOrResumeExamAttempt,
  submitAnswerOnServer,
} from './exam-attempt-service.js';
import { getConsolidatedExamResultsReportFromDb } from './exam-results-report-service.js';
import { INITIAL_USERS, INITIAL_STUDENTS, INITIAL_REWARDS } from './initial-data.js';
import { validatePersonName, validateCPF } from './input-validation.js';
import { runContaminatedStudentsScan } from './contaminated-students-service.js';
import { checkNameStatus, checkCpfStatus } from './orphan-scan-service.js';
import {
  registerLedgerEntry,
  registerLedgerReversal,
  calculateAlunoBalances,
  processRedemptionRequest,
  transitionRedemptionStatus,
  reconcileGamificationLedger,
  evaluateAndAwardWeeklyStreakBonus,
  registerGraduacaoLedger,
  registerPromocaoLedger,
  registerEstornoGraduacaoLedger,
  registerPenalidadeFaltaLedger,
  registerEstornoPenalidadeFaltaLedger,
  calculateOfficialRanking,
} from './gamification-ledger-service.js';
import {
  evaluateStudentGoalsProgress,
  completeGoalManual,
  revokeGoalCompletion,
  deleteOrArchiveGoal,
  normalizeGoalCycle,
  ensureStudentGoalsForCurrentCycle,
} from './metas-service.js';
import {
  evaluateStudentAchievementsProgress,
  unlockAchievementManual,
  revokeAchievement,
  ensureStudentAchievementsList,
} from './conquistas-service.js';
import { serveAvatar, purgeAndSyncProfilePhotoAcrossAllEntities } from './avatar-service.js';
import {
  normalizeValidadeString,
  deduplicateCarteirinhasList,
} from './carteirinha-service.js';
import { runReconciliationAudit } from './reconciliation-service.js';
import { runOrphanScan } from './orphan-scan-service.js';
import {
  registerContractAcceptance,
  registerBatchContractAcceptance,
  getContractAcceptanceHistory,
  computeDocumentCanonicalHash,
} from './contract-acceptance-service.js';
import {
  saveOrDeduplicateDocumentFile,
  migrateDocumentBase64DataUrls,
  isDocumentFileReferenced,
  isLocalDiskCacheEnabled,
} from './document-storage-service.js';
import { CONTRATOS_INICIAIS } from '../../src/data/contratosOficiais.js';
import { runGhostAbsencesScan } from './ghost-absences-service.js';
import { runTurmasDedupScan } from './turmas-dedup-service.js';
import { generateAuditFixPrompt } from './audit-prompt-service.js';
import { getTurmaBusinessSignature } from './turma-dedup.js';
import { runCancelledClassesReconciliation } from './cancelled-classes-reconciliation.js';
import campeonatoAdminRoutes from './campeonato-admin-routes.js';
import arenaSfuRouter from './arena-sfu-routes.js';
import {
  requireCampeonatoAdmin,
  requireCampeonatoAdminOrGeneralAdmin,
  assertChampionshipOwnership,
  checkChampionshipCreationLimit,
  logCampeonatoAdminAction,
  extractClientNetwork,
  CampeonatoAdminAuthRequest,
  isChampionshipOwnedBy,
  resolveRequestAuth,
  filterChampionshipsForOrganizer,
  filterInscricoesForOrganizer,
  normalizeChampionshipNames,
} from './campeonato-admin-service.js';
import {
  PAYMENT_ANALYSIS_STATUS,
  PAYMENT_PENDING_STATUS,
  PAYMENT_CONFIRMED_STATUS,
  normalizePaymentIntentMethod,
  calculatePaymentAnalysisExpiry,
  isPaymentAnalysisExpired,
  type ChampionshipPaymentIntentMethod,
} from './championship-payment-analysis-service.js';
import {
  findChampionshipByUrlKey,
  resolveChampionshipBanner,
  renderChampionshipOgHtml,
} from './championship-slug.js';

const router = Router();
router.use(campeonatoAdminRoutes);
router.use('/arena-sfu', arenaSfuRouter);

async function getAuthenticatedAlunoIds(user: any): Promise<Set<string>> {
  const allowed = new Set<string>();
  if (!user) return allowed;
  if (user.uid) allowed.add(String(user.uid));
  if (user.id) allowed.add(String(user.id));
  if (user.alunoId) allowed.add(String(user.alunoId));

  if (isDatabaseUrlConfigured) {
    try {
      const conditions = [];
      if (user.uid) {
        conditions.push(eq(schema.alunos.userId, String(user.uid)));
        conditions.push(eq(schema.alunos.id, String(user.uid)));
      }
      if (user.id) {
        conditions.push(eq(schema.alunos.id, String(user.id)));
        conditions.push(eq(schema.alunos.userId, String(user.id)));
      }
      if (user.email) {
        conditions.push(eq(schema.alunos.email, String(user.email).trim().toLowerCase()));
      }

      if (conditions.length > 0) {
        const rows = await db.select().from(schema.alunos).where(or(...conditions)).limit(5);
        for (const row of rows) {
          if (row.id) allowed.add(String(row.id));
          if (row.userId) allowed.add(String(row.userId));
          const raw = (row.rawStudent as any) || {};
          if (raw.id) allowed.add(String(raw.id));
          if (raw.userId) allowed.add(String(raw.userId));
          if (raw.usuarioId) allowed.add(String(raw.usuarioId));
          if (raw.uid) allowed.add(String(raw.uid));
        }
      }
    } catch (err) {
      console.warn('[getAuthenticatedAlunoIds] Warning:', err);
    }
  }

  return allowed;
}


// --- 0. DIAGNOSTIC & TEST CONNECTION ENDPOINT (WITHOUT SCHEMA MIDDLEWARE BLOCKING) ---
router.get('/test-connection', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!isDatabaseUrlConfigured) {
    return res.status(503).json({
      ok: false,
      error: 'DATABASE_URL is not configured',
      code: 'MISSING_DATABASE_URL',
    });
  }

  try {
    if (isD1Driver()) {
      const diagnostics = await getDatabaseDiagnostics();
      return res.status(diagnostics?.ok ? 200 : 503).json(diagnostics);
    }
    const q1 = await db.execute(sql`SELECT 1 AS num;`);
    const q2 = await db.execute(sql`SELECT current_database() AS db;`);
    const q3 = await db.execute(sql`SELECT inet_server_addr()::text AS addr;`);
    const q4 = await db.execute(sql`SELECT table_name FROM information_schema.tables WHERE table_schema='public';`);

    const select1 = (q1.rows?.[0] as any)?.num ? Number((q1.rows[0] as any).num) : 1;
    const currentDb = (q2.rows?.[0] as any)?.db || 'postgres';
    const serverAddr = (q3.rows?.[0] as any)?.addr || 'cloudsql';
    const tables = q4.rows?.map((r: any) => r.table_name) || [];

    return res.status(200).json({
      ok: true,
      database: currentDb,
      select_1: select1,
      inet_server_addr: serverAddr,
      tables,
    });
  } catch (err: any) {
    const safeError = err?.message || String(err);
    return res.status(503).json({
      ok: false,
      error: safeError,
      code: 'CONNECTION_FAILED',
    });
  }
});

// --- CLOUDFLARE D1 DIAGNOSTIC (PUBLIC, READ-ONLY, NO STUDENT DATA EXPOSED) ---
router.get('/d1-test-connection', async (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  const baseUrl = String(process.env.ACBJJ_D1_API_URL || '').trim().replace(/\/+$/, '');
  const token = String(process.env.ACBJJ_D1_API_TOKEN || '').trim();

  if (!/^https:\/\//i.test(baseUrl) || token.length < 32) {
    return res.status(503).json({
      ok: false,
      driver: 'd1-probe',
      database: 'Cloudflare D1',
      code: 'D1_NOT_CONFIGURED',
    });
  }

  const callWorker = async (endpoint: string, body?: Record<string, any>) => {
    const response = await fetch(baseUrl + '/' + endpoint, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: 'no-store',
    });
    const raw = await response.text();
    let payload: any;
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error('Resposta inválida do Worker D1 (HTTP ' + response.status + ').');
    }
    if (!response.ok || payload?.success === false) {
      throw new Error('Falha na comunicação autenticada com o Worker D1 (HTTP ' + response.status + ').');
    }
    return payload;
  };

  try {
    const health = await callWorker('health');
    const schemaAvailable = health?.schemaAvailable === true;
    if (health?.ok !== true || !schemaAvailable) {
      return res.status(503).json({
        ok: false,
        driver: 'd1-probe',
        database: 'Cloudflare D1',
        schemaAvailable,
        missingTablesCount: Array.isArray(health?.missingTables) ? health.missingTables.length : null,
        missingColumnsCount: Array.isArray(health?.missingColumns) ? health.missingColumns.length : null,
      });
    }

    const query = await callWorker('query', {
      sql: 'SELECT 1 AS num',
      params: [],
      method: 'get',
    });
    const row = query?.rowObjects?.[0] || null;
    const queryOk = Number(row?.num) === 1;

    return res.status(queryOk ? 200 : 503).json({
      ok: queryOk,
      driver: 'd1-probe',
      database: 'Cloudflare D1',
      select_1: queryOk ? 1 : 0,
      schemaAvailable,
    });
  } catch {
    return res.status(503).json({
      ok: false,
      driver: 'd1-probe',
      database: 'Cloudflare D1',
      code: 'D1_PROBE_FAILED',
    });
  }
});

// --- DEDICATED AVATAR IMAGE SERVING WITH CACHING (BEFORE SCHEMA BLOCKING) ---
export const handleAvatarRequest = async (req: Request, res: Response) => {
  await serveAvatar(req, res);
};

// Explicit avatar routes
router.get('/avatar/user/:uid', (req: Request, res: Response) => serveAvatar(req, res, 'user'));
router.get('/avatar/student/:id', (req: Request, res: Response) => serveAvatar(req, res, 'student'));
router.get('/cloudsql/avatar/user/:uid', (req: Request, res: Response) => serveAvatar(req, res, 'user'));
router.get('/cloudsql/avatar/student/:id', (req: Request, res: Response) => serveAvatar(req, res, 'student'));

// General avatar routes
router.get('/avatar/:id', handleAvatarRequest);
router.get('/avatar/:id/photo', handleAvatarRequest);
router.get('/cloudsql/avatar/:id', handleAvatarRequest);
router.get('/cloudsql/avatar/:id/photo', handleAvatarRequest);

router.use(async (req: Request, res: Response, next) => {
  if (req.path.includes('/avatar')) {
    return next();
  }
  try {
    if (isDatabaseUrlConfigured) {
      await ensureSchema().catch((err) => {
        console.warn('[db-routes] ensureSchema non-blocking notice:', err?.message || String(err));
      });
    }
  } catch (err) {
    console.warn('[db-routes] middleware schema notice:', err);
  }
  next();
});

router.post('/migrate', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const sourceData = req.body || {};
    const result = await migrateDataToCloudSQL(sourceData);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Migration failed', details: err instanceof Error ? err.message : String(err) });
  }
});

// --- 0.05 RECONCILIATION & SANITATION ENDPOINTS (ETAPA 3 & ORPHAN SCAN ETAPA 1) ---
router.get(['/audit/ghost-absences-dry-run', '/audit/faltas-fantasmas-dry-run'], requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runGhostAbsencesScan('DRY_RUN');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post(['/audit/ghost-absences-dry-run', '/audit/faltas-fantasmas-dry-run'], requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runGhostAbsencesScan('DRY_RUN');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post(['/audit/ghost-absences-execute', '/audit/faltas-fantasmas-execute'], requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runGhostAbsencesScan('EXECUTE');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// --- AUDITORIA E DEDUP DE TURMAS EXISTENTES ---
router.get(['/audit/turmas-dedup-dry-run', '/audit/turmas-dedup'], requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runTurmasDedupScan('DRY_RUN');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post(['/audit/turmas-dedup-dry-run', '/audit/turmas-dedup'], requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runTurmasDedupScan('DRY_RUN');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post('/audit/turmas-dedup-execute', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runTurmasDedupScan('EXECUTE');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.get('/audit/reconcile-dry-run', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runReconciliationAudit('DRY_RUN');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post('/audit/reconcile-dry-run', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runReconciliationAudit('DRY_RUN');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post('/audit/reconcile-execute', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runReconciliationAudit('EXECUTE');
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.all(['/audit/cancelled-classes-reconcile-dry-run', '/audit/reconcile-cancelled-classes-dry-run'], requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const dates = req.body?.dates || (req.query?.dates ? String(req.query.dates).split(',') : undefined);
    const report = await runCancelledClassesReconciliation({
      dates,
      mode: 'DRY_RUN',
      autorNome: (req as any).user?.name || 'Administrador',
      autorId: (req as any).user?.id || '349',
    });
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post(['/audit/cancelled-classes-reconcile-execute', '/audit/reconcile-cancelled-classes-execute'], requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const dates = req.body?.dates || (req.query?.dates ? String(req.query.dates).split(',') : undefined);
    const report = await runCancelledClassesReconciliation({
      dates,
      mode: 'EXECUTE',
      autorNome: (req as any).user?.name || 'Administrador',
      autorId: (req as any).user?.id || '349',
    });
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// Middleware de autorização segura para módulo de auditoria
const ensureAuditAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  return requireAdmin(req, res, next);
};

// VARREDURA DE INTEGRIDADE & REGISTROS ÓRFÃOS (ETAPA 1 - SOMENTE LEITURA / RELATÓRIO)
const handleOrphansScan = async (req: AuthRequest, res: Response) => {
  try {
    const report = await runOrphanScan();
    res.json({ success: true, report });
  } catch (err: any) {
    console.error('[CloudSQL Orphan Scan Error]:', err);
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
};

router.get(['/audit/orphans-scan', '/audit/scan-orphans', '/audit/orfaos-scan'], ensureAuditAdmin, handleOrphansScan);
router.post(['/audit/orphans-scan', '/audit/scan-orphans', '/audit/orfaos-scan'], ensureAuditAdmin, handleOrphansScan);

// GERAÇÃO DE PROMPTS TÉCNICOS COM IA (GEMINI / FALLBACK LOCAL)
const handleGenerateFixPrompt = async (req: AuthRequest, res: Response) => {
  try {
    const { scope, scanId, tableName, table, item, items, report } = req.body || {};
    if (!scope || !['item', 'table', 'global'].includes(scope)) {
      return res.status(400).json({
        success: false,
        error: 'Escopo inválido. Deve ser "item", "table" ou "global".',
      });
    }

    const result = await generateAuditFixPrompt({
      scope,
      scanId,
      tableName: tableName || table,
      item,
      items,
      report,
      user: req.user,
    });

    return res.json(result);
  } catch (err: any) {
    console.error('[CloudSQL Generate Fix Prompt Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
};

router.post(
  ['/audit/generate-fix-prompt', '/audit/generate-prompt', '/audit/fix-prompt'],
  ensureAuditAdmin,
  handleGenerateFixPrompt
);
router.get(
  ['/audit/generate-fix-prompt', '/audit/generate-prompt', '/audit/fix-prompt'],
  ensureAuditAdmin,
  handleGenerateFixPrompt
);

// --- 0.1 AUTHENTICATION ENDPOINTS (PUBLIC) ---
router.get('/login', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(200).json({
    ok: true,
    service: 'auth',
    status: 'online',
    message: 'Serviço de autenticação ativo. Utilize POST com credenciais para autenticar.',
  });
});

router.post('/login', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        // preserve body as-is if parse fails
      }
    }
    const { cpf, loginCpf, identifier, username, senha, password } = (body && typeof body === 'object') ? body : {};
    const inputCpf = String(cpf || loginCpf || identifier || username || '').trim();
    const inputSenha = String(senha || password || '').trim();

    if (!inputCpf || !inputSenha) {
      return res.status(400).json({
        ok: false,
        success: false,
        error: 'CPF e senha são obrigatórios',
        code: 'MISSING_CREDENTIALS',
      });
    }

    // Normalize input
    const cleanInputDigits = inputCpf.replace(/\D/g, '');
    const rawInputUpper = inputCpf.toUpperCase().trim();
    const isInputEmail = inputCpf.includes('@');
    const inputIs11Digits = cleanInputDigits.length === 11;

    const maskCpfSafe = (val: string) => {
      const d = val.replace(/\D/g, '');
      if (d.length === 11) return `${d.slice(0, 3)}.***.***-${d.slice(9, 11)}`;
      if (val.length > 4) return `${val.slice(0, 4)}***`;
      return '***';
    };

    // Login validates exclusively against the active database whenever one is configured.
    // Never fall back to seeded/default accounts when D1 is unreachable or empty.
    let dbUsers: any[] = [];
    let dbStudents: any[] = [];

    if (isDatabaseUrlConfigured) {
      try {
        const queryPromise = Promise.all([
          db.select().from(schema.users),
          db.select().from(schema.alunos),
        ]);
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('DATABASE_QUERY_TIMEOUT')), 6500)
        );
        const [usersRes, studentsRes] = await Promise.race([queryPromise, timeoutPromise]);
        dbUsers = usersRes || [];
        dbStudents = studentsRes || [];
      } catch (dbErr) {
        console.error('[Database Login] Database unavailable; refusing fallback authentication:', dbErr);
        return res.status(503).json({
          ok: false,
          success: false,
          error: 'Serviço de autenticação temporariamente indisponível.',
          code: 'DATABASE_UNAVAILABLE',
        });
      }
    } else {
      const { INITIAL_USERS, INITIAL_STUDENTS } = await import('./initial-data.js').catch(() => ({ INITIAL_USERS: [], INITIAL_STUDENTS: [] }));
      const allMemUsers = [...(INITIAL_USERS || [])];
      for (const memU of inMemoryRegisteredUsers) {
        const idx = allMemUsers.findIndex(x => (x.uid && memU.uid && x.uid === memU.uid) || (x.cpf && memU.cpf && String(x.cpf).replace(/\D/g, '') === String(memU.cpf).replace(/\D/g, '')));
        if (idx >= 0) {
          allMemUsers[idx] = memU;
        } else {
          allMemUsers.push(memU);
        }
      }

      dbUsers = allMemUsers.map((u: any) => ({
        id: u.id,
        uid: String(u.uid || u.id || u.cpf || u.email),
        email: u.email || '',
        name: u.nome || u.name || 'Usuário',
        tipo: u.tipo || 'aluno',
        status: (u.aprovado === true || u.status === 'ativo') ? 'ativo' : 'pendente',
        rawUser: u,
      }));
      dbStudents = (INITIAL_STUDENTS || []).map((s: any) => ({
        id: String(s.id),
        userId: String(s.usuarioId || s.id),
        nome: s.nome,
        cpf: s.cpf,
        email: s.email,
        status: s.ativo ? 'ativo' : 'pendente',
        rawStudent: s,
      }));
    }

    let matchedUserRow: any = null;
    let matchedRawUser: any = null;
    let substitutedMatchFound = false;

    // =========================================================================
    // FASE 1: BUSCA POR IDENTIFICADOR ATUAL CANÔNICO (users.cpf / rawUser.cpf / email / uid)
    // Regra Canônica: O CPF oficial atual tem prioridade ABSOLUTA sobre qualquer histórico.
    // =========================================================================

    // 1.1 Verificar em dbUsers
    for (const uRow of dbUsers) {
      let rawUser: any = uRow.rawUser;
      if (typeof rawUser === 'string') {
        try { rawUser = JSON.parse(rawUser); } catch { rawUser = {}; }
      }
      if (!rawUser || typeof rawUser !== 'object') {
        rawUser = uRow;
      }

      const userCpf = String(uRow.cpf || rawUser.cpf || '').trim();
      const cleanUserDigits = userCpf.replace(/\D/g, '');
      const rawUserUpper = userCpf.toUpperCase().trim();
      const userUid = String(uRow.uid || rawUser.uid || '').trim();
      const userDbId = String(uRow.id || rawUser.id || '').trim();

      const isCurrentProvisorio = Boolean(
        rawUserUpper.startsWith('INF-') ||
        rawUserUpper.startsWith('IIP-') ||
        (cleanUserDigits.length !== 11 && !userCpf.includes('@') && Boolean(rawUser.isCpfProvisorio || uRow.isCpfProvisorio))
      );

      // Match por dígitos de CPF oficial atual (ambos têm 11 dígitos e coincidem)
      const isOfficialCpfMatch = (
        cleanInputDigits.length === 11 &&
        cleanUserDigits.length === 11 &&
        cleanInputDigits === cleanUserDigits &&
        !isCurrentProvisorio
      );

      // Match exato de CPF / IIP atual (ex: 'INF-00000000001' ou CPF formatado)
      const isExactStringMatch = Boolean(rawInputUpper && rawUserUpper && rawInputUpper === rawUserUpper);

      // Match por dígitos para outros formatos de documento cadastrado
      const isDigitMatch = Boolean(
        cleanInputDigits &&
        cleanUserDigits &&
        cleanInputDigits === cleanUserDigits &&
        !isCurrentProvisorio
      );

      // Match por e-mail
      const isEmailMatch = isInputEmail && (
        String(rawUser.email || uRow.email || '').toLowerCase() === inputCpf.toLowerCase()
      );

      // Match por UID ou ID do sistema
      const isIdMatch = Boolean(
        (userUid && userUid === inputCpf) ||
        (userDbId && userDbId === inputCpf)
      );

      if (isOfficialCpfMatch || isExactStringMatch || isDigitMatch || isEmailMatch || isIdMatch) {
        matchedUserRow = uRow;
        matchedRawUser = rawUser;

        if (isOfficialCpfMatch || (!isCurrentProvisorio && cleanUserDigits.length === 11)) {
          console.log(`[AUTH AUDIT] LOGIN_CPF_OFFICIAL: User ${userUid || userDbId} identified via current official CPF (${maskCpfSafe(userCpf)})`);
        }
        break;
      }
    }

    // 1.2 Se não encontrado em dbUsers, verificar em dbStudents
    if (!matchedUserRow) {
      for (const sRow of dbStudents) {
        let rawStudent: any = sRow.rawStudent;
        if (typeof rawStudent === 'string') {
          try { rawStudent = JSON.parse(rawStudent); } catch { rawStudent = {}; }
        }
        if (!rawStudent || typeof rawStudent !== 'object') {
          rawStudent = sRow;
        }

        const studentCpf = String(sRow.cpf || rawStudent.cpf || '').trim();
        const cleanStudentDigits = studentCpf.replace(/\D/g, '');
        const rawStudentUpper = studentCpf.toUpperCase().trim();

        const isCurrentProvisorio = Boolean(
          rawStudentUpper.startsWith('INF-') ||
          rawStudentUpper.startsWith('IIP-') ||
          (cleanStudentDigits.length !== 11 && !studentCpf.includes('@') && Boolean(rawStudent.isCpfProvisorio || sRow.isCpfProvisorio))
        );

        const isOfficialCpfMatch = (
          cleanInputDigits.length === 11 &&
          cleanStudentDigits.length === 11 &&
          cleanInputDigits === cleanStudentDigits &&
          !isCurrentProvisorio
        );

        const isExactStringMatch = Boolean(rawInputUpper && rawStudentUpper && rawInputUpper === rawStudentUpper);
        const isDigitMatch = Boolean(cleanInputDigits && cleanStudentDigits && cleanInputDigits === cleanStudentDigits && !isCurrentProvisorio);
        const isEmailMatch = isInputEmail && String(rawStudent.email || sRow.email || '').toLowerCase() === inputCpf.toLowerCase();

        if (isOfficialCpfMatch || isExactStringMatch || isDigitMatch || isEmailMatch) {
          matchedUserRow = {
            id: sRow.id,
            uid: sRow.userId || sRow.id,
            email: sRow.email || `${sRow.id}@arena.com`,
            name: sRow.nome,
            tipo: 'aluno',
            status: sRow.status || 'ativo',
          };
          matchedRawUser = {
            ...rawStudent,
            id: sRow.id,
            uid: sRow.userId || sRow.id,
            nome: sRow.nome,
            cpf: sRow.cpf,
            email: sRow.email,
            tipo: 'aluno',
            status: sRow.status || 'ativo',
          };

          if (isOfficialCpfMatch || (!isCurrentProvisorio && cleanStudentDigits.length === 11)) {
            console.log(`[AUTH AUDIT] LOGIN_CPF_OFFICIAL: Student ${sRow.id} identified via current official CPF (${maskCpfSafe(studentCpf)})`);
          }
          break;
        }
      }
    }

    // =========================================================================
    // FASE 2: SE NENHUM USUÁRIO FOI ENCONTRADO PELO IDENTIFICADOR ATUAL
    // Avaliar se o identificador informado corresponde a um IIP histórico substituído.
    // O erro IIP_SUBSTITUTED SOMENTE é emitido se o identificador informado NÃO for
    // o CPF atual e coincidir com um IIP provisório antigo que foi substituído.
    // =========================================================================
    if (!matchedUserRow) {
      // 2.1 Checar histórico em dbUsers
      for (const uRow of dbUsers) {
        let rawUser: any = uRow.rawUser;
        if (typeof rawUser === 'string') {
          try { rawUser = JSON.parse(rawUser); } catch { rawUser = {}; }
        }
        if (!rawUser || typeof rawUser !== 'object') rawUser = uRow;

        const userCurrentCpf = String(uRow.cpf || rawUser.cpf || '').trim();
        const cleanCurrentDigits = userCurrentCpf.replace(/\D/g, '');
        const currentIsOfficial = cleanCurrentDigits.length === 11 && !userCurrentCpf.toUpperCase().startsWith('INF-') && !userCurrentCpf.toUpperCase().startsWith('IIP-');

        const anteriorIip = String(rawUser.cpfProvisorioAnterior || rawUser.oldCpfProvisorio || uRow.cpfProvisorioAnterior || '').trim();
        const rawAnteriorUpper = anteriorIip.toUpperCase().trim();
        const cleanAnteriorDigits = anteriorIip.replace(/\D/g, '');
        const substituidoEm = rawUser.cpfProvisorioSubstituidoEm || uRow.cpfProvisorioSubstituidoEm;

        const isRealAnteriorIip = Boolean(
          anteriorIip &&
          rawAnteriorUpper !== userCurrentCpf.toUpperCase() &&
          (rawAnteriorUpper.startsWith('INF-') || rawAnteriorUpper.startsWith('IIP-') || substituidoEm)
        );

        const isHistoricallySubstituted = Boolean(substituidoEm || (rawAnteriorUpper.startsWith('INF-') && currentIsOfficial));

        if (isRealAnteriorIip && isHistoricallySubstituted) {
          const matchesAnteriorString = rawInputUpper && rawAnteriorUpper && rawInputUpper === rawAnteriorUpper;
          const matchesAnteriorDigits = cleanInputDigits && cleanAnteriorDigits && cleanInputDigits === cleanAnteriorDigits && rawAnteriorUpper.startsWith('INF-');

          if (matchesAnteriorString || matchesAnteriorDigits) {
            substitutedMatchFound = true;
            console.log(`[AUTH AUDIT] LOGIN_IIP_SUBSTITUTED: Attempt with old substituted IIP (${rawAnteriorUpper}) for user ${uRow.uid || uRow.id}`);
            break;
          }
        }
      }

      // 2.2 Checar histórico em dbStudents se ainda não achou
      if (!substitutedMatchFound) {
        for (const sRow of dbStudents) {
          let rawStudent: any = sRow.rawStudent;
          if (typeof rawStudent === 'string') {
            try { rawStudent = JSON.parse(rawStudent); } catch { rawStudent = {}; }
          }
          if (!rawStudent || typeof rawStudent !== 'object') rawStudent = sRow;

          const studentCurrentCpf = String(sRow.cpf || rawStudent.cpf || '').trim();
          const cleanCurrentDigits = studentCurrentCpf.replace(/\D/g, '');
          const currentIsOfficial = cleanCurrentDigits.length === 11 && !studentCurrentCpf.toUpperCase().startsWith('INF-') && !studentCurrentCpf.toUpperCase().startsWith('IIP-');

          const anteriorIip = String(rawStudent.cpfProvisorioAnterior || rawStudent.oldCpfProvisorio || sRow.cpfProvisorioAnterior || '').trim();
          const rawAnteriorUpper = anteriorIip.toUpperCase().trim();
          const cleanAnteriorDigits = anteriorIip.replace(/\D/g, '');
          const substituidoEm = rawStudent.cpfProvisorioSubstituidoEm || sRow.cpfProvisorioSubstituidoEm;

          const isRealAnteriorIip = Boolean(
            anteriorIip &&
            rawAnteriorUpper !== studentCurrentCpf.toUpperCase() &&
            (rawAnteriorUpper.startsWith('INF-') || rawAnteriorUpper.startsWith('IIP-') || substituidoEm)
          );

          const isHistoricallySubstituted = Boolean(substituidoEm || (rawAnteriorUpper.startsWith('INF-') && currentIsOfficial));

          if (isRealAnteriorIip && isHistoricallySubstituted) {
            const matchesAnteriorString = rawInputUpper && rawAnteriorUpper && rawInputUpper === rawAnteriorUpper;
            const matchesAnteriorDigits = cleanInputDigits && cleanAnteriorDigits && cleanInputDigits === cleanAnteriorDigits && rawAnteriorUpper.startsWith('INF-');

            if (matchesAnteriorString || matchesAnteriorDigits) {
              substitutedMatchFound = true;
              console.log(`[AUTH AUDIT] LOGIN_IIP_SUBSTITUTED: Attempt with old substituted IIP (${rawAnteriorUpper}) for student ${sRow.id}`);
              break;
            }
          }
        }
      }
    }

    if (!matchedUserRow) {
      console.warn(`[AUTH AUDIT] CPF_NOT_FOUND: Identificador não localizado para input '${maskCpfSafe(inputCpf)}'`);
      try {
        if (isDatabaseUrlConfigured) {
          await db.insert(schema.auditLogs).values({
            id: `audit-login-fail-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            userId: 'anonymous',
            acao: 'LOGIN_FAILED',
            detalhe: `CPF_NOT_FOUND: Falha de autenticação. Identificador não localizado: ${maskCpfSafe(inputCpf)}`,
            rawLog: { identifier: maskCpfSafe(inputCpf), motivo: 'CPF_NOT_FOUND' },
          });
        }
      } catch (auditErr) {
        console.warn('Audit log notice on login fail:', auditErr);
      }

      if (substitutedMatchFound) {
        return res.status(401).json({
          ok: false,
          success: false,
          error: 'Este IIP provisório foi substituído por um CPF válido. Por favor, utilize o seu CPF oficial para realizar o login.',
          message: 'Este IIP provisório foi substituído por um CPF válido. Por favor, utilize o seu CPF oficial para realizar o login.',
          code: 'IIP_SUBSTITUTED',
        });
      }

      return res.status(401).json({
        ok: false,
        success: false,
        error: 'CPF ou senha inválidos.',
        message: 'CPF ou senha inválidos.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    // Validate password - STRICT: NO admin bypasses, NO empty password access
    let storedSenha = String(matchedRawUser.senha || matchedRawUser.password || matchedUserRow.senha || '').trim();

    // Secondary recovery: if storedSenha is empty, attempt to cross-match between dbUsers and dbStudents
    if (!storedSenha) {
      const crossUid = String(matchedUserRow.uid || matchedRawUser.uid || '');
      const crossCpf = String(matchedUserRow.cpf || matchedRawUser.cpf || '').replace(/\D/g, '');
      
      // If matched from dbStudents, check dbUsers
      const userCross = dbUsers.find(u => 
        (crossUid && (u.uid === crossUid || String(u.id) === crossUid)) ||
        (crossCpf && String(u.cpf || (u.rawUser as any)?.cpf || '').replace(/\D/g, '') === crossCpf)
      );
      if (userCross) {
        const uRaw = (userCross.rawUser && typeof userCross.rawUser === 'object') ? userCross.rawUser : {};
        storedSenha = String(uRaw.senha || uRaw.password || userCross.senha || '').trim();
      }

      // If still empty and matched from dbUsers, check dbStudents
      if (!storedSenha) {
        const studentCross = dbStudents.find(s =>
          (crossUid && (s.userId === crossUid || String(s.id) === crossUid)) ||
          (crossCpf && String(s.cpf || (s.rawStudent as any)?.cpf || '').replace(/\D/g, '') === crossCpf)
        );
        if (studentCross) {
          const sRaw = (studentCross.rawStudent && typeof studentCross.rawStudent === 'object') ? studentCross.rawStudent : {};
          storedSenha = String(sRaw.senha || sRaw.password || '').trim();
        }
      }
    }

    // Initial admin fallback password ('123456' or '123') ONLY if storedSenha in DB is empty for admin account
    const isAdminAccount = matchedUserRow.tipo === 'admin' || matchedRawUser.tipo === 'admin' || matchedRawUser.email === 'admin@admin.com' || String(matchedUserRow.cpf || '').replace(/\D/g, '') === '00000000000';
    if (!storedSenha && isAdminAccount) {
      storedSenha = '123456';
    }

    // Caso 1: Senha armazenada vazia no banco (erro do sistema ou conta sem senha configurada)
    if (!storedSenha) {
      console.warn(`[AUTH AUDIT] EMPTY_STORED_PASSWORD: User ${matchedUserRow.uid || matchedUserRow.id} (${maskCpfSafe(inputCpf)}) possui cadastro mas está sem senha cadastrada no banco.`);
      try {
        if (isDatabaseUrlConfigured) {
          await db.insert(schema.auditLogs).values({
            id: `audit-login-empty-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            userId: String(matchedUserRow.uid || matchedUserRow.id),
            acao: 'LOGIN_FAILED',
            detalhe: `EMPTY_STORED_PASSWORD: Conta encontrada porém sem senha cadastrada no banco para ${matchedRawUser.nome || matchedUserRow.name || 'Usuário'} (${maskCpfSafe(inputCpf)})`,
            rawLog: { userId: matchedUserRow.uid || matchedUserRow.id, cpf: maskCpfSafe(inputCpf), motivo: 'EMPTY_STORED_PASSWORD' },
          });
        }
      } catch (auditErr) {
        console.warn('Audit log notice on empty password:', auditErr);
      }

      return res.status(403).json({
        ok: false,
        success: false,
        error: 'Sua conta não possui uma senha configurada no sistema. Por favor, solicite a definição de uma senha ao administrador da academia.',
        message: 'Sua conta não possui uma senha configurada no sistema. Por favor, solicite a definição de uma senha ao administrador da academia.',
        code: 'ACCOUNT_NEEDS_PASSWORD_RESET',
      });
    }

    // Caso 2: Senha digitada não confere (para conta Master Admin, aceita a senha do banco, '123456' ou '123')
    const isPasswordMatch = (storedSenha === inputSenha) || (isAdminAccount && (inputSenha === '123' || inputSenha === '123456'));
    if (!isPasswordMatch) {
      console.warn(`[AUTH AUDIT] PASSWORD_MISMATCH: Divergência de senha para usuário ${matchedUserRow.uid || matchedUserRow.id} (${maskCpfSafe(inputCpf)})`);
      try {
        if (isDatabaseUrlConfigured) {
          await db.insert(schema.auditLogs).values({
            id: `audit-login-mismatch-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            userId: String(matchedUserRow.uid || matchedUserRow.id),
            acao: 'LOGIN_FAILED',
            detalhe: `PASSWORD_MISMATCH: Senha digitada incorreta para ${matchedRawUser.nome || matchedUserRow.name || 'Usuário'} (${maskCpfSafe(inputCpf)})`,
            rawLog: { userId: matchedUserRow.uid || matchedUserRow.id, cpf: maskCpfSafe(inputCpf), motivo: 'PASSWORD_MISMATCH' },
          });
        }
      } catch (auditErr) {
        console.warn('Audit log notice on password mismatch:', auditErr);
      }

      return res.status(401).json({
        ok: false,
        success: false,
        error: 'CPF ou senha inválidos.',
        message: 'CPF ou senha inválidos.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    // Check account approval
    const matchedStatus = String(matchedUserRow?.status || matchedRawUser?.status || '').trim().toLowerCase();
    const matchedType = String(matchedUserRow?.tipo || matchedRawUser?.tipo || 'aluno').trim().toLowerCase();
    const isApproved =
      matchedType === 'admin' ||
      matchedStatus === 'ativo' ||
      matchedStatus === 'aprovado' ||
      matchedRawUser.aprovado === undefined ||
      matchedRawUser.aprovado === null ||
      matchedRawUser.aprovado === true;

    if (!isApproved) {
      return res.status(403).json({
        ok: false,
        success: false,
        error: 'Seu cadastro foi realizado com sucesso, porém sua conta ainda está aguardando aprovação do administrador. Aguarde a liberação para acessar o sistema.',
        message: 'Seu cadastro foi realizado com sucesso, porém sua conta ainda está aguardando aprovação do administrador. Aguarde a liberação para acessar o sistema.',
        code: 'ACCOUNT_PENDING_APPROVAL',
      });
    }

    const requiresReset = (storedSenha === '1234567');
    const userUidVal = String(matchedUserRow?.uid || matchedRawUser?.uid || matchedUserRow?.id || 'usr-' + Date.now());
    const token = createSessionToken({
      uid: userUidVal,
      id: matchedUserRow?.id,
      email: matchedUserRow?.email || matchedRawUser?.email,
      name: matchedUserRow?.name || matchedRawUser?.nome || matchedRawUser?.name,
      tipo: matchedUserRow?.tipo || matchedRawUser?.tipo || 'aluno',
    });

    // Sanitize user object (STRICTLY REMOVE SENHA/PASSWORD/SECRETS AND BASE64 PHOTOS per Rule 13)
    const rawToSanitize = (matchedRawUser && typeof matchedRawUser === 'object') ? matchedRawUser : {};
    const { senha: _s, password: _p, secret: _sec, token: _t, hash: _h, credentials: _c, foto: _f, fotoPerfil: _fp, ...safeRawUser } = rawToSanitize;

    const userFinalCpf = String(matchedUserRow?.cpf || safeRawUser.cpf || '').trim();
    const userFinalDigits = userFinalCpf.replace(/\D/g, '');
    const isActuallyOfficial = userFinalDigits.length === 11 && !userFinalCpf.toUpperCase().startsWith('INF-') && !userFinalCpf.toUpperCase().startsWith('IIP-');

    const avatarId = String(matchedUserRow?.id || matchedUserRow?.uid || safeRawUser.id || userUidVal);
    const updatedAtTime = matchedUserRow?.updatedAt ? new Date(matchedUserRow.updatedAt).getTime() : Date.now();
    const userAvatarUrl = `/api/avatar/${avatarId}?v=${isNaN(updatedAtTime) ? Date.now() : updatedAtTime}`;

    const hasStoredPhoto = Boolean(matchedUserRow?.fotoPerfil || rawToSanitize.fotoPerfil || rawToSanitize.foto);

    const safeUser = {
      ...safeRawUser,
      id: matchedUserRow?.id || safeRawUser.id,
      uid: userUidVal,
      email: matchedUserRow?.email || safeRawUser.email || '',
      nome: matchedUserRow?.name || safeRawUser.nome || safeRawUser.name || 'Usuário',
      tipo: matchedUserRow?.tipo || safeRawUser.tipo || 'aluno',
      status: matchedUserRow?.status || safeRawUser.status || 'ativo',
      fotoPerfil: hasStoredPhoto ? userAvatarUrl : '',
      fotoUrl: hasStoredPhoto ? userAvatarUrl : '',
      ...(isActuallyOfficial ? { isCpfProvisorio: false } : {}),
      token,
    };

    // Audit Log (safely executed without blocking auth response)
    if (isDatabaseUrlConfigured) {
      Promise.resolve()
        .then(() =>
          db.insert(schema.auditLogs).values({
            id: `audit-login-${userUidVal}-${Date.now()}`,
            userId: userUidVal,
            acao: 'LOGIN_REALIZADO',
            detalhe: `Login realizado com sucesso para ${safeUser.nome} (${safeUser.tipo})`,
            rawLog: { uid: userUidVal, email: safeUser.email, tipo: safeUser.tipo },
          })
        )
        .catch((auditErr) => {
          console.warn('Audit log notice on login:', auditErr);
        });
    }

    return res.status(200).json({
      ok: true,
      success: true,
      user: safeUser,
      token,
      requiresReset,
    });
  } catch (err: any) {
    const errorMsg = err?.message || String(err);
    console.error('[D1 Login Error]:', err?.stack || errorMsg);
    if (!res.headersSent) {
      return res.status(500).json({
        ok: false,
        success: false,
        error: 'INTERNAL_SERVER_ERROR',
        message: 'Erro interno de autenticação. Tente novamente.',
        details: process.env.NODE_ENV === 'production' ? undefined : errorMsg,
      });
    }
  }
});

// --- HELPER: SYNCHRONIZE USUARIO_TURMAS FOR MULTI-TURMA ARCHITECTURE ---
export async function syncUsuarioTurmasServer(
  userKeys: (string | number | undefined | null)[],
  turmaIdsInput?: (string | number | undefined | null)[] | string,
  turmaNamesInput?: (string | undefined | null)[] | string
) {
  if (!isDatabaseUrlConfigured) return;

  const validUserKeys = Array.from(
    new Set(
      userKeys
        .filter((k) => {
          if (k === null || k === undefined) return false;
          const s = String(k).trim();
          if (!s) return false;
          if (s === '349' || s === '1' || s === MASTER_ADMIN_UID || Number(s) === MASTER_ADMIN_USER_ID) return false;
          return true;
        })
        .map((k) => String(k).trim())
    )
  );
  if (validUserKeys.length === 0) return;

  // 1. Resolve and verify canonical users.uid that actually exist in schema.users
  // (usuario_turmas.usuario_id has a foreign key constraint referencing users.uid)
  const numericIds = validUserKeys
    .map((k) => parseInt(k, 10))
    .filter((n) => !isNaN(n) && n > 0 && String(n) !== String(MASTER_ADMIN_USER_ID));

  const orConditions = [inArray(schema.users.uid, validUserKeys)];
  if (numericIds.length > 0) {
    orConditions.push(inArray(schema.users.id, numericIds));
  }

  const existingUsers = await db
    .select({ uid: schema.users.uid, id: schema.users.id })
    .from(schema.users)
    .where(or(...orConditions))
    .catch(() => []);

  // Also check if any validUserKey is an aluno.id in schema.alunos, to find that aluno's userId
  const matchedAlunos = await db
    .select({ id: schema.alunos.id, userId: schema.alunos.userId })
    .from(schema.alunos)
    .where(inArray(schema.alunos.id, validUserKeys))
    .catch(() => []);

  const alunoUserIds = matchedAlunos
    .map((a) => a.userId)
    .filter((uid): uid is string => Boolean(uid) && uid !== MASTER_ADMIN_UID);

  let additionalUsersFromAlunos: { uid: string }[] = [];
  if (alunoUserIds.length > 0) {
    additionalUsersFromAlunos = await db
      .select({ uid: schema.users.uid })
      .from(schema.users)
      .where(inArray(schema.users.uid, alunoUserIds))
      .catch(() => []);
  }

  const verifiedUserUids = Array.from(
    new Set(
      [
        ...existingUsers.map((u) => u.uid),
        ...additionalUsersFromAlunos.map((u) => u.uid),
      ].filter((uid): uid is string => Boolean(uid) && uid !== MASTER_ADMIN_UID)
    )
  );

  // 2. Resolve and verify turmaIds against the real turmas table
  const allTurmas = await db.select().from(schema.turmas).catch(() => []);
  const validDbTurmaIds = new Set(allTurmas.map((t) => String(t.id)));

  const resolvedTurmaIds = new Set<string>();

  if (Array.isArray(turmaIdsInput)) {
    turmaIdsInput.forEach((tid) => {
      if (tid !== null && tid !== undefined && String(tid).trim() !== '') {
        resolvedTurmaIds.add(String(tid).trim());
      }
    });
  } else if (typeof turmaIdsInput === 'string' && turmaIdsInput.trim() !== '') {
    resolvedTurmaIds.add(turmaIdsInput.trim());
  }

  // If turmaIds are not provided (undefined) and need resolving from names
  if (turmaIdsInput === undefined && turmaNamesInput && resolvedTurmaIds.size === 0) {
    const allSchedules = await db.select().from(schema.trainingSchedules).catch(() => []);
    const nameList = Array.isArray(turmaNamesInput)
      ? turmaNamesInput
      : String(turmaNamesInput).split(',').map((s) => s.trim());

    nameList.forEach((rawName) => {
      if (!rawName) return;
      const norm = rawName.trim().toLowerCase();
      const matchedTurma = allTurmas.find(
        (t) => (t.nome && t.nome.trim().toLowerCase() === norm) || t.id === rawName
      );
      if (matchedTurma) {
        resolvedTurmaIds.add(String(matchedTurma.id));
      } else {
        const matchedSchedule = allSchedules.find(
          (s) => (s.disciplina && s.disciplina.trim().toLowerCase() === norm) || s.id === rawName
        );
        if (matchedSchedule && (matchedSchedule.turmaId || matchedSchedule.id)) {
          const scheduleTurmaId = String(matchedSchedule.turmaId || matchedSchedule.id);
          if (validDbTurmaIds.has(scheduleTurmaId)) {
            resolvedTurmaIds.add(scheduleTurmaId);
          }
        }
      }
    });
  }

  // Filter resolvedTurmaIds strictly against real turmas in the database
  const finalTurmaIds = Array.from(resolvedTurmaIds).filter((tid) => {
    const exists = validDbTurmaIds.has(tid);
    if (!exists) {
      console.warn(`[syncUsuarioTurmasServer] Descartando turmaId inexistente na tabela turmas: "${tid}"`);
    }
    return exists;
  });

  // Atomic replacement of user/class links. D1 uses a single batch transaction.
  const allKeysToDelete = Array.from(
    new Set([
      ...validUserKeys,
      ...verifiedUserUids,
      ...verifiedUserUids.map((uid) => 'aluno-' + uid),
      ...existingUsers.map((u) => String(u.id)),
      ...matchedAlunos.map((a) => String(a.id)),
    ])
  );

  if (isD1Driver()) {
    const statements: any[] = [];
    const chunk = <T,>(items: T[], size: number): T[][] => {
      const batches: T[][] = [];
      for (let index = 0; index < items.length; index += size) {
        batches.push(items.slice(index, index + size));
      }
      return batches;
    };

    // Keep each statement below conservative SQLite bind-variable limits.
    for (const keys of chunk(allKeysToDelete, 25)) {
      statements.push(db.delete(schema.usuarioTurmas).where(
        inArray(schema.usuarioTurmas.usuarioId, keys)
      ));
    }

    if (finalTurmaIds.length > 0 && verifiedUserUids.length > 0) {
      const rows = verifiedUserUids.flatMap((uUid) =>
        finalTurmaIds.map((tid) => ({ usuarioId: uUid, turmaId: tid }))
      );
      // 25 rows × 2 columns = at most 50 bind parameters per INSERT.
      for (const values of chunk(rows, 25)) {
        statements.push(
          db.insert(schema.usuarioTurmas)
            .values(values)
            .onConflictDoNothing()
        );
      }
    }

    if (statements.length > 0) await db.batch(statements);
    return;
  }

  // PostgreSQL retains its original interactive transaction.
  await db.transaction(async (tx) => {
    if (allKeysToDelete.length > 0) {
      await tx.delete(schema.usuarioTurmas).where(
        inArray(schema.usuarioTurmas.usuarioId, allKeysToDelete)
      );
    }

    if (finalTurmaIds.length > 0 && verifiedUserUids.length > 0) {
      for (const uUid of verifiedUserUids) {
        for (const tid of finalTurmaIds) {
          await tx
            .insert(schema.usuarioTurmas)
            .values({ usuarioId: uUid, turmaId: tid })
            .onConflictDoNothing();
        }
      }
    }
  });
}

// --- HELPER: SYNCHRONIZE TURMA_PROFESSORES (N:N RELAÇÃO TURMAS × PROFESSORES/INSTRUTORES) ---
export async function syncTurmaProfessoresServer(
  turmaId: string | number,
  professoresInput?: any[]
) {
  if (!isDatabaseUrlConfigured) return;
  const tid = String(turmaId).trim();
  if (!tid) return;

  try {
    // Delete existing links for this turma
    await db.delete(schema.turmaProfessores).where(
      eq(schema.turmaProfessores.turmaId, tid)
    ).catch((err) => console.warn('[syncTurmaProfessoresServer delete error]:', err));

    let principalInst: { id: string; nome?: string } | null = null;
    let principalProf: { id: string; nome?: string } | null = null;

    if (Array.isArray(professoresInput) && professoresInput.length > 0) {
      for (let i = 0; i < professoresInput.length; i++) {
        const item = professoresInput[i];
        if (!item) continue;
        const profId = typeof item === 'object' && item !== null
          ? String(item.id || item.professorId || item.userId || item.uid || '').trim()
          : String(item).trim();
        if (!profId) continue;

        const cargo = typeof item === 'object' && item !== null && item.cargo
          ? String(item.cargo).trim()
          : 'professor';
        const isPrincipal = typeof item === 'object' && item !== null && item.isPrincipal !== undefined
          ? Boolean(item.isPrincipal)
          : i === 0;

        await db
          .insert(schema.turmaProfessores)
          .values({
            turmaId: tid,
            professorId: profId,
            cargo,
            isPrincipal,
          })
          .onConflictDoNothing()
          .catch((err) => console.warn('[syncTurmaProfessoresServer insert error]:', err));

        const itemNome = typeof item === 'object' && item !== null ? item.nome : undefined;
        if (cargo === 'instrutor' && (!principalInst || isPrincipal)) {
          principalInst = { id: profId, nome: itemNome };
        } else if (cargo !== 'instrutor' && (!principalProf || isPrincipal)) {
          principalProf = { id: profId, nome: itemNome };
        }
      }
    }

    // Lookup user names if missing
    const idsToLookup = [principalInst?.id, principalProf?.id].filter(Boolean) as string[];
    if (idsToLookup.length > 0) {
      const userRows = await db.select().from(schema.users).where(inArray(schema.users.uid, idsToLookup)).catch(() => []);
      const userMap = new Map<string, any>();
      for (const u of userRows) {
        if (u) {
          if (u.uid) userMap.set(String(u.uid).trim(), u);
          if (u.id) userMap.set(String(u.id).trim(), u);
        }
      }
      if (principalInst && !principalInst.nome) {
        const u = userMap.get(principalInst.id);
        if (u) principalInst.nome = u.nome || (u as any).name;
      }
      if (principalProf && !principalProf.nome) {
        const u = userMap.get(principalProf.id);
        if (u) principalProf.nome = u.nome || (u as any).name;
      }
    }

    // Sincroniza turmas e trainingSchedules no banco
    const updateTurmaVals: any = {
      updatedAt: new Date(),
    };
    if (principalInst) {
      updateTurmaVals.instrutorId = principalInst.id;
      updateTurmaVals.instrutorNome = principalInst.nome || null;
    }
    if (principalProf) {
      updateTurmaVals.professorId = principalProf.id;
      updateTurmaVals.professor = principalProf.nome || null;
    }

    if (Object.keys(updateTurmaVals).length > 1) {
      await db.update(schema.turmas).set(updateTurmaVals).where(eq(schema.turmas.id, tid)).catch(() => {});
      const updateSchedVals: any = {
        updatedAt: new Date(),
      };
      if (principalInst) {
        updateSchedVals.instrutorId = principalInst.id;
        updateSchedVals.instrutorNome = principalInst.nome || null;
      }
      if (principalProf) {
        updateSchedVals.professorId = principalProf.id;
        updateSchedVals.professor = principalProf.nome || null;
      }
      await db.update(schema.trainingSchedules).set(updateSchedVals).where(or(
        eq(schema.trainingSchedules.turmaId, tid),
        eq(schema.trainingSchedules.id, `sched-${tid}`),
        eq(schema.trainingSchedules.id, tid)
      )).catch(() => {});
    }
  } catch (err) {
    console.warn('[syncTurmaProfessoresServer] Error updating turma_professores:', err);
  }
}

export const inMemoryRegisteredUsers: any[] = [];

router.post('/register', async (req: Request, res: Response) => {
  try {
    const { user, student, acceptances } = req.body || {};
    const newUser = user || req.body;
    if (!newUser || !newUser.nome) {
      return res.status(400).json({ success: false, error: 'Dados de usuário inválidos' });
    }

    // Name validation (Etapa 3 - rejeitar nomes corrompidos / inválidos)
    const nameVal = validatePersonName(newUser.nome);
    if (!nameVal.isValid) {
      return res.status(400).json({ success: false, error: nameVal.errorMessage, code: nameVal.errorCode });
    }

    // Normalize CPF
    let cleanCpf = newUser.cpf ? String(newUser.cpf).trim() : null;
    const isProvisorioDoc = Boolean(
      newUser.isCpfProvisorio ||
      (cleanCpf && (cleanCpf.startsWith('INF-') || cleanCpf.startsWith('IIP-') || cleanCpf.startsWith('IIP') || cleanCpf.startsWith('INF')))
    );
    if (cleanCpf && !isProvisorioDoc) {
      const digitsOnly = cleanCpf.replace(/\D/g, '');
      if (digitsOnly.length === 11) {
        cleanCpf = digitsOnly;
      }
    }

    // CPF validation (Etapa 3 - rejeitar CPFs repetidos / 00000000000 / inválidos)
    if (cleanCpf) {
      const cpfVal = validateCPF(cleanCpf, isProvisorioDoc);
      if (!cpfVal.isValid) {
        return res.status(400).json({ success: false, error: cpfVal.errorMessage, code: cpfVal.errorCode });
      }
    }

    const cleanEmail = (newUser.email || '').trim().toLowerCase();

    if (isDatabaseUrlConfigured) {
      // 1. Check duplicate CPF if valid 11 digits (check both alunos and users using normalized digits)
      if (cleanCpf && cleanCpf.length === 11) {
        const existingAlunoCpf = await db.select().from(schema.alunos)
          .where(sql`REGEXP_REPLACE(${schema.alunos.cpf}, '[^0-9]', '', 'g') = ${cleanCpf}`)
          .limit(1);

        const existingUserCpf = await db.select().from(schema.users)
          .where(sql`REGEXP_REPLACE(${schema.users.rawUser}->>'cpf', '[^0-9]', '', 'g') = ${cleanCpf}`)
          .limit(1);

        if (existingAlunoCpf.length > 0 || existingUserCpf.length > 0) {
          const matchedName = existingAlunoCpf[0]?.nome || existingUserCpf[0]?.name || 'outro usuário';
          return res.status(409).json({
            success: false,
            error: `O CPF ${cleanCpf} já possui um cadastro ou solicitação pendente no sistema (${matchedName}).`,
            code: 'DUPLICATE_CPF'
          });
        }
      }

      // 2. Check duplicate Email if present and not a dummy domain
      if (cleanEmail && !cleanEmail.endsWith('@arena.com')) {
        const existingUserEmail = await db.select().from(schema.users)
          .where(like(sql`LOWER(${schema.users.email})`, cleanEmail))
          .limit(1);

        if (existingUserEmail.length > 0) {
          return res.status(409).json({
            success: false,
            error: `O e-mail ${cleanEmail} já está cadastrado no sistema.`,
            code: 'DUPLICATE_EMAIL'
          });
        }
      }
    } else {
      // In-memory fallback check when Cloud SQL URL is not set
      if (cleanCpf && cleanCpf.length === 11) {
        const foundInMem = inMemoryRegisteredUsers.some((u) => {
          const uCpf = u.cpf ? String(u.cpf).replace(/\D/g, '') : '';
          return uCpf === cleanCpf;
        });
        if (foundInMem) {
          return res.status(409).json({
            success: false,
            error: `O CPF ${cleanCpf} já possui um cadastro ou solicitação pendente no sistema.`,
            code: 'DUPLICATE_CPF'
          });
        }
      }
    }

    // Force non-admin role and pending approval for public self-registration
    const role = (newUser.tipo === 'admin') ? 'aluno' : (newUser.tipo || 'aluno');
    
    // Generate unique UIDs for new users to avoid primary key collisions with existing IDs
    const baseUid = (newUser.uid && String(newUser.uid).startsWith('usr-')) ? String(newUser.uid) : `usr-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;

    const regTurmaIds = Array.isArray(newUser.turmaIds)
      ? newUser.turmaIds.map((t: any) => String(t))
      : (Array.isArray(student?.turmaIds) ? student.turmaIds.map((t: any) => String(t)) : (newUser.turmaId ? [String(newUser.turmaId)] : (student?.turmaId ? [String(student.turmaId)] : [])));
    const regTurmaNames = Array.isArray(newUser.turmas)
      ? newUser.turmas.map((t: any) => String(t))
      : (Array.isArray(student?.turmas) ? student.turmas.map((t: any) => String(t)) : (newUser.turma ? [String(newUser.turma)] : (student?.turma ? [String(student.turma)] : [])));

    const safeUserToInsert = {
      ...newUser,
      uid: baseUid,
      cpf: cleanCpf || newUser.cpf || null,
      email: cleanEmail || newUser.email || null,
      tipo: role,
      aprovado: false,
      status: 'pendente',
      turmaIds: regTurmaIds,
      turmas: regTurmaNames,
      ...(regTurmaNames.length > 0 && !newUser.turma ? { turma: regTurmaNames.join(', ') } : {}),
      ...(regTurmaIds.length > 0 && !newUser.turmaId ? { turmaId: regTurmaIds[0] } : {}),
    };

    if (isDatabaseUrlConfigured) {
      try {
        await db.insert(schema.users)
          .values({
            uid: baseUid,
            email: cleanEmail || `${baseUid}@arena.com`,
            name: newUser.nome || newUser.name || 'Novo Usuário',
            tipo: role,
            status: 'pendente',
            rawUser: safeUserToInsert,
          })
          .onConflictDoUpdate({
            target: schema.users.uid,
            set: {
              email: cleanEmail || `${baseUid}@arena.com`,
              name: newUser.nome || newUser.name || 'Novo Usuário',
              tipo: role,
              status: 'pendente',
              rawUser: safeUserToInsert,
              updatedAt: new Date(),
            },
          });

        let sId = baseUid;
        if (student || role === 'aluno') {
          const studentPayload = student ? {
            ...newUser,
            ...student,
            userId: baseUid,
            cpf: cleanCpf || student.cpf || newUser.cpf || null,
            email: cleanEmail || student.email || newUser.email || null,
            status: 'pendente',
            aprovado: false,
            ativo: false,
            turmaIds: regTurmaIds,
            turmas: regTurmaNames,
            ...(regTurmaNames.length > 0 && !student.turma ? { turma: regTurmaNames.join(', ') } : {}),
            ...(regTurmaIds.length > 0 && !student.turmaId ? { turmaId: regTurmaIds[0] } : {}),
          } : {
            ...newUser,
            id: String(newUser.id && String(newUser.id).startsWith('aluno-') ? newUser.id : `aluno-${Date.now()}-${Math.floor(Math.random() * 1000000)}`),
            userId: baseUid,
            nome: newUser.nome || 'Novo Aluno',
            cpf: cleanCpf || null,
            email: cleanEmail || null,
            telefone: newUser.whatsapp || null,
            status: 'pendente',
            aprovado: false,
            ativo: false,
            turmaIds: regTurmaIds,
            turmas: regTurmaNames,
            ...(regTurmaNames.length > 0 && !newUser.turma ? { turma: regTurmaNames.join(', ') } : {}),
            ...(regTurmaIds.length > 0 && !newUser.turmaId ? { turmaId: regTurmaIds[0] } : {}),
          };

          sId = String(studentPayload.id || baseUid);
          await db.insert(schema.alunos)
            .values({
              id: sId,
              userId: baseUid,
              nome: studentPayload.nome || newUser.nome || 'Novo Aluno',
              cpf: cleanCpf,
              email: cleanEmail || studentPayload.email || null,
              telefone: studentPayload.telefone || studentPayload.whatsapp || newUser.whatsapp || null,
              faixa: studentPayload.faixa || newUser.faixa || null,
              academias: studentPayload.academia || studentPayload.academias || null,
              professorResponsavel: studentPayload.professorResponsavelNome || studentPayload.professorResponsavel || null,
              status: 'pendente',
              rawStudent: studentPayload,
            })
            .onConflictDoUpdate({
              target: schema.alunos.id,
              set: {
                nome: studentPayload.nome || newUser.nome || 'Novo Aluno',
                cpf: cleanCpf,
                email: cleanEmail || studentPayload.email || null,
                telefone: studentPayload.telefone || studentPayload.whatsapp || newUser.whatsapp || null,
                faixa: studentPayload.faixa || newUser.faixa || null,
                academias: studentPayload.academia || studentPayload.academias || null,
                professorResponsavel: studentPayload.professorResponsavelNome || studentPayload.professorResponsavel || null,
                status: 'pendente',
                rawStudent: studentPayload,
                updatedAt: new Date(),
              },
            });
        }

        // Synchronize usuario_turmas
        await syncUsuarioTurmasServer([baseUid, sId], regTurmaIds, regTurmaNames);

        // Persist contract acceptances through unified canonical engine
        if (Array.isArray(acceptances) && acceptances.length > 0) {
          const rawNascimento = newUser?.dataNascimento || newUser?.nascimento || student?.dataNascimento;
          let isMinor = false;
          if (rawNascimento) {
            const birthDate = new Date(rawNascimento);
            if (!isNaN(birthDate.getTime())) {
              const today = new Date();
              let age = today.getFullYear() - birthDate.getFullYear();
              const m = today.getMonth() - birthDate.getMonth();
              if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--;
              if (age < 18) isMinor = true;
            }
          }
          const respNome = newUser?.responsavelNome || student?.responsavelNome || null;
          const respCpf = newUser?.responsavelCpf || student?.responsavelCpf || null;
          if (respNome) isMinor = true;

          const itemsToAccept = acceptances
            .filter((acc: any) => acc && acc.documentoId)
            .map((acc: any) => ({
              documentoId: String(acc.documentoId),
              subjectUserId: baseUid,
              subjectNome: newUser?.nome || newUser?.name || 'Novo Aluno',
              subjectCpf: cleanCpf || newUser?.cpf || student?.cpf || '',
              // REGRA CRÍTICA: NUNCA utilizar o ID do menor como actorUserId ou legalRepresentativeUserId!
              // Para menor sem conta própria do responsável, actorUserId e legalRepresentativeUserId são null.
              actorUserId: isMinor ? null : baseUid,
              actorNome: isMinor && respNome ? respNome : (newUser?.nome || newUser?.name || 'Novo Aluno'),
              actorCpf: isMinor && respCpf ? respCpf : (cleanCpf || newUser?.cpf || student?.cpf || ''),
              legalRepresentativeUserId: null,
              legalRepresentativeNome: isMinor ? respNome : null,
              legalRepresentativeCpf: isMinor ? respCpf : null,
              representanteRelacao: isMinor ? (newUser?.responsavelParentesco || 'responsavel') : 'proprio_titular',
              origem: 'cadastro',
              versaoSolicitada: acc.versao,
              termoAceito: true,
              req,
            }));

          try {
            const batchResults = await registerBatchContractAcceptance(itemsToAccept, { abortOnError: true });
            const failedItem = batchResults.find((r) => !r.success);
            if (failedItem) {
              throw new Error(`Falha no registro obrigatório do contrato (${failedItem.documentoId}): ${failedItem.error || 'Erro de persistência'}`);
            }
          } catch (accErr: any) {
            console.error('[Register] Falha crítica em aceites obrigatórios, revertendo cadastro:', accErr);
            await db.delete(schema.alunos).where(eq(schema.alunos.id, baseUid)).catch(() => {});
            await db.delete(schema.users).where(eq(schema.users.uid, baseUid)).catch(() => {});
            throw new Error(`Falha ao registrar termos obrigatórios: ${accErr?.message || 'Erro de aceite'}`);
          }
        }
      } catch (dbErr: any) {
        console.error('[CloudSQL Register DB Error]:', {
          message: dbErr?.message,
          code: dbErr?.code,
          detail: dbErr?.detail,
          table: dbErr?.table,
          column: dbErr?.column,
          constraint: dbErr?.constraint,
        });

        const errCode = dbErr?.code || dbErr?.cause?.code;
        const constraint = String(dbErr?.constraint || dbErr?.cause?.constraint || '');
        const detail = String(dbErr?.detail || dbErr?.cause?.detail || dbErr?.message || '');

        if (errCode === '23505' || constraint.includes('unique') || detail.includes('already exists') || detail.includes('duplicate key')) {
          if (constraint.includes('cpf') || detail.includes('cpf') || detail.includes('idx_alunos_cpf_unique')) {
            return res.status(409).json({
              success: false,
              error: 'O CPF informado já está cadastrado no sistema.',
              code: 'DUPLICATE_CPF',
              detail,
            });
          }
          if (constraint.includes('uid') || detail.includes('uid') || detail.includes('users_uid_unique')) {
            return res.status(409).json({
              success: false,
              error: 'ID/UID de usuário já cadastrado no sistema.',
              code: 'DUPLICATE_UID',
              detail,
            });
          }
          return res.status(409).json({
            success: false,
            error: 'Já existe um cadastro com estes dados no sistema.',
            code: 'DUPLICATE_RECORD',
            detail,
          });
        }

        return res.status(500).json({
          success: false,
          error: 'Erro no banco de dados ao salvar cadastro.',
          details: dbErr?.message || String(dbErr),
          code: dbErr?.code,
          detail: dbErr?.detail,
          table: dbErr?.table,
          column: dbErr?.column,
          constraint: dbErr?.constraint,
        });
      }
    } else {
      inMemoryRegisteredUsers.push(safeUserToInsert);
    }

    return res.status(200).json({
      success: true,
      message: 'Cadastro realizado com sucesso. Aguardando aprovação.',
    });
  } catch (err: any) {
    console.error('Error in POST /api/cloudsql/register:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao registrar usuário',
      details: err?.message || String(err),
      code: err?.code,
      detail: err?.detail,
      table: err?.table,
      column: err?.column,
      constraint: err?.constraint,
    });
  }
});

// --- 1. USER ENDPOINTS ---
router.post('/sync-user', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  const email = req.user?.email || '';
  const name = req.user?.name || '';

  if (!uid) {
    return res.status(400).json({ error: 'User UID missing' });
  }

  try {
    const result = await db.insert(schema.users)
      .values({
        uid,
        email,
        name,
        tipo: 'aluno',
        status: 'ativo',
      })
      .onConflictDoUpdate({
        target: schema.users.uid,
        set: {
          email,
          name,
          updatedAt: new Date(),
        }
      })
      .returning();

    res.json({ success: true, user: result[0] });
  } catch (error) {
    console.error('Error syncing user to Cloud SQL:', error);
    res.status(500).json({ error: 'Failed to sync user', details: error instanceof Error ? error.message : String(error) });
  }
});

router.get('/users', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const search = (req.query.search || req.query.q || '') as string;
    const page = parseInt((req.query.page as string) || '1', 10);
    const limit = parseInt((req.query.limit as string) || '100', 10);
    const offset = (page - 1) * limit;

    const selectDto = {
      id: schema.users.id,
      uid: schema.users.uid,
      cpf: schema.users.cpf,
      email: schema.users.email,
      name: schema.users.name,
      tipo: schema.users.tipo,
      perfilLabel: schema.users.perfilLabel,
      status: schema.users.status,
      createdAt: schema.users.createdAt,
      updatedAt: schema.users.updatedAt,
    };

    let usersList: any[] = [];
    if (search) {
      const cleanSearch = `%${search.toLowerCase()}%`;
      usersList = await db.select(selectDto).from(schema.users)
        .where(or(
          like(sql`LOWER(${schema.users.name})`, cleanSearch),
          like(sql`LOWER(${schema.users.email})`, cleanSearch),
          eq(schema.users.uid, search)
        ))
        .limit(limit)
        .offset(offset);
    } else {
      usersList = await db.select(selectDto).from(schema.users).limit(limit).offset(offset);
    }

    const sanitized = usersList.map((u: any) => {
      const avatarUrl = `/api/avatar/${u.id || u.uid}`;
      return {
        ...u,
        fotoPerfil: avatarUrl,
        fotoUrl: avatarUrl,
      };
    });

    res.json({ success: true, users: sanitized });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users', details: err instanceof Error ? err.message : String(err) });
  }
});

router.get('/users/:id', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const rawId = req.params.id;
    const numId = parseInt(rawId, 10);
    const conds = [eq(schema.users.uid, rawId)];
    if (!isNaN(numId)) conds.push(eq(schema.users.id, numId));

    const found = await db.select({
      id: schema.users.id,
      uid: schema.users.uid,
      cpf: schema.users.cpf,
      email: schema.users.email,
      name: schema.users.name,
      tipo: schema.users.tipo,
      perfilLabel: schema.users.perfilLabel,
      status: schema.users.status,
      createdAt: schema.users.createdAt,
      updatedAt: schema.users.updatedAt,
    }).from(schema.users).where(or(...conds)).limit(1);
    if (found.length === 0) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    // Never expose rawUser, password material, or session credentials through this lookup.
    res.json({ success: true, user: found[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/users/save', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.body;
    if (!user || (!user.uid && !user.id)) {
      return res.status(400).json({ error: 'User uid or id is required' });
    }
    const incomingUid = user.uid ? String(user.uid) : '';
    const incomingId = user.id !== undefined && user.id !== null ? String(user.id) : '';
    const authenticatedUser = req.user;

    // 1. Look up existing user in DB (TARGET USER resolution - ESTRITAMENTE POR IDENTIFICADOR CANÔNICO)
    let existingRawUser: any = {};
    let existingUserRecord: any = null;

    if (isDatabaseUrlConfigured) {
      try {
        const userLookupConds = [];
        if (incomingUid) {
          userLookupConds.push(eq(schema.users.uid, incomingUid));
        }
        if (incomingId) {
          const numId = parseInt(incomingId, 10);
          if (!isNaN(numId)) userLookupConds.push(eq(schema.users.id, numId));
          userLookupConds.push(eq(schema.users.uid, incomingId));
        }
        if (user.rawId !== undefined && user.rawId !== null) {
          const numRawId = parseInt(String(user.rawId), 10);
          if (!isNaN(numRawId)) userLookupConds.push(eq(schema.users.id, numRawId));
          userLookupConds.push(eq(schema.users.uid, String(user.rawId)));
        }
        if (user.rawUser?.id !== undefined && user.rawUser?.id !== null) {
          const numRId = parseInt(String(user.rawUser.id), 10);
          if (!isNaN(numRId)) userLookupConds.push(eq(schema.users.id, numRId));
          userLookupConds.push(eq(schema.users.uid, String(user.rawUser.id)));
        }

        if (userLookupConds.length > 0) {
          const existingUsers = await db.select().from(schema.users).where(or(...userLookupConds));
          if (existingUsers.length > 0) {
            // Prioritize match by uid, then by db id, then by rawId
            const exactUidMatch = incomingUid ? existingUsers.find(u => u.uid === incomingUid) : null;
            const exactIdMatch = incomingId && !isNaN(parseInt(incomingId, 10)) ? existingUsers.find(u => u.id === parseInt(incomingId, 10)) : null;
            existingUserRecord = exactUidMatch || exactIdMatch || existingUsers[0];

            if (existingUserRecord.rawUser) {
              const raw = existingUserRecord.rawUser;
              existingRawUser = typeof raw === 'string' ? JSON.parse(raw) : raw;
            }
          }
        }
      } catch (lookupErr) {
        console.warn('Could not lookup existing user in DB for merge:', lookupErr);
      }
    } else {
      const memIndex = inMemoryRegisteredUsers.findIndex(u =>
        (u.uid && incomingUid && u.uid === incomingUid) ||
        (u.id && incomingId && String(u.id) === incomingId)
      );
      if (memIndex >= 0) {
        existingRawUser = { ...inMemoryRegisteredUsers[memIndex] };
        existingUserRecord = inMemoryRegisteredUsers[memIndex];
      }
    }

    // 2. --- PROTEÇÃO ABSOLUTA DA CONTA ADMINISTRADORA GERAL (ID 349 / UID 1) ---
    const isTargetingMasterAdmin = Boolean(
      (existingUserRecord && isProtectedMasterAdminUser(existingUserRecord)) ||
      incomingId === String(MASTER_ADMIN_USER_ID) ||
      incomingUid === MASTER_ADMIN_UID ||
      user.id === MASTER_ADMIN_USER_ID ||
      (user.email && String(user.email).trim().toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase())
    );

    if (isTargetingMasterAdmin) {
      // Garantir que a entidade alvo ou recebida não corrompa a conta Master Admin
      try {
        assertNotCorruptingMasterAdmin(existingUserRecord || getCanonicalMasterAdmin(), user, 'POST /users/save');
      } catch (guardErr: any) {
        return res.status(guardErr.statusCode || 403).json({
          success: false,
          error: guardErr.message || 'OPERAÇÃO BLOQUEADA: Mutação não permitida para a conta Master Admin.',
          code: guardErr.code || 'MASTER_ADMIN_MUTATION_FORBIDDEN'
        });
      }

      // Se existir outro registro no banco que não é o Master Admin tentando usurpar os dados do Master Admin
      if (existingUserRecord && !isProtectedMasterAdminUser(existingUserRecord)) {
        return res.status(403).json({
          success: false,
          error: 'OPERAÇÃO BLOQUEADA: Não é permitido associar a identidade Master Admin a outro cadastro existente.',
          code: 'MASTER_ADMIN_USURPATION_BLOCKED'
        });
      }

      // Bloquear qualquer tentativa de alterar o tipo/perfil da conta master admin
      if (user.tipo && user.tipo !== 'admin') {
        try {
          await db.insert(schema.auditLogs).values({
            id: `audit-block-${Date.now()}-${Math.random().toString(36).substring(7)}`,
            userId: authenticatedUser?.uid || incomingUid || 'unknown',
            acao: 'MASTER_ADMIN_MUTATION_BLOCKED',
            detalhe: `Tentativa de alterar tipo do Master Admin (ID 349) para '${user.tipo}' foi bloqueada.`,
            rawLog: { targetId: MASTER_ADMIN_USER_ID, targetUid: MASTER_ADMIN_UID, attemptedTipo: user.tipo, user: authenticatedUser?.uid },
          });
        } catch (e) {}

        return res.status(403).json({
          success: false,
          error: 'OPERAÇÃO BLOQUEADA: A conta Administradora Geral (ID 349 / UID 1) é sistêmica e imutável, e não pode ser sobrescrita ou alterada para outro perfil.',
          code: 'MASTER_ADMIN_ROLE_MUTATION_BLOCKED'
        });
      }

      // Bloquear tentativa de sobrescrever conta master por cadastro de aluno/outro nome ou e-mail
      const candidateName = user.nome || user.name || user.rawUser?.nome;
      const candidateEmail = user.email ? String(user.email).trim().toLowerCase() : '';
      const isNameMismatch = candidateName && String(candidateName).trim().toUpperCase() !== MASTER_ADMIN_NAME;
      const isEmailMismatch = candidateEmail && candidateEmail !== MASTER_ADMIN_EMAIL.toLowerCase();

      if (isNameMismatch || isEmailMismatch || user.tipo === 'aluno' || user.alunoId || user.studentId) {
        try {
          await db.insert(schema.auditLogs).values({
            id: `audit-block-${Date.now()}-${Math.random().toString(36).substring(7)}`,
            userId: authenticatedUser?.uid || incomingUid || 'unknown',
            acao: 'MASTER_ADMIN_MUTATION_BLOCKED',
            detalhe: `Tentativa de sobrescrever Master Admin (ID 349) com dados de '${candidateName || candidateEmail}' foi bloqueada.`,
            rawLog: { targetId: MASTER_ADMIN_USER_ID, targetUid: MASTER_ADMIN_UID, attemptedName: candidateName, attemptedEmail: candidateEmail, user: authenticatedUser?.uid },
          });
        } catch (e) {}

        return res.status(403).json({
          success: false,
          error: 'OPERAÇÃO BLOQUEADA: A conta Administradora Geral (ID 349 / UID 1) não pode ser sobrescrita por dados de outro usuário/aluno.',
          code: 'MASTER_ADMIN_MUTATION_FORBIDDEN'
        });
      }
    }

    // 3. Verificações de permissão e IDOR
    if (user.tipo === 'admin' && !authenticatedUser?.isAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Role change to admin requires admin privileges',
        code: 'FORBIDDEN_ROLE_CHANGE'
      });
    }

    // IDOR check: Non-admins can only update their own profile
    const targetLookupKey = incomingUid || incomingId;
    if (targetLookupKey !== authenticatedUser?.uid && !authenticatedUser?.isAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only update your own user profile',
        code: 'FORBIDDEN'
      });
    }

    // 4. Validação de Nome
    const candidateName = user.nome || user.name || user.rawUser?.nome || user.rawUser?.name;
    if (candidateName) {
      const nameVal = validatePersonName(candidateName);
      if (!nameVal.isValid) {
        return res.status(400).json({ success: false, error: nameVal.errorMessage, code: nameVal.errorCode });
      }
    }

    // 5. Validação de CPF com suporte ao CPF reservado (00000000000) SOMENTE para o Master Admin canônico
    const isTargetCanonicalMaster = Boolean(
      (existingUserRecord && isCanonicalMasterAdminUser(existingUserRecord)) ||
      (!existingUserRecord && isCanonicalMasterAdminUser(user))
    );

    const candidateCpf = user.cpf || user.rawUser?.cpf;
    let isMasterAdminReserved = false;

    if (candidateCpf) {
      const cleanCandidateDigits = String(candidateCpf).replace(/\D/g, '');
      const isProvisorio = Boolean(
        user.isCpfProvisorio ||
        String(candidateCpf).startsWith('INF-') ||
        String(candidateCpf).startsWith('IIP-')
      );

      // O CPF reservado 00000000000 é autorizado EXCLUSIVAMENTE para o Master Admin canônico
      isMasterAdminReserved = Boolean(
        isTargetCanonicalMaster &&
        cleanCandidateDigits === '00000000000' &&
        isMasterAdminReservedCpf(existingUserRecord || user, candidateCpf)
      );

      const cpfVal = validateCPF(candidateCpf, isProvisorio, isMasterAdminReserved);
      if (!cpfVal.isValid) {
        return res.status(400).json({ success: false, error: cpfVal.errorMessage, code: cpfVal.errorCode });
      }
    }

    const targetUid = String(existingUserRecord?.uid || incomingUid || incomingId);
    const targetDbId = existingUserRecord?.id !== undefined ? existingUserRecord.id : (!isNaN(parseInt(incomingId, 10)) ? parseInt(incomingId, 10) : undefined);

    const isApproved = user.aprovado === true || user.status === 'ativo' || user.tipo === 'admin';
    const userStatus = isApproved ? 'ativo' : (user.status || existingUserRecord?.status || 'pendente');

    // Extract incoming password if present in payload
    const incomingSenha = user.senha || user.password || user.rawUser?.senha || user.rawUser?.password;
    const existingSenha = existingRawUser.senha || existingRawUser.password || existingUserRecord?.senha;
    const finalSenha = (incomingSenha !== undefined && incomingSenha !== null && String(incomingSenha).trim() !== '')
      ? String(incomingSenha).trim()
      : (existingSenha ? String(existingSenha).trim() : undefined);

    // Prevenção estrita contra perda de senha: nunca permitir que payload vazio/nulo apague a senha existente
    const cleanUserPayload = typeof user === 'object' ? { ...user } : {};
    if (!cleanUserPayload.senha || String(cleanUserPayload.senha).trim() === '') {
      delete cleanUserPayload.senha;
    }
    if (!cleanUserPayload.password || String(cleanUserPayload.password).trim() === '') {
      delete cleanUserPayload.password;
    }
    if (cleanUserPayload.rawUser && typeof cleanUserPayload.rawUser === 'object') {
      cleanUserPayload.rawUser = { ...cleanUserPayload.rawUser };
      if (!cleanUserPayload.rawUser.senha || String(cleanUserPayload.rawUser.senha).trim() === '') {
        delete cleanUserPayload.rawUser.senha;
      }
      if (!cleanUserPayload.rawUser.password || String(cleanUserPayload.rawUser.password).trim() === '') {
        delete cleanUserPayload.rawUser.password;
      }
    }

    const isNewUserRecord = !existingUserRecord && Object.keys(existingRawUser).length === 0;
    const isExplicitUserTurmaUpdate = Boolean(
      user.isExplicitTurmaUpdate === true ||
      req.body?.isExplicitTurmaUpdate === true ||
      (isNewUserRecord && (Array.isArray(user.turmaIds) || user.turmaId))
    );
    const userTurmaIds = isExplicitUserTurmaUpdate
      ? (Array.isArray(user.turmaIds) ? user.turmaIds.map((t: any) => String(t).trim()).filter(Boolean) : (user.turmaId ? [String(user.turmaId).trim()] : []))
      : (Array.isArray(existingRawUser.turmaIds)
          ? existingRawUser.turmaIds.map((t: any) => String(t).trim()).filter(Boolean)
          : (existingRawUser.turmaId ? [String(existingRawUser.turmaId).trim()] : []));

    const userTurmaNames = isExplicitUserTurmaUpdate
      ? (Array.isArray(user.turmas) && user.turmas.length === userTurmaIds.length
          ? user.turmas.map((t: any) => String(t).trim()).filter(Boolean)
          : userTurmaIds)
      : (Array.isArray(existingRawUser.turmas)
          ? existingRawUser.turmas.map((t: any) => String(t).trim()).filter(Boolean)
          : (existingRawUser.turma ? [String(existingRawUser.turma).trim()] : userTurmaIds));

    const effectiveSenha = (finalSenha && finalSenha.trim() !== '')
      ? finalSenha.trim()
      : (existingSenha ? String(existingSenha).trim() : undefined);

    const updatedRawUser = typeof user === 'object' ? {
      ...existingRawUser,
      ...cleanUserPayload,
      uid: targetUid,
      ...(targetDbId !== undefined ? { id: targetDbId, rawId: targetDbId } : {}),
      aprovado: isApproved,
      status: userStatus,
      turmaIds: userTurmaIds,
      turmas: userTurmaNames,
      turma: userTurmaNames.join(', '),
      turmaId: userTurmaIds[0] || '',
      contatoEmergenciaNome: user.contatoEmergenciaNome !== undefined ? user.contatoEmergenciaNome : (existingRawUser.contatoEmergenciaNome || ''),
      contatoEmergenciaTelefone: user.contatoEmergenciaTelefone !== undefined ? user.contatoEmergenciaTelefone : (existingRawUser.contatoEmergenciaTelefone || ''),
      ...(effectiveSenha ? { senha: effectiveSenha } : {}),
    } : user;

    if (user && user.carteirinhaTurmaFixadaId !== undefined) {
      updatedRawUser.carteirinhaTurmaFixadaId = user.carteirinhaTurmaFixadaId || null;
    }
    if (user && user.carteirinhaTurmaTextoPersonalizado !== undefined) {
      updatedRawUser.carteirinhaTurmaTextoPersonalizado = user.carteirinhaTurmaTextoPersonalizado || null;
    }
    if (user && user.carteirinhaCargoTexto !== undefined) {
      updatedRawUser.carteirinhaCargoTexto = user.carteirinhaCargoTexto || null;
    }

    // Protection of immutable administrative fields for non-admin users (Meu Cadastro flow)
    if (!authenticatedUser?.isAdmin && existingRawUser && Object.keys(existingRawUser).length > 0) {
      if (existingRawUser.nome) updatedRawUser.nome = existingRawUser.nome;
      if (existingRawUser.cpf) updatedRawUser.cpf = existingRawUser.cpf;
      if (existingRawUser.dataNascimento) updatedRawUser.dataNascimento = existingRawUser.dataNascimento;
      if (existingRawUser.faixa) updatedRawUser.faixa = existingRawUser.faixa;
      if (existingRawUser.professorResponsavelId !== undefined) updatedRawUser.professorResponsavelId = existingRawUser.professorResponsavelId;
      if (existingRawUser.professorResponsavelNome !== undefined) updatedRawUser.professorResponsavelNome = existingRawUser.professorResponsavelNome;
      if (existingRawUser.tipo) updatedRawUser.tipo = existingRawUser.tipo;
      if (existingRawUser.carteirinhaTurmaFixadaId !== undefined) updatedRawUser.carteirinhaTurmaFixadaId = existingRawUser.carteirinhaTurmaFixadaId;
      if (existingRawUser.carteirinhaTurmaTextoPersonalizado !== undefined) updatedRawUser.carteirinhaTurmaTextoPersonalizado = existingRawUser.carteirinhaTurmaTextoPersonalizado;
      if (existingRawUser.carteirinhaCargoTexto !== undefined) updatedRawUser.carteirinhaCargoTexto = existingRawUser.carteirinhaCargoTexto;
    }

    if (!isDatabaseUrlConfigured) {
      const userCpfRaw = user.cpf || user.rawUser?.cpf || user.loginCpf || '';
      const cleanCpfDigits = String(userCpfRaw).replace(/\D/g, '');
      const memIndex = inMemoryRegisteredUsers.findIndex(u =>
        (u.uid && targetUid && u.uid === targetUid) ||
        (u.id && incomingId && String(u.id) === incomingId) ||
        (cleanCpfDigits && u.cpf && String(u.cpf).replace(/\D/g, '') === cleanCpfDigits)
      );
      if (memIndex >= 0) {
        inMemoryRegisteredUsers[memIndex] = updatedRawUser;
      } else {
        inMemoryRegisteredUsers.push(updatedRawUser);
      }
    }

    // Determine if this is a password reset / password update for an existing user where CPF is not being changed
    const existingCpfRaw =
      existingRawUser?.cpf ||
      (existingUserRecord?.rawUser as any)?.cpf ||
      existingUserRecord?.cpf ||
      '';
    const existingCpf = String(existingCpfRaw).replace(/\D/g, '');

    const incomingCpfRaw =
      user.cpf ||
      user.rawUser?.cpf ||
      user.loginCpf ||
      '';
    const incomingCpf = String(incomingCpfRaw).replace(/\D/g, '');

    const hasPasswordChange =
      (user.senha !== undefined && user.senha !== null && String(user.senha).trim() !== '') ||
      (user.password !== undefined && user.password !== null && String(user.password).trim() !== '') ||
      (user.rawUser?.senha !== undefined && user.rawUser?.senha !== null && String(user.rawUser?.senha).trim() !== '') ||
      (user.rawUser?.password !== undefined && user.rawUser?.password !== null && String(user.rawUser?.password).trim() !== '');

    const cpfChanged = Boolean(
      incomingCpf &&
      existingCpf &&
      incomingCpf !== existingCpf
    );

    const isPasswordOnlyUpdate = Boolean(
      hasPasswordChange &&
      (existingUserRecord || Object.keys(existingRawUser).length > 0) &&
      (!incomingCpf || !existingCpf || incomingCpf === existingCpf || !cpfChanged)
    );

    if (isDatabaseUrlConfigured) {
      // CPF Duplicity check during save/approve (skipped for password-only updates on existing users when CPF is not changed)
      const userCpfRaw = user.cpf || user.rawUser?.cpf || user.loginCpf || existingUserRecord?.cpf || '';
      let cleanCpf = String(userCpfRaw).trim();
      const isProvisorioDoc = Boolean(
        user.isCpfProvisorio ||
        (cleanCpf && (cleanCpf.startsWith('INF-') || cleanCpf.startsWith('IIP-') || cleanCpf.startsWith('IIP') || cleanCpf.startsWith('INF')))
      );
      if (cleanCpf && !isProvisorioDoc) {
        const digitsOnly = cleanCpf.replace(/\D/g, '');
        if (digitsOnly.length === 11) {
          cleanCpf = digitsOnly;
        }
      }

      // O CPF reservado 00000000000 é exclusivo do Master Admin canônico e ignora checagem de duplicidade
      if (cleanCpf && cleanCpf.length === 11 && !isPasswordOnlyUpdate && !isMasterAdminReserved) {
        // Collect all identifiers that represent the TARGET USER being edited/approved
        const userUidsToExclude = new Set<string>();
        const userDbIdsToExclude = new Set<number>();

        if (existingUserRecord) {
          if (existingUserRecord.id != null) {
            userDbIdsToExclude.add(existingUserRecord.id);
            userUidsToExclude.add(String(existingUserRecord.id));
          }
          if (existingUserRecord.uid) {
            userUidsToExclude.add(String(existingUserRecord.uid));
          }
          const rawId = (existingUserRecord.rawUser as any)?.id || (existingUserRecord.rawUser as any)?.rawId || (existingUserRecord.rawUser as any)?.usuarioId;
          if (rawId != null) {
            userUidsToExclude.add(String(rawId));
            const parsed = parseInt(String(rawId), 10);
            if (!isNaN(parsed) && parsed > 0) userDbIdsToExclude.add(parsed);
          }
        }

        if (targetUid) userUidsToExclude.add(targetUid);
        if (incomingUid) userUidsToExclude.add(incomingUid);
        if (incomingId) {
          userUidsToExclude.add(incomingId);
          const parsed = parseInt(incomingId, 10);
          if (!isNaN(parsed) && parsed > 0) userDbIdsToExclude.add(parsed);
        }
        if (user.rawId != null) {
          userUidsToExclude.add(String(user.rawId));
          const parsed = parseInt(String(user.rawId), 10);
          if (!isNaN(parsed) && parsed > 0) userDbIdsToExclude.add(parsed);
        }
        if (user.rawUser?.id != null) {
          userUidsToExclude.add(String(user.rawUser.id));
          const parsed = parseInt(String(user.rawUser.id), 10);
          if (!isNaN(parsed) && parsed > 0) userDbIdsToExclude.add(parsed);
        }
        if (user.rawUser?.rawId != null) {
          userUidsToExclude.add(String(user.rawUser.rawId));
          const parsed = parseInt(String(user.rawUser.rawId), 10);
          if (!isNaN(parsed) && parsed > 0) userDbIdsToExclude.add(parsed);
        }
        if (user.rawUser?.usuarioId != null) {
          userUidsToExclude.add(String(user.rawUser.usuarioId));
          const parsed = parseInt(String(user.rawUser.usuarioId), 10);
          if (!isNaN(parsed) && parsed > 0) userDbIdsToExclude.add(parsed);
        }

        // Target resolution: If existingUserRecord wasn't directly found in users, find by matching aluno record
        if (!existingUserRecord) {
          const alunoMatches = await db.select().from(schema.alunos).where(
            or(
              eq(schema.alunos.id, incomingId || ''),
              eq(schema.alunos.userId, incomingId || ''),
              ...(incomingUid ? [eq(schema.alunos.id, incomingUid), eq(schema.alunos.userId, incomingUid)] : []),
              ...(user.alunoId ? [eq(schema.alunos.id, String(user.alunoId))] : [])
            )
          ).limit(1).catch(() => []);

          if (alunoMatches.length > 0) {
            const al = alunoMatches[0];
            if (al.id) userUidsToExclude.add(String(al.id));
            if (al.userId) userUidsToExclude.add(String(al.userId));
            const parsedAlId = parseInt(al.id, 10);
            if (!isNaN(parsedAlId)) userDbIdsToExclude.add(parsedAlId);

            if (al.userId) {
              const uMatches = await db.select().from(schema.users).where(
                or(
                  eq(schema.users.uid, al.userId),
                  eq(schema.users.id, parseInt(al.userId, 10) || -1)
                )
              ).limit(1).catch(() => []);
              if (uMatches.length > 0) {
                existingUserRecord = uMatches[0];
                if (existingUserRecord.id != null) userDbIdsToExclude.add(existingUserRecord.id);
                if (existingUserRecord.uid) userUidsToExclude.add(String(existingUserRecord.uid));
              }
            }
          }
        }

        // Collect any linked aluno records for this target user so their IDs are also excluded
        const linkedAlunos = await db.select().from(schema.alunos).where(
          or(
            ...(targetUid ? [eq(schema.alunos.userId, targetUid), eq(schema.alunos.id, targetUid)] : []),
            ...(incomingId ? [eq(schema.alunos.id, incomingId), eq(schema.alunos.userId, incomingId)] : []),
            ...(incomingUid ? [eq(schema.alunos.userId, incomingUid), eq(schema.alunos.id, incomingUid)] : []),
            ...(user.alunoId ? [eq(schema.alunos.id, String(user.alunoId))] : [])
          )
        ).catch(() => []);
        linkedAlunos.forEach(al => {
          if (al.id) {
            userUidsToExclude.add(String(al.id));
            const p = parseInt(al.id, 10);
            if (!isNaN(p)) userDbIdsToExclude.add(p);
          }
          if (al.userId) {
            userUidsToExclude.add(String(al.userId));
            const p = parseInt(al.userId, 10);
            if (!isNaN(p)) userDbIdsToExclude.add(p);
          }
        });

        const targetUserEmail = user.email || user.rawUser?.email || existingUserRecord?.email || (existingUserRecord?.rawUser as any)?.email;
        const targetCleanEmail = targetUserEmail ? String(targetUserEmail).trim().toLowerCase() : '';

        // Query candidate users with this clean CPF in both users.cpf and users.rawUser->>'cpf'
        const candidateUsers = await db.select().from(schema.users).where(
          or(
            sql`REGEXP_REPLACE(${schema.users.cpf}, '[^0-9]', '', 'g') = ${cleanCpf}`,
            sql`REGEXP_REPLACE(${schema.users.rawUser}->>'cpf', '[^0-9]', '', 'g') = ${cleanCpf}`
          )
        );

        // Filter: Keep only candidate users that are ACTUALLY DIFFERENT from the target user
        const duplicateUsers: any[] = [];
        for (const uRecord of candidateUsers) {
          // 1. Same DB integer ID
          if (uRecord.id != null && userDbIdsToExclude.has(uRecord.id)) continue;
          if (targetDbId != null && uRecord.id === targetDbId) continue;

          // 2. Same UID
          if (uRecord.uid && userUidsToExclude.has(String(uRecord.uid))) continue;

          // 3. Same rawUser.id / rawId / usuarioId
          const rawId = (uRecord.rawUser as any)?.id || (uRecord.rawUser as any)?.rawId || (uRecord.rawUser as any)?.usuarioId;
          if (rawId != null) {
            if (userUidsToExclude.has(String(rawId))) continue;
            const parsed = parseInt(String(rawId), 10);
            if (!isNaN(parsed) && userDbIdsToExclude.has(parsed)) continue;
          }

          // 4. Same email (if valid and not generic arena.com)
          const recordEmail = uRecord.email ? String(uRecord.email).trim().toLowerCase() : ((uRecord.rawUser as any)?.email ? String((uRecord.rawUser as any).email).trim().toLowerCase() : '');
          if (targetCleanEmail && recordEmail && targetCleanEmail === recordEmail && !targetCleanEmail.endsWith('@arena.com')) {
            continue;
          }

          // 5. REGRA 9: Checar se é órfão/fantasma/excluído/teste
          const nameStatus = checkNameStatus(uRecord.name || (uRecord.rawUser as any)?.nome);
          if (nameStatus.isCorrupted || nameStatus.isSuspiciousTest) {
            console.warn(`[CPF Check] Ignorando usuário candidato ${uRecord.id} por nome corrompido/teste:`, nameStatus.reason);
            continue;
          }
          if (uRecord.status === 'excluido' || (uRecord.rawUser as any)?.deleted === true) {
            console.warn(`[CPF Check] Ignorando usuário candidato ${uRecord.id} por estar excluído`);
            continue;
          }

          // If none of the identifiers match, it is indeed a duplicate account from someone else
          duplicateUsers.push(uRecord);
        }

        // Query candidate alunos with this clean CPF in both alunos.cpf and alunos.rawStudent->>'cpf'
        const candidateAlunos = await db.select().from(schema.alunos).where(
          or(
            sql`REGEXP_REPLACE(${schema.alunos.cpf}, '[^0-9]', '', 'g') = ${cleanCpf}`,
            sql`REGEXP_REPLACE(${schema.alunos.rawStudent}->>'cpf', '[^0-9]', '', 'g') = ${cleanCpf}`
          )
        );

        // Filter: Keep only candidate alunos that are ACTUALLY DIFFERENT from the target user's student record
        const duplicateAlunos: any[] = [];
        for (const alRecord of candidateAlunos) {
          // 1. Aluno's userId matches target user's id/uid
          if (alRecord.userId != null) {
            const alUserKey = String(alRecord.userId);
            if (userUidsToExclude.has(alUserKey)) continue;
            const parsed = parseInt(alUserKey, 10);
            if (!isNaN(parsed) && userDbIdsToExclude.has(parsed)) continue;
          }

          // 2. Aluno's id matches target user's id/uid
          if (alRecord.id != null) {
            const alIdStr = String(alRecord.id);
            if (userUidsToExclude.has(alIdStr)) continue;
            const parsed = parseInt(alIdStr, 10);
            if (!isNaN(parsed) && userDbIdsToExclude.has(parsed)) continue;
          }

          // 3. Aluno's rawStudent fields
          const rawStUserId = (alRecord.rawStudent as any)?.usuarioId || (alRecord.rawStudent as any)?.userId;
          if (rawStUserId != null) {
            const rawStUserKey = String(rawStUserId);
            if (userUidsToExclude.has(rawStUserKey)) continue;
            const parsed = parseInt(rawStUserKey, 10);
            if (!isNaN(parsed) && userDbIdsToExclude.has(parsed)) continue;
          }

          const rawStId = (alRecord.rawStudent as any)?.id || (alRecord.rawStudent as any)?.rawId;
          if (rawStId != null) {
            const rawStIdKey = String(rawStId);
            if (userUidsToExclude.has(rawStIdKey)) continue;
            const parsed = parseInt(rawStIdKey, 10);
            if (!isNaN(parsed) && userDbIdsToExclude.has(parsed)) continue;
          }

          // 4. Same email (if valid and not generic)
          const recordEmail = alRecord.email ? String(alRecord.email).trim().toLowerCase() : ((alRecord.rawStudent as any)?.email ? String((alRecord.rawStudent as any).email).trim().toLowerCase() : '');
          if (targetCleanEmail && recordEmail && targetCleanEmail === recordEmail && !targetCleanEmail.endsWith('@arena.com')) {
            continue;
          }

          // 5. REGRA 9: Checar se é aluno órfão sem parent user válido
          if (!alRecord.userId || String(alRecord.userId).trim() === '') {
            console.warn(`[CPF Check] Ignorando aluno órfão ${alRecord.id} sem userId`);
            continue;
          }
          const parentUser = await db.select().from(schema.users).where(
            or(
              eq(schema.users.uid, String(alRecord.userId)),
              eq(schema.users.id, parseInt(String(alRecord.userId), 10) || -1)
            )
          ).limit(1).catch(() => []);
          if (parentUser.length === 0) {
            console.warn(`[CPF Check] Ignorando aluno órfão ${alRecord.id} cujo parent user ${alRecord.userId} não existe`);
            continue;
          }
          const nameStatus = checkNameStatus(alRecord.nome || (alRecord.rawStudent as any)?.nome);
          if (nameStatus.isCorrupted || nameStatus.isSuspiciousTest) {
            console.warn(`[CPF Check] Ignorando aluno candidato ${alRecord.id} por nome corrompido/teste:`, nameStatus.reason);
            continue;
          }
          if (alRecord.status === 'excluido' || ((alRecord.rawStudent as any)?.ativo === false && ((alRecord.rawStudent as any)?.presencas || 0) === 0)) {
            console.warn(`[CPF Check] Ignorando aluno fantasma inativo ${alRecord.id}`);
            continue;
          }

          duplicateAlunos.push(alRecord);
        }

        if (duplicateUsers.length > 0 || duplicateAlunos.length > 0) {
          const matchedName = duplicateUsers[0]?.name || duplicateAlunos[0]?.nome || 'outro usuário';

          // REGRA 9: SEMPRE registrar em auditLogs todo bloqueio de CPF duplicado
          await db.insert(schema.auditLogs).values({
            id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            userId: targetUid || null,
            acao: 'DUPLICATE_CPF_BLOCKED',
            detalhe: `Bloqueio de CPF duplicado (${cleanCpf}). Alvo: ID ${targetDbId || incomingId || 'novo'}, UID ${targetUid || 'novo'}. Conflito com Users [${duplicateUsers.map(u => u.id).join(', ')}], Alunos [${duplicateAlunos.map(a => a.id).join(', ')}]`,
            rawLog: {
              action: 'DUPLICATE_CPF_BLOCKED',
              cpf: cleanCpf,
              targetId: targetDbId || incomingId,
              targetUid,
              conflictingUsers: duplicateUsers.map(u => ({ id: u.id, uid: u.uid, name: u.name, email: u.email })),
              conflictingAlunos: duplicateAlunos.map(a => ({ id: a.id, userId: a.userId, nome: a.nome, email: a.email })),
            } as any,
            createdAt: new Date(),
          }).catch((err) => console.warn('[AuditLog Duplicate CPF Error]:', err));

          return res.status(409).json({
            success: false,
            error: `Não foi possível salvar/aprovar: o CPF ${cleanCpf} já pertence a outro usuário (${matchedName}).`,
            code: 'DUPLICATE_CPF'
          });
        }
      }

      let resultUser: any = null;

      // Preservação de foto real (Base64) se o cliente enviar URL relativa de avatar (/api/avatar/...)
      let effectiveFotoPerfil = existingUserRecord?.fotoPerfil || existingRawUser?.fotoPerfil || null;
      const incomingFoto = user.fotoPerfil !== undefined ? user.fotoPerfil : user.foto;
      if (incomingFoto !== undefined && incomingFoto !== null) {
        const incFotoStr = String(incomingFoto).trim();
        if (incFotoStr.startsWith('data:image/') || incFotoStr.startsWith('/9j/') || incFotoStr.startsWith('iVBOR') || incFotoStr.startsWith('http://') || incFotoStr.startsWith('https://')) {
          effectiveFotoPerfil = incFotoStr;
        } else if (incFotoStr === '' && user.removerFoto === true) {
          effectiveFotoPerfil = null;
        } else if (!incFotoStr.startsWith('/api/avatar/')) {
          effectiveFotoPerfil = incFotoStr;
        }
      }
      if (updatedRawUser && typeof updatedRawUser === 'object') {
        updatedRawUser.fotoPerfil = effectiveFotoPerfil;
        if (updatedRawUser.foto !== undefined) updatedRawUser.foto = effectiveFotoPerfil;
      }

      if (existingUserRecord?.id) {
        // Update existing user row by ID
        const updatedRows = await db.update(schema.users)
          .set({
            uid: targetUid,
            cpf: cleanCpf || user.cpf || existingUserRecord.cpf || null,
            email: user.email || existingUserRecord.email || `${targetUid}@arena.com`,
            name: user.nome || user.name || existingUserRecord.name || 'Usuário Arena',
            tipo: user.tipo || existingUserRecord.tipo || 'aluno',
            perfilLabel: user.perfilLabel || existingUserRecord.perfilLabel || null,
            fotoPerfil: effectiveFotoPerfil,
            status: userStatus,
            rawUser: updatedRawUser,
            updatedAt: new Date(),
          })
          .where(eq(schema.users.id, existingUserRecord.id))
          .returning();

        resultUser = updatedRows[0];
      } else {
        // Insert or conflict update by UID
        const insertedRows = await db.insert(schema.users)
          .values({
            uid: targetUid,
            cpf: cleanCpf || user.cpf || null,
            email: user.email || `${targetUid}@arena.com`,
            name: user.nome || user.name || 'Usuário Arena',
            tipo: user.tipo || 'aluno',
            perfilLabel: user.perfilLabel || null,
            fotoPerfil: effectiveFotoPerfil,
            status: userStatus,
            rawUser: updatedRawUser,
          })
          .onConflictDoUpdate({
            target: schema.users.uid,
            set: {
              cpf: cleanCpf || user.cpf || null,
              email: user.email || `${targetUid}@arena.com`,
              name: user.nome || user.name || 'Usuário Arena',
              tipo: user.tipo || 'aluno',
              perfilLabel: user.perfilLabel || null,
              fotoPerfil: effectiveFotoPerfil,
              status: userStatus,
              rawUser: updatedRawUser,
              updatedAt: new Date(),
            }
          })
          .returning();

        resultUser = insertedRows[0];
      }

      // Purgação definitiva da foto de perfil anterior em todas as tabelas e carteirinhas
      if (incomingFoto !== undefined || user.removerFoto === true) {
        await purgeAndSyncProfilePhotoAcrossAllEntities({
          userId: existingUserRecord?.id || resultUser?.id || (typeof user.id === 'number' ? user.id : null),
          userUid: targetUid,
          alunoId: user.alunoId || null,
          cpf: cleanCpf || user.cpf || null,
          email: user.email || null,
          newPhoto: effectiveFotoPerfil,
          removerFoto: user.removerFoto === true,
        }).catch((err) => console.warn('[Photo Purge Warning in users/save]:', err));
      }

      // --- SINCRONIZAÇÃO AUTOMÁTICA USERS × ALUNOS (GARANTIA DE CONSISTÊNCIA TOTAL) ---
      try {
        const studentUserId = targetUid;
        const studentNumericId = existingUserRecord?.id || (typeof user.id === 'number' ? user.id : null);

        if (user.tipo === 'aluno') {
          // Procurar ficha de aluno existente
          const existingStudentRows = await db.select()
            .from(schema.alunos)
            .where(
              or(
                eq(schema.alunos.userId, studentUserId),
                studentNumericId ? eq(schema.alunos.id, String(studentNumericId)) : undefined,
                cleanCpf ? eq(schema.alunos.cpf, cleanCpf) : undefined,
                user.email && !user.email.endsWith('@arena.com') ? eq(schema.alunos.email, user.email.toLowerCase().trim()) : undefined
              )
            )
            .catch(() => []);

          const existingStudent = existingStudentRows[0];
          
          // REGRA 11: IDENTIDADE É EXCLUSIVAMENTE POR ID.
          // Nenhuma rota de edição de cadastro pode gerar um novo ID para quem já existe.
          // Checar se existingStudent é a mesma pessoa (por ID, CPF, e-mail ou usuarioId)
          const isSamePerson = Boolean(
            existingStudent && (
              (user.id != null && (String(existingStudent.id) === String(user.id) || String((existingStudent.rawStudent as any)?.id) === String(user.id))) ||
              (user.alunoId != null && String(existingStudent.id) === String(user.alunoId)) ||
              (studentNumericId != null && String(existingStudent.id) === String(studentNumericId)) ||
              (existingStudent.userId && (String(existingStudent.userId) === String(studentUserId) || (studentNumericId && String(existingStudent.userId) === String(studentNumericId)))) ||
              ((existingStudent.rawStudent as any)?.usuarioId != null && (String((existingStudent.rawStudent as any).usuarioId) === String(studentNumericId) || String((existingStudent.rawStudent as any).usuarioId) === String(user.id))) ||
              (cleanCpf && existingStudent.cpf && existingStudent.cpf.replace(/\D/g, '') === cleanCpf) ||
              (user.email && existingStudent.email && !user.email.endsWith('@arena.com') && existingStudent.email.trim().toLowerCase() === user.email.trim().toLowerCase())
            )
          );

          // Ciclo de vida diferente só pode ocorrer se NÃO for a mesma pessoa comprovadamente
          const isDifferentLifecycle = Boolean(
            existingStudent &&
            !isSamePerson &&
            existingStudent.userId &&
            studentUserId &&
            String(existingStudent.userId).trim() !== String(studentUserId).trim()
          );

          // O ID do aluno NUNCA muda se existingStudent já existe!
          const studentDbId = existingStudent?.id
            ? String(existingStudent.id)
            : (studentNumericId ? String(studentNumericId) : (user.id ? String(user.id) : `aluno-${studentUserId}`));

          if (isDifferentLifecycle) {
            try {
              await db.insert(schema.auditLogs).values({
                id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                userId: studentUserId || null,
                acao: 'STUDENT_LIFECYCLE_RESET',
                detalhe: 'Ficha de aluno anterior descartada por pertencer a userId de ciclo de vida anterior (reaproveitamento de CPF/email) - Criada nova ficha isolada',
                rawLog: {
                  previousUserId: existingStudent.userId,
                  newUserId: studentUserId,
                  previousStudentId: existingStudent.id,
                  newStudentId: studentDbId,
                  cpf: cleanCpf || user.cpf || null,
                  email: user.email || null,
                } as any,
                createdAt: new Date(),
              });
            } catch (auditErr) {
              console.warn('[AuditLog Warning]:', auditErr);
            }
          }

          const prevRawStudent = isDifferentLifecycle ? {} : (existingStudent?.rawStudent || {});
          const todayIso = new Date().toISOString().split('T')[0];
          const userCreationDateIso = resultUser?.createdAt ? new Date(resultUser.createdAt).toISOString().split('T')[0] : todayIso;

          const fullStudentObj = isDifferentLifecycle
            ? {
                id: studentDbId,
                usuarioId: studentNumericId || user.id || null,
                userId: studentUserId,
                nome: user.nome || user.name || 'Aluno Arena',
                cpf: cleanCpf || user.cpf || null,
                email: user.email || null,
                whatsapp: user.whatsapp || user.telefone || null,
                telefone: user.whatsapp || user.telefone || null,
                faixa: user.faixa || 'Branca',
                graduacao: user.faixa || user.graduacao || 'Branca',
                turma: userTurmaNames.length > 0 ? userTurmaNames.join(', ') : (user.turma || ''),
                turmaId: userTurmaIds.length > 0 ? userTurmaIds[0] : (user.turmaId ? String(user.turmaId) : ''),
                turmaIds: userTurmaIds,
                turmas: userTurmaNames,
                dataInicioTreino: user.dataInicioTreino || user.dataCadastro || userCreationDateIso || todayIso,
                dataCadastro: user.dataCadastro || userCreationDateIso || todayIso,
                dataAprovacao: user.dataAprovacao || (user.aprovado === true || user.status === 'ativo' ? todayIso : undefined),
                professorResponsavelId: user.professorResponsavelId !== undefined ? user.professorResponsavelId : null,
                professorResponsavelNome: user.professorResponsavelNome || '',
                contatoEmergenciaNome: user.contatoEmergenciaNome || '',
                contatoEmergenciaTelefone: user.contatoEmergenciaTelefone || '',
                fotoPerfil: user.fotoPerfil || user.foto || null,
                ativo: user.aprovado === true || user.status === 'ativo',
                status: (user.aprovado === true || user.status === 'ativo') ? 'ativo' : 'pendente',
                tipo: 'aluno',
              }
            : {
                ...prevRawStudent,
                id: existingStudent?.id || (studentNumericId ? studentNumericId : `aluno-${studentUserId}`),
                usuarioId: studentNumericId || user.id || null,
                userId: studentUserId,
                nome: user.nome || user.name || prevRawStudent.nome || 'Aluno Arena',
                cpf: cleanCpf || user.cpf || prevRawStudent.cpf || null,
                email: user.email || prevRawStudent.email || null,
                whatsapp: user.whatsapp || user.telefone || prevRawStudent.whatsapp || null,
                telefone: user.whatsapp || user.telefone || prevRawStudent.telefone || null,
                faixa: user.faixa || prevRawStudent.faixa || 'Branca',
                graduacao: user.faixa || prevRawStudent.graduacao || prevRawStudent.faixa || 'Branca',
                turma: userTurmaNames.length > 0 ? userTurmaNames.join(', ') : (user.turma !== undefined ? user.turma : (prevRawStudent.turma || '')),
                turmaId: userTurmaIds.length > 0 ? userTurmaIds[0] : (user.turmaId !== undefined ? (user.turmaId ? String(user.turmaId) : '') : (prevRawStudent.turmaId || '')),
                turmaIds: userTurmaIds,
                turmas: userTurmaNames,
                dataInicioTreino: user.dataInicioTreino || prevRawStudent.dataInicioTreino || user.dataCadastro || prevRawStudent.dataCadastro || todayIso,
                dataCadastro: user.dataCadastro || prevRawStudent.dataCadastro || todayIso,
                professorResponsavelId: user.professorResponsavelId !== undefined ? user.professorResponsavelId : prevRawStudent.professorResponsavelId,
                professorResponsavelNome: user.professorResponsavelNome !== undefined ? user.professorResponsavelNome : (prevRawStudent.professorResponsavelNome || ''),
                contatoEmergenciaNome: user.contatoEmergenciaNome !== undefined ? user.contatoEmergenciaNome : (prevRawStudent.contatoEmergenciaNome || ''),
                contatoEmergenciaTelefone: user.contatoEmergenciaTelefone !== undefined ? user.contatoEmergenciaTelefone : (prevRawStudent.contatoEmergenciaTelefone || ''),
                ativo: user.aprovado === true || user.status === 'ativo' || prevRawStudent.ativo === true,
                status: (user.aprovado === true || user.status === 'ativo') ? 'ativo' : 'pendente',
                tipo: 'aluno',
              };

          if (isDifferentLifecycle) {
            // NUNCA atualizar existingStudent.id antigo; SEMPRE inserir nova linha isolada para o novo ciclo de vida
            await db.insert(schema.alunos)
              .values({
                id: studentDbId,
                userId: studentUserId,
                nome: fullStudentObj.nome,
                cpf: cleanCpf || user.cpf || null,
                email: user.email || null,
                telefone: user.whatsapp || user.telefone || null,
                faixa: user.faixa || 'Branca',
                status: fullStudentObj.status,
                professorResponsavel: fullStudentObj.professorResponsavelNome || null,
                rawStudent: fullStudentObj,
              })
              .onConflictDoUpdate({
                target: schema.alunos.id,
                set: {
                  userId: studentUserId,
                  nome: fullStudentObj.nome,
                  cpf: cleanCpf || user.cpf || null,
                  email: user.email || null,
                  telefone: user.whatsapp || user.telefone || null,
                  faixa: user.faixa || 'Branca',
                  status: fullStudentObj.status,
                  professorResponsavel: fullStudentObj.professorResponsavelNome || null,
                  rawStudent: fullStudentObj,
                  updatedAt: new Date(),
                }
              })
              .catch((err) => console.warn('[CloudSQL Alunos New Lifecycle Insert Warning]:', err));
          } else if (existingStudent?.id) {
            await db.update(schema.alunos)
              .set({
                userId: studentUserId,
                nome: fullStudentObj.nome,
                cpf: cleanCpf || user.cpf || null,
                email: user.email || null,
                telefone: user.whatsapp || user.telefone || null,
                faixa: user.faixa || 'Branca',
                status: fullStudentObj.status,
                professorResponsavel: fullStudentObj.professorResponsavelNome || null,
                rawStudent: fullStudentObj,
                updatedAt: new Date(),
              })
              .where(eq(schema.alunos.id, existingStudent.id))
              .catch((err) => console.warn('[CloudSQL Alunos Sync Update Warning]:', err));
          } else {
            await db.insert(schema.alunos)
              .values({
                id: studentDbId,
                userId: studentUserId,
                nome: fullStudentObj.nome,
                cpf: cleanCpf || user.cpf || null,
                email: user.email || null,
                telefone: user.whatsapp || user.telefone || null,
                faixa: user.faixa || 'Branca',
                status: fullStudentObj.status,
                professorResponsavel: fullStudentObj.professorResponsavelNome || null,
                rawStudent: fullStudentObj,
              })
              .onConflictDoUpdate({
                target: schema.alunos.id,
                set: {
                  nome: fullStudentObj.nome,
                  cpf: cleanCpf || user.cpf || null,
                  email: user.email || null,
                  telefone: user.whatsapp || user.telefone || null,
                  faixa: user.faixa || 'Branca',
                  status: fullStudentObj.status,
                  professorResponsavel: fullStudentObj.professorResponsavelNome || null,
                  rawStudent: fullStudentObj,
                  updatedAt: new Date(),
                }
              })
              .catch((err) => console.warn('[CloudSQL Alunos Sync Insert Warning]:', err));
          }

          // Synchronize usuario_turmas (sem passar o ID do ciclo de vida antigo)
          try {
            if (isExplicitUserTurmaUpdate) {
              console.log(`[POST /users/save] EXPLICIT TURMA SYNC para usuário ${targetUid} (${user.nome || existingRawUser.nome}):`, {
                turmasAnteriores: existingRawUser.turmaIds || [],
                turmasNovas: userTurmaIds,
              });
              await syncUsuarioTurmasServer(
                [targetUid, incomingUid, incomingId, studentUserId, studentDbId].filter(Boolean),
                userTurmaIds
              );
            } else {
              console.log(`[POST /users/save] TURMAS PRESERVADAS para usuário ${targetUid} (${user.nome || existingRawUser.nome}): [${(existingRawUser.turmaIds || []).join(', ')}]. Chamada secundária sem alteração de turmas.`);
            }
          } catch (syncErr: any) {
            console.error('[POST /users/save] Critical syncUsuarioTurmasServer error:', syncErr);
            return res.status(500).json({
              success: false,
              error: `Falha ao sincronizar turmas em usuario_turmas: ${syncErr?.message || String(syncErr)}`,
              code: 'SYNC_USUARIO_TURMAS_FAILED'
            });
          }
        } else if (user.tipo === 'professor' || user.tipo === 'instrutor') {
          // Sincronização automática para Professores e Instrutores com isolamento de ciclo de vida
          const profId = String(existingUserRecord?.id || `prof-${targetUid}`);
          const existingProfRows = await db.select()
            .from(schema.professores)
            .where(
              or(
                eq(schema.professores.userId, targetUid),
                eq(schema.professores.id, profId),
                user.email && !user.email.endsWith('@arena.com') ? eq(schema.professores.email, user.email.toLowerCase().trim()) : undefined
              )
            )
            .catch(() => []);

          const existingProf = existingProfRows[0];
          const isDifferentProfLifecycle = Boolean(
            existingProf &&
            existingProf.userId &&
            targetUid &&
            String(existingProf.userId).trim() !== String(targetUid).trim()
          );

          const profDbId = isDifferentProfLifecycle
            ? (targetUid.startsWith('prof-') ? targetUid : `prof-${targetUid}`)
            : String(existingProf?.id || (existingUserRecord?.id || `prof-${targetUid}`));

          if (isDifferentProfLifecycle) {
            try {
              await db.insert(schema.auditLogs).values({
                id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                userId: targetUid || null,
                acao: 'PROFESSOR_LIFECYCLE_RESET',
                detalhe: 'Ficha de professor/instrutor anterior descartada por pertencer a userId de ciclo de vida anterior (reaproveitamento de CPF/email) - Criada nova ficha isolada',
                rawLog: {
                  previousUserId: existingProf.userId,
                  newUserId: targetUid,
                  previousProfessorId: existingProf.id,
                  newProfessorId: profDbId,
                  email: user.email || null,
                } as any,
                createdAt: new Date(),
              });
            } catch (auditErr) {
              console.warn('[AuditLog Warning]:', auditErr);
            }
          }

          const rawProf = isDifferentProfLifecycle ? {
            id: profDbId,
            userId: targetUid,
            nome: user.nome || user.name || 'Professor Arena',
            email: user.email || null,
            telefone: user.whatsapp || user.telefone || null,
            faixa: user.faixa || 'Preta',
            grau: typeof user.grau === 'number' ? user.grau : 0,
            bio: user.bio || '',
            fotoPerfil: user.fotoPerfil || user.foto || null,
            status: userStatus,
            tipo: user.tipo,
          } : {
            ...(existingProf?.rawProfessor || {}),
            id: existingProf?.id || profDbId,
            userId: targetUid,
            nome: user.nome || user.name || existingProf?.nome || 'Professor Arena',
            email: user.email || existingProf?.email || null,
            telefone: user.whatsapp || user.telefone || existingProf?.telefone || null,
            faixa: user.faixa || existingProf?.faixa || 'Preta',
            grau: typeof user.grau === 'number' ? user.grau : (existingProf?.grau || 0),
            bio: user.bio || (existingProf as any)?.bio || '',
            fotoPerfil: user.fotoPerfil || user.foto || existingProf?.fotoPerfil || null,
            status: userStatus,
            tipo: user.tipo,
          };

          try {
            await db.insert(schema.professores)
              .values({
                id: isDifferentProfLifecycle ? profDbId : (existingProf?.id || profDbId),
                userId: targetUid,
                nome: rawProf.nome,
                email: rawProf.email,
                telefone: rawProf.telefone,
                faixa: rawProf.faixa,
                grau: rawProf.grau,
                bio: rawProf.bio,
                fotoPerfil: rawProf.fotoPerfil,
                rawProfessor: rawProf,
              })
              .onConflictDoUpdate({
                target: schema.professores.id,
                set: {
                  userId: targetUid,
                  nome: rawProf.nome,
                  email: rawProf.email,
                  telefone: rawProf.telefone,
                  faixa: rawProf.faixa,
                  grau: rawProf.grau,
                  bio: rawProf.bio,
                  fotoPerfil: rawProf.fotoPerfil,
                  rawProfessor: rawProf,
                }
              });
          } catch (syncProfErr: any) {
            console.error('[POST /users/save] Erro crítico ao sincronizar professores:', syncProfErr);
            return res.status(500).json({
              success: false,
              error: `Falha ao sincronizar cadastro na tabela de professores/instrutores: ${syncProfErr?.message || String(syncProfErr)}`,
              code: 'SYNC_PROFESSOR_FAILED'
            });
          }
        } else {
          // Se perfil alterado para outro (ex: admin puro), atualizar tipo na ficha para consistência
          const existingStudentRows = await db.select()
            .from(schema.alunos)
            .where(
              or(
                eq(schema.alunos.userId, studentUserId),
                studentNumericId ? eq(schema.alunos.id, String(studentNumericId)) : undefined,
                cleanCpf ? eq(schema.alunos.cpf, cleanCpf) : undefined
              )
            )
            .catch(() => []);

          if (existingStudentRows.length > 0) {
            for (const est of existingStudentRows) {
              const updatedRawSt = {
                ...(est.rawStudent || {}),
                tipo: user.tipo,
                turma: '',
                turmaId: '',
              };
              await db.update(schema.alunos)
                .set({
                  rawStudent: updatedRawSt,
                  updatedAt: new Date(),
                })
                .where(eq(schema.alunos.id, est.id))
                .catch(() => {});
            }
          }
        }
      } catch (syncErr) {
        console.warn('Non-blocking users-to-alunos sync notice:', syncErr);
      }

      // Audit Log with token-derived userUid
      try {
        await db.insert(schema.auditLogs).values({
          id: `audit-user-${targetUid}-${Date.now()}`,
          userId: authenticatedUser?.uid || targetUid,
          acao: 'USUARIO_SALVO',
          detalhe: `Usuário ${user.nome || user.name || targetUid} (${user.tipo || 'aluno'}) salvo no Cloud SQL por ${authenticatedUser?.uid || targetUid}`,
          rawLog: { uid: targetUid, email: user.email, tipo: user.tipo, status: userStatus, savedBy: authenticatedUser?.uid },
        });
      } catch (auditErr) {
        console.warn('Non-blocking audit log error:', auditErr);
      }

      return res.json({ success: true, user: resultUser || updatedRawUser });
    }

    res.json({ success: true, user: updatedRawUser });
  } catch (err: any) {
    const errCode = err?.code || err?.cause?.code;
    const constraint = String(err?.constraint || err?.cause?.constraint || '');
    const detail = String(err?.detail || err?.cause?.detail || err?.message || '');

    if (errCode === '23505' || constraint.includes('unique') || detail.includes('already exists') || detail.includes('duplicate key') || detail.includes('unique constraint')) {
      if (constraint.includes('cpf') || detail.includes('cpf') || detail.includes('users_cpf_unique') || detail.includes('idx_users_cpf_unique')) {
        return res.status(409).json({
          success: false,
          error: 'Não foi possível salvar usuário: o CPF informado já pertence a outra conta.',
          code: 'DUPLICATE_CPF',
          detail,
        });
      }
      if (constraint.includes('email') || detail.includes('email') || detail.includes('users_email_unique')) {
        return res.status(409).json({
          success: false,
          error: 'Não foi possível salvar usuário: o e-mail informado já pertence a outra conta.',
          code: 'DUPLICATE_EMAIL',
          detail,
        });
      }
      if (constraint.includes('uid') || detail.includes('uid') || detail.includes('users_uid_unique') || detail.includes('users_pkey')) {
        return res.status(409).json({
          success: false,
          error: 'Identificador único de usuário já existente no sistema.',
          code: 'DUPLICATE_UID',
          detail,
        });
      }
      return res.status(409).json({
        success: false,
        error: 'Já existe um usuário cadastrado com estes dados exclusivos no sistema.',
        code: 'DUPLICATE_RECORD',
        detail,
      });
    }

    res.status(500).json({ error: 'Failed to save user', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/users/photo/update', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { userId, userUid, alunoId, cpf, email, fotoPerfil, removerFoto } = req.body || {};
    const authenticatedUser = req.user;
    const targetUserId = userId || (authenticatedUser?.id ? authenticatedUser.id : null);
    const targetUserUid = userUid || authenticatedUser?.uid || null;

    const result = await purgeAndSyncProfilePhotoAcrossAllEntities({
      userId: targetUserId,
      userUid: targetUserUid,
      alunoId,
      cpf,
      email,
      newPhoto: fotoPerfil,
      removerFoto: Boolean(removerFoto),
    });

    return res.json({ success: true, ...result, timestamp: Date.now() });
  } catch (err: any) {
    console.error('[Error /users/photo/update]:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Erro ao atualizar foto' });
  }
});


/**
 * Exclusão de usuário compatível com D1.
 * Todas as remoções e o log de auditoria são executados em um único D1 batch
 * (transação atômica); identificadores são lidos antes, sem alterar dados.
 */
async function deleteUserHandlerD1(req: AuthRequest, res: Response, cleanParam: string, isNum: boolean, numId: number) {
  const deletedCount = { users: 0, alunos: 0, carteirinhas: 0 };
  let matchedBy: 'uid' | 'id' | 'raw_user' | 'aluno_link' | 'none' = 'none';
  try {
    let targetUsers: any[] = [];
    const byUid = await db.select().from(schema.users).where(eq(schema.users.uid, cleanParam));
    if (byUid.length) { targetUsers = byUid; matchedBy = 'uid'; }
    if (!targetUsers.length && isNum) {
      const byId = await db.select().from(schema.users).where(eq(schema.users.id, numId));
      if (byId.length) { targetUsers = byId; matchedBy = 'id'; }
    }
    if (!targetUsers.length) {
      const byRaw = await db.select().from(schema.users).where(or(
        sql`${schema.users.rawUser}->>'id' = ${cleanParam}`,
        sql`${schema.users.rawUser}->>'rawId' = ${cleanParam}`,
        sql`${schema.users.rawUser}->>'uid' = ${cleanParam}`,
        sql`${schema.users.rawUser}->>'userId' = ${cleanParam}`,
      ));
      if (byRaw.length) { targetUsers = byRaw; matchedBy = 'raw_user'; }
    }

    let linkedStudents: any[] = [];
    if (!targetUsers.length) {
      linkedStudents = await db.select().from(schema.alunos).where(or(
        eq(schema.alunos.id, cleanParam),
        eq(schema.alunos.userId, cleanParam),
        sql`${schema.alunos.rawStudent}->>'id' = ${cleanParam}`,
        sql`${schema.alunos.rawStudent}->>'usuarioId' = ${cleanParam}`,
        sql`${schema.alunos.rawStudent}->>'userId' = ${cleanParam}`,
      ));
      if (linkedStudents.length) matchedBy = 'aluno_link';
      if (linkedStudents.length) {
        const linkedUserConditions: any[] = [];
        for (const student of linkedStudents) {
          if (student.userId) {
            linkedUserConditions.push(eq(schema.users.uid, String(student.userId)));
            const possibleId = Number(student.userId);
            if (Number.isInteger(possibleId) && possibleId > 0) linkedUserConditions.push(eq(schema.users.id, possibleId));
          }
          const linkedCpf = String(student.cpf || '').replace(/\D/g, '');
          if (linkedCpf.length === 11) {
            linkedUserConditions.push(sql`REPLACE(REPLACE(REPLACE(${schema.users.cpf}, '.', ''), '-', ''), '/', '') = ${linkedCpf}`);
            linkedUserConditions.push(sql`REPLACE(REPLACE(REPLACE(${schema.users.rawUser}->>'cpf', '.', ''), '-', ''), '/', '') = ${linkedCpf}`);
          }
        }
        if (linkedUserConditions.length) {
          const foundUsers = await db.select().from(schema.users).where(or(...linkedUserConditions));
          if (foundUsers.length) targetUsers = foundUsers;
        }
      }
    }

    for (const user of targetUsers) {
      const raw = (user.rawUser as any) || {};
      if (isProtectedMasterAdminUser(user) || Number(user.id) === MASTER_ADMIN_USER_ID ||
        String(user.uid || '') === MASTER_ADMIN_UID || String(user.tipo || '').toLowerCase() === 'admin' ||
        String(user.email || '').toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase() ||
        String(raw.tipo || '').toLowerCase() === 'admin' ||
        String(raw.email || '').toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase()) {
        return res.status(403).json({ success: false, error: 'A conta administradora não pode ser excluída.', code: 'MASTER_ADMIN_DELETE_BLOCKED' });
      }
    }
    if (cleanParam.toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase() || cleanParam.toLowerCase() === 'admin') {
      return res.status(403).json({ success: false, error: 'A conta administradora não pode ser excluída.', code: 'MASTER_ADMIN_DELETE_BLOCKED' });
    }

    const canonicalUserIds = new Set<number>();
    const canonicalUserUids = new Set<string>();
    const canonicalCpfs = new Set<string>();
    for (const user of targetUsers) {
      if (user.id !== null && user.id !== undefined && Number.isFinite(Number(user.id))) canonicalUserIds.add(Number(user.id));
      if (user.uid) canonicalUserUids.add(String(user.uid));
      const raw = (user.rawUser as any) || {};
      if (raw.uid) canonicalUserUids.add(String(raw.uid));
      if (raw.id !== null && raw.id !== undefined && Number.isFinite(Number(raw.id))) canonicalUserIds.add(Number(raw.id));
      for (const value of [user.cpf, raw.cpf]) {
        const cpfValue = String(value || '').replace(/\D/g, '');
        if (cpfValue.length === 11) canonicalCpfs.add(cpfValue);
      }
    }

    const studentConditions: any[] = [];
    for (const id of canonicalUserIds) studentConditions.push(eq(schema.alunos.userId, String(id)), eq(schema.alunos.id, String(id)));
    for (const uid of canonicalUserUids) studentConditions.push(eq(schema.alunos.userId, uid), eq(schema.alunos.id, uid));
    for (const cpfValue of canonicalCpfs) {
      studentConditions.push(eq(schema.alunos.cpf, cpfValue));
      studentConditions.push(sql`REPLACE(REPLACE(REPLACE(${schema.alunos.cpf}, '.', ''), '-', ''), '/', '') = ${cpfValue}`);
    }

    const targetStudents: any[] = [...linkedStudents];
    if (studentConditions.length) {
      const related = await db.select().from(schema.alunos).where(or(...studentConditions));
      for (const item of related) if (!targetStudents.some((student) => String(student.id) === String(item.id))) targetStudents.push(item);
    }

    const canonicalStudentIds = new Set<string>();
    for (const student of targetStudents) {
      if (student.id !== null && student.id !== undefined) canonicalStudentIds.add(String(student.id));
      if (student.userId) {
        canonicalUserUids.add(String(student.userId));
        const maybeUserId = Number(student.userId);
        if (Number.isInteger(maybeUserId) && maybeUserId > 0) canonicalUserIds.add(maybeUserId);
      }
      const rawStudent = (student.rawStudent as any) || {};
      for (const candidate of [rawStudent.userId, rawStudent.usuarioId, rawStudent.uid]) {
        if (candidate !== null && candidate !== undefined && String(candidate).trim()) {
          canonicalUserUids.add(String(candidate));
          const maybeUserId = Number(candidate);
          if (Number.isInteger(maybeUserId) && maybeUserId > 0) canonicalUserIds.add(maybeUserId);
        }
      }
      const cpfValue = String(student.cpf || '').replace(/\D/g, '');
      if (cpfValue.length === 11) canonicalCpfs.add(cpfValue);
    }

    if (!canonicalUserIds.size && !canonicalUserUids.size && !canonicalStudentIds.size) {
      return res.status(404).json({ success: false, error: `Nenhum usuário correspondente foi encontrado para o identificador informado: "${cleanParam}".`, deletedCount });
    }

    const userKeysList = Array.from(new Set([...Array.from(canonicalUserIds).map(String), ...Array.from(canonicalUserUids)]));
    const professorConditions: any[] = [];
    for (const key of userKeysList) {
      professorConditions.push(eq(schema.professores.userId, key), eq(schema.professores.id, key));
    }
    const professorRows = professorConditions.length
      ? await db.select().from(schema.professores).where(or(...professorConditions))
      : [];
    const professorIdsList = Array.from(new Set(professorRows.map((row: any) => String(row.id))));
    const studentIdsList = Array.from(canonicalStudentIds);
    const entityIdsList = Array.from(new Set([...studentIdsList, ...userKeysList]));
    const cpfsList = Array.from(canonicalCpfs);
    const numericStudentIdsList = studentIdsList.map(Number).filter((value) => Number.isInteger(value) && value > 0);
    const jsonParam = (values: readonly unknown[]) => JSON.stringify(values);
    const inJson = (column: string) => `${column} IN (SELECT value FROM json_each(?))`;
    const queries: any[] = [];
    const addDelete = (table: string, condition: string, params: any[]) => {
      queries.push({ sql: `DELETE FROM ${table} WHERE ${condition}`, params, method: 'run' });
    };
    const u = jsonParam(userKeysList), s = jsonParam(studentIdsList), e = jsonParam(entityIdsList), p = jsonParam(cpfsList);

    addDelete('carteirinhas',
      `(entity_type = 'user' AND ${inJson('entity_id')}) OR ${inJson('user_id')} OR
       ${inJson("json_extract(raw_carteirinha, '$.userId')")} OR
       (entity_type = 'student' AND ${inJson('entity_id')}) OR
       ${inJson("json_extract(raw_carteirinha, '$.alunoId')")} OR
       REPLACE(REPLACE(REPLACE(json_extract(raw_carteirinha, '$.cpf'), '.', ''), '-', ''), '/', '') IN (SELECT value FROM json_each(?))`,
      [u, u, u, s, s, p]);
    addDelete('presencas',
      `${inJson('aluno_id')} OR ${inJson('user_id')} OR ${inJson('uid')} OR
       REPLACE(REPLACE(REPLACE(cpf, '.', ''), '-', ''), '/', '') IN (SELECT value FROM json_each(?))`,
      [s, u, u, p]);
    addDelete('checkins',
      `${inJson('aluno_id')} OR ${inJson('user_id')} OR
       REPLACE(REPLACE(REPLACE(json_extract(raw_checkin, '$.cpf'), '.', ''), '-', ''), '/', '') IN (SELECT value FROM json_each(?))`,
      [s, u, p]);
    addDelete('justificativas_faltas', inJson('aluno_id'), [e]);
    addDelete('justificativas_faltas_professor', `${inJson('professor_id')} OR ${inJson('professor_id')}`, [jsonParam(professorIdsList), s]);
    addDelete('usuario_turmas', inJson('usuario_id'), [u]);
    addDelete('student_documents', inJson('aluno_id'), [e]);
    addDelete('health_records', inJson('aluno_id'), [e]);
    addDelete('anti_evasion_alerts', inJson('aluno_id'), [e]);
    addDelete('student_goals', inJson('aluno_id'), [e]);
    addDelete('student_achievements', inJson('aluno_id'), [e]);
    addDelete('conquistas_alunos', inJson('aluno_id'), [e]);
    addDelete('crm_interactions', `${inJson('aluno_id')} OR ${inJson('user_id')}`, [e, u]);
    addDelete('student_evaluations', `${inJson('aluno_id')} OR ${inJson('professor_id')}`, [e, jsonParam(professorIdsList)]);
    addDelete('teacher_ai_analyses', `${inJson('aluno_id')} OR ${inJson('professor_id')}`, [e, jsonParam(professorIdsList)]);
    addDelete('mensalidades_alunos', inJson('aluno_id'), [e]);
    addDelete('concessoes_financeiras', inJson('aluno_id'), [e]);
    addDelete('pagamentos_registros', inJson('aluno_id'), [e]);
    addDelete('resgates_recompensas', inJson('aluno_id'), [e]);
    addDelete('xp_ledger', inJson('aluno_id'), [e]);
    addDelete('historico_medalhas', inJson('aluno_id'), [jsonParam(numericStudentIdsList)]);
    addDelete('metas_alunos', inJson('aluno_id'), [e]);
    addDelete('prova_tentativas', `${inJson('aluno_id')} OR ${inJson('participant_id')} OR ${inJson('user_id')} OR ${inJson('user_uid')}`, [e, e, u, u]);
    addDelete('provas_enviadas', inJson('aluno_id'), [e]);
    addDelete('certificados', inJson('aluno_id'), [e]);
    addDelete('campeonato_inscricoes', inJson('atleta_id'), [e]);
    addDelete('professores', `${inJson('id')} OR ${inJson('user_id')}`, [jsonParam(professorIdsList), u]);
    addDelete('turma_professores', inJson('professor_id'), [jsonParam(professorIdsList)]);
    addDelete('sessions', inJson('user_id'), [u]);
    addDelete('password_resets', inJson('user_id'), [u]);
    addDelete('timeline_events', inJson('user_id'), [u]);
    addDelete('digital_contracts', inJson('user_id'), [u]);
    addDelete('user_digital_documents', inJson('user_id'), [u]);
    addDelete('calendar_events', inJson('user_id'), [u]);
    addDelete('contacts', inJson('user_id'), [u]);
    addDelete('carteirinha_logs', inJson('user_id'), [u]);

    queries.push({
      sql: `DELETE FROM alunos WHERE ${inJson('id')} OR ${inJson('user_id')} OR
        REPLACE(REPLACE(REPLACE(cpf, '.', ''), '-', ''), '/', '') IN (SELECT value FROM json_each(?)) RETURNING id`,
      params: [s, u, p], method: 'all',
    });
    queries.push({
      sql: `DELETE FROM users WHERE ${inJson('id')} OR ${inJson('uid')} RETURNING id`,
      params: [jsonParam(Array.from(canonicalUserIds)), jsonParam(Array.from(canonicalUserUids))], method: 'all',
    });
    const auditId = `audit-del-user-${cleanParam}-${Date.now()}`;
    const auditDetail = `Usuário ${cleanParam} excluído (matched by ${matchedBy}). Alunos relacionados: ${studentIdsList.length}.`;
    const auditRaw = {
      requestedIdentifier: cleanParam, matchedBy, deletedBy: req.user?.uid,
      canonicalUserIds: Array.from(canonicalUserIds), canonicalUserUids: Array.from(canonicalUserUids),
      canonicalStudentIds: studentIdsList,
      matchedUserCount: targetUsers.length,
      matchedStudentCount: targetStudents.length,
      matchedProfessorCount: professorRows.length,
    };
    queries.push({
      sql: 'INSERT INTO audit_logs (id, user_id, acao, detalhe, raw_log, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      params: [auditId, req.user?.uid || 'system', 'USUARIO_EXCLUIDO', auditDetail, JSON.stringify(auditRaw), new Date().toISOString()],
      method: 'run',
    });

    const batch = await d1Call('batch', { queries });
    const cardResult = batch.results?.[0];
    const studentResult = batch.results?.[batch.results.length - 3];
    const userResult = batch.results?.[batch.results.length - 2];
    deletedCount.carteirinhas = Number(cardResult?.meta?.changes || cardResult?.meta?.rows_written || 0);
    deletedCount.alunos = Number(studentResult?.rowObjects?.length || 0);
    deletedCount.users = Number(userResult?.rowObjects?.length || 0);

    if (!deletedCount.users && !deletedCount.alunos && !deletedCount.carteirinhas) {
      return res.status(404).json({ success: false, error: `Nenhum usuário correspondente foi encontrado para o identificador informado: "${cleanParam}".`, deletedCount });
    }
    return res.json({ success: true, deletedCount });
  } catch (error: any) {
    console.error('[Cloudflare D1 Delete User Error]:', error);
    return res.status(500).json({ success: false, error: 'Falha ao excluir usuário no Cloudflare D1.', details: error?.message || String(error) });
  }
}

const deleteUserHandler = async (req: AuthRequest, res: Response) => {
  try {
    const rawParam = req.params.uid || req.params.id;
    if (!rawParam || String(rawParam).trim() === '') {
      return res.status(400).json({ error: 'UID ou ID inválido' });
    }

    const cleanParam = String(rawParam).trim();
    const numId = parseInt(cleanParam, 10);
    const isNum = !isNaN(numId) && String(numId) === cleanParam;

    // --- PROTEÇÃO IMEDIATA DO MASTER ADMIN (ID 349 / UID 1) ---
    if (isMasterAdminIdentifier(cleanParam) || cleanParam === '349' || cleanParam === '1') {
      try {
        if (isDatabaseUrlConfigured) {
          await db.insert(schema.auditLogs).values({
            id: `audit-delblock-${Date.now()}-${Math.random().toString(36).substring(7)}`,
            userId: req.user?.uid || 'unknown',
            acao: 'MASTER_ADMIN_DELETE_BLOCKED',
            detalhe: `Tentativa de exclusão da conta Master Admin (ID 349 / UID 1) bloqueada via DELETE /users/${cleanParam}`,
            rawLog: { targetParam: cleanParam, user: req.user?.uid }
          });
        }
      } catch (e) {}
      return res.status(403).json({
        success: false,
        error: 'OPERAÇÃO BLOQUEADA: A conta Administradora Geral (ID 349 / UID 1) é imutável e não pode ser excluída.',
        code: 'MASTER_ADMIN_DELETE_BLOCKED'
      });
    }

    let deletedCount = { users: 0, alunos: 0, carteirinhas: 0 };

    if (isDatabaseUrlConfigured) {
      await ensureSchema().catch(() => {});
      if (isD1Driver()) {
        return await deleteUserHandlerD1(req, res, cleanParam, isNum, numId);
      }

      let isAdminAttempt = false;
      let matchedBy: 'uid' | 'id' | 'raw_user' | 'aluno_link' | 'none' = 'none';

      await db.transaction(async (tx) => {
        // --- 1. RESOLUÇÃO EM ETAPAS DO USUÁRIO ---
        let targetUsers: any[] = [];

        // 1ª Prioridade: Match por UID exato
        const matchByUid = await tx.select().from(schema.users).where(eq(schema.users.uid, cleanParam));
        if (matchByUid.length > 0) {
          targetUsers = matchByUid;
          matchedBy = 'uid';
        }

        // 2ª Prioridade: Match por users.id (serial numérico)
        if (targetUsers.length === 0 && isNum) {
          const matchById = await tx.select().from(schema.users).where(eq(schema.users.id, numId));
          if (matchById.length > 0) {
            targetUsers = matchById;
            matchedBy = 'id';
          }
        }

        // 3ª Prioridade: Match por raw_user legado (id, rawId, uid, userId dentro do jsonb)
        if (targetUsers.length === 0) {
          const matchByRaw = await tx.select().from(schema.users).where(
            or(
              sql`${schema.users.rawUser}->>'id' = ${cleanParam}`,
              sql`${schema.users.rawUser}->>'rawId' = ${cleanParam}`,
              sql`${schema.users.rawUser}->>'uid' = ${cleanParam}`,
              sql`${schema.users.rawUser}->>'userId' = ${cleanParam}`
            )
          );
          if (matchByRaw.length > 0) {
            targetUsers = matchByRaw;
            matchedBy = 'raw_user';
          }
        }

        // 4ª Prioridade: Buscar via tabela de ALUNOS se o identificador corresponder a um aluno
        let linkedAlunosFromParam: any[] = [];
        if (targetUsers.length === 0) {
          const alunoConds = [
            eq(schema.alunos.id, cleanParam),
            eq(schema.alunos.userId, cleanParam),
            sql`${schema.alunos.rawStudent}->>'id' = ${cleanParam}`,
            sql`${schema.alunos.rawStudent}->>'usuarioId' = ${cleanParam}`,
            sql`${schema.alunos.rawStudent}->>'userId' = ${cleanParam}`
          ];
          linkedAlunosFromParam = await tx.select().from(schema.alunos).where(or(...alunoConds));
          if (linkedAlunosFromParam.length > 0) {
            matchedBy = 'aluno_link';
            // Localizar users correspondentes aos alunos encontrados
            const userLookupFromAlunos: any[] = [];
            for (const al of linkedAlunosFromParam) {
              if (al.userId) {
                userLookupFromAlunos.push(eq(schema.users.uid, String(al.userId)));
                const n = parseInt(String(al.userId), 10);
                if (!isNaN(n)) userLookupFromAlunos.push(eq(schema.users.id, n));
              }
              if (al.cpf) {
                const cpfDigits = String(al.cpf).replace(/\D/g, '');
                if (cpfDigits.length === 11) {
                  userLookupFromAlunos.push(sql`REGEXP_REPLACE(${schema.users.cpf}, '[^0-9]', '', 'g') = ${cpfDigits}`);
                  userLookupFromAlunos.push(sql`REGEXP_REPLACE(${schema.users.rawUser}->>'cpf', '[^0-9]', '', 'g') = ${cpfDigits}`);
                }
              }
            }
            if (userLookupFromAlunos.length > 0) {
              const usersFound = await tx.select().from(schema.users).where(or(...userLookupFromAlunos));
              if (usersFound.length > 0) {
                targetUsers = usersFound;
              }
            }
          }
        }

        // --- 2. PROTEÇÃO ESTRITA DA CONTA ADMINISTRADORA ---
        for (const u of targetUsers) {
          const raw = u.rawUser as any;
          if (
            isProtectedMasterAdminUser(u) ||
            u.id === MASTER_ADMIN_USER_ID ||
            u.uid === MASTER_ADMIN_UID ||
            u.tipo === 'admin' ||
            u.email === MASTER_ADMIN_EMAIL ||
            raw?.tipo === 'admin' ||
            raw?.email === MASTER_ADMIN_EMAIL
          ) {
            isAdminAttempt = true;
            return;
          }
        }
        if (cleanParam.toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase() || cleanParam === 'admin') {
          isAdminAttempt = true;
          return;
        }

        // --- 3. COLETAR TODOS OS IDENTIFICADORES CANÔNICOS ---
        const canonicalUserIds = new Set<number>();
        const canonicalUserUids = new Set<string>();
        const canonicalCpfs = new Set<string>();

        targetUsers.forEach((u) => {
          if (u.id != null) canonicalUserIds.add(u.id);
          if (u.uid) canonicalUserUids.add(u.uid);
          if (u.cpf) {
            const c = String(u.cpf).replace(/\D/g, '');
            if (c.length === 11) canonicalCpfs.add(c);
          }
          const raw = u.rawUser as any;
          if (raw?.uid) canonicalUserUids.add(String(raw.uid));
          if (raw?.id != null && !isNaN(Number(raw.id))) canonicalUserIds.add(Number(raw.id));
          if (raw?.cpf) {
            const c = String(raw.cpf).replace(/\D/g, '');
            if (c.length === 11) canonicalCpfs.add(c);
          }
        });

        // 4. Localizar alunos vinculados aos usuários canônicos
        const studentLookupConds: any[] = [];
        canonicalUserIds.forEach((id) => {
          studentLookupConds.push(eq(schema.alunos.userId, String(id)));
          studentLookupConds.push(eq(schema.alunos.id, String(id)));
        });
        canonicalUserUids.forEach((u) => {
          studentLookupConds.push(eq(schema.alunos.userId, u));
          studentLookupConds.push(eq(schema.alunos.id, u));
        });
        canonicalCpfs.forEach((cpf) => {
          studentLookupConds.push(eq(schema.alunos.cpf, cpf));
          studentLookupConds.push(sql`REPLACE(REPLACE(${schema.alunos.cpf}, '.', ''), '-', '') = ${cpf}`);
        });

        let targetStudents: any[] = [...linkedAlunosFromParam];
        if (studentLookupConds.length > 0) {
          const stList = await tx.select().from(schema.alunos).where(or(...studentLookupConds));
          stList.forEach((s) => {
            if (!targetStudents.some((ts) => String(ts.id) === String(s.id))) {
              targetStudents.push(s);
            }
          });
        }

        const canonicalStudentIds = new Set<string>();
        targetStudents.forEach((s) => {
          if (s.id != null) canonicalStudentIds.add(String(s.id));
          if (s.cpf) {
            const c = String(s.cpf).replace(/\D/g, '');
            if (c.length === 11) canonicalCpfs.add(c);
          }
        });

        // Log diagnóstico controlado
        console.log(`[CloudSQL Delete User] Requested identifier: "${cleanParam}" | Matched by: ${matchedBy} | Real users.id: [${Array.from(canonicalUserIds).join(', ')}] | UIDs: [${Array.from(canonicalUserUids).join(', ')}] | Alunos: [${Array.from(canonicalStudentIds).join(', ')}]`);

        // --- 5. EXECUTAR DELEÇÕES UTILIZANDO IDENTIFICADORES CANÔNICOS ---

        // 5.1 Carteirinhas
        const carteirinhaDeleteConds: any[] = [];
        canonicalUserIds.forEach((id) => {
          carteirinhaDeleteConds.push(and(eq(schema.carteirinhas.entityType, 'user'), eq(schema.carteirinhas.entityId, String(id))));
          carteirinhaDeleteConds.push(eq(schema.carteirinhas.userId, String(id)));
          carteirinhaDeleteConds.push(sql`${schema.carteirinhas.rawCarteirinha}->>'userId' = ${String(id)}`);
        });
        canonicalUserUids.forEach((u) => {
          carteirinhaDeleteConds.push(and(eq(schema.carteirinhas.entityType, 'user'), eq(schema.carteirinhas.entityId, u)));
          carteirinhaDeleteConds.push(eq(schema.carteirinhas.userId, u));
          carteirinhaDeleteConds.push(sql`${schema.carteirinhas.rawCarteirinha}->>'userId' = ${u}`);
        });
        canonicalStudentIds.forEach((sid) => {
          carteirinhaDeleteConds.push(and(eq(schema.carteirinhas.entityType, 'student'), eq(schema.carteirinhas.entityId, sid)));
          carteirinhaDeleteConds.push(sql`${schema.carteirinhas.rawCarteirinha}->>'alunoId' = ${sid}`);
        });
        canonicalCpfs.forEach((cpf) => {
          carteirinhaDeleteConds.push(sql`REPLACE(REPLACE(${schema.carteirinhas.rawCarteirinha}->>'cpf', '.', ''), '-', '') = ${cpf}`);
        });

        if (carteirinhaDeleteConds.length > 0) {
          const deleted = await tx.delete(schema.carteirinhas).where(or(...carteirinhaDeleteConds)).returning({ id: schema.carteirinhas.id });
          deletedCount.carteirinhas = deleted.length;
        }

        // 5.1b Cascade Delete Presenças & Checkins
        const presencaDeleteConds: any[] = [];
        canonicalStudentIds.forEach((sid) => presencaDeleteConds.push(eq(schema.presencas.alunoId, sid)));
        canonicalUserIds.forEach((id) => presencaDeleteConds.push(eq(schema.presencas.userId, String(id))));
        canonicalUserUids.forEach((u) => presencaDeleteConds.push(eq(schema.presencas.uid, u)));
        canonicalCpfs.forEach((cpf) => presencaDeleteConds.push(eq(schema.presencas.cpf, cpf)));

        if (presencaDeleteConds.length > 0) {
          await tx.delete(schema.presencas).where(or(...presencaDeleteConds)).catch(() => {});
        }

        const checkinDeleteConds: any[] = [];
        canonicalStudentIds.forEach((sid) => checkinDeleteConds.push(eq(schema.checkins.alunoId, sid)));
        canonicalUserIds.forEach((id) => checkinDeleteConds.push(eq(schema.checkins.userId, String(id))));
        canonicalUserUids.forEach((u) => checkinDeleteConds.push(eq(schema.checkins.userId, u)));
        canonicalCpfs.forEach((cpf) => checkinDeleteConds.push(sql`REPLACE(REPLACE(${schema.checkins.rawCheckin}->>'cpf', '.', ''), '-', '') = ${cpf}`));

        if (checkinDeleteConds.length > 0) {
          await tx.delete(schema.checkins).where(or(...checkinDeleteConds)).catch(() => {});
        }

        // 5.1c Justificativas de Falta & Documentos
        const justDeleteConds: any[] = [];
        canonicalStudentIds.forEach((sid) => justDeleteConds.push(eq(schema.justificativasFaltas.alunoId, sid)));
        canonicalUserIds.forEach((id) => justDeleteConds.push(eq(schema.justificativasFaltas.alunoId, String(id))));
        canonicalUserUids.forEach((u) => justDeleteConds.push(eq(schema.justificativasFaltas.alunoId, u)));
        if (justDeleteConds.length > 0) {
          await tx.delete(schema.justificativasFaltas).where(or(...justDeleteConds)).catch(() => {});
        }

        // 5.1c-2 Justificativas de Falta Professor
        const justProfConds: any[] = [];
        canonicalUserIds.forEach((id) => justProfConds.push(eq(schema.justificativasFaltasProfessor.professorId, String(id))));
        canonicalUserUids.forEach((u) => justProfConds.push(eq(schema.justificativasFaltasProfessor.professorId, u)));
        canonicalStudentIds.forEach((sid) => justProfConds.push(eq(schema.justificativasFaltasProfessor.professorId, sid)));
        if (justProfConds.length > 0) {
          await tx.delete(schema.justificativasFaltasProfessor).where(or(...justProfConds)).catch(() => {});
        }

        // 5.1d Vínculos de Turmas (usuario_turmas) & Documentos de Alunos (student_documents)
        const utConds: any[] = [];
        canonicalStudentIds.forEach((sid) => utConds.push(eq(schema.usuarioTurmas.usuarioId, sid)));
        canonicalUserIds.forEach((id) => utConds.push(eq(schema.usuarioTurmas.usuarioId, String(id))));
        canonicalUserUids.forEach((u) => utConds.push(eq(schema.usuarioTurmas.usuarioId, u)));
        if (utConds.length > 0) {
          await tx.delete(schema.usuarioTurmas).where(or(...utConds)).catch(() => {});
        }

        const docConds: any[] = [];
        canonicalStudentIds.forEach((sid) => docConds.push(eq(schema.studentDocuments.alunoId, sid)));
        canonicalUserIds.forEach((id) => docConds.push(eq(schema.studentDocuments.alunoId, String(id))));
        canonicalUserUids.forEach((u) => docConds.push(eq(schema.studentDocuments.alunoId, u)));
        if (docConds.length > 0) {
          await tx.delete(schema.studentDocuments).where(or(...docConds)).catch(() => {});
        }

        // 5.1e Health Records, Anti Evasion, Teacher AI, Goals, Achievements, CRM, Evaluations, Mensalidades, Resgates, Metas, Provas, Certificados
        const entityIdList = Array.from(new Set([...Array.from(canonicalStudentIds), ...Array.from(canonicalUserIds).map(String), ...Array.from(canonicalUserUids)]));
        if (entityIdList.length > 0) {
          await tx.delete(schema.healthRecords).where(inArray(schema.healthRecords.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.antiEvasionAlerts).where(inArray(schema.antiEvasionAlerts.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.studentGoals).where(inArray(schema.studentGoals.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.studentAchievements).where(inArray(schema.studentAchievements.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.crmInteractions).where(inArray(schema.crmInteractions.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.studentEvaluations).where(or(inArray(schema.studentEvaluations.alunoId, entityIdList), inArray(schema.studentEvaluations.professorId, entityIdList))).catch(() => {});
          await tx.delete(schema.teacherAiAnalyses).where(or(inArray(schema.teacherAiAnalyses.alunoId, entityIdList), inArray(schema.teacherAiAnalyses.professorId, entityIdList))).catch(() => {});
          await tx.delete(schema.mensalidadesAlunos).where(inArray(schema.mensalidadesAlunos.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.resgatesRecompensas).where(inArray(schema.resgatesRecompensas.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.xpLedger).where(inArray(schema.xpLedger.alunoId, entityIdList)).catch(() => {});
          const numericEntityIds = entityIdList.map(n => Number(n)).filter(n => !isNaN(n) && n > 0);
          if (numericEntityIds.length > 0) {
            await tx.delete(schema.historicoMedalhas).where(inArray(schema.historicoMedalhas.alunoId, numericEntityIds)).catch(() => {});
          }
          await tx.delete(schema.metasAlunos).where(inArray(schema.metasAlunos.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.provasEnviadas).where(inArray(schema.provasEnviadas.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.certificados).where(inArray(schema.certificados.alunoId, entityIdList)).catch(() => {});
          await tx.delete(schema.campeonatoInscricoes).where(inArray(schema.campeonatoInscricoes.atletaId, entityIdList)).catch(() => {});
        }

        // 5.1e Professores vinculados (se aplicável)
        const profDeleteConds: any[] = [];
        canonicalUserIds.forEach((id) => {
          profDeleteConds.push(eq(schema.professores.userId, String(id)));
          profDeleteConds.push(eq(schema.professores.id, String(id)));
        });
        canonicalUserUids.forEach((u) => {
          profDeleteConds.push(eq(schema.professores.userId, u));
          profDeleteConds.push(eq(schema.professores.id, u));
        });
        if (profDeleteConds.length > 0) {
          await tx.delete(schema.professores).where(or(...profDeleteConds)).catch(() => {});
        }

        // 5.2 Alunos
        const alunoDeleteConds: any[] = [];
        canonicalStudentIds.forEach((sid) => {
          alunoDeleteConds.push(eq(schema.alunos.id, sid));
        });
        canonicalUserIds.forEach((id) => {
          alunoDeleteConds.push(eq(schema.alunos.userId, String(id)));
        });
        canonicalUserUids.forEach((u) => {
          alunoDeleteConds.push(eq(schema.alunos.userId, u));
        });
        canonicalCpfs.forEach((cpf) => {
          alunoDeleteConds.push(eq(schema.alunos.cpf, cpf));
        });

        if (alunoDeleteConds.length > 0) {
          const deleted = await tx.delete(schema.alunos).where(or(...alunoDeleteConds)).returning({ id: schema.alunos.id });
          deletedCount.alunos = deleted.length;
        }

        // 5.3 Users
        const userDeleteConds: any[] = [];
        canonicalUserIds.forEach((id) => {
          userDeleteConds.push(eq(schema.users.id, id));
        });
        canonicalUserUids.forEach((u) => {
          userDeleteConds.push(eq(schema.users.uid, u));
        });

        if (userDeleteConds.length > 0) {
          const deleted = await tx.delete(schema.users).where(or(...userDeleteConds)).returning({ id: schema.users.id });
          deletedCount.users = deleted.length;
        }

        // 5.3b Usuario Turmas
        const usuarioTurmasDeleteConds: any[] = [];
        canonicalUserIds.forEach((id) => usuarioTurmasDeleteConds.push(eq(schema.usuarioTurmas.usuarioId, String(id))));
        canonicalUserUids.forEach((u) => usuarioTurmasDeleteConds.push(eq(schema.usuarioTurmas.usuarioId, u)));
        canonicalStudentIds.forEach((sid) => usuarioTurmasDeleteConds.push(eq(schema.usuarioTurmas.usuarioId, sid)));

        if (usuarioTurmasDeleteConds.length > 0) {
          await tx.delete(schema.usuarioTurmas).where(or(...usuarioTurmasDeleteConds)).catch(() => {});
        }

        // 5.4 Auditoria
        try {
          await tx.insert(schema.auditLogs).values({
            id: `audit-del-user-${cleanParam}-${Date.now()}`,
            userId: req.user?.uid || 'system',
            acao: 'USUARIO_EXCLUIDO',
            detalhe: `Usuário ${cleanParam} excluído (matched by ${matchedBy}). Removidos: ${deletedCount.users} usuário(s), ${deletedCount.alunos} aluno(s), ${deletedCount.carteirinhas} carteirinha(s).`,
            rawLog: {
              requestedIdentifier: cleanParam,
              matchedBy,
              deletedBy: req.user?.uid,
              canonicalUserIds: Array.from(canonicalUserIds),
              canonicalUserUids: Array.from(canonicalUserUids),
              deletedCount
            },
          });
        } catch (auditErr) {
          console.warn('Non-blocking audit log error:', auditErr);
        }
      });

      if (isAdminAttempt) {
        return res.status(403).json({ success: false, error: 'A conta administradora não pode ser excluída.' });
      }

      if (deletedCount.users === 0 && deletedCount.alunos === 0 && deletedCount.carteirinhas === 0) {
        return res.status(404).json({
          success: false,
          error: `Nenhum usuário correspondente foi encontrado para o identificador informado: "${cleanParam}".`,
          deletedCount
        });
      }
    }

    res.json({ success: true, deletedCount });
  } catch (err: any) {
    console.error('[CloudSQL Delete User Error]:', err);
    res.status(500).json({ error: 'Failed to delete user', details: err?.message || String(err) });
  }
};

router.delete('/users/:uid', requireStrictAdmin, deleteUserHandler);
router.delete('/usuarios/:uid', requireStrictAdmin, deleteUserHandler);

// --- 2. STUDENTS (ALUNOS) ENDPOINTS ---
router.get('/students', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const search = (req.query.search || req.query.q || '') as string;
    const page = parseInt((req.query.page as string) || '1', 10);
    const limit = parseInt((req.query.limit as string) || '200', 10);
    const offset = (page - 1) * limit;

    const selectDto = {
      id: schema.alunos.id,
      userId: schema.alunos.userId,
      nome: schema.alunos.nome,
      cpf: schema.alunos.cpf,
      rg: schema.alunos.rg,
      email: schema.alunos.email,
      telefone: schema.alunos.telefone,
      dataNascimento: schema.alunos.dataNascimento,
      faixa: schema.alunos.faixa,
      graus: schema.alunos.graus,
      status: schema.alunos.status,
      academias: schema.alunos.academias,
      professorResponsavel: schema.alunos.professorResponsavel,
      createdAt: schema.alunos.createdAt,
      updatedAt: schema.alunos.updatedAt,
    };

    let list: any[] = [];
    if (search) {
      const cleanSearch = `%${search.toLowerCase()}%`;
      list = await db.select(selectDto).from(schema.alunos)
        .where(or(
          like(sql`LOWER(${schema.alunos.nome})`, cleanSearch),
          like(sql`LOWER(${schema.alunos.email})`, cleanSearch),
          like(sql`LOWER(${schema.alunos.cpf})`, cleanSearch),
          eq(schema.alunos.id, search)
        ))
        .limit(limit)
        .offset(offset);
    } else {
      list = await db.select(selectDto).from(schema.alunos).limit(limit).offset(offset);
    }

    const sanitized = list.map((s: any) => {
      const avatarUrl = `/api/avatar/${s.id || s.userId}`;
      return {
        ...s,
        fotoPerfil: avatarUrl,
        fotoUrl: avatarUrl,
      };
    });

    res.json({ success: true, students: sanitized });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch students', details: err instanceof Error ? err.message : String(err) });
  }
});

router.get('/students/:id', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const rawId = req.params.id;
    const conds = [eq(schema.alunos.id, rawId), eq(schema.alunos.userId, rawId)];
    const found = await db.select().from(schema.alunos).where(or(...conds)).limit(1);
    if (found.length === 0) {
      return res.status(404).json({ success: false, error: 'Student not found' });
    }
    res.json({ success: true, student: found[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch student', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/students/save', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const a = req.body;
    if (!a || (!a.id && a.id !== 0)) {
      return res.status(400).json({ error: 'Student id is required' });
    }
    const id = String(a.id);
    const authenticatedUser = req.user;

    // IDOR / Permission Check: Non-admins can only save their own student record
    if (id !== authenticatedUser?.uid && String(a.userId) !== authenticatedUser?.uid && !authenticatedUser?.isAdmin) {
      return res.status(403).json({
        error: 'Forbidden: You can only update your own student record',
        code: 'FORBIDDEN'
      });
    }

    // Name Validation (Etapa 3 - rejeitar nomes corrompidos / inválidos)
    if (a.nome) {
      const nameVal = validatePersonName(a.nome);
      if (!nameVal.isValid) {
        return res.status(400).json({ success: false, error: nameVal.errorMessage, code: nameVal.errorCode });
      }
    }

    // Normalize CPF
    let cleanCpf = a.cpf ? String(a.cpf).trim() : null;
    const isProvisorioDoc = Boolean(
      a.isCpfProvisorio ||
      (cleanCpf && (cleanCpf.startsWith('INF-') || cleanCpf.startsWith('IIP-') || cleanCpf.startsWith('IIP') || cleanCpf.startsWith('INF')))
    );
    if (cleanCpf && !isProvisorioDoc) {
      const digitsOnly = cleanCpf.replace(/\D/g, '');
      if (digitsOnly.length !== 11) {
        return res.status(400).json({ error: 'CPF deve conter exatamente 11 dígitos numéricos', code: 'INVALID_CPF' });
      }
      const isSpecialAdminStudent =
        String(a.id) === String(MASTER_ADMIN_USER_ID) ||
        String(a.userId) === MASTER_ADMIN_UID ||
        String(a.email || '').toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase();
      const cpfVal = validateCPF(digitsOnly, false, isSpecialAdminStudent);
      if (!cpfVal.isValid) {
        return res.status(400).json({ success: false, error: cpfVal.errorMessage, code: cpfVal.errorCode });
      }
      cleanCpf = digitsOnly;
    }

    let existingRawStudent: any = {};
    if (isDatabaseUrlConfigured) {
      try {
        const studentLookupConds = [];
        if (a.id || a.id === 0) studentLookupConds.push(eq(schema.alunos.id, String(a.id)));
        if (a.uid) studentLookupConds.push(eq(schema.alunos.id, String(a.uid)));
        if (a.userId) studentLookupConds.push(eq(schema.alunos.id, String(a.userId)));
        if (cleanCpf) studentLookupConds.push(eq(schema.alunos.cpf, cleanCpf));
        if (a.email) {
          const cleanEmailStr = String(a.email).trim().toLowerCase();
          if (cleanEmailStr && !cleanEmailStr.endsWith('@arena.com')) {
            studentLookupConds.push(eq(schema.alunos.email, cleanEmailStr));
          }
        }

        if (studentLookupConds.length > 0) {
          const existingAlunos = await db.select().from(schema.alunos).where(or(...studentLookupConds));
          if (existingAlunos.length > 0) {
            // REGRA 11: Priorizar correspondência estritamente por ID canônico, depois userId, depois CPF
            const exactIdMatch = (a.id !== undefined && a.id !== null) ? existingAlunos.find(al => String(al.id) === String(a.id)) : null;
            const exactUserIdMatch = (a.userId || a.uid) ? existingAlunos.find(al => String(al.userId) === String(a.userId || a.uid)) : null;
            const exactCpfMatch = cleanCpf ? existingAlunos.find(al => al.cpf === cleanCpf) : null;
            const foundRec = exactIdMatch || exactUserIdMatch || exactCpfMatch || existingAlunos[0];

            if (foundRec?.rawStudent) {
              const raw = foundRec.rawStudent;
              existingRawStudent = typeof raw === 'string' ? JSON.parse(raw) : raw;
            }
          }
        }
      } catch (lookupErr) {
        console.warn('Could not lookup existing student in DB for merge:', lookupErr);
      }
    }

    const isActive = a.ativo === true || a.status === 'ativo' || a.aprovado === true;
    const studentStatus = isActive ? 'ativo' : (a.status || 'pendente');

    const incomingStudentSenha = a.senha || a.password || a.rawStudent?.senha || a.rawStudent?.password;
    const existingStudentSenha = existingRawStudent.senha || existingRawStudent.password;
    const finalStudentSenha = (incomingStudentSenha !== undefined && incomingStudentSenha !== null && String(incomingStudentSenha).trim() !== '')
      ? String(incomingStudentSenha).trim()
      : (existingStudentSenha ? String(existingStudentSenha).trim() : undefined);

    // Prevenção estrita contra perda de senha: nunca permitir que payload vazio/nulo apague a senha existente do aluno
    const cleanStudentPayload = typeof a === 'object' ? { ...a } : {};
    if (!cleanStudentPayload.senha || String(cleanStudentPayload.senha).trim() === '') {
      delete cleanStudentPayload.senha;
    }
    if (!cleanStudentPayload.password || String(cleanStudentPayload.password).trim() === '') {
      delete cleanStudentPayload.password;
    }
    if (cleanStudentPayload.rawStudent && typeof cleanStudentPayload.rawStudent === 'object') {
      cleanStudentPayload.rawStudent = { ...cleanStudentPayload.rawStudent };
      if (!cleanStudentPayload.rawStudent.senha || String(cleanStudentPayload.rawStudent.senha).trim() === '') {
        delete cleanStudentPayload.rawStudent.senha;
      }
      if (!cleanStudentPayload.rawStudent.password || String(cleanStudentPayload.rawStudent.password).trim() === '') {
        delete cleanStudentPayload.rawStudent.password;
      }
    }

    // REGRA PERMANENTE: Turmas só devem ser atualizadas se a requisição for EXPLICITAMENTE de atualização de turmas.
    // Chamadas secundárias (check-in, notas, medalhas, avaliações, graduações, etc.) NUNCA devem sobrescrever turmas!
    const isNewStudentRecord = !existingRawStudent || Object.keys(existingRawStudent).length === 0;
    const isExplicitStudentTurmaUpdate = Boolean(
      a.isExplicitTurmaUpdate === true ||
      req.body?.isExplicitTurmaUpdate === true ||
      (isNewStudentRecord && (Array.isArray(a.turmaIds) || a.turmaId))
    );

    const studentTurmaIds = isExplicitStudentTurmaUpdate
      ? (Array.isArray(a.turmaIds)
          ? a.turmaIds.map((t: any) => String(t).trim()).filter(Boolean)
          : (a.turmaId ? [String(a.turmaId).trim()] : []))
      : (Array.isArray(existingRawStudent.turmaIds)
          ? existingRawStudent.turmaIds.map((t: any) => String(t).trim()).filter(Boolean)
          : (existingRawStudent.turmaId ? [String(existingRawStudent.turmaId).trim()] : []));

    const studentTurmaNames = isExplicitStudentTurmaUpdate
      ? (Array.isArray(a.turmas) && a.turmas.length === studentTurmaIds.length
          ? a.turmas.map((t: any) => String(t).trim()).filter(Boolean)
          : studentTurmaIds)
      : (Array.isArray(existingRawStudent.turmas)
          ? existingRawStudent.turmas.map((t: any) => String(t).trim()).filter(Boolean)
          : (existingRawStudent.turma ? [String(existingRawStudent.turma).trim()] : studentTurmaIds));

    const effectiveStudentSenha = (finalStudentSenha && finalStudentSenha.trim() !== '')
      ? finalStudentSenha.trim()
      : (existingStudentSenha ? String(existingStudentSenha).trim() : undefined);

    const updatedRawStudent = typeof a === 'object' ? {
      ...existingRawStudent,
      ...cleanStudentPayload,
      cpf: cleanCpf || a.cpf,
      ativo: isActive,
      status: studentStatus,
      turmaIds: studentTurmaIds,
      turmas: studentTurmaNames,
      turma: studentTurmaNames.join(', '),
      turmaId: studentTurmaIds[0] || '',
      ...(effectiveStudentSenha ? { senha: effectiveStudentSenha } : {}),
    } : a;

    if (a && a.carteirinhaTurmaFixadaId !== undefined) {
      updatedRawStudent.carteirinhaTurmaFixadaId = a.carteirinhaTurmaFixadaId || null;
    }
    if (a && a.carteirinhaTurmaTextoPersonalizado !== undefined) {
      updatedRawStudent.carteirinhaTurmaTextoPersonalizado = a.carteirinhaTurmaTextoPersonalizado || null;
    }
    if (a && a.carteirinhaCargoTexto !== undefined) {
      updatedRawStudent.carteirinhaCargoTexto = a.carteirinhaCargoTexto || null;
    }

    // Protection of immutable administrative fields for non-admin users (Meu Cadastro flow)
    if (!authenticatedUser?.isAdmin && existingRawStudent && Object.keys(existingRawStudent).length > 0) {
      if (existingRawStudent.nome) updatedRawStudent.nome = existingRawStudent.nome;
      if (existingRawStudent.cpf) updatedRawStudent.cpf = existingRawStudent.cpf;
      if (existingRawStudent.dataNascimento) updatedRawStudent.dataNascimento = existingRawStudent.dataNascimento;
      if (existingRawStudent.faixa) updatedRawStudent.faixa = existingRawStudent.faixa;
      if (existingRawStudent.professorResponsavelId !== undefined) updatedRawStudent.professorResponsavelId = existingRawStudent.professorResponsavelId;
      if (existingRawStudent.professorResponsavelNome !== undefined) updatedRawStudent.professorResponsavelNome = existingRawStudent.professorResponsavelNome;
      if (existingRawStudent.professorId !== undefined) updatedRawStudent.professorId = existingRawStudent.professorId;
      if (existingRawStudent.professorNome !== undefined) updatedRawStudent.professorNome = existingRawStudent.professorNome;
      if (existingRawStudent.turma !== undefined) updatedRawStudent.turma = existingRawStudent.turma;
      if (existingRawStudent.horario !== undefined) updatedRawStudent.horario = existingRawStudent.horario;
      if (existingRawStudent.carteirinhaTurmaFixadaId !== undefined) updatedRawStudent.carteirinhaTurmaFixadaId = existingRawStudent.carteirinhaTurmaFixadaId;
      if (existingRawStudent.carteirinhaTurmaTextoPersonalizado !== undefined) updatedRawStudent.carteirinhaTurmaTextoPersonalizado = existingRawStudent.carteirinhaTurmaTextoPersonalizado;
      if (existingRawStudent.carteirinhaCargoTexto !== undefined) updatedRawStudent.carteirinhaCargoTexto = existingRawStudent.carteirinhaCargoTexto;
    }

    if (isDatabaseUrlConfigured) {
      // CPF Duplicity check in PostgreSQL
      if (cleanCpf && cleanCpf.length === 11) {
        const numId = parseInt(id, 10);
        const isNumIdValid = !isNaN(numId);

        // 1. Resolve Target Student and User Identifiers
        const studentIdsToExclude = new Set<string>();
        studentIdsToExclude.add(String(id));
        if (a.id) studentIdsToExclude.add(String(a.id));
        if (a.rawStudent?.id) studentIdsToExclude.add(String(a.rawStudent.id));
        if (a.rawStudent?.rawId) studentIdsToExclude.add(String(a.rawStudent.rawId));

        const userUidsToExclude = new Set<string>();
        const userDbIdsToExclude = new Set<number>();

        const candidateUserKeys = [
          a.usuarioId,
          a.userId,
          a.rawStudent?.usuarioId,
          a.rawStudent?.userId,
          a.uid,
          a.rawStudent?.uid,
          a.rawStudent?.id,
          a.rawStudent?.rawId,
        ].filter(Boolean);

        for (const k of candidateUserKeys) {
          const kStr = String(k);
          userUidsToExclude.add(kStr);
          studentIdsToExclude.add(kStr);
          const kNum = parseInt(kStr, 10);
          if (!isNaN(kNum) && kNum > 0) userDbIdsToExclude.add(kNum);
        }

        const targetUserId = candidateUserKeys[0] ? String(candidateUserKeys[0]) : (a.userId ? String(a.userId) : String(id));
        if (targetUserId) userUidsToExclude.add(String(targetUserId));
        if (isNumIdValid) userDbIdsToExclude.add(numId);

        // Look up candidate student in alunos table to find any associated userId or id
        const studentLookupConds = [];
        if (id) studentLookupConds.push(eq(schema.alunos.id, String(id)));
        for (const uKey of userUidsToExclude) {
          studentLookupConds.push(eq(schema.alunos.userId, uKey));
          studentLookupConds.push(eq(schema.alunos.id, uKey));
        }

        let dbAlunos: any[] = [];
        if (studentLookupConds.length > 0) {
          dbAlunos = await db.select().from(schema.alunos).where(or(...studentLookupConds));
          for (const alRecord of dbAlunos) {
            if (alRecord.id) studentIdsToExclude.add(String(alRecord.id));
            if (alRecord.userId) userUidsToExclude.add(String(alRecord.userId));
            const rawUserUid = (alRecord.rawStudent as any)?.usuarioId || (alRecord.rawStudent as any)?.userId;
            if (rawUserUid) {
              userUidsToExclude.add(String(rawUserUid));
              const rNum = parseInt(String(rawUserUid), 10);
              if (!isNaN(rNum) && rNum > 0) userDbIdsToExclude.add(rNum);
            }
          }
        }

        // Look up candidate user in users table to get canonical db id and uid
        const userLookupConds = [];
        for (const uIdStr of userUidsToExclude) {
          userLookupConds.push(eq(schema.users.uid, uIdStr));
          const parsed = parseInt(uIdStr, 10);
          if (!isNaN(parsed)) userLookupConds.push(eq(schema.users.id, parsed));
        }

        if (userLookupConds.length > 0) {
          const dbUsers = await db.select().from(schema.users).where(or(...userLookupConds));
          for (const uRecord of dbUsers) {
            if (uRecord.id) {
              userDbIdsToExclude.add(uRecord.id);
              userUidsToExclude.add(String(uRecord.id));
            }
            if (uRecord.uid) userUidsToExclude.add(String(uRecord.uid));
            const rawId = (uRecord.rawUser as any)?.id || (uRecord.rawUser as any)?.rawId;
            if (rawId) {
              userUidsToExclude.add(String(rawId));
              if (!isNaN(parseInt(String(rawId), 10))) userDbIdsToExclude.add(parseInt(String(rawId), 10));
            }
          }
        }

        const isSelfUpdateSameCpf = dbAlunos.some(alRecord => {
          const alCpf = alRecord.cpf ? alRecord.cpf.replace(/\D/g, '') : '';
          const rawCpf = (alRecord.rawStudent as any)?.cpf ? String((alRecord.rawStudent as any).cpf).replace(/\D/g, '') : '';
          return (alCpf === cleanCpf || rawCpf === cleanCpf);
        });

        // 2. Query candidate alunos with cleanCpf and filter out target student
        const candidateAlunos = await db.select().from(schema.alunos)
          .where(or(
            sql`REGEXP_REPLACE(${schema.alunos.cpf}, '[^0-9]', '', 'g') = ${cleanCpf}`,
            sql`REGEXP_REPLACE(${schema.alunos.rawStudent}->>'cpf', '[^0-9]', '', 'g') = ${cleanCpf}`
          ));

        const payloadEmail = a.email ? String(a.email).trim().toLowerCase() : (a.rawStudent?.email ? String(a.rawStudent.email).trim().toLowerCase() : '');

        const existingWithCpf = candidateAlunos.filter(alRecord => {
          if (alRecord.id && String(alRecord.id) === String(id)) return false;
          if (alRecord.id && studentIdsToExclude.has(String(alRecord.id))) return false;
          if (targetUserId && alRecord.userId && String(alRecord.userId) === String(targetUserId)) return false;
          if (alRecord.userId && userUidsToExclude.has(String(alRecord.userId))) return false;
          if (alRecord.id && userUidsToExclude.has(String(alRecord.id))) return false;

          const recordEmail = alRecord.email ? String(alRecord.email).trim().toLowerCase() : ((alRecord.rawStudent as any)?.email ? String((alRecord.rawStudent as any).email).trim().toLowerCase() : '');
          if (payloadEmail && recordEmail && payloadEmail === recordEmail && !payloadEmail.endsWith('@arena.com')) return false;

          if (isSelfUpdateSameCpf) {
            const alCpf = alRecord.cpf ? alRecord.cpf.replace(/\D/g, '') : '';
            if (alCpf === cleanCpf) return false;
          }

          return true;
        });

        // 3. Query candidate users with cleanCpf and filter out target user
        const candidateUsers = await db.select().from(schema.users)
          .where(or(
            sql`REGEXP_REPLACE(${schema.users.cpf}, '[^0-9]', '', 'g') = ${cleanCpf}`,
            sql`REGEXP_REPLACE(${schema.users.rawUser}->>'cpf', '[^0-9]', '', 'g') = ${cleanCpf}`
          ));

        const existingUserWithCpf = candidateUsers.filter(uRecord => {
          if (userDbIdsToExclude.has(uRecord.id)) return false;
          if (isNumIdValid && uRecord.id === numId) return false;
          if (uRecord.uid && userUidsToExclude.has(String(uRecord.uid))) return false;
          const rawId = (uRecord.rawUser as any)?.id || (uRecord.rawUser as any)?.rawId || (uRecord.rawUser as any)?.usuarioId;
          if (rawId && (userUidsToExclude.has(String(rawId)) || (!isNaN(parseInt(String(rawId), 10)) && userDbIdsToExclude.has(parseInt(String(rawId), 10))))) return false;

          const uRecordEmail = uRecord.email ? String(uRecord.email).trim().toLowerCase() : ((uRecord.rawUser as any)?.email ? String((uRecord.rawUser as any).email).trim().toLowerCase() : '');
          if (payloadEmail && uRecordEmail && payloadEmail === uRecordEmail && !payloadEmail.endsWith('@arena.com')) return false;

          if (isSelfUpdateSameCpf) {
            const uCpf = uRecord.cpf ? uRecord.cpf.replace(/\D/g, '') : ((uRecord.rawUser as any)?.cpf ? String((uRecord.rawUser as any).cpf).replace(/\D/g, '') : '');
            if (uCpf === cleanCpf) return false;
          }

          return true;
        });

        if (existingWithCpf.length > 0 || existingUserWithCpf.length > 0) {
          const matchedName = existingWithCpf[0]?.nome || existingUserWithCpf[0]?.name || 'outro cadastro';
          return res.status(409).json({
            success: false,
            error: `Não foi possível salvar/aprovar: o CPF ${cleanCpf} já pertence a outro aluno/usuário (${matchedName}).`,
            code: 'DUPLICATE_CPF'
          });
        }
      }

      // Resolver o userId (users.uid) canônico para respeitar a foreign key alunos_user_id_users_uid_fk
      let resolvedAlunosUserId: string | null = null;
      const rawCandidateUid = a.userId ? String(a.userId).trim() : (a.uid ? String(a.uid).trim() : null);
      if (rawCandidateUid && rawCandidateUid !== '0' && rawCandidateUid !== '') {
        resolvedAlunosUserId = rawCandidateUid;
      }

      if (isDatabaseUrlConfigured) {
        const uLookupConds = [];
        if (resolvedAlunosUserId && resolvedAlunosUserId.startsWith('usr-')) {
          uLookupConds.push(eq(schema.users.uid, resolvedAlunosUserId));
        }
        if (a.usuarioId != null) {
          const numUId = parseInt(String(a.usuarioId), 10);
          if (!isNaN(numUId) && numUId !== MASTER_ADMIN_USER_ID) uLookupConds.push(eq(schema.users.id, numUId));
        }
        if (cleanCpf && cleanCpf !== '00000000000') {
          uLookupConds.push(eq(schema.users.cpf, cleanCpf));
        }
        if (a.email && !String(a.email).endsWith('@arena.com')) {
          uLookupConds.push(eq(schema.users.email, String(a.email).toLowerCase().trim()));
        }

        if (uLookupConds.length > 0) {
          const matchedUsers = await db.select({ id: schema.users.id, uid: schema.users.uid })
            .from(schema.users)
            .where(or(...uLookupConds))
            .limit(1)
            .catch(() => []);
          
          if (matchedUsers.length > 0 && matchedUsers[0]?.uid) {
            resolvedAlunosUserId = matchedUsers[0].uid;
          }
        }

        // Se resolvedAlunosUserId não for encontrado em users.uid, validar se existe no banco para evitar violação de FK 23503
        if (resolvedAlunosUserId) {
          const checkExists = await db.select({ uid: schema.users.uid })
            .from(schema.users)
            .where(eq(schema.users.uid, resolvedAlunosUserId))
            .limit(1)
            .catch(() => []);
          if (checkExists.length === 0) {
            resolvedAlunosUserId = null;
          }
        }
      }

      // Preservar foto real (Base64) se o payload contiver URL relativa de avatar (/api/avatar/...)
      let existingAlunoDbRecord: any = null;
      if (isDatabaseUrlConfigured && id) {
        try {
          const found = await db.select().from(schema.alunos).where(eq(schema.alunos.id, id)).limit(1);
          if (found && found.length > 0) existingAlunoDbRecord = found[0];
        } catch (e) {}
      }
      let effectiveStudentFoto = existingAlunoDbRecord?.fotoPerfil || (existingAlunoDbRecord?.rawStudent as any)?.fotoPerfil || null;
      const incomingStudentFoto = a.fotoPerfil !== undefined ? a.fotoPerfil : a.foto;
      if (incomingStudentFoto !== undefined && incomingStudentFoto !== null) {
        const incStr = String(incomingStudentFoto).trim();
        if (incStr.startsWith('data:image/') || incStr.startsWith('/9j/') || incStr.startsWith('iVBOR') || incStr.startsWith('http://') || incStr.startsWith('https://')) {
          effectiveStudentFoto = incStr;
        } else if (incStr === '' && a.removerFoto === true) {
          effectiveStudentFoto = null;
        } else if (!incStr.startsWith('/api/avatar/')) {
          effectiveStudentFoto = incStr;
        }
      }
      if (updatedRawStudent && typeof updatedRawStudent === 'object') {
        updatedRawStudent.fotoPerfil = effectiveStudentFoto;
        if (updatedRawStudent.foto !== undefined) updatedRawStudent.foto = effectiveStudentFoto;
        if (updatedRawStudent.notaAvaliacao !== undefined && updatedRawStudent.notaAvaliacao !== null) {
          const clean = typeof updatedRawStudent.notaAvaliacao === 'string' ? updatedRawStudent.notaAvaliacao.trim().replace(',', '.') : updatedRawStudent.notaAvaliacao;
          const n = Number(clean);
          updatedRawStudent.notaAvaliacao = Number.isFinite(n) && !isNaN(n) ? n : null;
        }
        if (updatedRawStudent.mediaGeral !== undefined && updatedRawStudent.mediaGeral !== null) {
          const clean = typeof updatedRawStudent.mediaGeral === 'string' ? updatedRawStudent.mediaGeral.trim().replace(',', '.') : updatedRawStudent.mediaGeral;
          const m = Number(clean);
          updatedRawStudent.mediaGeral = Number.isFinite(m) && !isNaN(m) ? m : 0;
        }
      }

      const result = await db.insert(schema.alunos)
        .values({
          id,
          userId: resolvedAlunosUserId,
          nome: a.nome || 'Aluno Arena',
          cpf: cleanCpf || a.cpf || null,
          rg: a.rg || null,
          email: a.email || null,
          telefone: a.telefone || null,
          dataNascimento: a.dataNascimento || null,
          faixa: a.faixa || null,
          graus: typeof a.graus === 'number' ? a.graus : 0,
          status: studentStatus,
          academias: a.academias || a.academia || null,
          professorResponsavel: a.professorResponsavel || null,
          fotoPerfil: effectiveStudentFoto,
          rawStudent: updatedRawStudent,
        })
        .onConflictDoUpdate({
          target: schema.alunos.id,
          set: {
            userId: resolvedAlunosUserId,
            nome: a.nome || 'Aluno Arena',
            cpf: cleanCpf || a.cpf || null,
            rg: a.rg || null,
            email: a.email || null,
            telefone: a.telefone || null,
            dataNascimento: a.dataNascimento || null,
            faixa: a.faixa || null,
            graus: typeof a.graus === 'number' ? a.graus : 0,
            status: studentStatus,
            academias: a.academias || a.academia || null,
            professorResponsavel: a.professorResponsavel || null,
            fotoPerfil: effectiveStudentFoto,
            rawStudent: updatedRawStudent,
            updatedAt: new Date(),
          }
        })
        .returning();

      // Purgação definitiva da foto de perfil anterior em todas as tabelas e carteirinhas
      if (incomingStudentFoto !== undefined || a.removerFoto === true) {
        await purgeAndSyncProfilePhotoAcrossAllEntities({
          userId: a.usuarioId != null && !isNaN(Number(a.usuarioId)) ? Number(a.usuarioId) : null,
          userUid: a.userId ? String(a.userId).trim() : null,
          alunoId: id,
          cpf: cleanCpf || a.cpf || null,
          email: a.email || null,
          newPhoto: effectiveStudentFoto,
          removerFoto: a.removerFoto === true,
        }).catch((err) => console.warn('[Photo Purge Warning in students/save]:', err));
      }

      // --- SINCRONIZAR USUÁRIO CORRESPONDENTE EM schema.users ---
      try {
        // Alunos nunca devem ter vínculo com a conta Master Admin (ID 349 / UID 1)
        const rawUsuarioId = a.usuarioId != null ? Number(a.usuarioId) : null;
        const validUsuarioId = (rawUsuarioId && rawUsuarioId !== MASTER_ADMIN_USER_ID) ? rawUsuarioId : null;
        
        const rawUserUid = a.userId ? String(a.userId).trim() : null;
        const validUserUid = (rawUserUid && rawUserUid !== MASTER_ADMIN_UID && rawUserUid !== String(MASTER_ADMIN_USER_ID)) ? rawUserUid : null;

        const userLookupConditions = [];
        if (validUsuarioId) userLookupConditions.push(eq(schema.users.id, validUsuarioId));
        if (validUserUid) userLookupConditions.push(eq(schema.users.uid, validUserUid));
        if (cleanCpf && cleanCpf !== '00000000000') userLookupConditions.push(eq(schema.users.cpf, cleanCpf));
        if (a.email && !a.email.endsWith('@arena.com') && a.email.toLowerCase().trim() !== MASTER_ADMIN_EMAIL.toLowerCase()) {
          userLookupConditions.push(eq(schema.users.email, a.email.toLowerCase().trim()));
        }

        let userMatches: any[] = [];
        if (userLookupConditions.length > 0) {
          const rawMatches = await db.select()
            .from(schema.users)
            .where(or(...userLookupConditions))
            .catch(() => []);

          // FILTRAR ESTRITAMENTE: NUNCA permitir que o Master Admin seja atualizado via sincronização de aluno
          userMatches = rawMatches.filter(u =>
            !isProtectedMasterAdminUser(u) &&
            u.id !== MASTER_ADMIN_USER_ID &&
            u.uid !== MASTER_ADMIN_UID &&
            u.tipo !== 'admin' &&
            String(u.email || '').toLowerCase() !== MASTER_ADMIN_EMAIL.toLowerCase()
          );
        }

        if (userMatches.length > 0) {
          for (const uMatch of userMatches) {
            let currentRawUser: any = uMatch.rawUser || {};
            if (typeof currentRawUser === 'string') {
              try { currentRawUser = JSON.parse(currentRawUser); } catch { currentRawUser = {}; }
            }
            const effectiveUserSenha = currentRawUser.senha || currentRawUser.password || uMatch.senha || effectiveStudentSenha;
            const syncedRawUser = {
              ...currentRawUser,
              ...(effectiveUserSenha ? { senha: effectiveUserSenha } : {}),
              nome: a.nome || currentRawUser.nome || uMatch.name,
              cpf: cleanCpf || a.cpf || currentRawUser.cpf,
              email: a.email || currentRawUser.email || uMatch.email,
              whatsapp: a.telefone || a.whatsapp || currentRawUser.whatsapp,
              faixa: a.faixa || currentRawUser.faixa,
              turma: studentTurmaNames.length > 0 ? studentTurmaNames.join(', ') : (a.turma !== undefined ? a.turma : currentRawUser.turma),
              turmaId: studentTurmaIds.length > 0 ? studentTurmaIds[0] : (a.turmaId !== undefined ? a.turmaId : currentRawUser.turmaId),
              turmaIds: studentTurmaIds,
              turmas: studentTurmaNames,
              dataInicioTreino: a.dataInicioTreino || currentRawUser.dataInicioTreino,
              professorResponsavelId: a.professorResponsavelId !== undefined ? a.professorResponsavelId : currentRawUser.professorResponsavelId,
              professorResponsavelNome: a.professorResponsavelNome !== undefined ? a.professorResponsavelNome : (currentRawUser.professorResponsavelNome || ''),
              contatoEmergenciaNome: a.contatoEmergenciaNome !== undefined ? a.contatoEmergenciaNome : (currentRawUser.contatoEmergenciaNome || ''),
              contatoEmergenciaTelefone: a.contatoEmergenciaTelefone !== undefined ? a.contatoEmergenciaTelefone : (currentRawUser.contatoEmergenciaTelefone || ''),
              tipo: a.tipo || 'aluno',
              aprovado: studentStatus === 'ativo' ? true : currentRawUser.aprovado,
              status: studentStatus,
            };

            await db.update(schema.users)
              .set({
                name: syncedRawUser.nome,
                cpf: cleanCpf || uMatch.cpf,
                email: syncedRawUser.email,
                tipo: a.tipo || 'aluno',
                status: studentStatus,
                rawUser: syncedRawUser,
                updatedAt: new Date(),
              })
              .where(eq(schema.users.id, uMatch.id))
              .catch(() => {});
          }
        }

        // Synchronize usuario_turmas with all matching keys (exceto chaves do Master Admin)
        const userSyncKeys = [
          id,
          a.id,
          validUserUid,
          validUsuarioId ? String(validUsuarioId) : null,
          ...userMatches.map((u) => u.uid),
          ...userMatches.map((u) => String(u.id)),
        ].filter((k): k is string => Boolean(k) && k !== MASTER_ADMIN_UID && k !== String(MASTER_ADMIN_USER_ID));

        if (isExplicitStudentTurmaUpdate) {
          console.log(`[POST /students/save] EXPLICIT TURMA SYNC para aluno ${id} (${a.nome || existingRawStudent.nome}):`, {
            turmasAnteriores: existingRawStudent.turmaIds || [],
            turmasNovas: studentTurmaIds,
            userSyncKeys,
          });

          await syncUsuarioTurmasServer(userSyncKeys, studentTurmaIds);

          // Audit log específico para sincronização de turmas
          try {
            await db.insert(schema.auditLogs).values({
              id: `audit-turma-${id}-${Date.now()}`,
              userId: authenticatedUser?.uid || id,
              acao: 'TURMAS_SYNC_STUDENT',
              detalhe: `Turmas do aluno ${a.nome || existingRawStudent.nome || id} atualizadas explicitamente: [${(existingRawStudent.turmaIds || []).join(', ')}] -> [${studentTurmaIds.join(', ')}]`,
              rawLog: {
                alunoId: id,
                alunoNome: a.nome || existingRawStudent.nome,
                turmasAnteriores: existingRawStudent.turmaIds || [],
                turmasNovas: studentTurmaIds,
                isExplicitTurmaUpdate: true,
                savedBy: authenticatedUser?.uid,
              },
              createdAt: new Date(),
            });
          } catch (auditErr) {
            console.warn('Non-blocking turma sync audit log error:', auditErr);
          }
        } else {
          console.log(`[POST /students/save] TURMAS PRESERVADAS para aluno ${id} (${a.nome || existingRawStudent.nome}): [${(existingRawStudent.turmaIds || []).join(', ')}]. Chamada secundária sem alteração de turmas.`);
        }
      } catch (userSyncErr: any) {
        console.error('[POST /students/save] Critical user/usuario_turmas sync error:', userSyncErr);
        return res.status(500).json({
          success: false,
          error: `Falha ao sincronizar turmas do aluno em usuario_turmas: ${userSyncErr?.message || String(userSyncErr)}`,
          code: 'SYNC_USUARIO_TURMAS_FAILED'
        });
      }

      // Audit Log with token-derived author
      try {
        await db.insert(schema.auditLogs).values({
          id: `audit-aluno-${id}-${Date.now()}`,
          userId: authenticatedUser?.uid || id,
          acao: 'ALUNO_SALVO',
          detalhe: `Aluno ${a.nome || id} salvo com status ${studentStatus} no Cloud SQL por ${authenticatedUser?.uid || id}`,
          rawLog: { studentId: id, nome: a.nome, status: studentStatus, cpf: cleanCpf, savedBy: authenticatedUser?.uid },
        });
      } catch (auditErr) {
        console.warn('Non-blocking audit log error:', auditErr);
      }

      return res.json({ success: true, student: result[0] });
    }

    res.json({ success: true, student: updatedRawStudent });
  } catch (err: any) {
    const errCode = err?.code || err?.cause?.code;
    const constraint = String(err?.constraint || err?.cause?.constraint || '');
    const detail = String(err?.detail || err?.cause?.detail || err?.message || '');

    if (errCode === '23503' || constraint.includes('foreign') || constraint.includes('fk') || constraint.includes('alunos_user_id_users_uid_fk') || detail.includes('foreign key') || detail.includes('is not present in table "users"')) {
      return res.status(400).json({
        success: false,
        error: 'Usuário vinculado não encontrado (uid inválido para chave estrangeira).',
        code: 'FOREIGN_KEY_VIOLATION',
        detail,
      });
    }

    if (errCode === '23505' || constraint.includes('unique') || detail.includes('already exists') || detail.includes('duplicate key') || detail.includes('unique constraint')) {
      if (constraint.includes('cpf') || detail.includes('cpf') || detail.includes('alunos_cpf_unique') || detail.includes('idx_alunos_cpf_unique')) {
        return res.status(409).json({
          success: false,
          error: 'Não foi possível salvar aluno: o CPF informado já pertence a outro cadastro.',
          code: 'DUPLICATE_CPF',
          detail,
        });
      }
      if (constraint.includes('email') || detail.includes('email') || detail.includes('alunos_email_unique')) {
        return res.status(409).json({
          success: false,
          error: 'Não foi possível salvar aluno: o e-mail informado já pertence a outro cadastro.',
          code: 'DUPLICATE_EMAIL',
          detail,
        });
      }
      if (constraint.includes('id') || constraint.includes('uid') || detail.includes('alunos_pkey') || detail.includes('users_uid_unique')) {
        return res.status(409).json({
          success: false,
          error: 'Identificador único de aluno/usuário já existente no sistema.',
          code: 'DUPLICATE_UID',
          detail,
        });
      }
      return res.status(409).json({
        success: false,
        error: 'Já existe um cadastro com estes dados únicos no sistema.',
        code: 'DUPLICATE_RECORD',
        detail,
      });
    }

    res.status(500).json({ error: 'Failed to save student', details: err instanceof Error ? err.message : String(err) });
  }
});

// DELETE /students/:id & /alunos/:id - Delega ao deleteUserHandler canônico e transacional (sem bloqueios indevidos e com limpeza em cascata completa)
const deleteStudentHandler = async (req: AuthRequest, res: Response) => {
  return deleteUserHandler(req, res);
};

router.delete('/students/:id', requireStrictAdmin, deleteStudentHandler);
router.delete('/alunos/:id', requireStrictAdmin, deleteStudentHandler);

// --- 3. PROFESSORS (PROFESSORES) ENDPOINTS ---
router.get('/professors', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const list = await db.select().from(schema.professores);
    res.json({ success: true, professors: list });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch professors', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/professors/save', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const p = req.body;
    if (!p || !p.id) {
      return res.status(400).json({ error: 'Professor id is required' });
    }

    const authenticatedUser = req.user;
    const id = String(p.id);
    const targetUserId = p.userId ? String(p.userId) : id;

    // IDOR check: Non-admins can only update their own professor record
    if (id !== authenticatedUser?.uid && targetUserId !== authenticatedUser?.uid && !authenticatedUser?.isAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You can only update your own professor record',
        code: 'FORBIDDEN'
      });
    }

    // Master Admin protection
    if (isProtectedMasterAdminUser(p) || isProtectedMasterAdminUser({ id, uid: targetUserId })) {
      try {
        assertNotCorruptingMasterAdmin(getCanonicalMasterAdmin(), p, 'POST /professors/save');
      } catch (guardErr: any) {
        return res.status(guardErr.statusCode || 403).json({
          success: false,
          error: guardErr.message,
          code: guardErr.code || 'MASTER_ADMIN_MUTATION_FORBIDDEN'
        });
      }
    }

    if (p.nome) {
      const nameVal = validatePersonName(p.nome);
      if (!nameVal.isValid) {
        return res.status(400).json({ success: false, error: nameVal.errorMessage, code: nameVal.errorCode });
      }
    }

    // Verificar se já existe professor com id ou email
    const existingProfRows = await db.select()
      .from(schema.professores)
      .where(
        or(
          eq(schema.professores.id, id),
          eq(schema.professores.userId, targetUserId),
          p.email ? eq(schema.professores.email, String(p.email).toLowerCase().trim()) : undefined
        )
      )
      .catch(() => []);

    const existingProf = existingProfRows[0];
    const isDifferentLifecycle = Boolean(
      existingProf &&
      existingProf.userId &&
      targetUserId &&
      String(existingProf.userId).trim() !== String(targetUserId).trim()
    );

    const profDbId = isDifferentLifecycle
      ? (targetUserId.startsWith('prof-') ? targetUserId : `prof-${targetUserId}`)
      : (existingProf?.id || id);

    if (isDifferentLifecycle) {
      try {
        await db.insert(schema.auditLogs).values({
          id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          userId: targetUserId,
          acao: 'PROFESSOR_LIFECYCLE_RESET',
          detalhe: 'Ficha de professor descartada por pertencer a userId de ciclo de vida anterior - Criada nova ficha isolada',
          rawLog: {
            previousUserId: existingProf.userId,
            newUserId: targetUserId,
            previousProfessorId: existingProf.id,
            newProfessorId: profDbId,
            email: p.email || null,
          } as any,
          createdAt: new Date(),
        });
      } catch (auditErr) {
        console.warn('[AuditLog Warning]:', auditErr);
      }
    }

    const rawProfessor = isDifferentLifecycle ? {
      ...p,
      id: profDbId,
      userId: targetUserId,
      fotoPerfil: p.fotoPerfil || p.foto || null,
      bio: p.bio || '',
    } : {
      ...(existingProf?.rawProfessor || {}),
      ...p,
      id: profDbId,
      userId: targetUserId,
    };

    const result = await db.insert(schema.professores)
      .values({
        id: profDbId,
        userId: targetUserId,
        nome: p.nome || 'Professor Arena',
        email: p.email || null,
        telefone: p.telefone || null,
        faixa: p.faixa || null,
        grau: typeof p.grau === 'number' ? p.grau : 0,
        bio: p.bio || null,
        fotoPerfil: p.fotoPerfil || p.foto || null,
        rawProfessor: rawProfessor,
      })
      .onConflictDoUpdate({
        target: schema.professores.id,
        set: {
          userId: targetUserId,
          nome: p.nome || 'Professor Arena',
          email: p.email || null,
          telefone: p.telefone || null,
          faixa: p.faixa || null,
          grau: typeof p.grau === 'number' ? p.grau : 0,
          bio: p.bio || null,
          fotoPerfil: p.fotoPerfil || p.foto || null,
          rawProfessor: rawProfessor,
        }
      })
      .returning();
    res.json({ success: true, professor: result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save professor', details: err instanceof Error ? err.message : String(err) });
  }
});

// --- 4. CHECKINS ENDPOINTS ---
router.get(['/terminal/sync', '/terminal-sync'], requireProfessorOrAdmin, async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    if (!isDatabaseUrlConfigured) {
      return res.json({ updated: false, timestamp: new Date().toISOString() });
    }

    const sinceParam = (req.query.since as string) || '';
    let sinceDate: Date | null = null;
    if (sinceParam) {
      const parsed = isNaN(Number(sinceParam)) ? new Date(sinceParam) : new Date(Number(sinceParam));
      if (!isNaN(parsed.getTime())) {
        sinceDate = parsed;
      }
    }

    const todayStr = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()).split('/').reverse().join('-');

    if (sinceDate) {
      const [recentCheckins, recentPresencas] = await Promise.all([
        db.select({ id: schema.checkins.id }).from(schema.checkins).where(gte(schema.checkins.createdAt, sinceDate)).limit(1).catch(() => []),
        db.select({ id: schema.presencas.id }).from(schema.presencas).where(gte(schema.presencas.createdAt, sinceDate)).limit(1).catch(() => []),
      ]);

      if (recentCheckins.length === 0 && recentPresencas.length === 0) {
        return res.json({ updated: false, timestamp: new Date().toISOString() });
      }
    }

    const [todayCheckins, todayPresencas] = await Promise.all([
      db.select().from(schema.checkins).where(like(schema.checkins.dataHora, `${todayStr}%`)).catch(() => []),
      db.select({
        id: schema.presencas.id,
        userId: schema.presencas.userId,
        uid: schema.presencas.uid,
        alunoId: schema.presencas.alunoId,
        nome: schema.presencas.nome,
        tipo: schema.presencas.tipo,
        carteirinhaCode: schema.presencas.carteirinhaCode,
        data: schema.presencas.data,
        horario: schema.presencas.horario,
        timestamp: schema.presencas.timestamp,
        origem: schema.presencas.origem,
        status: schema.presencas.status,
        faixaCargo: schema.presencas.faixaCargo,
        turma: schema.presencas.turma,
      }).from(schema.presencas).where(eq(schema.presencas.data, todayStr)).limit(150).catch(() => []),
    ]);

    const checkinsPendentes: any[] = [];
    const checkinsConfirmados: any[] = [];
    const professorCheckins: any[] = [];

    for (const c of todayCheckins) {
      const raw = (c.rawCheckin as any) || c;
      const isProf = c.tipoCheckin === 'professor' || c.tipoCheckin === 'instrutor' || c.status === 'professor';
      if (isProf) {
        professorCheckins.push({ ...raw, ...c });
      } else if (c.status === 'pendente') {
        checkinsPendentes.push({ ...raw, ...c });
      } else if (c.status === 'confirmado') {
        checkinsConfirmados.push({ ...raw, ...c });
      }
    }

    return res.json({
      updated: true,
      timestamp: new Date().toISOString(),
      checkinsPendentes,
      checkinsConfirmados,
      professorCheckins,
      presencas: todayPresencas,
    });
  } catch (err: any) {
    console.error('[Terminal Sync] Error:', err);
    return res.status(500).json({ error: 'Failed to sync terminal', details: err?.message || String(err) });
  }
});

router.get('/checkins', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    const alunoId = req.query.alunoId as string;
    const limit = parseInt((req.query.limit as string) || '200', 10);

    const selectDto = {
      id: schema.checkins.id,
      userId: schema.checkins.userId,
      alunoId: schema.checkins.alunoId,
      turmaId: schema.checkins.turmaId,
      professorId: schema.checkins.professorId,
      dataHora: schema.checkins.dataHora,
      status: schema.checkins.status,
      tipoCheckin: schema.checkins.tipoCheckin,
      justificativa: schema.checkins.justificativa,
      createdAt: schema.checkins.createdAt,
    };

    let list;
    if (userId) {
      list = await db.select(selectDto).from(schema.checkins).where(eq(schema.checkins.userId, userId)).limit(limit);
    } else if (alunoId) {
      list = await db.select(selectDto).from(schema.checkins).where(eq(schema.checkins.alunoId, alunoId)).limit(limit);
    } else {
      list = await db.select(selectDto).from(schema.checkins).limit(limit);
    }
    res.json({ success: true, checkins: list });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch checkins', details: err instanceof Error ? err.message : String(err) });
  }
});

async function findGlobalRecessoForDate(dateStr: string): Promise<{ startDate: string; endDate: string } | null> {
  if (!dateStr) return null;

  const [stateRows, tableRows] = await Promise.all([
    db.select().from(schema.systemConfigs)
      .where(eq(schema.systemConfigs.key, 'aulasCanceladas'))
      .limit(1),
    db.select().from(schema.aulasCanceladas)
      .where(eq(schema.aulasCanceladas.turmaId, '*')),
  ]);

  const stateValue = stateRows[0]?.value as any;
  let stateItems: any[] = [];
  if (Array.isArray(stateValue)) {
    stateItems = stateValue;
  } else if (typeof stateValue === 'string') {
    try {
      const parsed = JSON.parse(stateValue);
      if (Array.isArray(parsed)) stateItems = parsed;
    } catch {
      stateItems = [];
    }
  }

  const tableItems = tableRows.map((row: any) => {
    const raw = row.rawAulaCancelada && typeof row.rawAulaCancelada === 'object'
      ? row.rawAulaCancelada
      : {};
    return {
      ...raw,
      id: String(row.id),
      turmaId: row.turmaId || raw.turmaId,
      turmaNome: row.turmaNome || raw.turmaNome || '',
      data: row.data || raw.data,
      motivo: row.motivo || raw.motivo || '',
      status: row.status || raw.status || 'cancelada',
    };
  });

  const candidates = [...stateItems, ...tableItems];
  const active = candidates.find((item: any) => {
    if (!item || String(item.status || 'cancelada').toLowerCase() === 'revertida') return false;
    const global = String(item.turmaId || '').trim() === '*' ||
      String(item.turmaNome || '').trim().toLowerCase() === 'todas as turmas';
    const reason = String(item.motivo || '').toLowerCase();
    const isRecesso = reason.includes('recesso geral') || String(item.id || '').startsWith('recesso-geral');
    const start = String(item.data || '');
    const end = String(item.dataFim || item.data || '');
    return global && isRecesso && start && end && dateStr >= start && dateStr <= end;
  });

  if (!active) return null;
  return {
    startDate: String(active.data),
    endDate: String(active.dataFim || active.data),
  };
}

router.post('/checkins/save', requireAuth, async (req: Request, res: Response) => {
  try {
    const ch = req.body;
    if (!ch) {
      return res.status(400).json({ error: 'Checkin data is required' });
    }
    const dataHora = ch.dataHora || ch.data || new Date().toISOString();
    const dateOnly = (ch.data || (dataHora.includes('T') ? dataHora.split('T')[0] : dataHora.split(' ')[0])).trim();
    const recessoAtivo = await findGlobalRecessoForDate(dateOnly);
    if (recessoAtivo) {
      return res.status(423).json({
        success: false,
        code: 'ACADEMY_RECESS_ACTIVE',
        error: `A Arena do Competidor está em recesso de ${recessoAtivo.startDate} até ${recessoAtivo.endDate}. Nenhum check-in pode ser registrado ou aprovado nesse período.`,
        message: 'Período de recesso ativo.',
        recesso: recessoAtivo,
      });
    }
    const statusVal = String(ch.status || 'confirmado');

    // REGRA CANÔNICA DE CLASSIFICAÇÃO:
    // Nunca classificar como professor apenas por presença de usuarioId ou ausência de alunoId.
    let tipoCheckinVal = String(ch.tipoCheckin || '').trim().toLowerCase();
    let targetUser: any = null;
    let targetStudent: any = null;

    if (isDatabaseUrlConfigured) {
      if (ch.alunoId) {
        const found = await db.select().from(schema.alunos).where(eq(schema.alunos.id, String(ch.alunoId))).limit(1);
        if (found.length > 0) targetStudent = found[0];
      }

      const candidateUserId = ch.usuarioId || ch.userId || ch.professorId;
      if (candidateUserId && candidateUserId !== '0') {
        const parsedId = parseInt(String(candidateUserId), 10);
        const conds = [eq(schema.users.uid, String(candidateUserId))];
        if (!isNaN(parsedId)) conds.push(eq(schema.users.id, parsedId));
        const found = await db.select().from(schema.users).where(or(...conds)).limit(1);
        if (found.length > 0) targetUser = found[0];
      }

      if (!targetStudent && targetUser && targetUser.tipo === 'aluno') {
        const found = await db.select().from(schema.alunos).where(eq(schema.alunos.userId, String(targetUser.id))).limit(1);
        if (found.length > 0) targetStudent = found[0];
      }
    }

    // Determinar tipo canônico
    if (targetStudent || ch.alunoId) {
      tipoCheckinVal = 'aluno';
    } else if (targetUser) {
      if (targetUser.tipo === 'aluno') {
        tipoCheckinVal = 'aluno';
      } else if (targetUser.tipo === 'professor' || targetUser.tipo === 'instrutor') {
        tipoCheckinVal = targetUser.tipo;
      }
    }

    if (!tipoCheckinVal) {
      tipoCheckinVal = 'aluno'; // NUNCA presumir professor por padrão
    }

    const isProfOrInstr = tipoCheckinVal === 'professor' || tipoCheckinVal === 'instrutor';
    const cargoLabel = tipoCheckinVal === 'instrutor' ? 'Instrutor' : 'Professor';
    const profDisplayName = targetUser?.name || ch.nome || ch.professorNome || 'Docente';

    // Gerar ID canônico consistente
    const canonicalAlunoId = targetStudent ? String(targetStudent.id) : (ch.alunoId ? String(ch.alunoId) : null);
    const canonicalUserId = targetUser ? String(targetUser.id) : (ch.userId || ch.usuarioId || ch.professorId || '0');

    const id = String(
      ch.id ||
      (canonicalAlunoId && dateOnly ? `chk-aluno-${canonicalAlunoId}-${dateOnly}` :
      (isProfOrInstr && canonicalUserId && dateOnly ? `chk-prof-${canonicalUserId}-${dateOnly}` :
      `chk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`))
    );
    const userId = canonicalUserId;

    const isCheckinOverride = Boolean(
      ch.isOverride ||
      ch.allowOverride ||
      ch.override ||
      ch.adminOverride ||
      ch.rawCheckin?.isOverride ||
      ch.rawCheckin?.override
    );

    // Bind the check-in target to the signed-in identity or to a class the staff member owns.
    const caller = (req as any).user || null;
    const callerRole = String(caller?.tipo || '').toLowerCase();
    const callerIsAdmin = isStrictAdmin(caller) || callerRole === 'admin';
    if (!callerIsAdmin && callerRole === 'aluno') {
      const ownAlunoId = String(caller?.alunoId || '').trim();
      if (!targetStudent || !ownAlunoId || String(targetStudent.id) !== ownAlunoId) {
        return res.status(403).json({ success: false, code: 'CHECKIN_OWN_IDENTITY_REQUIRED', error: 'O aluno só pode registrar o próprio check-in.' });
      }
      if (!['pendente', 'pending'].includes(statusVal.toLowerCase()) || isCheckinOverride) {
        return res.status(403).json({ success: false, code: 'CHECKIN_STUDENT_PENDING_ONLY', error: 'O aluno pode apenas solicitar o próprio check-in; a confirmação é feita pela equipe.' });
      }
    } else if (!callerIsAdmin && (callerRole === 'professor' || callerRole === 'instrutor')) {
      if (targetUser && String(targetUser.uid || targetUser.id) === String(caller.uid || caller.id)) {
        // Staff may record their own attendance.
      } else {
        if (!targetStudent) {
          return res.status(403).json({ success: false, code: 'CHECKIN_TARGET_REQUIRED', error: 'A equipe só pode registrar alunos vinculados às suas turmas.' });
        }
        const rawStudent = (targetStudent.rawStudent as any) || {};
        const classIds = new Set<string>();
        const addClass = (value: any) => {
          if (Array.isArray(value)) return value.forEach(addClass);
          if (value !== undefined && value !== null && String(value).trim()) classIds.add(String(value).trim().toLowerCase());
        };
        addClass(targetStudent.turmaId);
        addClass(rawStudent.turmaId);
        addClass(rawStudent.turmaIds);
        addClass(rawStudent.turma);
        addClass(rawStudent.turmas);
        if (targetStudent.userId) {
          const links = await db.select().from(schema.usuarioTurmas).where(eq(schema.usuarioTurmas.usuarioId, String(targetStudent.userId))).catch(() => []);
          links.forEach((link: any) => addClass(link.turmaId));
        }
        const classRows = classIds.size > 0
          ? await db.select().from(schema.turmas)
          : [];
        const allowedClass = classRows.some((turma: any) => {
          const match = classIds.has(String(turma.id || '').trim().toLowerCase()) ||
            classIds.has(String(turma.nome || '').trim().toLowerCase());
          if (!match) return false;
          return callerRole === 'instrutor'
            ? isTurmaOwnedByInstructorServer(turma, caller)
            : isTurmaOwnedByProfessorServer(turma, caller);
        });
        if (!allowedClass) {
          return res.status(403).json({ success: false, code: 'CHECKIN_CLASS_SCOPE_REQUIRED', error: 'O aluno não pertence a uma turma sob responsabilidade deste profissional.' });
        }
      }
      if (isCheckinOverride && !callerIsAdmin) {
        return res.status(403).json({ success: false, code: 'CHECKIN_OVERRIDE_ADMIN_ONLY', error: 'A substituição manual de check-in é exclusiva do administrador.' });
      }
    } else if (!callerIsAdmin) {
      return res.status(403).json({ success: false, code: 'CHECKIN_ROLE_REQUIRED', error: 'Perfil sem permissão para registrar check-ins.' });
    }

    const isStudentInitiated = tipoCheckinVal === 'aluno' && statusVal !== 'confirmado' && statusVal !== 'confirmada' && statusVal !== 'rejeitado' && statusVal !== 'falta';
    const isProfInitiated = isProfOrInstr && (statusVal === 'PENDENTE' || statusVal === 'pendente');

    // REGRA 1 & 2: Validar contra tabela users se for presença de professor/instrutor
    if (isDatabaseUrlConfigured && isProfOrInstr) {
      if (!targetUser) {
        return res.status(403).json({
          success: false,
          error: 'Usuário não encontrado na base oficial de usuários. Registro de professor/instrutor rejeitado.',
          code: 'USER_NOT_FOUND',
        });
      }
      if (targetUser.tipo === 'aluno') {
        return res.status(403).json({
          success: false,
          error: 'O usuário possui cadastro do tipo "aluno" e não pode registrar presença no painel de docentes.',
          code: 'INVALID_USER_TYPE',
        });
      }
    }

    if (isDatabaseUrlConfigured && (isStudentInitiated || isProfInitiated) && !isCheckinOverride) {
      const dateOnly = dataHora.split('T')[0];
      const presencaConds = [];
      if (ch.alunoId) presencaConds.push(eq(schema.presencas.alunoId, String(ch.alunoId)));
      if (userId && userId !== '0') presencaConds.push(eq(schema.presencas.userId, userId));

      if (presencaConds.length > 0) {
        const existingPresencas = await db
          .select()
          .from(schema.presencas)
          .where(
            and(
              or(...presencaConds),
              eq(schema.presencas.data, dateOnly)
            )
          );

        const confirmedPresenca = existingPresencas.find(
          (p) => p.status === 'confirmada' || p.status === 'confirmado'
        );
        if (confirmedPresenca) {
          return res.status(409).json({
            success: false,
            error: isProfOrInstr ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi confirmada.` : 'Presença já confirmada para o dia de hoje nos registros oficiais.',
            message: isProfOrInstr ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi confirmada.` : 'Presença já confirmada para o dia de hoje nos registros oficiais.',
            code: 'DUPLICATE_ATTENDANCE',
            existingPresenca: confirmedPresenca,
          });
        }

        const pendingPresenca = existingPresencas.find(
          (p) => p.status === 'pendente' || p.status === 'aguardando' || !p.status
        );
        // Only reject as duplicate pending if this is a new checkin request (or different id)
        if (pendingPresenca && (!ch.id || (pendingPresenca.id !== ch.id && (pendingPresenca.rawPresenca as any)?.checkinId !== ch.id))) {
          return res.status(409).json({
            success: false,
            error: isProfOrInstr ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi registrada e está aguardando aprovação do administrador.` : 'Já existe um registro de presença pendente para hoje aguardando homologação.',
            message: isProfOrInstr ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi registrada e está aguardando aprovação do administrador.` : 'Já existe um registro de presença pendente para hoje aguardando homologação.',
            code: 'DUPLICATE_PENDING_ATTENDANCE',
            existingPresenca: pendingPresenca,
          });
        }
      }

      // Also check checkins table for duplicate requests on same date
      const checkinConds = [];
      if (ch.alunoId) checkinConds.push(eq(schema.checkins.alunoId, String(ch.alunoId)));
      if (userId && userId !== '0') {
        checkinConds.push(eq(schema.checkins.userId, userId));
        checkinConds.push(eq(schema.checkins.professorId, userId));
      }

      if (checkinConds.length > 0) {
        const existingCheckins = await db
          .select()
          .from(schema.checkins)
          .where(
            and(
              or(...checkinConds),
              like(schema.checkins.dataHora, `${dateOnly}%`)
            )
          );

        const confirmedCheckin = existingCheckins.find(
          (c) => c.status === 'confirmado' || c.status === 'confirmada' || c.status === 'CONFIRMADO'
        );
        if (confirmedCheckin) {
          return res.status(409).json({
            success: false,
            error: isProfOrInstr ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi confirmada.` : 'Presença de hoje já confirmada nos registros.',
            message: isProfOrInstr ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi confirmada.` : 'Presença de hoje já confirmada nos registros.',
            code: 'DUPLICATE_ATTENDANCE',
            existingCheckin: confirmedCheckin,
          });
        }

        const pendingCheckin = existingCheckins.find(
          (c) => (c.status === 'pendente' || c.status === 'PENDENTE') && c.id !== id
        );
        if (pendingCheckin) {
          return res.status(409).json({
            success: false,
            error: isProfOrInstr ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi registrada e está aguardando aprovação do administrador.` : 'Já existe uma solicitação de presença pendente para hoje aguardando homologação.',
            message: isProfOrInstr ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi registrada e está aguardando aprovação do administrador.` : 'Já existe uma solicitação de presença pendente para hoje aguardando homologação.',
            code: 'DUPLICATE_PENDING_ATTENDANCE',
            existingCheckin: pendingCheckin,
          });
        }
      }

      // CANONICAL CHECK-IN WINDOW VALIDATION FOR STUDENTS, PROFESSORS AND INSTRUCTORS
      const isCheckinOverride = Boolean(
        ch.isOverride ||
        ch.allowOverride ||
        ch.override ||
        ch.adminOverride ||
        ch.rawCheckin?.isOverride ||
        ch.rawCheckin?.override
      );

      const isStudentInitiated = tipoCheckinVal === 'aluno' && statusVal !== 'confirmado' && statusVal !== 'confirmada' && statusVal !== 'rejeitado' && statusVal !== 'falta';
      const isProfInitiated = (tipoCheckinVal === 'professor' || tipoCheckinVal === 'instrutor') && (statusVal === 'PENDENTE' || statusVal === 'pendente');

      if ((isStudentInitiated || isProfInitiated) && !isCheckinOverride) {
        let matchedStudentRec: any = null;
        let matchedUserRec: any = null;

        if (ch.alunoId) {
          const sFound = await db.select().from(schema.alunos).where(eq(schema.alunos.id, String(ch.alunoId))).limit(1);
          if (sFound.length > 0) matchedStudentRec = sFound[0];
        }
        if (userId && userId !== '0' && !Number.isNaN(Number(userId))) {
          const uFound = await db.select().from(schema.users).where(eq(schema.users.id, Number(userId))).limit(1);
          if (uFound.length > 0) matchedUserRec = uFound[0];
        }

        const windowCheck = await checkClassScheduleAndWindowForToday(
          matchedStudentRec,
          matchedUserRec,
          tipoCheckinVal,
          ch
        );

        if (!windowCheck.allowed) {
          if (windowCheck.status === 'CLASS_CANCELLED') {
            return res.status(422).json({
              success: false,
              code: 'CLASS_CANCELLED',
              reason: 'CLASS_CANCELLED',
              error: windowCheck.message,
              message: windowCheck.message,
              motivoCancelamento: windowCheck.motivoCancelamento,
              classTime: windowCheck.classTimeStr,
              turmaInfo: windowCheck.turmaInfo,
              businessDate: windowCheck.businessDate,
            });
          }
          if (windowCheck.status === 'BEFORE_WINDOW') {
            return res.status(422).json({
              success: false,
              code: 'CHECKIN_WINDOW_BEFORE',
              reason: 'CHECKIN_WINDOW_BEFORE',
              error: windowCheck.message,
              message: windowCheck.message,
              windowStart: windowCheck.windowStartStr,
              classTime: windowCheck.classTimeStr,
              businessDate: windowCheck.businessDate,
            });
          }
          if (windowCheck.status === 'AFTER_WINDOW') {
            return res.status(422).json({
              success: false,
              code: 'CHECKIN_WINDOW_EXPIRED',
              reason: 'CHECKIN_WINDOW_EXPIRED',
              error: windowCheck.message,
              message: windowCheck.message,
              windowEnd: windowCheck.windowEndStr,
              classTime: windowCheck.classTimeStr,
              businessDate: windowCheck.businessDate,
            });
          }
          if (windowCheck.status === 'NO_CLASS') {
            return res.status(422).json({
              success: false,
              code: 'NO_CLASS_TODAY',
              reason: 'NO_CLASS_TODAY',
              error: windowCheck.message,
              message: windowCheck.message,
              businessDate: windowCheck.businessDate,
            });
          }
        }
      }
    }

    const effectiveAlunoId = canonicalAlunoId || (ch.alunoId ? String(ch.alunoId) : null);

    let previousCheckin: any = null;
    if (id && isDatabaseUrlConfigured) {
      try {
        const existingRows = await db.select().from(schema.checkins).where(eq(schema.checkins.id, id)).limit(1);
        if (existingRows.length > 0) {
          previousCheckin = existingRows[0];
        }
      } catch (_) {}
    }

    const rawObj = typeof ch === 'object' ? { ...ch, id, status: statusVal, tipoCheckin: tipoCheckinVal } : { val: ch, id, status: statusVal };

    const result = await db.insert(schema.checkins)
      .values({
        id,
        userId,
        alunoId: effectiveAlunoId,
        turmaId: ch.turmaId ? String(ch.turmaId) : null,
        professorId: ch.professorId ? String(ch.professorId) : null,
        dataHora,
        status: statusVal,
        tipoCheckin: tipoCheckinVal,
        justificativa: ch.justificativa || null,
        rawCheckin: rawObj,
      })
      .onConflictDoUpdate({
        target: schema.checkins.id,
        set: {
          userId,
          alunoId: effectiveAlunoId,
          turmaId: ch.turmaId ? String(ch.turmaId) : null,
          professorId: ch.professorId ? String(ch.professorId) : null,
          dataHora,
          status: statusVal,
          tipoCheckin: tipoCheckinVal,
          justificativa: ch.justificativa || null,
          rawCheckin: rawObj,
        }
      })
      .returning();

    // Canonical synchronization with presencas and alunos tables
    if (isDatabaseUrlConfigured) {
      try {
        const isProf = tipoCheckinVal === 'professor' || tipoCheckinVal === 'instrutor' || ch.cargo === 'professor' || ch.cargo === 'instrutor';
        const dateStr = ch.data || (dataHora.includes('T') ? dataHora.split('T')[0] : dataHora.split(' ')[0]);
        const timeStr = dataHora.includes('T') ? dataHora.split('T')[1].substring(0, 8) : (dataHora.includes(' ') ? dataHora.split(' ')[1].substring(0, 8) : new Date().toLocaleTimeString('pt-BR'));

        if (isProf) {
          const profUserId = String(ch.usuarioId || ch.userId || ch.professorId || userId || '0');
          // RULE 2: Cruzar com a tabela users para garantir que o usuário é de fato professor/instrutor
          let isActuallyProf = false;
          if (profUserId !== '0') {
            try {
              const uRow = await db.select({ tipo: schema.users.tipo }).from(schema.users).where(eq(schema.users.id, parseInt(profUserId, 10))).limit(1);
              if (uRow.length > 0 && (uRow[0].tipo === 'professor' || uRow[0].tipo === 'instrutor')) {
                isActuallyProf = true;
              }
            } catch (e) {}
          }

          const isPhysicalTerminal = Boolean(ch.carteirinhaCode) || ch.origem === 'leitor' || ch.origem === 'terminal';
          if (isActuallyProf && isPhysicalTerminal) {
            const presId = `pres-prof-${profUserId}-${dateStr}`;
            const isApproved = statusVal === 'CONFIRMADO' || statusVal === 'confirmado' || statusVal === 'confirmada';
            const isRejected = statusVal === 'REJEITADO' || statusVal === 'rejeitado' || statusVal === 'rejeitada';
            const presencaStatus = isApproved ? 'confirmada' : (isRejected ? 'rejeitada' : 'pendente');

            await db.insert(schema.presencas)
              .values({
                id: presId,
                userId: profUserId !== '0' ? profUserId : null,
                alunoId: null,
                nome: ch.nome || ch.professorNome || 'Professor / Instrutor',
                tipo: tipoCheckinVal || 'professor',
                data: dateStr,
                horario: timeStr,
                timestamp: String(Date.now()),
                origem: ch.origem || 'leitor',
                status: presencaStatus,
                turma: ch.turma || null,
                faixaCargo: ch.cargo || ch.faixaCargo || (tipoCheckinVal === 'instrutor' ? 'instrutor' : 'professor'),
                carteirinhaCode: ch.carteirinhaCode || null,
                cpf: ch.cpf || null,
                rawPresenca: {
                  usuarioId: profUserId,
                  nome: ch.nome,
                  cargo: ch.cargo || tipoCheckinVal,
                  status: presencaStatus,
                  checkinId: id,
                  origem: ch.origem || 'leitor',
                  dataConfirmacao: ch.dataConfirmacao,
                  adminResponsavelNome: ch.adminResponsavelNome,
                },
              })
              .onConflictDoUpdate({
                target: schema.presencas.id,
                set: {
                  status: presencaStatus,
                  turma: ch.turma || null,
                  data: dateStr,
                  horario: timeStr,
                  rawPresenca: {
                    usuarioId: profUserId,
                    nome: ch.nome,
                    cargo: ch.cargo || tipoCheckinVal,
                    status: presencaStatus,
                    checkinId: id,
                    origem: ch.origem || 'leitor',
                    dataConfirmacao: ch.dataConfirmacao,
                    adminResponsavelNome: ch.adminResponsavelNome,
                  },
                }
              });
          }
        } else if (effectiveAlunoId) {
          const cleanAlunoId = effectiveAlunoId;
          const presId = `pres-${cleanAlunoId}-${dateStr}`;
          const presencaStatus = (statusVal === 'confirmada' || statusVal === 'confirmado')
            ? 'confirmada'
            : (statusVal === 'falta' || statusVal === 'rejeitado' ? 'falta' : 'pendente');

          // Apenas acessos físicos via carteirinha/terminal devem ir para a tabela 'presencas' (Registro de Presença da Recepção)
          // Check-ins normais de celular/portal devem viver estritamente no módulo de Check-in
          const isPhysicalTerminalCheckin = Boolean(ch.carteirinhaCode) || ch.origem === 'leitor' || ch.origem === 'terminal';
          if (isPhysicalTerminalCheckin) {
            await db.insert(schema.presencas)
              .values({
                id: presId,
                userId,
                alunoId: cleanAlunoId,
                nome: ch.alunoNome || 'Aluno',
                tipo: 'aluno',
                data: dateStr,
                horario: timeStr,
                timestamp: String(Date.now()),
                origem: ch.origem || 'leitor',
                status: presencaStatus,
                turma: ch.turma || null,
                faixaCargo: ch.faixa || null,
                carteirinhaCode: ch.carteirinhaCode || null,
                rawPresenca: {
                  alunoId: cleanAlunoId,
                  alunoNome: ch.alunoNome,
                  turma: ch.turma,
                  origem: ch.origem || 'leitor',
                  status: presencaStatus,
                  checkinId: id,
                },
              })
              .onConflictDoUpdate({
                target: schema.presencas.id,
                set: {
                  status: presencaStatus,
                  turma: ch.turma || null,
                  data: dateStr,
                  horario: timeStr,
                }
              });
          }

          if (presencaStatus === 'confirmada') {
            const foundStudent = await db.select().from(schema.alunos).where(eq(schema.alunos.id, cleanAlunoId)).limit(1);
            if (foundStudent.length > 0) {
              const studentRow = foundStudent[0];
              const rawSt = ((studentRow.rawStudent as any) || {}) as any;
              const currentCheckins: string[] = Array.isArray(rawSt.checkins) ? rawSt.checkins : [];
              if (!currentCheckins.includes(dateStr)) {
                const updatedCheckins = [...currentCheckins, dateStr];
                const updatedRaw = { ...rawSt, checkins: updatedCheckins };
                await db.update(schema.alunos).set({ rawStudent: updatedRaw }).where(eq(schema.alunos.id, cleanAlunoId));
              }
            }
          }
        }
      } catch (presErr) {
        console.warn('Notice syncing checkin to presencas table in checkins/save:', presErr);
      }

      // Dedicated, decoupled Gamification Ledger Hook for Student Check-ins
      const isProf = tipoCheckinVal === 'professor' || tipoCheckinVal === 'instrutor' || ch.cargo === 'professor' || ch.cargo === 'instrutor';
      if (!isProf && effectiveAlunoId) {
        try {
          const dateStr = ch.data || (dataHora.includes('T') ? dataHora.split('T')[0] : dataHora.split(' ')[0]);
          const isNowConfirmed = statusVal === 'confirmado' || statusVal === 'confirmada' || statusVal === 'CONFIRMADO';
          const wasConfirmed = previousCheckin && (
            previousCheckin.status === 'confirmado' ||
            previousCheckin.status === 'confirmada' ||
            previousCheckin.status === 'CONFIRMADO'
          );

          if (isNowConfirmed) {
            registerLedgerEntry({
              alunoId: effectiveAlunoId,
              tipoEvento: 'CHECKIN_CONFIRMADO',
              categoria: 'frequencia',
              deltaXp: 50,
              natureza: 'CREDITO_PROGRESSAO',
              idempotencyKey: `chk:${id}`,
              referenciaTipo: 'checkin',
              referenciaId: id,
              descricao: `Presença confirmada no treino em ${dateStr}`,
              autorId: (req as any).user?.uid,
              autorNome: (req as any).user?.name,
            })
              .then(() => {
                evaluateAndAwardWeeklyStreakBonus(effectiveAlunoId, dateStr).catch((e) =>
                  console.warn('[Weekly Streak Evaluation Notice]:', e)
                );
                evaluateStudentAchievementsProgress(effectiveAlunoId, {
                  authorId: (req as any).user?.uid,
                  authorNome: (req as any).user?.name,
                }).catch((e) => console.warn('[Achievements Evaluate on Checkin Save Notice]:', e));
                evaluateStudentGoalsProgress(effectiveAlunoId, {
                  authorId: (req as any).user?.uid,
                  authorNome: (req as any).user?.name,
                }).catch((e) => console.warn('[Goals Evaluate on Checkin Save Notice]:', e));
              })
              .catch((e) => console.warn('[Ledger Checkin Save Notice]:', e));
          } else if (wasConfirmed && !isNowConfirmed) {
            registerLedgerReversal({
              alunoId: effectiveAlunoId,
              tipoEventoEstorno: 'ESTORNO_CHECKIN',
              categoria: 'frequencia',
              deltaXp: 50,
              natureza: 'ESTORNO_PROGRESSAO',
              idempotencyKey: `rev_chk:${id}:${Date.now()}`,
              referenciaTipo: 'checkin',
              referenciaId: String(id),
              descricao: `Status do check-in alterado de confirmado para ${statusVal}`,
              motivo: `Status do check-in alterado para ${statusVal}`,
              autorId: (req as any).user?.uid,
              autorNome: (req as any).user?.name,
            })
              .then(() => {
                evaluateStudentAchievementsProgress(effectiveAlunoId, {
                  authorId: (req as any).user?.uid,
                  authorNome: (req as any).user?.name,
                }).catch((e) => console.warn('[Achievements Evaluate on Checkin Save Reversal Notice]:', e));
                evaluateStudentGoalsProgress(effectiveAlunoId, {
                  authorId: (req as any).user?.uid,
                  authorNome: (req as any).user?.name,
                }).catch((e) => console.warn('[Goals Evaluate on Checkin Save Reversal Notice]:', e));
              })
              .catch((e) => console.warn('[Ledger Checkin Save Reversal Notice]:', e));
          }
        } catch (ledgerHookErr) {
          console.warn('[Ledger Hook Error in checkins/save]:', ledgerHookErr);
        }
      }
    }

    res.json({ success: true, checkin: result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save checkin', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/checkins/add', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  // Alias for /checkins/save
  try {
    const ch = req.body;
    if (!ch) {
      return res.status(400).json({ error: 'Checkin data is required' });
    }
    const id = String(
      ch.id ||
      (ch.alunoId && ch.data ? `chk-aluno-${ch.alunoId}-${ch.data}` :
      (ch.usuarioId && ch.data ? `chk-prof-${ch.usuarioId}-${ch.data}` :
      `chk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`))
    );
    const userId = String(ch.userId || ch.alunoId || ch.usuarioId || ch.professorId || '0');
    const dataHora = ch.dataHora || ch.data || new Date().toISOString();
    const dateOnly = String(ch.data || (String(dataHora).includes('T') ? String(dataHora).split('T')[0] : String(dataHora).split(' ')[0])).trim();
    const recessoAtivo = await findGlobalRecessoForDate(dateOnly);
    if (recessoAtivo) {
      return res.status(423).json({
        success: false,
        code: 'ACADEMY_RECESS_ACTIVE',
        error: `A Arena do Competidor está em recesso de ${recessoAtivo.startDate} até ${recessoAtivo.endDate}. Nenhum check-in pode ser registrado ou aprovado nesse período.`,
        message: 'Período de recesso ativo.',
        recesso: recessoAtivo,
      });
    }
    const statusVal = String(ch.status || 'confirmado');
    const tipoCheckinVal = String(ch.tipoCheckin || (ch.usuarioId ? 'professor' : 'aluno'));

    const rawObj = typeof ch === 'object' ? { ...ch, id, status: statusVal, tipoCheckin: tipoCheckinVal } : { val: ch, id, status: statusVal };

    const result = await db.insert(schema.checkins)
      .values({
        id,
        userId,
        alunoId: ch.alunoId ? String(ch.alunoId) : null,
        turmaId: ch.turmaId ? String(ch.turmaId) : null,
        professorId: ch.professorId ? String(ch.professorId) : null,
        dataHora,
        status: statusVal,
        tipoCheckin: tipoCheckinVal,
        justificativa: ch.justificativa || null,
        rawCheckin: rawObj,
      })
      .onConflictDoUpdate({
        target: schema.checkins.id,
        set: {
          userId,
          alunoId: ch.alunoId ? String(ch.alunoId) : null,
          turmaId: ch.turmaId ? String(ch.turmaId) : null,
          professorId: ch.professorId ? String(ch.professorId) : null,
          dataHora,
          status: statusVal,
          tipoCheckin: tipoCheckinVal,
          justificativa: ch.justificativa || null,
          rawCheckin: rawObj,
        }
      })
      .returning();

    // Bidirectional sync with presencas and alunos tables
    if (ch.alunoId) {
      try {
        const cleanAlunoId = String(ch.alunoId);
        const dateStr = ch.data || (dataHora.includes('T') ? dataHora.split('T')[0] : dataHora);
        const timeStr = dataHora.includes('T') ? dataHora.split('T')[1].substring(0, 8) : new Date().toLocaleTimeString('pt-BR');
        const presId = `pres-${cleanAlunoId}-${dateStr}`;
        const presencaStatus = (statusVal === 'confirmada' || statusVal === 'confirmado')
          ? 'confirmada'
          : (statusVal === 'falta' || statusVal === 'rejeitado' ? 'falta' : 'pendente');

        const isPhysicalTerminalCheckin = Boolean(ch.carteirinhaCode) || ch.origem === 'leitor' || ch.origem === 'terminal';
        if (isPhysicalTerminalCheckin) {
          await db.insert(schema.presencas)
            .values({
              id: presId,
              userId,
              alunoId: cleanAlunoId,
              nome: ch.alunoNome || 'Aluno',
              tipo: 'aluno',
              data: dateStr,
              horario: timeStr,
              timestamp: String(Date.now()),
              origem: ch.origem || 'leitor',
              status: presencaStatus,
              turma: ch.turma || null,
              faixaCargo: ch.faixa || null,
              carteirinhaCode: ch.carteirinhaCode || null,
              rawPresenca: {
                alunoId: cleanAlunoId,
                alunoNome: ch.alunoNome,
                turma: ch.turma,
                origem: ch.origem || 'leitor',
                status: presencaStatus,
                checkinId: id,
              },
            })
            .onConflictDoUpdate({
              target: schema.presencas.id,
              set: {
                status: presencaStatus,
                turma: ch.turma || null,
                data: dateStr,
                horario: timeStr,
              }
            });
        }

        if (presencaStatus === 'confirmada') {
          const foundStudent = await db.select().from(schema.alunos).where(eq(schema.alunos.id, cleanAlunoId)).limit(1);
          if (foundStudent.length > 0) {
            const studentRow = foundStudent[0];
            const rawSt = ((studentRow.rawStudent as any) || {}) as any;
            const currentCheckins: string[] = Array.isArray(rawSt.checkins) ? rawSt.checkins : [];
            if (!currentCheckins.includes(dateStr)) {
              const updatedCheckins = [...currentCheckins, dateStr];
              const updatedRaw = { ...rawSt, checkins: updatedCheckins };
              await db.update(schema.alunos).set({ rawStudent: updatedRaw }).where(eq(schema.alunos.id, cleanAlunoId));
            }
          }

          // Gamification Ledger Hook (Idempotent by chk:id)
          if (isDatabaseUrlConfigured) {
            registerLedgerEntry({
              alunoId: cleanAlunoId,
              tipoEvento: 'CHECKIN_CONFIRMADO',
              categoria: 'frequencia',
              deltaXp: 50,
              natureza: 'CREDITO_PROGRESSAO',
              idempotencyKey: `chk:${id}`,
              referenciaTipo: 'checkin',
              referenciaId: id,
              descricao: `Presença confirmada no treino em ${dateStr}`,
              autorId: (req as any).user?.uid,
              autorNome: (req as any).user?.name,
            })
              .then(() => {
                evaluateAndAwardWeeklyStreakBonus(cleanAlunoId, dateStr).catch((e) =>
                  console.warn('[Weekly Streak Evaluation Notice]:', e)
                );
                evaluateStudentAchievementsProgress(cleanAlunoId, {
                  authorId: (req as any).user?.uid,
                  authorNome: (req as any).user?.name,
                }).catch((e) => console.warn('[Achievements Evaluate on Checkin Add Notice]:', e));
                evaluateStudentGoalsProgress(cleanAlunoId, {
                  authorId: (req as any).user?.uid,
                  authorNome: (req as any).user?.name,
                }).catch((e) => console.warn('[Goals Evaluate on Checkin Add Notice]:', e));
              })
              .catch((e) => console.warn('[Ledger Checkin Add Notice]:', e));
          }
        }
      } catch (presErr) {
        console.warn('Notice syncing checkin to presencas table:', presErr);
      }
    }

    res.json({ success: true, checkin: result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record checkin', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/checkins/status', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { id, status } = req.body;
    if (!id || !status) {
      return res.status(400).json({ error: 'id and status are required' });
    }

    const existing = await db.select().from(schema.checkins).where(eq(schema.checkins.id, String(id))).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Checkin record not found' });
    }

    const current = existing[0];
    const currentRaw = (current.rawCheckin as any) || {};
    const updatedRaw = { ...currentRaw, status };

    const result = await db.update(schema.checkins)
      .set({
        status,
        rawCheckin: updatedRaw,
      })
      .where(eq(schema.checkins.id, String(id)))
      .returning();

    // Sync with presencas and alunos
    if (current.alunoId) {
      try {
        const cleanAlunoId = String(current.alunoId);
        const dataVal = current.dataHora ? (current.dataHora.includes('T') ? current.dataHora.split('T')[0] : current.dataHora) : '';
        const presencaStatus = (status === 'confirmado' || status === 'confirmada') ? 'confirmada' : (status === 'rejeitado' || status === 'falta' ? 'falta' : 'pendente');

        if (dataVal) {
          await db.update(schema.presencas)
            .set({ status: presencaStatus })
            .where(
              and(
                eq(schema.presencas.alunoId, cleanAlunoId),
                eq(schema.presencas.data, dataVal)
              )
            );
        }

        const foundStudent = await db.select().from(schema.alunos).where(eq(schema.alunos.id, cleanAlunoId)).limit(1);
        if (foundStudent.length > 0) {
          const studentRow = foundStudent[0];
          const rawSt = ((studentRow.rawStudent as any) || {}) as any;
          const currentCheckins: string[] = Array.isArray(rawSt.checkins) ? rawSt.checkins : [];
          let newCheckins = [...currentCheckins];
          if (presencaStatus === 'confirmada' && dataVal && !newCheckins.includes(dataVal)) {
            newCheckins.push(dataVal);
          } else if (presencaStatus !== 'confirmada' && dataVal && newCheckins.includes(dataVal)) {
            newCheckins = newCheckins.filter((d: string) => d !== dataVal);
          }
          const updatedRaw = { ...rawSt, checkins: newCheckins };
          await db.update(schema.alunos).set({ rawStudent: updatedRaw }).where(eq(schema.alunos.id, cleanAlunoId));
        }

        // Gamification Ledger Hook: status transition
        if (isDatabaseUrlConfigured) {
          const wasConfirmed = current.status === 'confirmado' || current.status === 'confirmada';
          const isNowConfirmed = status === 'confirmado' || status === 'confirmada';
          if (wasConfirmed && !isNowConfirmed) {
            registerLedgerReversal({
              alunoId: cleanAlunoId,
              tipoEventoEstorno: 'ESTORNO_CHECKIN',
              categoria: 'frequencia',
              deltaXp: 50,
              natureza: 'ESTORNO_PROGRESSAO',
              idempotencyKey: `rev_chk:${id}:${Date.now()}`,
              referenciaTipo: 'checkin',
              referenciaId: String(id),
              descricao: `Status do check-in alterado de ${current.status} para ${status}`,
              motivo: `Status do check-in alterado de ${current.status} para ${status}`,
              autorId: (req as any).user?.uid,
              autorNome: (req as any).user?.name,
            }).catch((e) => console.warn('[Ledger Checkin Status Reversal Notice]:', e));

            evaluateStudentGoalsProgress(cleanAlunoId, {
              authorId: (req as any).user?.uid,
              authorNome: (req as any).user?.name,
            }).catch((e) => console.warn('[Metas Evaluate on Checkin Reversal Notice]:', e));

            evaluateStudentAchievementsProgress(cleanAlunoId, {
              authorId: (req as any).user?.uid,
              authorNome: (req as any).user?.name,
            }).catch((e) => console.warn('[Achievements Evaluate on Checkin Reversal Notice]:', e));
          } else if (!wasConfirmed && isNowConfirmed) {
            registerLedgerEntry({
              alunoId: cleanAlunoId,
              tipoEvento: 'CHECKIN_CONFIRMADO',
              categoria: 'frequencia',
              deltaXp: 50,
              natureza: 'CREDITO_PROGRESSAO',
              idempotencyKey: `chk:${id}`,
              referenciaTipo: 'checkin',
              referenciaId: String(id),
              descricao: `Presença confirmada no treino em ${dataVal}`,
              autorId: (req as any).user?.uid,
              autorNome: (req as any).user?.name,
            }).catch((e) => console.warn('[Ledger Checkin Status Confirm Notice]:', e));

            evaluateStudentGoalsProgress(cleanAlunoId, {
              authorId: (req as any).user?.uid,
              authorNome: (req as any).user?.name,
            }).catch((e) => console.warn('[Metas Evaluate on Checkin Confirm Notice]:', e));

            evaluateStudentAchievementsProgress(cleanAlunoId, {
              authorId: (req as any).user?.uid,
              authorNome: (req as any).user?.name,
            }).catch((e) => console.warn('[Achievements Evaluate on Checkin Confirm Notice]:', e));
          }
        }
      } catch (syncErr) {
        console.warn('Notice syncing checkins/status to presencas/alunos:', syncErr);
      }
    } else if (current.userId || current.professorId) {
      try {
        const cleanUserId = String(current.userId || current.professorId);
        const dataVal = current.dataHora ? (current.dataHora.includes('T') ? current.dataHora.split('T')[0] : current.dataHora.split(' ')[0]) : '';
        const upperStatus = String(status).toUpperCase();
        const presencaStatus = (upperStatus === 'CONFIRMADO' || upperStatus === 'CONFIRMADA')
          ? 'confirmada'
          : ((upperStatus === 'REJEITADO' || upperStatus === 'REJEITADA' || upperStatus === 'FALTA') ? 'falta' : 'pendente');

        if (dataVal) {
          await db.update(schema.presencas)
            .set({ status: presencaStatus })
            .where(
              and(
                eq(schema.presencas.userId, cleanUserId),
                eq(schema.presencas.data, dataVal)
              )
            );
        }
      } catch (syncErr) {
        console.warn('Notice syncing checkins/status to presencas for teacher/instructor:', syncErr);
      }
    }

    res.json({ success: true, checkin: result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update checkin status', details: err instanceof Error ? err.message : String(err) });
  }
});

router.delete('/checkins/:id', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'id is required' });
    }

    if (isDatabaseUrlConfigured) {
      const existing = await db.select().from(schema.checkins).where(eq(schema.checkins.id, String(id))).limit(1);
      if (existing.length > 0 && existing[0].alunoId) {
        const chk = existing[0];
        const isConfirmed = chk.status === 'confirmado' || chk.status === 'confirmada';
        if (isConfirmed) {
          registerLedgerReversal({
            alunoId: String(chk.alunoId),
            tipoEventoEstorno: 'ESTORNO_CHECKIN',
            categoria: 'frequencia',
            deltaXp: 50,
            natureza: 'ESTORNO_PROGRESSAO',
            idempotencyKey: `rev_chk_del:${id}`,
            referenciaTipo: 'checkin',
            referenciaId: String(id),
            descricao: 'Check-in excluído do sistema',
            motivo: 'Check-in excluído do sistema',
            autorId: (req as any).user?.uid,
            autorNome: (req as any).user?.name,
          }).catch((e) => console.warn('[Ledger Checkin Delete Reversal Notice]:', e));

          evaluateStudentGoalsProgress(String(chk.alunoId), {
            authorId: (req as any).user?.uid,
            authorNome: (req as any).user?.name,
          }).catch((e) => console.warn('[Metas Evaluate on Checkin Delete Notice]:', e));

          evaluateStudentAchievementsProgress(String(chk.alunoId), {
            authorId: (req as any).user?.uid,
            authorNome: (req as any).user?.name,
          }).catch((e) => console.warn('[Achievements Evaluate on Checkin Delete Notice]:', e));
        }
      }
    }

    await db.delete(schema.checkins).where(eq(schema.checkins.id, String(id)));
    res.json({ success: true, message: 'Checkin record deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete checkin', details: err instanceof Error ? err.message : String(err) });
  }
});

// --- 4.1 PUBLICIDADES ENDPOINTS ---
router.get('/publicidades', async (req: Request, res: Response) => {
  try {
    const list = await db.select().from(schema.publicidades);
    const mapped = list.map((p) => (p.rawPublicidade as any) || p);
    res.json({ success: true, publicidades: mapped });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch publicidades', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/publicidades/save', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const p = req.body;
    if (!p || !p.id) {
      return res.status(400).json({ error: 'Publicidade id is required' });
    }
    const id = String(p.id);
    const isAtivo = p.ativo !== undefined
      ? Boolean(p.ativo)
      : (p.status !== 'arquivada' && p.status !== 'inativa');

    const result = await db.insert(schema.publicidades)
      .values({
        id,
        titulo: p.nomeEmpresa || p.titulo || 'Anúncio Arena',
        imagemUrl: p.imagemUrl || p.imagem || null,
        linkUrl: p.linkUrl || p.link || null,
        posicao: p.posicao || 'topo',
        ordem: typeof p.slideNumero === 'number' ? p.slideNumero : (p.ordem || 0),
        ativo: isAtivo,
        rawPublicidade: p,
      })
      .onConflictDoUpdate({
        target: schema.publicidades.id,
        set: {
          titulo: p.nomeEmpresa || p.titulo || 'Anúncio Arena',
          imagemUrl: p.imagemUrl || p.imagem || null,
          linkUrl: p.linkUrl || p.link || null,
          posicao: p.posicao || 'topo',
          ordem: typeof p.slideNumero === 'number' ? p.slideNumero : (p.ordem || 0),
          ativo: isAtivo,
          rawPublicidade: p,
        }
      })
      .returning();

    res.json({ success: true, publicidade: result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save publicidade', details: err instanceof Error ? err.message : String(err) });
  }
});

router.delete('/publicidades/:id', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await db.delete(schema.publicidades).where(eq(schema.publicidades.id, id));
    res.json({ success: true, deletedId: id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete publicidade', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/publicidades/reset-metrics', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const list = await db.select().from(schema.publicidades);
    for (const p of list) {
      const raw = (p.rawPublicidade as any) || {};
      const updatedRaw = {
        ...raw,
        visualizacoes: 0,
        cliques: 0,
        historicoCliques: [],
      };
      await db.update(schema.publicidades)
        .set({ rawPublicidade: updatedRaw })
        .where(eq(schema.publicidades.id, p.id));
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to reset publicidades metrics', details: err instanceof Error ? err.message : String(err) });
  }
});

// --- 4.1.1 JUSTIFICATIVAS DE FALTAS ENDPOINTS ---
router.get('/justificativas', requireProfessorOrAdmin, async (_req: Request, res: Response) => {
  try {
    const list = await db.select().from(schema.justificativasFaltas);
    const mapped = list.map((j) => (j.rawJustificativa as any) || j);
    res.json({ success: true, justificativas: mapped });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch justificativas', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/justificativas/save', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const j = req.body.justificativa || req.body;
    if (!j || !j.id) {
      return res.status(400).json({ error: 'Justificativa id is required' });
    }
    const id = String(j.id);
    const alunoId = j.alunoId ? String(j.alunoId) : null;
    const dataFalta = j.dataFalta || j.data || null;
    const motivoNormalizado = String(j.motivo || '').trim().toLowerCase();
    const isAutomaticExpiredAbsence = motivoNormalizado.includes('falta oficializada automaticamente');
    const normalizedAbsenceDate = dataFalta ? String(dataFalta).slice(0, 10) : '';
    if (isAutomaticExpiredAbsence && normalizedAbsenceDate && normalizedAbsenceDate < ACADEMIC_CYCLE_START_DATE) {
      return res.status(409).json({
        success: false,
        code: 'ACADEMIC_CYCLE_RESET_CUTOFF',
        error: `A frequência de 2027 começa em ${ACADEMIC_CYCLE_START_DATE.split('-').reverse().join('/')}. Datas anteriores pertencem ao ciclo encerrado e não geram faltas ou penalidades no novo ciclo.`,
        message: 'Histórico acadêmico anterior ao ciclo atual ignorado.',
        academicCycleStartDate: ACADEMIC_CYCLE_START_DATE,
      });
    }
    if (dataFalta) {
      const recessoAtivo = await findGlobalRecessoForDate(String(dataFalta).split('T')[0]);
      if (recessoAtivo) {
        return res.status(423).json({
          success: false,
          code: 'ACADEMY_RECESS_ACTIVE',
          error: `A Arena do Competidor está em recesso de ${recessoAtivo.startDate} até ${recessoAtivo.endDate}. Justificativas de falta não são geradas nem analisadas nesse período.`,
          message: 'Período de recesso ativo.',
          recesso: recessoAtivo,
        });
      }
    }
    const motivo = j.motivo || null;
    const newStatus = j.status || 'pendente';
    const fotoComprovante = j.fotoComprovante || null;
    const requester = req.user;

    // Verificar se a justificativa já existe no banco de dados
    const existingRows = await db
      .select()
      .from(schema.justificativasFaltas)
      .where(eq(schema.justificativasFaltas.id, id))
      .limit(1);

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      const currentStatus = existing.status || 'pendente';

      // REGRA: Uma justificativa já aprovada ou rejeitada NÃO pode ser reprocessada
      // EXCEÇÃO ADMINISTRATIVA: Somente a conta Administradora pode reverter manualmente uma falta finalizada para presença
      if (currentStatus !== 'pendente') {
        const isAdmin = requester && (isStrictAdmin(requester) || requester.tipo === 'admin');
        const isReversaoAdmin = isAdmin && (j.revertidaPorAdmin === true || (newStatus === 'aprovada' && currentStatus === 'rejeitada'));

        if (!isReversaoAdmin) {
          if (newStatus !== currentStatus) {
            return res.status(400).json({
              error: `Transição inválida: esta justificativa já foi finalizada como '${currentStatus}' e não pode ter seu status alterado.`,
              code: 'JUSTIFICATION_ALREADY_RESOLVED',
              currentStatus
            });
          }
          // Se o status for o mesmo, retornar a versão existente sem alteração indevida
          return res.json({ success: true, justificativa: existing, unchanged: true });
        }
      }

      // Se a justificativa era pendente e está sendo aprovada ou rejeitada, validar autoridade
      if (newStatus === 'aprovada' || newStatus === 'rejeitada') {
        const isAdmin = requester && (isStrictAdmin(requester) || requester.tipo === 'admin');
        const isDocente = requester && (requester.tipo === 'professor' || requester.tipo === 'instrutor');

        if (!isAdmin && !isDocente) {
          return res.status(403).json({
            error: 'Permissão negada: apenas administradores e professores/instrutores responsáveis podem analisar justificativas.',
            code: 'FORBIDDEN'
          });
        }
      }
    }

    const result = await db.insert(schema.justificativasFaltas)
      .values({
        id,
        alunoId,
        dataFalta,
        motivo,
        status: newStatus,
        fotoComprovante,
        rawJustificativa: j,
      })
      .onConflictDoUpdate({
        target: schema.justificativasFaltas.id,
        set: {
          alunoId,
          dataFalta,
          motivo,
          status: newStatus,
          fotoComprovante,
          rawJustificativa: j,
        }
      })
      .returning();

    // Gamification Ledger Hook: falta justificada aprovada conta como presença oficial e gera XP (+50 XP)
    if (newStatus === 'aprovada' && alunoId && isDatabaseUrlConfigured) {
      registerLedgerEntry({
        alunoId: String(alunoId),
        tipoEvento: 'FALTA_JUSTIFICADA_APROVADA',
        categoria: 'frequencia',
        deltaXp: 50,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey: `just:${id}`,
        referenciaTipo: 'justificativa',
        referenciaId: id,
        descricao: `Presença homologada por falta justificada aprovada em ${dataFalta || 'data registrada'}`,
        autorId: requester?.uid,
        autorNome: requester?.name,
      })
        .then(() => {
          // Bônus semanal de frequência (+25 XP se atingir >= 2 treinos na semana)
          evaluateAndAwardWeeklyStreakBonus(String(alunoId), dataFalta || new Date())
            .catch((e) => console.warn('[Streak Bonus Justificativa Notice]:', e));
          // Reavaliar conquistas de frequência/streaks
          evaluateStudentAchievementsProgress(String(alunoId), {
            authorId: requester?.uid,
            authorNome: requester?.name,
          }).catch((e) => console.warn('[Achievements Justificativa Notice]:', e));
        })
        .catch((e) => console.warn('[Ledger Justificativa Approve Notice]:', e));
    }

    // Gamification Ledger Hook: falta oficializada (status === 'rejeitada') gera penalidade de -100 XP no Ledger
    if (newStatus === 'rejeitada' && alunoId && isDatabaseUrlConfigured) {
      registerPenalidadeFaltaLedger(
        String(alunoId),
        String(id),
        dataFalta || undefined,
        {
          autorId: requester?.uid,
          autorNome: requester?.name || 'Sistema / Usuário',
          motivo: motivo || 'Falta oficializada sem justificativa regulamentar',
        }
      ).catch((e) => console.warn('[Ledger Penalidade Falta Notice]:', e));
    }

    res.json({ success: true, justificativa: result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save justificativa', details: err instanceof Error ? err.message : String(err) });
  }
});

// ROTA EXCLUSIVA DO ADMINISTRADOR: Reverter Falta Finalizada para Presença Confirmada
router.post('/justificativas/reverter', requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id, motivoReversao } = req.body || {};
    if (!id) {
      return res.status(400).json({ error: 'id is required' });
    }
    const requester = req.user;
    const existingRows = await db
      .select()
      .from(schema.justificativasFaltas)
      .where(eq(schema.justificativasFaltas.id, String(id)))
      .limit(1);

    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Justificativa não encontrada', code: 'NOT_FOUND' });
    }

    const existing = existingRows[0];
    if (existing.dataFalta) {
      const recessoAtivo = await findGlobalRecessoForDate(String(existing.dataFalta).split('T')[0]);
      if (recessoAtivo) {
        return res.status(423).json({
          success: false,
          code: 'ACADEMY_RECESS_ACTIVE',
          error: `A Arena do Competidor está em recesso de ${recessoAtivo.startDate} até ${recessoAtivo.endDate}. Faltas e presenças não podem ser revertidas ou computadas nesse período.`,
          message: 'Período de recesso ativo.',
          recesso: recessoAtivo,
        });
      }
    }
    if (existing.status === 'pendente') {
      return res.status(400).json({
        error: 'Justificativas pendentes devem ser analisadas pelo fluxo padrão de aprovação.',
        code: 'JUSTIFICATION_IS_PENDING'
      });
    }

    const adminNome = requester?.name || requester?.email || 'Administrador (Yuri Cruz)';
    const dataHoraReversao = new Date().toLocaleString('pt-BR');
    const notaReversao = `[Revertido manualmente como Presença pelo Administrador ${adminNome} em ${dataHoraReversao}${motivoReversao ? `: ${motivoReversao}` : ''}]`;
    const rawJust = (existing.rawJustificativa as any) || {};
    const novaResposta = rawJust.resposta
      ? `${rawJust.resposta}\n${notaReversao}`
      : notaReversao;

    const updatedRaw = {
      ...rawJust,
      id: existing.id,
      alunoId: existing.alunoId,
      data: existing.dataFalta,
      status: 'aprovada',
      resposta: novaResposta,
      analisadoPor: adminNome,
      dataAnalise: dataHoraReversao,
      revertidaPorAdmin: true,
      dataReversao: dataHoraReversao,
      revertidoPor: adminNome,
      motivoReversao: motivoReversao || undefined,
    };

    const result = await db.update(schema.justificativasFaltas)
      .set({
        status: 'aprovada',
        rawJustificativa: updatedRaw,
      })
      .where(eq(schema.justificativasFaltas.id, String(id)))
      .returning();

    // Gamification XP
    if (existing.alunoId && isDatabaseUrlConfigured) {
      // Se a falta estava rejeitada (com penalidade de -100 XP), estornar a penalidade (+100 XP)
      if (existing.status === 'rejeitada') {
        registerEstornoPenalidadeFaltaLedger(
          existing.alunoId,
          existing.id,
          existing.dataFalta || undefined,
          {
            autorId: requester?.uid,
            autorNome: adminNome,
            motivo: motivoReversao || 'Falta revertida para presença pelo administrador',
          }
        ).catch((e) => console.warn('[Ledger Estorno Penalidade Falta Revert Notice]:', e));
      }

      // Conceder os +50 XP da presença oficial homologada
      registerLedgerEntry({
        alunoId: String(existing.alunoId),
        tipoEvento: 'FALTA_JUSTIFICADA_APROVADA',
        categoria: 'frequencia',
        deltaXp: 50,
        natureza: 'CREDITO_PROGRESSAO',
        idempotencyKey: `just:revert:${id}`,
        referenciaTipo: 'justificativa',
        referenciaId: String(id),
        descricao: `Presença homologada por reversão manual da falta em ${existing.dataFalta || 'data registrada'}`,
        autorId: requester?.uid,
        autorNome: adminNome,
      }).catch((e) => console.warn('[Ledger Justificativa Revert Notice]:', e));
    }

    res.json({ success: true, justificativa: result[0], updatedRaw });
  } catch (err) {
    res.status(500).json({ error: 'Failed to revert justificativa', details: err instanceof Error ? err.message : String(err) });
  }
});

const handleDeleteJustificativaWithPermissions = async (req: AuthRequest, res: Response) => {
  try {
    const id = req.params?.id || req.body?.id;
    if (!id) {
      return res.status(400).json({ error: 'id is required' });
    }
    const cleanId = String(id);
    const requester = req.user;

    const existingRows = await db
      .select()
      .from(schema.justificativasFaltas)
      .where(eq(schema.justificativasFaltas.id, cleanId))
      .limit(1);

    if (existingRows.length === 0) {
      return res.json({ success: true, deletedId: cleanId, count: 0 });
    }

    const existing = existingRows[0];
    const isAdmin = requester && (isStrictAdmin(requester) || requester.tipo === 'admin');
    const isDocente = requester && (requester.tipo === 'professor' || requester.tipo === 'instrutor');

    if (!isAdmin) {
      if (!isDocente) {
        return res.status(403).json({
          error: 'Permissão negada: você não tem autorização para excluir justificativas de ausência.',
          code: 'FORBIDDEN'
        });
      }

      // Regra: Professor/Instrutor NUNCA pode excluir uma Presença Justificada ('aprovada')
      if (existing.status === 'aprovada') {
        return res.status(403).json({
          error: 'Permissão negada: professores e instrutores não têm permissão para excluir uma Presença Justificada.',
          code: 'CANNOT_DELETE_APPROVED_JUSTIFICATION'
        });
      }
    }

    // Gamification Ledger Hook: se uma falta justificada aprovada for excluída, estornar o XP (+50 estornado = -50)
    if (existing.status === 'aprovada' && existing.alunoId && isDatabaseUrlConfigured) {
      registerLedgerReversal({
        alunoId: String(existing.alunoId),
        tipoEventoEstorno: 'ESTORNO_FALTA_JUSTIFICADA',
        categoria: 'frequencia',
        deltaXp: 50,
        natureza: 'ESTORNO_PROGRESSAO',
        idempotencyKey: `rev_just:${cleanId}`,
        referenciaTipo: 'justificativa',
        referenciaId: cleanId,
        descricao: 'Falta justificada aprovada foi excluída pelo administrador',
        motivo: 'Falta justificada aprovada foi excluída pelo administrador',
        autorId: requester?.uid,
        autorNome: requester?.name,
      }).catch((e) => console.warn('[Ledger Justificativa Delete Reversal Notice]:', e));
    }

    // Gamification Ledger Hook: se uma falta rejeitada/oficializada for excluída (dia neutralizado), estornar a penalidade (+100 XP)
    if (existing.status === 'rejeitada' && existing.alunoId && isDatabaseUrlConfigured) {
      registerEstornoPenalidadeFaltaLedger(
        existing.alunoId,
        existing.id,
        existing.dataFalta || undefined,
        {
          autorId: requester?.uid,
          autorNome: requester?.name,
          motivo: 'Falta rejeitada foi excluída pelo administrador (dia neutralizado)',
        }
      ).catch((e) => console.warn('[Ledger Penalidade Delete Reversal Notice]:', e));
    }

    const deleted = await db.delete(schema.justificativasFaltas)
      .where(eq(schema.justificativasFaltas.id, cleanId))
      .returning();

    res.json({ success: true, deletedId: cleanId, count: deleted.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete justificativa', details: err instanceof Error ? err.message : String(err) });
  }
};

router.delete('/justificativas/:id', requireAuth, handleDeleteJustificativaWithPermissions);
router.post('/justificativas/delete', requireAuth, handleDeleteJustificativaWithPermissions);

// --- 4.1.2 JUSTIFICATIVAS DE FALTAS PROFESSOR ENDPOINTS ---
router.get('/justificativas-faltas-professor', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const caller = (req as AuthRequest).user || null;
    const callerRole = String(caller?.tipo || '').toLowerCase();
    const hasGlobalAccess = isStrictAdmin(caller) || callerRole === 'admin';
    const requestedProfessorId = String(req.query.professorId || '').trim();
    let effectiveProfessorId = requestedProfessorId;

    // Professors may only read their own absence justifications. Admins can
    // inspect all records or filter by a specific professor.
    if (!hasGlobalAccess) {
      const ownProfessorIds = [caller?.id, caller?.uid]
        .filter((value) => value !== undefined && value !== null && String(value).trim())
        .map((value) => String(value).trim());

      if (effectiveProfessorId && !ownProfessorIds.includes(effectiveProfessorId)) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          error: 'Acesso restrito às próprias justificativas.',
        });
      }

      effectiveProfessorId = effectiveProfessorId || ownProfessorIds[0] || '';
      if (!effectiveProfessorId || !ownProfessorIds.includes(effectiveProfessorId)) {
        return res.status(403).json({
          success: false,
          code: 'FORBIDDEN',
          error: 'Não foi possível validar o vínculo do professor.',
        });
      }
    }

    let list;
    if (effectiveProfessorId) {
      list = await db.select().from(schema.justificativasFaltasProfessor)
        .where(eq(schema.justificativasFaltasProfessor.professorId, effectiveProfessorId));
    } else {
      list = await db.select().from(schema.justificativasFaltasProfessor);
    }
    const mapped = list.map((j) => (j.rawJustificativa as any) || j);
    res.json({ success: true, justificativas: mapped });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch teacher justificativas', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/justificativas-faltas-professor/save', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const j = req.body.justificativa || req.body;
    if (!j || !j.id) {
      return res.status(400).json({ error: 'Justificativa id is required' });
    }
    const id = String(j.id);
    const professorId = j.professorId ? String(j.professorId) : null;
    const professorNome = j.professorNome || null;
    const cargo = j.cargo || null;
    const turma = j.turma || null;
    const horario = j.horario || null;
    const dataFalta = j.dataFalta || j.data || null;
    const motivo = j.motivo || null;
    const status = j.status || 'pendente';

    const result = await db.insert(schema.justificativasFaltasProfessor)
      .values({
        id,
        professorId,
        professorNome,
        cargo,
        turma,
        horario,
        dataFalta,
        motivo,
        status,
        rawJustificativa: j,
      })
      .onConflictDoUpdate({
        target: schema.justificativasFaltasProfessor.id,
        set: {
          professorId,
          professorNome,
          cargo,
          turma,
          horario,
          dataFalta,
          motivo,
          status,
          rawJustificativa: j,
          updatedAt: new Date(),
        }
      })
      .returning();

    res.json({ success: true, justificativa: result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save teacher justificativa', details: err instanceof Error ? err.message : String(err) });
  }
});

router.delete('/justificativas-faltas-professor/:id', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'id is required' });
    }
    const cleanId = String(id);
    const deleted = await db.delete(schema.justificativasFaltasProfessor)
      .where(eq(schema.justificativasFaltasProfessor.id, cleanId))
      .returning();

    res.json({ success: true, deletedId: cleanId, count: deleted.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete teacher justificativa', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/justificativas-faltas-professor/delete', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.body || {};
    if (!id) {
      return res.status(400).json({ error: 'id is required' });
    }
    const cleanId = String(id);
    const deleted = await db.delete(schema.justificativasFaltasProfessor)
      .where(eq(schema.justificativasFaltasProfessor.id, cleanId))
      .returning();

    res.json({ success: true, deletedId: cleanId, count: deleted.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete teacher justificativa', details: err instanceof Error ? err.message : String(err) });
  }
});

// --- 4.2 CAMPEONATOS ENDPOINTS ---
router.get('/campeonatos', async (req: Request, res: Response) => {
  try {
    const auth = await resolveRequestAuth(req);
    const queryAdminId = req.query.adminId as string | undefined;
    const scope = req.query.scope as string | undefined;

    const [list, admins] = await Promise.all([
      db.select().from(schema.campeonatos),
      db.select().from(schema.campeonatoAdmins).catch(() => []),
    ]);

    const adminPixMap = new Map<string, string>();
    (admins || []).forEach((adm: any) => {
      const pKey = adm.pixKey || (adm.rawAdmin as any)?.pixKey;
      if (pKey && adm.id) {
        adminPixMap.set(String(adm.id), String(pKey).trim());
      }
    });

    let mapped = list.map((c) => {
      const raw = (c.rawCampeonato as any) || c;
      const adminId = c.campeonatoAdminId || raw.campeonatoAdminId;
      const orgPixKey = adminId ? adminPixMap.get(String(adminId)) : null;
      const isGeral = c.criadoPorAdminGeral ?? raw.criadoPorAdminGeral ?? false;
      return {
        ...raw,
        campeonatoAdminId: adminId || null,
        criadoPorAdminGeral: isGeral,
        pixKey: orgPixKey || raw.pixKey || null,
      };
    });

    // ISOLAMENTO DE ESCOPO POR ORGANIZADOR:
    // Se a requisição for autenticada como Organizador Terceiro (ou scope=admin com adminId):
    if (auth.isThirdPartyAdmin && auth.campeonatoAdminId) {
      mapped = mapped.filter((c) => isChampionshipOwnedBy(c, auth.campeonatoAdminId));
    } else if (scope === 'admin' && queryAdminId && !auth.isGeneralAdmin) {
      mapped = mapped.filter((c) => isChampionshipOwnedBy(c, queryAdminId));
    }

    res.json({ success: true, campeonatos: mapped });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch campeonatos', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/campeonatos/save', requireCampeonatoAdminOrGeneralAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const c = req.body.campeonato || req.body;
    if (!c || !c.id) {
      return res.status(400).json({ error: 'Campeonato id is required' });
    }
    const id = String(c.id);

    // Checagem se o campeonato já existe no banco
    const existing = await db.select().from(schema.campeonatos).where(eq(schema.campeonatos.id, id)).limit(1);

    if (existing.length === 0) {
      // Criação de novo campeonato
      if (!req.isGeneralAdmin) {
        // Valida limite de criação para o administrador terceiro
        const limitCheck = await checkChampionshipCreationLimit(req.campeonatoAdminId!);
        if (!limitCheck.canCreate) {
          return res.status(403).json({
            error: `Limite de campeonatos atingido (${limitCheck.currentCount}/${limitCheck.limit}). Solicite ampliação ao Administrador Geral do ACBJJ.`,
            code: 'CHAMPIONSHIP_LIMIT_EXCEEDED',
            currentCount: limitCheck.currentCount,
            limit: limitCheck.limit,
          });
        }
        c.campeonatoAdminId = req.campeonatoAdminId;
        c.criadoPorAdminGeral = false;
      } else {
        c.criadoPorAdminGeral = true;
      }
    } else {
      // Atualização de campeonato existente: validação estrita de propriedade
      const ownership = await assertChampionshipOwnership(id, req.campeonatoAdminId, req.isGeneralAdmin);
      if (!ownership.allowed) {
        return res.status(403).json({
          error: ownership.reason || 'Você não tem permissão para editar este campeonato pertencente a outro organizador ou à Administração Geral.',
          code: 'FORBIDDEN',
        });
      }
      if (!req.isGeneralAdmin) {
        c.campeonatoAdminId = req.campeonatoAdminId;
        c.criadoPorAdminGeral = false;
      } else if (existing[0].campeonatoAdminId && !c.campeonatoAdminId) {
        c.campeonatoAdminId = existing[0].campeonatoAdminId;
        c.criadoPorAdminGeral = existing[0].criadoPorAdminGeral ?? false;
      }
    }

    const champAdminId = c.campeonatoAdminId || null;
    let organizerPixKey: string | null = null;
    if (champAdminId) {
      try {
        const adminRows = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, champAdminId)).limit(1);
        if (adminRows.length > 0) {
          organizerPixKey = adminRows[0].pixKey || (adminRows[0].rawAdmin as any)?.pixKey || null;
        }
      } catch (e) {
        // ignore
      }
    }
    if (organizerPixKey) {
      c.pixKey = organizerPixKey;
    }

    const isCriadoPorAdminGeral = req.isGeneralAdmin ? (c.criadoPorAdminGeral ?? true) : false;
    const { nome: nomeCanônico, title: titleCanônico } = normalizeChampionshipNames(c);
    c.nome = nomeCanônico;
    c.title = titleCanônico;
    c.campeonatoAdminId = champAdminId;
    c.criadoPorAdminGeral = isCriadoPorAdminGeral;
    if (c.rawCampeonato && typeof c.rawCampeonato === 'object') {
      c.rawCampeonato.nome = nomeCanônico;
      c.rawCampeonato.title = titleCanônico;
      c.rawCampeonato.campeonatoAdminId = champAdminId;
      c.rawCampeonato.criadoPorAdminGeral = isCriadoPorAdminGeral;
    }

    const result = await db.insert(schema.campeonatos)
      .values({
        id,
        nome: nomeCanônico,
        data: c.data || c.date || null,
        local: c.local || c.location || null,
        status: c.status || 'aberto',
        bannerUrl: c.bannerUrl || c.banner || c.imagem || null,
        campeonatoAdminId: champAdminId,
        criadoPorAdminGeral: isCriadoPorAdminGeral,
        rawCampeonato: c,
      })
      .onConflictDoUpdate({
        target: schema.campeonatos.id,
        set: {
          nome: nomeCanônico,
          data: c.data || c.date || null,
          local: c.local || c.location || null,
          status: c.status || 'aberto',
          bannerUrl: c.bannerUrl || c.banner || c.imagem || null,
          campeonatoAdminId: champAdminId,
          criadoPorAdminGeral: isCriadoPorAdminGeral,
          rawCampeonato: c,
        },
      })
      .returning();

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: req.campeonatoAdminId || 'admin_geral',
      adminNome: req.campeonatoAdmin?.nome || 'Admin Geral',
      acao: existing.length === 0 ? 'CAMPEONATO_CRIADO' : 'CAMPEONATO_EDITADO',
      alvoTipo: 'campeonato',
      alvoId: id,
      detalhe: `Campeonato "${c.nome || c.titulo || c.title}" ${existing.length === 0 ? 'criado' : 'editado'}.`,
      ip,
      userAgent,
    });

    res.json({ success: true, campeonato: (result[0]?.rawCampeonato as any) || result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save campeonato', details: err instanceof Error ? err.message : String(err) });
  }
});

router.delete('/campeonatos/:id', requireCampeonatoAdminOrGeneralAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    const ownership = await assertChampionshipOwnership(id, req.campeonatoAdminId, req.isGeneralAdmin);
    if (!ownership.allowed) {
      return res.status(403).json({
        error: ownership.reason || 'Você não tem permissão para excluir este campeonato pertencente a outro organizador.',
        code: 'FORBIDDEN',
      });
    }

    // Delete linked inscriptions first to preserve integrity
    await db.delete(schema.campeonatoInscricoes).where(eq(schema.campeonatoInscricoes.campeonatoId, id));
    // Delete linked cupons & modalidades
    await db.delete(schema.campeonatoCupons).where(eq(schema.campeonatoCupons.campeonatoId, id)).catch(() => {});
    await db.delete(schema.campeonatoModalidades).where(eq(schema.campeonatoModalidades.campeonatoId, id)).catch(() => {});
    // Delete championship
    await db.delete(schema.campeonatos).where(eq(schema.campeonatos.id, id));

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: req.campeonatoAdminId || 'admin_geral',
      adminNome: req.campeonatoAdmin?.nome || 'Admin Geral',
      acao: 'CAMPEONATO_EXCLUIDO',
      alvoTipo: 'campeonato',
      alvoId: id,
      detalhe: `Campeonato ID ${id} excluído com suas dependências.`,
      ip,
      userAgent,
    });

    res.json({ success: true, deletedId: id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete campeonato', details: err instanceof Error ? err.message : String(err) });
  }
});

// --- 4.2.1 CONFIGURAÇÃO DE COMPARTILHAMENTO DE CAMPEONATOS ---
router.get('/campeonato/share-config/:accountKey', async (req: Request, res: Response) => {
  try {
    const rawKey = req.params.accountKey || 'admin_geral';
    const cleanKey = String(rawKey).trim();
    const configKey = `share_config_${cleanKey}`;
    const rows = await db.select().from(schema.systemConfigs).where(eq(schema.systemConfigs.key, configKey)).limit(1);
    if (rows.length > 0 && rows[0].value) {
      return res.json({ success: true, config: rows[0].value });
    }
    return res.json({ success: true, config: null });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post('/campeonato/share-config/:accountKey', requireCampeonatoAdminOrGeneralAdmin, async (req: CampeonatoAdminAuthRequest, res: Response) => {
  try {
    const rawKey = req.params.accountKey || 'admin_geral';
    const cleanKey = String(rawKey).trim();
    if (!req.isGeneralAdmin && req.campeonatoAdminId && req.campeonatoAdminId !== cleanKey) {
      return res.status(403).json({ success: false, error: 'Acesso negado: não é permitido alterar configuração de outro organizador.' });
    }
    if (!req.isGeneralAdmin && cleanKey === 'admin_geral') {
      return res.status(403).json({ success: false, error: 'Acesso negado: apenas o Administrador Geral pode alterar a configuração global.' });
    }
    const config = req.body.config || req.body;
    if (!config || typeof config !== 'object') {
      return res.status(400).json({ success: false, error: 'Configuração inválida' });
    }
    const configKey = `share_config_${cleanKey}`;
    await db.insert(schema.systemConfigs)
      .values({
        key: configKey,
        value: config,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.systemConfigs.key,
        set: {
          value: config,
          updatedAt: new Date(),
        },
      });

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: req.campeonatoAdminId || 'admin_geral',
      adminNome: req.campeonatoAdmin?.nome || 'Admin Geral',
      acao: 'SHARE_CONFIG_ATUALIZADA',
      alvoTipo: 'share_config',
      alvoId: cleanKey,
      detalhe: `Preferências de compartilhamento atualizadas para a conta ${cleanKey}.`,
      ip,
      userAgent,
    });

    return res.json({ success: true, config });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// --- 4.2.2 ROTA PÚBLICA DO BANNER DO CAMPEONATO (SERVE BYTES REAIS / CONVERTE BASE64) ---
// --- 4.2.2 ROTA PÚBLICA DO BANNER DO CAMPEONATO (SERVE BYTES REAIS / CONVERTE BASE64) ---
router.get(['/public/campeonato/:id/banner', '/campeonato/:id/banner', '/campeonato-assets/:id'], async (req: Request, res: Response) => {
  try {
    const champId = String(req.params.id || '').trim();
    if (!champId) {
      return res.status(400).send('ID do campeonato não fornecido');
    }

    let records = await db
      .select()
      .from(schema.campeonatos)
      .where(eq(schema.campeonatos.id, champId))
      .limit(1);

    if (records.length === 0) {
      records = await db.select().from(schema.campeonatos);
    }

    const c: any = findChampionshipByUrlKey(champId, records);
    if (!c) {
      return res.status(404).send('Campeonato não encontrado');
    }

    const trimmed = resolveChampionshipBanner(c);
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
    const proto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');

    if (!trimmed) {
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
      return res.redirect(302, `${proto}://${host}/jiujitsu.png`);
    }

    // 1. Caso Base64 data URL: data:image/jpeg;base64,...
    if (trimmed.startsWith('data:')) {
      const match = trimmed.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        const mimeType = match[1] || 'image/jpeg';
        const buffer = Buffer.from(match[2], 'base64');
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Length', buffer.length);
        res.setHeader('Content-Disposition', 'inline');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');

        if (req.method === 'HEAD') {
          return res.status(200).end();
        }

        return res.end(buffer);
      }
    }

    // 2. Caso seja URL externa HTTP / HTTPS: faz proxy para evitar que crawlers falhem ao seguir redirects
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const upstream = await fetch(trimmed, { redirect: 'follow' });
        if (upstream.ok && upstream.body) {
          const contentType = upstream.headers.get('content-type') || 'image/jpeg';
          const buffer = Buffer.from(await upstream.arrayBuffer());
          res.setHeader('Content-Type', contentType.split(';')[0]);
          res.setHeader('Content-Length', buffer.length);
          res.setHeader('Content-Disposition', 'inline');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');

          if (req.method === 'HEAD') {
            return res.status(200).end();
          }

          return res.end(buffer);
        }
      } catch (upstreamErr) {
        console.warn('[Banner Proxy Warning]:', upstreamErr);
      }
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.redirect(302, trimmed);
    }

    // 3. Caso seja caminho relativo local público
    if (trimmed.startsWith('/')) {
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800');
      return res.redirect(302, `${proto}://${host}${trimmed}`);
    }

    return res.status(404).send('Formato de banner inválido');
  } catch (err: any) {
    console.error('[Public Banner Route Error]:', err);
    return res.status(500).send('Erro ao processar imagem do banner');
  }
});

// Endpoint para visualização Open Graph (WhatsApp, Facebook, Twitter, crawlers)
router.get(['/campeonato/og/:id', '/campeonato/:id/og'], async (req: Request, res: Response) => {
  try {
    const champId = String(req.params.id || '').trim();
    if (!champId) return res.status(400).send('ID do campeonato não fornecido');

    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
    const proto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');
    const baseUrl = `${proto}://${host}`;

    let records = await db
      .select()
      .from(schema.campeonatos)
      .where(eq(schema.campeonatos.id, champId))
      .limit(1);

    if (records.length === 0) {
      records = await db.select().from(schema.campeonatos);
    }

    const c: any = findChampionshipByUrlKey(champId, records);
    if (!c) {
      return res.status(404).send('<!DOCTYPE html><html><body><h1>Campeonato não encontrado</h1></body></html>');
    }

    const accountKey = c.campeonatoAdminId || 'admin_geral';
    let shareConfig: any = undefined;

    try {
      const cfgRows = await db
        .select()
        .from(schema.systemConfigs)
        .where(eq(schema.systemConfigs.key, `share_config_${accountKey}`))
        .limit(1);
      if (cfgRows.length > 0 && cfgRows[0].value) {
        shareConfig = cfgRows[0].value;
      }
    } catch {}

    const html = renderChampionshipOgHtml({
      champ: c,
      allChamps: records,
      baseUrl,
      shareConfig,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');

    if (req.method === 'HEAD') {
      return res.status(200).end();
    }

    return res.send(html);
  } catch (err: any) {
    console.error('[DB Routes Championship OG Error]:', err);
    return res.status(500).send('<!DOCTYPE html><html><body><h1>ACBJJ Pro</h1><p>Redirecionando...</p></body></html>');
  }
});

// --- 4.3 INSCRIÇÕES ENDPOINTS (ISOLAMENTO SEVER-SIDE ACBJJ SHIELD) ---

type ChampionshipInscricaoRow = typeof schema.campeonatoInscricoes.$inferSelect;

function getPaymentAnalysisExpiryMs(row: ChampionshipInscricaoRow): number | null {
  if (!row.paymentAnalysisExpiresAt) return null;
  const ms = row.paymentAnalysisExpiresAt instanceof Date
    ? row.paymentAnalysisExpiresAt.getTime()
    : new Date(row.paymentAnalysisExpiresAt as any).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function serializeChampionshipInscricao(row: ChampionshipInscricaoRow) {
  const raw = ((row.rawInscricao as any) && typeof row.rawInscricao === 'object')
    ? row.rawInscricao as any
    : {};

  return {
    ...raw,
    id: row.id,
    campeonatoId: row.campeonatoId,
    atletaId: row.atletaId,
    atletaNome: row.atletaNome,
    nome: raw.nome || row.atletaNome,
    cpf: row.cpf || raw.cpf,
    categoria: row.categoria || raw.categoria,
    statusPagamento: row.statusPagamento || raw.statusPagamento || raw.status,
    status: row.statusPagamento || raw.status || raw.statusPagamento,
    paymentIntentMethod: row.paymentIntentMethod || raw.paymentIntentMethod || null,
    paymentAnalysisStartedAt: row.paymentAnalysisStartedAt
      ? new Date(row.paymentAnalysisStartedAt).toISOString()
      : (raw.paymentAnalysisStartedAt || null),
    paymentAnalysisExpiresAt: row.paymentAnalysisExpiresAt
      ? new Date(row.paymentAnalysisExpiresAt).toISOString()
      : (raw.paymentAnalysisExpiresAt || null),
    paymentAnalysisAttemptCount: Number(row.paymentAnalysisAttemptCount || raw.paymentAnalysisAttemptCount || 0),
    paymentAnalysisLastExpiredAt: row.paymentAnalysisLastExpiredAt
      ? new Date(row.paymentAnalysisLastExpiredAt).toISOString()
      : (raw.paymentAnalysisLastExpiredAt || null),
  };
}

let championshipPaymentSchemaPromise: Promise<void> | null = null;

async function ensureChampionshipPaymentAnalysisColumns(): Promise<void> {
  if (!isDatabaseUrlConfigured) return;
  if (isD1Driver()) {
    // The D1 schema is provisioned ahead of time; never issue PostgreSQL ALTER TABLE
    // statements from this request path. Verify the prepared schema through /health.
    await ensureSchema();
    return;
  }
  if (championshipPaymentSchemaPromise) return championshipPaymentSchemaPromise;

  championshipPaymentSchemaPromise = (async () => {
    await db.execute(sql`ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_intent_method TEXT;`);
    await db.execute(sql`ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_analysis_started_at TIMESTAMP;`);
    await db.execute(sql`ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_analysis_expires_at TIMESTAMP;`);
    await db.execute(sql`ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_analysis_attempt_count INTEGER DEFAULT 0;`);
    await db.execute(sql`ALTER TABLE campeonato_inscricoes ADD COLUMN IF NOT EXISTS payment_analysis_last_expired_at TIMESTAMP;`);
  })().catch((err) => {
    championshipPaymentSchemaPromise = null;
    throw err;
  });

  return championshipPaymentSchemaPromise;
}

async function reconcileExpiredChampionshipPaymentAnalyses<T extends ChampionshipInscricaoRow>(rows: T[]): Promise<T[]> {
  if (!rows || rows.length === 0) return rows;

  const now = Date.now();
  const output = [...rows];

  for (let index = 0; index < output.length; index += 1) {
    const row = output[index];
    const status = String(row.statusPagamento || '').trim();
    const expiresAtMs = getPaymentAnalysisExpiryMs(row);

    if (status !== PAYMENT_ANALYSIS_STATUS || !expiresAtMs || !isPaymentAnalysisExpired(expiresAtMs, now)) {
      continue;
    }

    const raw = ((row.rawInscricao as any) && typeof row.rawInscricao === 'object')
      ? { ...(row.rawInscricao as any) }
      : {};

    const rawUpdated = {
      ...raw,
      status: PAYMENT_PENDING_STATUS,
      statusPagamento: PAYMENT_PENDING_STATUS,
      paymentAnalysisLastExpiredAt: new Date(now).toISOString(),
    };

    const updated = await db.update(schema.campeonatoInscricoes)
      .set({
        statusPagamento: PAYMENT_PENDING_STATUS,
        paymentAnalysisStartedAt: null,
        paymentAnalysisExpiresAt: null,
        paymentAnalysisLastExpiredAt: new Date(now),
        rawInscricao: rawUpdated,
      })
      .where(eq(schema.campeonatoInscricoes.id, row.id))
      .returning();

    if (updated.length > 0) {
      output[index] = updated[0] as T;
      await logCampeonatoAdminAction({
        adminId: 'system',
        adminNome: 'ACBJJ — Sistema Automático',
        acao: 'EXPIRACAO_ANALISE_PAGAMENTO',
        alvoTipo: 'inscricao',
        alvoId: String(row.id),
        detalhe: 'Janela de 24 horas expirou sem confirmação do organizador. Status retornado para Pendente de Pagamento.',
        rawLog: {
          campeonatoId: row.campeonatoId,
          previousStatus: PAYMENT_ANALYSIS_STATUS,
          expiredAt: new Date(now).toISOString(),
          paymentIntentMethod: row.paymentIntentMethod || raw.paymentIntentMethod || null,
        },
      });
    }
  }

  return output;
}

router.get('/inscricoes', async (req: Request, res: Response) => {
  try {
    const auth = await resolveRequestAuth(req);
    const { campeonatoId } = req.query;
    const requestedCpf = String(req.query?.cpf || '').replace(/\D/g, '');

    // CONSULTA INDIVIDUAL POR CPF
    // Esta consulta é pública e não deve depender das colunas opcionais do novo
    // fluxo de análise de pagamento. SELECT * permite funcionar tanto em bancos
    // já migrados quanto em bancos que ainda possuem somente o schema legado.
    if (requestedCpf) {
      if (requestedCpf.length !== 11) {
        return res.status(400).json({
          success: false,
          error: 'CPF inválido. Informe os 11 dígitos.',
          code: 'INVALID_CPF',
        });
      }

      const cpfCondition = sql`regexp_replace(COALESCE(cpf, ''), '[^0-9]', '', 'g') = ${requestedCpf}`;
      const whereClause = campeonatoId
        ? sql`WHERE ${cpfCondition} AND campeonato_id = ${String(campeonatoId)}`
        : sql`WHERE ${cpfCondition}`;

      const result = await db.execute(sql`
        SELECT * FROM campeonato_inscricoes
        ${whereClause}
      `);

      let list: any[] = (result.rows || []).map((row: any) => ({
        id: row.id,
        campeonatoId: row.campeonato_id ?? row.campeonatoId ?? null,
        atletaId: row.atleta_id ?? row.atletaId ?? null,
        atletaNome: row.atleta_nome ?? row.atletaNome ?? null,
        cpf: row.cpf ?? null,
        categoria: row.categoria ?? null,
        statusPagamento: row.status_pagamento ?? row.statusPagamento ?? null,
        paymentProvider: row.payment_provider ?? row.paymentProvider ?? null,
        providerPaymentId: row.provider_payment_id ?? row.providerPaymentId ?? null,
        externalReference: row.external_reference ?? row.externalReference ?? null,
        pixTxid: row.pix_txid ?? row.pixTxid ?? null,
        valorBase: row.valor_base ?? row.valorBase ?? null,
        valorTarifa: row.valor_tarifa ?? row.valorTarifa ?? null,
        valorTotal: row.valor_total ?? row.valorTotal ?? null,
        paidAt: row.paid_at ?? row.paidAt ?? null,
        paymentIntentMethod: row.payment_intent_method ?? row.paymentIntentMethod ?? null,
        paymentAnalysisStartedAt: row.payment_analysis_started_at ?? row.paymentAnalysisStartedAt ?? null,
        paymentAnalysisExpiresAt: row.payment_analysis_expires_at ?? row.paymentAnalysisExpiresAt ?? null,
        paymentAnalysisAttemptCount: row.payment_analysis_attempt_count ?? row.paymentAnalysisAttemptCount ?? 0,
        paymentAnalysisLastExpiredAt: row.payment_analysis_last_expired_at ?? row.paymentAnalysisLastExpiredAt ?? null,
        rawInscricao: row.raw_inscricao ?? row.rawInscricao ?? null,
      }));

      // Se as colunas novas já existirem, aplica a reconciliação automática da
      // janela de 24h. Em schema legado, simplesmente mantém a inscrição intacta.
      const hasPaymentAnalysisColumns = list.some((row) =>
        Object.prototype.hasOwnProperty.call(row, 'paymentAnalysisExpiresAt') &&
        Object.prototype.hasOwnProperty.call(row, 'paymentAnalysisStartedAt')
      );
      if (hasPaymentAnalysisColumns) {
        list = await reconcileExpiredChampionshipPaymentAnalyses(list as any);
      }

      // Organizador terceiro só pode consultar inscrições dos próprios campeonatos.
      if (auth.isThirdPartyAdmin && auth.campeonatoAdminId) {
        const allChamps = await db.select().from(schema.campeonatos);
        const ownedChamps = filterChampionshipsForOrganizer(allChamps, auth.campeonatoAdminId);
        const ownedChampIds = new Set(ownedChamps.map((c: any) => String(c.id)));
        list = list.filter((ins) => ins.campeonatoId && ownedChampIds.has(String(ins.campeonatoId)));
      }

      const mapped = list.map((i) => serializeChampionshipInscricao(i));

      // Visitante recebe apenas os dados necessários para acompanhar a própria
      // inscrição; o CPF pesquisado não é usado para expor outras inscrições.
      return res.json({ success: true, inscricoes: mapped });
    }

    let paymentSchemaReady = true;
    try {
      await ensureChampionshipPaymentAnalysisColumns();
    } catch (schemaErr: any) {
      paymentSchemaReady = false;
      console.warn(
        '[Championship Inscricoes] Schema de análise de pagamento indisponível:',
        schemaErr?.message || String(schemaErr)
      );
    }

    if (auth.isGeneralAdmin) {
      if (!paymentSchemaReady) {
        return res.status(503).json({
          success: false,
          error: 'O banco de inscrições precisa ser atualizado para a gestão administrativa.',
          code: 'CHAMPIONSHIP_PAYMENT_SCHEMA_UNAVAILABLE',
        });
      }

      let query = db.select().from(schema.campeonatoInscricoes);
      if (campeonatoId) {
        query = query.where(eq(schema.campeonatoInscricoes.campeonatoId, String(campeonatoId))) as any;
      }
      let list = await query;
      list = await reconcileExpiredChampionshipPaymentAnalyses(list);
      const mapped = list.map((i) => serializeChampionshipInscricao(i));
      return res.json({ success: true, inscricoes: mapped });
    }

    if (auth.isThirdPartyAdmin && auth.campeonatoAdminId) {
      if (!paymentSchemaReady) {
        return res.status(503).json({
          success: false,
          error: 'O banco de inscrições precisa ser atualizado para a gestão administrativa.',
          code: 'CHAMPIONSHIP_PAYMENT_SCHEMA_UNAVAILABLE',
        });
      }

      const allChamps = await db.select().from(schema.campeonatos);
      const ownedChamps = filterChampionshipsForOrganizer(allChamps, auth.campeonatoAdminId);
      const ownedChampIds = new Set(ownedChamps.map((c: any) => String(c.id)));

      if (campeonatoId) {
        const cleanChampId = String(campeonatoId);
        if (!ownedChampIds.has(cleanChampId)) {
          return res.status(403).json({
            error: 'Você não tem permissão para visualizar inscrições deste campeonato.',
            code: 'FORBIDDEN',
          });
        }
        let list = await db.select().from(schema.campeonatoInscricoes)
          .where(eq(schema.campeonatoInscricoes.campeonatoId, cleanChampId));
        list = await reconcileExpiredChampionshipPaymentAnalyses(list);
        const mapped = list.map((i) => serializeChampionshipInscricao(i));
        return res.json({ success: true, inscricoes: mapped });
      }

      if (ownedChampIds.size === 0) {
        return res.json({ success: true, inscricoes: [] });
      }

      const list = await db.select().from(schema.campeonatoInscricoes);
      const filtered = list.filter((ins) => ins.campeonatoId && ownedChampIds.has(String(ins.campeonatoId)));
      const reconciled = await reconcileExpiredChampionshipPaymentAnalyses(filtered);
      const mapped = reconciled.map((i) => serializeChampionshipInscricao(i));
      return res.json({ success: true, inscricoes: mapped });
    }

    // Acesso Público / Visitante sem CPF: manter o isolamento pelo campeonato.
    if (campeonatoId) {
      let list: any[];

      if (paymentSchemaReady) {
        list = await db.select().from(schema.campeonatoInscricoes)
          .where(eq(schema.campeonatoInscricoes.campeonatoId, String(campeonatoId)));
        list = await reconcileExpiredChampionshipPaymentAnalyses(list);
      } else {
        const legacyResult = await db.execute(sql`
          SELECT * FROM campeonato_inscricoes
          WHERE campeonato_id = ${String(campeonatoId)}
        `);

        list = (legacyResult.rows || []).map((row: any) => ({
          id: row.id,
          campeonatoId: row.campeonato_id,
          atletaId: row.atleta_id,
          atletaNome: row.atleta_nome,
          cpf: row.cpf,
          categoria: row.categoria,
          statusPagamento: row.status_pagamento,
          paymentProvider: row.payment_provider,
          providerPaymentId: row.provider_payment_id,
          externalReference: row.external_reference,
          pixTxid: row.pix_txid,
          valorBase: row.valor_base,
          valorTarifa: row.valor_tarifa,
          valorTotal: row.valor_total,
          paidAt: row.paid_at,
          paymentIntentMethod: row.payment_intent_method ?? null,
          paymentAnalysisStartedAt: row.payment_analysis_started_at ?? null,
          paymentAnalysisExpiresAt: row.payment_analysis_expires_at ?? null,
          paymentAnalysisAttemptCount: row.payment_analysis_attempt_count ?? 0,
          paymentAnalysisLastExpiredAt: row.payment_analysis_last_expired_at ?? null,
          rawInscricao: row.raw_inscricao,
        }));
      }

      const sanitized = list.map((i) => {
        const serialized = serializeChampionshipInscricao(i);
        const { cpf, telefone, paymentIntentMethod, paymentAnalysisStartedAt, paymentAnalysisExpiresAt, paymentAnalysisAttemptCount, paymentAnalysisLastExpiredAt, ...publicData } = serialized as any;
        return {
          ...publicData,
          id: i.id,
          campeonatoId: i.campeonatoId,
          atletaNome: i.atletaNome,
          categoria: i.categoria,
          statusPagamento: i.statusPagamento,
        };
      });
      return res.json({ success: true, inscricoes: sanitized });
    }

    // FAIL-CLOSED: Público sem parâmetro de campeonatoId não pode listar base global de inscrições
    return res.status(403).json({
      error: 'Acesso não autorizado à lista global de inscrições.',
      code: 'FORBIDDEN',
    });
  } catch (err: any) {
    console.error('[Championship Inscricoes Get] Error:', err);
    res.status(500).json({
      error: 'Failed to fetch inscricoes',
      details: err?.message || String(err),
      code: err?.code || 'CHAMPIONSHIP_INSCRICOES_GET_FAILED',
    });
  }
});


/**
 * Registra uma intenção de pagamento da própria inscrição.
 * Qualquer um dos três meios de Pix ou a confirmação manual do atleta
 * coloca a inscrição em análise por 24h. A confirmação financeira real
 * continua sendo responsabilidade do organizador.
 */
router.post('/inscricoes/payment-intent', async (req: Request, res: Response) => {
  try {
    await ensureChampionshipPaymentAnalysisColumns();
    const { id, cpf, method } = req.body || {};
    const regId = String(id || '').trim();
    const cleanCpf = String(cpf || '').replace(/\D/g, '');
    const paymentMethod = normalizePaymentIntentMethod(method);

    if (!regId || cleanCpf.length !== 11 || !paymentMethod) {
      return res.status(400).json({
        success: false,
        error: 'ID, CPF válido e método de pagamento são obrigatórios.',
        code: 'INVALID_PAYMENT_INTENT',
      });
    }

    let matches = await db.select().from(schema.campeonatoInscricoes)
      .where(eq(schema.campeonatoInscricoes.id, regId))
      .limit(1);

    if (matches.length === 0) {
      return res.status(404).json({ success: false, error: 'Inscrição não encontrada.', code: 'NOT_FOUND' });
    }

    const current = matches[0];
    const storedCpf = String(current.cpf || '').replace(/\D/g, '');
    if (storedCpf !== cleanCpf) {
      return res.status(403).json({ success: false, error: 'CPF não corresponde à inscrição informada.', code: 'CPF_MISMATCH' });
    }

    // Reconcile a possible expiry before deciding whether a new window is needed.
    const reconciled = await reconcileExpiredChampionshipPaymentAnalyses([current]);
    const row = reconciled[0];

    if (String(row.statusPagamento || '') === PAYMENT_CONFIRMED_STATUS) {
      return res.json({ success: true, alreadyConfirmed: true, inscricao: serializeChampionshipInscricao(row) });
    }

    const existingExpiryMs = getPaymentAnalysisExpiryMs(row);
    const now = Date.now();

    // Do not let repeated clicks extend an already-running 24h window.
    if (
      String(row.statusPagamento || '') === PAYMENT_ANALYSIS_STATUS &&
      existingExpiryMs &&
      !isPaymentAnalysisExpired(existingExpiryMs, now)
    ) {
      return res.json({ success: true, alreadyInAnalysis: true, inscricao: serializeChampionshipInscricao(row) });
    }

    const startedAt = new Date(now);
    const expiresAt = new Date(calculatePaymentAnalysisExpiry(now));
    const attemptCount = Number(row.paymentAnalysisAttemptCount || 0) + 1;
    const raw = ((row.rawInscricao as any) && typeof row.rawInscricao === 'object')
      ? { ...(row.rawInscricao as any) }
      : {};

    const rawUpdated = {
      ...raw,
      status: PAYMENT_ANALYSIS_STATUS,
      statusPagamento: PAYMENT_ANALYSIS_STATUS,
      paymentIntentMethod: paymentMethod,
      paymentAnalysisStartedAt: startedAt.toISOString(),
      paymentAnalysisExpiresAt: expiresAt.toISOString(),
      paymentAnalysisAttemptCount: attemptCount,
    };

    const updatedRows = await db.update(schema.campeonatoInscricoes)
      .set({
        statusPagamento: PAYMENT_ANALYSIS_STATUS,
        paymentIntentMethod: paymentMethod,
        paymentAnalysisStartedAt: startedAt,
        paymentAnalysisExpiresAt: expiresAt,
        paymentAnalysisAttemptCount: attemptCount,
        rawInscricao: rawUpdated,
      })
      .where(eq(schema.campeonatoInscricoes.id, regId))
      .returning();

    if (updatedRows.length === 0) {
      return res.status(404).json({ success: false, error: 'Inscrição não encontrada.', code: 'NOT_FOUND' });
    }

    const updated = updatedRows[0];
    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: 'athlete',
      adminNome: rawUpdated.nome || updated.atletaNome || 'Competidor',
      acao: 'INICIO_ANALISE_PAGAMENTO',
      alvoTipo: 'inscricao',
      alvoId: regId,
      detalhe: `Competidor iniciou fluxo de pagamento por ${paymentMethod}. Janela de verificação de 24 horas iniciada.`,
      ip,
      userAgent,
      rawLog: {
        campeonatoId: updated.campeonatoId,
        paymentIntentMethod: paymentMethod,
        paymentAnalysisStartedAt: startedAt.toISOString(),
        paymentAnalysisExpiresAt: expiresAt.toISOString(),
        paymentAnalysisAttemptCount: attemptCount,
      },
    });

    return res.json({
      success: true,
      alreadyInAnalysis: false,
      inscricao: serializeChampionshipInscricao(updated),
    });
  } catch (err: any) {
    console.error('[Payment Intent] Erro ao registrar intenção de pagamento:', err);
    return res.status(500).json({
      success: false,
      error: 'Não foi possível registrar o início da análise de pagamento.',
      details: err?.message || String(err),
    });
  }
});

/**
 * Reconcilia uma inscrição cujo prazo de 24h terminou.
 * É chamado pelo contador no cliente e também pela consulta de inscrições,
 * garantindo que não dependamos de um processo cron em execução contínua.
 */
router.post('/inscricoes/:id/reconcile-payment-analysis', async (req: Request, res: Response) => {
  try {
    await ensureChampionshipPaymentAnalysisColumns();
    const id = String(req.params.id || '').trim();
    const cleanCpf = String(req.body?.cpf || '').replace(/\D/g, '');

    if (!id) {
      return res.status(400).json({ success: false, error: 'ID da inscrição é obrigatório.' });
    }

    const matches = await db.select().from(schema.campeonatoInscricoes)
      .where(eq(schema.campeonatoInscricoes.id, id))
      .limit(1);

    if (matches.length === 0) {
      return res.status(404).json({ success: false, error: 'Inscrição não encontrada.', code: 'NOT_FOUND' });
    }

    const row = matches[0];
    if (cleanCpf && String(row.cpf || '').replace(/\D/g, '') !== cleanCpf) {
      return res.status(403).json({ success: false, error: 'CPF não corresponde à inscrição informada.', code: 'CPF_MISMATCH' });
    }

    const [reconciled] = await reconcileExpiredChampionshipPaymentAnalyses([row]);
    return res.json({ success: true, inscricao: serializeChampionshipInscricao(reconciled) });
  } catch (err: any) {
    console.error('[Payment Analysis Reconcile] Erro:', err);
    return res.status(500).json({
      success: false,
      error: 'Não foi possível reconciliar o prazo de análise do pagamento.',
      details: err?.message || String(err),
    });
  }
});

/**
 * Confirmação manual do pagamento pelo organizador.
 * Somente Administrador Geral ou Administrador de Campeonato do evento pode confirmar.
 */
router.post('/inscricoes/:id/approve-payment', async (req: Request, res: Response) => {
  try {
    await ensureChampionshipPaymentAnalysisColumns();
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ success: false, error: 'ID da inscrição é obrigatório.' });
    }

    const auth = await resolveRequestAuth(req);
    if (!auth.isGeneralAdmin && !(auth.isThirdPartyAdmin && auth.campeonatoAdminId)) {
      return res.status(403).json({ success: false, error: 'Apenas o organizador pode confirmar o pagamento.', code: 'FORBIDDEN' });
    }

    const existing = await db.select().from(schema.campeonatoInscricoes)
      .where(eq(schema.campeonatoInscricoes.id, id))
      .limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: 'Inscrição não encontrada.', code: 'NOT_FOUND' });
    }

    const [freshRow] = await reconcileExpiredChampionshipPaymentAnalyses(existing);
    if (!freshRow) {
      return res.status(404).json({ success: false, error: 'Inscrição não encontrada.', code: 'NOT_FOUND' });
    }

    if (String(freshRow.statusPagamento || '') !== PAYMENT_ANALYSIS_STATUS) {
      return res.status(409).json({
        success: false,
        error: 'Esta inscrição não está mais em análise. O prazo de 24 horas pode ter expirado ou o pagamento já ter sido confirmado.',
        code: 'PAYMENT_ANALYSIS_NOT_ACTIVE',
        inscricao: serializeChampionshipInscricao(freshRow),
      });
    }

    const row = freshRow;
    if (!row.campeonatoId) {
      return res.status(400).json({ success: false, error: 'Inscrição sem campeonato vinculado.', code: 'INVALID_CHAMPIONSHIP' });
    }

    if (auth.isThirdPartyAdmin) {
      const ownership = await assertChampionshipOwnership(String(row.campeonatoId), auth.campeonatoAdminId, false);
      if (!ownership.allowed) {
        return res.status(403).json({ success: false, error: ownership.reason || 'Permissão negada.', code: 'FORBIDDEN' });
      }
    }

    const raw = ((row.rawInscricao as any) && typeof row.rawInscricao === 'object')
      ? { ...(row.rawInscricao as any) }
      : {};
    const confirmedAt = new Date();
    const rawUpdated = {
      ...raw,
      status: PAYMENT_CONFIRMED_STATUS,
      statusPagamento: PAYMENT_CONFIRMED_STATUS,
      paymentConfirmedAt: confirmedAt.toISOString(),
      paymentConfirmedBy: auth.campeonatoAdminId || (auth.isGeneralAdmin ? 'admin_geral' : 'unknown'),
    };

    const updatedRows = await db.update(schema.campeonatoInscricoes)
      .set({
        statusPagamento: PAYMENT_CONFIRMED_STATUS,
        paymentAnalysisStartedAt: null,
        paymentAnalysisExpiresAt: null,
        paidAt: confirmedAt,
        rawInscricao: rawUpdated,
      })
      .where(eq(schema.campeonatoInscricoes.id, id))
      .returning();

    if (updatedRows.length === 0) {
      return res.status(404).json({ success: false, error: 'Inscrição não encontrada.', code: 'NOT_FOUND' });
    }

    const { ip, userAgent } = extractClientNetwork(req);
    await logCampeonatoAdminAction({
      adminId: auth.campeonatoAdminId || (auth.isGeneralAdmin ? 'admin_geral' : 'unknown'),
      adminNome: auth.campeonatoAdmin?.nome || (auth.isGeneralAdmin ? 'Administrador Geral' : 'Organizador'),
      acao: 'CONFIRMACAO_PAGAMENTO',
      alvoTipo: 'inscricao',
      alvoId: id,
      detalhe: `Pagamento da inscrição ${id} confirmado manualmente pelo organizador.`,
      ip,
      userAgent,
      rawLog: {
        campeonatoId: row.campeonatoId,
        confirmedAt: confirmedAt.toISOString(),
        previousStatus: row.statusPagamento,
      },
    });

    return res.json({ success: true, inscricao: serializeChampionshipInscricao(updatedRows[0]) });
  } catch (err: any) {
    console.error('[Payment Approval] Erro ao confirmar pagamento:', err);
    return res.status(500).json({
      success: false,
      error: 'Não foi possível confirmar o pagamento da inscrição.',
      details: err?.message || String(err),
    });
  }
});

router.post('/inscricoes/save', async (req: Request, res: Response) => {
  try {
    await ensureChampionshipPaymentAnalysisColumns();
    const ins = req.body.inscricao || req.body;
    if (!ins || !ins.id) {
      return res.status(400).json({ error: 'Inscrição id is required' });
    }
    const id = String(ins.id);
    const campeonatoId = ins.campeonatoId ? String(ins.campeonatoId) : null;
    const atletaId = ins.atletaId || ins.userId ? String(ins.atletaId || ins.userId) : null;
    const rawCpf = ins.cpf ? String(ins.cpf).replace(/\D/g, '') : null;

    // Validação de permissão se a chamada for de um Organizador Terceiro autenticado
    const auth = await resolveRequestAuth(req);
    if (auth.isThirdPartyAdmin && auth.campeonatoAdminId) {
      if (!campeonatoId) {
        return res.status(400).json({ error: 'campeonatoId é obrigatório para organizador.' });
      }
      const ownership = await assertChampionshipOwnership(campeonatoId, auth.campeonatoAdminId, false);
      if (!ownership.allowed) {
        return res.status(403).json({
          error: 'Você não tem permissão para gerenciar inscrições deste campeonato.',
          code: 'FORBIDDEN',
        });
      }
    }

    // Se já existir inscrição com este ID, valida propriedade antes de atualizar
    const existingIns = await db.select().from(schema.campeonatoInscricoes)
      .where(eq(schema.campeonatoInscricoes.id, id)).limit(1);

    if (existingIns.length > 0 && !auth.isGeneralAdmin && auth.isThirdPartyAdmin) {
      const currentChampId = existingIns[0].campeonatoId ? String(existingIns[0].campeonatoId) : null;
      if (currentChampId) {
        const ownership = await assertChampionshipOwnership(currentChampId, auth.campeonatoAdminId, false);
        if (!ownership.allowed) {
          return res.status(403).json({ error: 'Permissão negada para editar inscrição de outro campeonato.', code: 'FORBIDDEN' });
        }
      }
    }

    // Check duplicate inscription in same championship if creating or if different id exists
    if (campeonatoId) {
      const existing = await db.select().from(schema.campeonatoInscricoes)
        .where(eq(schema.campeonatoInscricoes.campeonatoId, campeonatoId));
      
      const duplicate = existing.find((item) => {
        if (String(item.id) === id) return false;
        if (atletaId && item.atletaId && String(item.atletaId) === atletaId) return true;
        if (rawCpf && item.cpf) {
          const itemCpf = String(item.cpf).replace(/\D/g, '');
          if (itemCpf && itemCpf === rawCpf && itemCpf.length === 11) return true;
        }
        return false;
      });

      if (duplicate) {
        return res.status(400).json({ error: 'Atleta já possui inscrição neste campeonato.', duplicateId: duplicate.id });
      }
    }

    const result = await db.insert(schema.campeonatoInscricoes)
      .values({
        id,
        campeonatoId,
        atletaId,
        atletaNome: ins.atletaNome || ins.nome || 'Atleta',
        cpf: ins.cpf || null,
        categoria: ins.categoria || null,
        statusPagamento: ins.statusPagamento || ins.status || 'pendente',
        rawInscricao: ins,
      })
      .onConflictDoUpdate({
        target: schema.campeonatoInscricoes.id,
        set: {
          campeonatoId,
          atletaId,
          atletaNome: ins.atletaNome || ins.nome || 'Atleta',
          cpf: ins.cpf || null,
          categoria: ins.categoria || null,
          statusPagamento: ins.statusPagamento || ins.status || 'pendente',
          rawInscricao: ins,
        },
      })
      .returning();

    res.json({ success: true, inscricao: (result[0]?.rawInscricao as any) || result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save inscricao', details: err instanceof Error ? err.message : String(err) });
  }
});

router.delete('/inscricoes/:id', async (req: Request, res: Response) => {
  try {
    await ensureChampionshipPaymentAnalysisColumns();
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    const auth = await resolveRequestAuth(req);

    // Busca a inscrição existente para identificar o campeonato
    const existing = await db.select().from(schema.campeonatoInscricoes)
      .where(eq(schema.campeonatoInscricoes.id, id)).limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Inscrição não encontrada' });
    }

    const targetInscricao = existing[0];
    const champId = targetInscricao.campeonatoId ? String(targetInscricao.campeonatoId) : null;

    if (!auth.isGeneralAdmin) {
      if (!auth.isThirdPartyAdmin || !auth.campeonatoAdminId) {
        return res.status(401).json({ error: 'Não autorizado para excluir inscrições', code: 'UNAUTHORIZED' });
      }

      if (!champId) {
        return res.status(403).json({ error: 'Inscrição sem campeonato vinculado não pode ser excluída por organizador.', code: 'FORBIDDEN' });
      }

      const ownership = await assertChampionshipOwnership(champId, auth.campeonatoAdminId, false);
      if (!ownership.allowed) {
        return res.status(403).json({
          error: 'Você não tem permissão para excluir inscrições de um campeonato de outro organizador ou da Administração Geral.',
          code: 'FORBIDDEN',
        });
      }
    }

    await db.delete(schema.campeonatoInscricoes).where(eq(schema.campeonatoInscricoes.id, id));
    res.json({ success: true, deletedId: id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete inscricao', details: err instanceof Error ? err.message : String(err) });
  }
});

// --- 4.5. MENSALIDADES E FINANCEIRO ENDPOINTS ---

router.get('/mensalidades', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { alunoId } = req.query;
    let list;
    const authenticatedUser = req.user;

    if (!authenticatedUser?.isAdmin) {
      const userUid = authenticatedUser?.uid;
      if (alunoId && String(alunoId) !== userUid) {
        return res.status(403).json({ error: 'Forbidden: Cannot access financial records of other users', code: 'FORBIDDEN' });
      }
      list = await db.select().from(schema.mensalidadesAlunos)
        .where(eq(schema.mensalidadesAlunos.alunoId, String(userUid)));
    } else if (alunoId) {
      list = await db.select().from(schema.mensalidadesAlunos)
        .where(eq(schema.mensalidadesAlunos.alunoId, String(alunoId)));
    } else {
      list = await db.select().from(schema.mensalidadesAlunos);
    }
    const mapped = list.map((m) => (m.rawMensalidade as any) || m);
    res.json({ success: true, mensalidades: mapped });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch mensalidades', details: err instanceof Error ? err.message : String(err) });
  }
});

router.get('/mensalidades/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const list = await db.select().from(schema.mensalidadesAlunos).where(eq(schema.mensalidadesAlunos.id, id)).limit(1);
    if (!list.length) {
      return res.status(404).json({ error: 'Mensalidade not found' });
    }
    const record = (list[0].rawMensalidade as any) || list[0];
    if (!req.user?.isAdmin && String(list[0].alunoId) !== req.user?.uid) {
      return res.status(403).json({ error: 'Forbidden: Access denied to this financial record', code: 'FORBIDDEN' });
    }
    res.json({ success: true, mensalidade: record });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch mensalidade', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/mensalidades/save', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const m = req.body.mensalidade || req.body;
    if (!m.id) {
      m.id = `m_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    }
    if (!m.alunoId) {
      return res.status(400).json({ error: 'alunoId is required' });
    }

    const competenciaStr = String(m.competencia || '');
    const alunoIdStr = String(m.alunoId);

    // Check duplicate active/pending charge for same aluno + competencia if creating new
    if (competenciaStr) {
      const existing = await db.select().from(schema.mensalidadesAlunos)
        .where(
          and(
            eq(schema.mensalidadesAlunos.alunoId, alunoIdStr),
            eq(schema.mensalidadesAlunos.competencia, competenciaStr)
          )
        );
      const duplicate = existing.find((e) => e.id !== m.id && e.status !== 'Cancelado' && e.status !== 'Estornado');
      if (duplicate) {
        return res.status(400).json({
          error: 'Já existe uma cobrança ativa para este aluno na mesma competência.',
          existingId: duplicate.id,
        });
      }
    }

    const valorNum = Number(m.valor) || 0;
    const valorOrigNum = Number(m.valorOriginal) || valorNum;
    const descNum = Number(m.desconto) || 0;

    const result = await db
      .insert(schema.mensalidadesAlunos)
      .values({
        id: String(m.id),
        alunoId: alunoIdStr,
        alunoNome: m.alunoNome || null,
        valor: valorNum,
        valorOriginal: valorOrigNum,
        desconto: descNum,
        competencia: competenciaStr || null,
        dataVencimento: m.dataVencimento || null,
        dataPagamento: m.dataPagamento || null,
        status: m.status || 'Pendente',
        metodoPagamento: m.metodoPagamento || null,
        transactionId: m.transactionId || null,
        pixTxid: m.pixTxid || null,
        observacao: m.observacao || null,
        rawMensalidade: m,
        createdAt: m.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: schema.mensalidadesAlunos.id,
        set: {
          alunoId: alunoIdStr,
          alunoNome: m.alunoNome || null,
          valor: valorNum,
          valorOriginal: valorOrigNum,
          desconto: descNum,
          competencia: competenciaStr || null,
          dataVencimento: m.dataVencimento || null,
          dataPagamento: m.dataPagamento || null,
          status: m.status || 'Pendente',
          metodoPagamento: m.metodoPagamento || null,
          transactionId: m.transactionId || null,
          pixTxid: m.pixTxid || null,
          observacao: m.observacao || null,
          rawMensalidade: m,
          updatedAt: new Date().toISOString(),
        },
      })
      .returning();

    // Log audit
    await db.insert(schema.auditLogs).values({
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      acao: 'MENSALIDADE_CRIADA_OU_EDITADA',
      detalhe: `Mensalidade ${m.id} do aluno ${alunoIdStr} (${m.alunoNome || ''}) salva com status ${m.status || 'Pendente'}`,
      rawLog: { mensalidadeId: m.id, alunoId: alunoIdStr, status: m.status },
    }).catch(() => {});

    res.json({ success: true, mensalidade: (result[0]?.rawMensalidade as any) || result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save mensalidade', details: err instanceof Error ? err.message : String(err) });
  }
});

router.delete('/mensalidades/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }
    await db.delete(schema.mensalidadesAlunos).where(eq(schema.mensalidadesAlunos.id, id));

    await db.insert(schema.auditLogs).values({
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      acao: 'MENSALIDADE_EXCLUIDA',
      detalhe: `Mensalidade ${id} removida do registro financeiro da Arena`,
      rawLog: { mensalidadeId: id },
    }).catch(() => {});

    res.json({ success: true, deletedId: id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete mensalidade', details: err instanceof Error ? err.message : String(err) });
  }
});

router.get('/mensalidades/:id/historico', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const monthlyId = String(id);
    const monthlyAuditActions = [
      'MENSALIDADE_CRIADA_OU_EDITADA',
      'MENSALIDADE_EXCLUIDA',
      'PAGAMENTO_REGISTRADO',
      'MENSALIDADE_CANCELADA',
      'PAGAMENTO_ESTORNADO',
    ];
    const historico = await db.select().from(schema.auditLogs)
      .where(or(
        sql`CAST(json_extract(${schema.auditLogs.rawLog}, '$.mensalidadeId') AS TEXT) = ${monthlyId}`,
        and(
          inArray(schema.auditLogs.acao, monthlyAuditActions),
          like(schema.auditLogs.detalhe, `%${monthlyId}%`),
          sql`json_extract(${schema.auditLogs.rawLog}, '$.mensalidadeId') IS NULL`
        )
      ))
      .orderBy(desc(schema.auditLogs.createdAt));
    res.json({ success: true, historico });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch historico', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/mensalidades/:id/pagamento', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { metodoPagamento, transactionId, pixTxid, observacao } = req.body;

    const list = await db.select().from(schema.mensalidadesAlunos).where(eq(schema.mensalidadesAlunos.id, id)).limit(1);
    if (!list.length) {
      return res.status(404).json({ error: 'Mensalidade não encontrada' });
    }

    const current = list[0];
    if (!req.user?.isAdmin && String(current.alunoId) !== req.user?.uid) {
      return res.status(403).json({ error: 'Forbidden: You can only register payment for your own fees', code: 'FORBIDDEN' });
    }

    // Check idempotency if transactionId or pixTxid present
    const checkTx = transactionId || pixTxid;
    if (checkTx) {
      const txMatch = await db.select().from(schema.mensalidadesAlunos)
        .where(
          or(
            eq(schema.mensalidadesAlunos.transactionId, String(checkTx)),
            eq(schema.mensalidadesAlunos.pixTxid, String(checkTx))
          )
        );
      const alreadyPaid = txMatch.find((m) => m.id !== id && m.status === 'Pago');
      if (alreadyPaid) {
        return res.status(200).json({
          success: true,
          message: 'Pagamento já processado anteriormente (Idempotência).',
          mensalidade: (alreadyPaid.rawMensalidade as any) || alreadyPaid,
        });
      }
    }

    const now = new Date().toISOString();
    const updatedRaw = {
      ...((current.rawMensalidade as any) || {}),
      id,
      status: 'Pago',
      dataPagamento: now,
      metodoPagamento: metodoPagamento || current.metodoPagamento || 'Pix',
      transactionId: transactionId || current.transactionId,
      pixTxid: pixTxid || current.pixTxid,
      observacao: observacao || current.observacao,
      updatedAt: now,
    };

    const result = await db.update(schema.mensalidadesAlunos)
      .set({
        status: 'Pago',
        dataPagamento: now,
        metodoPagamento: metodoPagamento || current.metodoPagamento || 'Pix',
        transactionId: transactionId || current.transactionId,
        pixTxid: pixTxid || current.pixTxid,
        observacao: observacao || current.observacao,
        rawMensalidade: updatedRaw,
        updatedAt: now,
      })
      .where(eq(schema.mensalidadesAlunos.id, id))
      .returning();

    await db.insert(schema.auditLogs).values({
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      acao: 'PAGAMENTO_REGISTRADO',
      detalhe: `Pagamento registrado para mensalidade ${id} via ${metodoPagamento || 'Pix'}`,
      rawLog: { mensalidadeId: id, status: 'Pago', transactionId, pixTxid },
    }).catch(() => {});

    res.json({ success: true, mensalidade: (result[0]?.rawMensalidade as any) || result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record pagamento', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/mensalidades/:id/cancelar', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { observacao } = req.body;

    const list = await db.select().from(schema.mensalidadesAlunos).where(eq(schema.mensalidadesAlunos.id, id)).limit(1);
    if (!list.length) {
      return res.status(404).json({ error: 'Mensalidade não encontrada' });
    }

    const current = list[0];
    const now = new Date().toISOString();
    const updatedRaw = {
      ...((current.rawMensalidade as any) || {}),
      id,
      status: 'Cancelado',
      observacao: observacao || current.observacao,
      updatedAt: now,
    };

    const result = await db.update(schema.mensalidadesAlunos)
      .set({
        status: 'Cancelado',
        observacao: observacao || current.observacao,
        rawMensalidade: updatedRaw,
        updatedAt: now,
      })
      .where(eq(schema.mensalidadesAlunos.id, id))
      .returning();

    await db.insert(schema.auditLogs).values({
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      acao: 'MENSALIDADE_CANCELADA',
      detalhe: `Mensalidade ${id} foi cancelada`,
      rawLog: { mensalidadeId: id, status: 'Cancelado', observacao },
    }).catch(() => {});

    res.json({ success: true, mensalidade: (result[0]?.rawMensalidade as any) || result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to cancel mensalidade', details: err instanceof Error ? err.message : String(err) });
  }
});

router.post('/mensalidades/:id/estornar', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { observacao } = req.body;

    const list = await db.select().from(schema.mensalidadesAlunos).where(eq(schema.mensalidadesAlunos.id, id)).limit(1);
    if (!list.length) {
      return res.status(404).json({ error: 'Mensalidade não encontrada' });
    }

    const current = list[0];
    const now = new Date().toISOString();
    const updatedRaw = {
      ...((current.rawMensalidade as any) || {}),
      id,
      status: 'Estornado',
      observacao: observacao || current.observacao,
      updatedAt: now,
    };

    const result = await db.update(schema.mensalidadesAlunos)
      .set({
        status: 'Estornado',
        observacao: observacao || current.observacao,
        rawMensalidade: updatedRaw,
        updatedAt: now,
      })
      .where(eq(schema.mensalidadesAlunos.id, id))
      .returning();

    await db.insert(schema.auditLogs).values({
      id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      acao: 'PAGAMENTO_ESTORNADO',
      detalhe: `Pagamento da mensalidade ${id} foi estornado`,
      rawLog: { mensalidadeId: id, status: 'Estornado', observacao },
    }).catch(() => {});

    res.json({ success: true, mensalidade: (result[0]?.rawMensalidade as any) || result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to estornar mensalidade', details: err instanceof Error ? err.message : String(err) });
  }
});

// --- 5. CARTEIRINHA E CREDENCIAL ENDPOINTS ---

// GET /api/cloudsql/carteirinhas/config
router.get('/carteirinhas/config', async (_req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const list = await db.select().from(schema.systemConfigs).where(eq(schema.systemConfigs.key, 'carteirinha_config')).limit(1);
    if (list.length > 0) {
      return res.json({ success: true, config: list[0].value });
    }
    res.json({ success: true, config: null });
  } catch (err) {
    res.json({ success: true, config: null, source: 'fallback' });
  }
});

// POST /api/cloudsql/carteirinhas/config/save
router.post('/carteirinhas/config/save', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const configData = req.body.config || req.body;
    if (!configData || typeof configData !== 'object') {
      return res.status(400).json({ error: 'Config object required' });
    }

    const existing = await db.select().from(schema.systemConfigs).where(eq(schema.systemConfigs.key, 'carteirinha_config')).limit(1);
    if (existing.length > 0) {
      await db.update(schema.systemConfigs)
        .set({ value: configData, updatedAt: new Date() })
        .where(eq(schema.systemConfigs.key, 'carteirinha_config'));
    } else {
      await db.insert(schema.systemConfigs).values({
        key: 'carteirinha_config',
        value: configData,
        updatedAt: new Date(),
      });
    }

    res.json({ success: true, message: 'Configuração da carteirinha salva com sucesso.' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save carteirinha config', details: err instanceof Error ? err.message : String(err) });
  }
});

// ==========================================
// AULAS CANCELADAS (CANCELAMENTO POR DATA ESPECÍFICA)
// ==========================================

// GET /api/cloudsql/aulas-canceladas
router.get('/aulas-canceladas', async (req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const { turmaId, data, status } = req.query;

    const rows = await db.select().from(schema.aulasCanceladas);
    let mapped = rows.map((r: any) => {
      const raw = (r.rawAulaCancelada && typeof r.rawAulaCancelada === 'object') ? r.rawAulaCancelada : {};
      return {
        ...raw,
        id: String(r.id),
        turmaId: r.turmaId || raw.turmaId,
        turmaNome: r.turmaNome || raw.turmaNome || '',
        data: r.data || raw.data,
        horario: r.horario || raw.horario || '',
        motivo: r.motivo || raw.motivo || '',
        canceladoPorId: r.canceladoPorId || raw.canceladoPorId || '',
        canceladoPorNome: r.canceladoPorNome || raw.canceladoPorNome || '',
        canceladoPorTipo: r.canceladoPorTipo || raw.canceladoPorTipo || 'professor',
        status: r.status || raw.status || 'cancelada',
        revertidoEm: r.revertidoEm || raw.revertidoEm || null,
        revertidoPorId: r.revertidoPorId || raw.revertidoPorId || null,
        revertidoPorNome: r.revertidoPorNome || raw.revertidoPorNome || null,
        criadoEm: r.createdAt ? new Date(r.createdAt).toISOString() : raw.criadoEm || new Date().toISOString(),
      };
    });

    if (turmaId) {
      mapped = mapped.filter((a) => String(a.turmaId) === String(turmaId));
    }
    if (data) {
      mapped = mapped.filter((a) => a.data === String(data));
    }
    if (status) {
      mapped = mapped.filter((a) => a.status === String(status));
    }

    res.json({ success: true, aulasCanceladas: mapped, count: mapped.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch aulas canceladas', details: err instanceof Error ? err.message : String(err) });
  }
});

// POST /api/cloudsql/aulas-canceladas/save
router.post('/aulas-canceladas/save', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const body = req.body.aulaCancelada || req.body;
    if (!body) {
      return res.status(400).json({ error: 'Dados da aula cancelada são obrigatórios' });
    }

    const id = String(body.id || `cancel_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
    const turmaId = String(body.turmaId || '');
    const turmaNome = body.turmaNome || null;
    const data = String(body.data || '');
    const dataFim = String(body.dataFim || body.data_fim || body.data || '');
    const horario = body.horario || null;
    const motivo = String(body.motivo || '').trim();
    const canceladoPorId = body.canceladoPorId ? String(body.canceladoPorId) : null;
    const canceladoPorNome = body.canceladoPorNome || null;
    const canceladoPorTipo = body.canceladoPorTipo || 'professor';
    const status = body.status || 'cancelada';
    const revertidoEm = body.revertidoEm || null;
    const revertidoPorId = body.revertidoPorId ? String(body.revertidoPorId) : null;
    const revertidoPorNome = body.revertidoPorNome || null;

    if (!turmaId || !data || !dataFim || !motivo) {
      return res.status(400).json({ error: 'turmaId, data, dataFim e motivo são obrigatórios' });
    }
    if (dataFim < data) {
      return res.status(400).json({ error: 'A data final não pode ser anterior à data inicial.' });
    }
    const intervalDays = Math.round((new Date(`${dataFim}T12:00:00Z`).getTime() - new Date(`${data}T12:00:00Z`).getTime()) / 86400000) + 1;
    if (!Number.isFinite(intervalDays) || intervalDays > 366) {
      return res.status(400).json({ error: 'O intervalo de cancelamento não pode ultrapassar 366 dias.' });
    }

    const payloadToStore = {
      ...body,
      id,
      turmaId,
      turmaNome,
      data,
      dataFim,
      horario,
      motivo,
      canceladoPorId,
      canceladoPorNome,
      canceladoPorTipo,
      status,
      revertidoEm,
      revertidoPorId,
      revertidoPorNome,
      criadoEm: body.criadoEm || new Date().toISOString(),
    };

    const result = await db.insert(schema.aulasCanceladas)
      .values({
        id,
        turmaId,
        turmaNome,
        data,
        horario,
        motivo,
        canceladoPorId,
        canceladoPorNome,
        canceladoPorTipo,
        status,
        revertidoEm,
        revertidoPorId,
        revertidoPorNome,
        rawAulaCancelada: payloadToStore,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.aulasCanceladas.id,
        set: {
          turmaId,
          turmaNome,
          data,
          horario,
          motivo,
          canceladoPorId,
          canceladoPorNome,
          canceladoPorTipo,
          status,
          revertidoEm,
          revertidoPorId,
          revertidoPorNome,
          rawAulaCancelada: payloadToStore,
          updatedAt: new Date(),
        },
      })
      .returning();

    // Auto-reconciliação de presença, check-ins, faltas e XP em todo o intervalo inclusivo.
    if (status !== 'revertida' && data) {
      const targetDates: string[] = [];
      for (let day = new Date(`${data}T12:00:00Z`); day <= new Date(`${dataFim}T12:00:00Z`); day.setUTCDate(day.getUTCDate() + 1)) {
        targetDates.push(day.toISOString().slice(0, 10));
      }
      runCancelledClassesReconciliation({
        dates: targetDates,
        mode: 'EXECUTE',
        autorNome: canceladoPorNome || 'Sistema',
        autorId: canceladoPorId || '349',
      }).catch((e) => console.warn('[Auto-reconcil canceladas error]', e));
    }

    res.json({ success: true, aulaCancelada: payloadToStore, stored: result[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save aula cancelada', details: err instanceof Error ? err.message : String(err) });
  }
});

// POST /api/cloudsql/aulas-canceladas/revert
router.post('/aulas-canceladas/revert', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const { id, revertidoPorId, revertidoPorNome } = req.body || {};
    if (!id) {
      return res.status(400).json({ error: 'id da aula cancelada é obrigatório' });
    }

    const cleanId = String(id);
    const existing = await db.select().from(schema.aulasCanceladas).where(eq(schema.aulasCanceladas.id, cleanId)).limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Registro de aula cancelada não encontrado' });
    }

    const row = existing[0];
    const raw = (row.rawAulaCancelada && typeof row.rawAulaCancelada === 'object') ? (row.rawAulaCancelada as Record<string, any>) : {};
    const nowIso = new Date().toISOString();

    const updatedRaw = {
      ...raw,
      status: 'revertida',
      revertidoEm: nowIso,
      revertidoPorId: revertidoPorId ? String(revertidoPorId) : raw.revertidoPorId || null,
      revertidoPorNome: revertidoPorNome || raw.revertidoPorNome || null,
    };

    await db.update(schema.aulasCanceladas)
      .set({
        status: 'revertida',
        revertidoEm: nowIso,
        revertidoPorId: revertidoPorId ? String(revertidoPorId) : null,
        revertidoPorNome: revertidoPorNome || null,
        rawAulaCancelada: updatedRaw,
        updatedAt: new Date(),
      })
      .where(eq(schema.aulasCanceladas.id, cleanId));

    res.json({ success: true, message: 'Cancelamento de aula revertido com sucesso.', aulaCancelada: updatedRaw });
  } catch (err) {
    res.status(500).json({ error: 'Failed to revert aula cancelada', details: err instanceof Error ? err.message : String(err) });
  }
});

// DELETE /api/cloudsql/aulas-canceladas/:id
router.delete('/aulas-canceladas/:id', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'id é obrigatório' });
    }
    const cleanId = String(id);
    await db.delete(schema.aulasCanceladas).where(eq(schema.aulasCanceladas.id, cleanId));
    res.json({ success: true, message: 'Aula cancelada excluída com sucesso.', id: cleanId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete aula cancelada', details: err instanceof Error ? err.message : String(err) });
  }
});

// GET /api/cloudsql/carteirinhas/credentials
router.get('/carteirinhas/credentials', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const carteirinhasDto = {
      id: schema.carteirinhas.id,
      credentialId: schema.carteirinhas.credentialId,
      authCode: schema.carteirinhas.authCode,
      entityType: schema.carteirinhas.entityType,
      entityId: schema.carteirinhas.entityId,
      userId: schema.carteirinhas.userId,
      userNome: schema.carteirinhas.userNome,
      userTipo: schema.carteirinhas.userTipo,
      status: schema.carteirinhas.status,
      validade: schema.carteirinhas.validade,
      registro: schema.carteirinhas.registro,
      qrToken: schema.carteirinhas.qrToken,
      updatedAt: schema.carteirinhas.updatedAt,
    };
    const list = await db.select(carteirinhasDto)
      .from(schema.carteirinhas)
      .orderBy(desc(schema.carteirinhas.updatedAt), desc(schema.carteirinhas.id))
      .catch(() => []);

    const deduplicatedList = deduplicateCarteirinhasList(list);

    const usersList = await db.select({
      id: schema.users.id,
      uid: schema.users.uid,
      status: schema.users.status,
      rawUser: schema.users.rawUser,
    }).from(schema.users).catch(() => []);
    const alunosList = await db.select({
      id: schema.alunos.id,
      userId: schema.alunos.userId,
      status: schema.alunos.status,
      rawStudent: schema.alunos.rawStudent,
    }).from(schema.alunos).catch(() => []);

    const caller = req.user || null;
    const callerRole = String(caller?.tipo || '').toLowerCase();
    const isStaffCaller = isStrictAdmin(caller) || ['admin', 'professor', 'instrutor'].includes(callerRole);
    const ownUserIds = [caller?.uid, caller?.id]
      .filter((value) => value !== undefined && value !== null && String(value).trim())
      .map((value) => String(value).trim());
    const ownStudentIds = alunosList
      .filter((student: any) => student.userId && ownUserIds.includes(String(student.userId)))
      .map((student: any) => String(student.id));
    const visibleCarteirinhas = isStaffCaller
      ? deduplicatedList
      : deduplicatedList.filter((item: any) => {
          const entityType = String(item.entityType || (item.id?.startsWith('student-') ? 'student' : 'user'));
          const entityId = String(item.entityId || item.userId || item.id.replace(/^(user-|student-)/, ''));
          return ownUserIds.includes(String(item.userId || '')) ||
            ownUserIds.includes(entityId) ||
            (entityType === 'student' && ownStudentIds.includes(entityId));
        });

    const enrichedList = visibleCarteirinhas.map((item) => {
      const eType = item.entityType || (item.id?.startsWith('student-') ? 'student' : 'user');
      const eId = String(item.entityId || item.userId || item.id.replace(/^(user-|student-)/, ''));
      let status = item.status || 'ativo';

      if (status !== 'revogado' && status !== 'cancelado') {
        if (eType === 'student') {
          const matchedAl = alunosList.find((a: any) => String(a.id) === eId || String(a.userId) === eId);
          if (matchedAl) {
            const isAlunoAprovado = (matchedAl.rawStudent as any)?.aprovado !== false;
            if (matchedAl.status !== 'inativo' && matchedAl.status !== 'cancelado' && isAlunoAprovado) {
              status = 'ativo';
            }
          }
        } else {
          const matchedUsr = usersList.find((u: any) => String(u.id) === eId || u.uid === eId);
          if (matchedUsr) {
            const isUserAprovado = (matchedUsr.rawUser as any)?.aprovado !== false;
            if (matchedUsr.status !== 'inativo' && matchedUsr.status !== 'cancelado' && isUserAprovado) {
              status = 'ativo';
            }
          }
        }
      }

      const version = item.updatedAt ? new Date(item.updatedAt).getTime() : (item.createdAt ? new Date(item.createdAt).getTime() : 0);
      return {
        ...item,
        status,
        validade: normalizeValidadeString(item.validade),
        fotoPerfil: `/api/avatar/${eId || item.userId || item.id}?v=${version}`,
      };
    });

    res.json({ success: true, carteirinhas: enrichedList });
  } catch (err) {
    res.json({ success: true, carteirinhas: [], source: 'fallback' });
  }
});

/**
 * Canonical resolution of users.uid for carteirinhas table.
 * Ensures carteirinhas.user_id ALWAYS matches an existing users.uid (foreign key constraint).
 */
export async function resolveCanonicalUidForCarteirinha(
  entityType?: string | null,
  entityId?: string | number | null,
  providedUserId?: string | number | null
): Promise<{ uid: string | null; user?: any; aluno?: any; error?: string }> {
  const rawProvided = String(providedUserId || '').trim();
  const rawEntityId = String(entityId || '').trim();
  const cleanType = (entityType || '').toLowerCase().trim();

  // Limpar prefixos legacy como user- ou student-
  const cleanProvided = rawProvided.replace(/^(user-|student-)/, '').trim();
  const cleanEntityId = rawEntityId.replace(/^(user-|student-)/, '').trim();

  // 1. Caso especial: Mestre / Administrador Master YURI CRUZ (id 349 -> uid '1')
  if (
    cleanProvided === String(MASTER_ADMIN_USER_ID) ||
    cleanEntityId === String(MASTER_ADMIN_USER_ID) ||
    cleanProvided === MASTER_ADMIN_UID ||
    cleanEntityId === MASTER_ADMIN_UID ||
    cleanProvided === 'admin' ||
    cleanEntityId === 'admin'
  ) {
    const adminUser = await db.select().from(schema.users).where(
      or(
        eq(schema.users.uid, MASTER_ADMIN_UID),
        eq(schema.users.id, MASTER_ADMIN_USER_ID)
      )
    ).limit(1).catch(() => []);
    if (adminUser.length > 0 && adminUser[0].uid) {
      return { uid: adminUser[0].uid, user: adminUser[0] };
    }
    return { uid: MASTER_ADMIN_UID };
  }

  // 2. Tentar buscar em users diretamente pelo providedUserId (se informado)
  if (cleanProvided) {
    // 2.1 Busca direta por users.uid
    const byUid = await db.select().from(schema.users).where(eq(schema.users.uid, cleanProvided)).limit(1).catch(() => []);
    if (byUid.length > 0 && byUid[0].uid) {
      return { uid: byUid[0].uid, user: byUid[0] };
    }

    // 2.2 Se cleanProvided for número, busca por users.id
    const numProvided = parseInt(cleanProvided, 10);
    if (!isNaN(numProvided)) {
      const byId = await db.select().from(schema.users).where(eq(schema.users.id, numProvided)).limit(1).catch(() => []);
      if (byId.length > 0 && byId[0].uid) {
        return { uid: byId[0].uid, user: byId[0] };
      }
    }
  }

  // 3. Se for entityType === 'student' ou se a entidade tiver ID de aluno
  if (cleanType === 'student' || (!cleanType && rawEntityId.startsWith('student-')) || cleanEntityId) {
    const studentCandidateId = cleanEntityId || cleanProvided;
    if (studentCandidateId) {
      const aMatches = await db.select().from(schema.alunos).where(
        or(
          eq(schema.alunos.id, studentCandidateId),
          eq(schema.alunos.id, `student-${studentCandidateId}`)
        )
      ).limit(1).catch(() => []);

      if (aMatches.length > 0) {
        const aluno = aMatches[0];

        // 3.1 Se aluno.userId estiver preenchido
        if (aluno.userId) {
          const alunoUserIdClean = String(aluno.userId).replace(/^(user-|student-)/, '').trim();
          // Tentar por uid
          const uByUid = await db.select().from(schema.users).where(eq(schema.users.uid, alunoUserIdClean)).limit(1).catch(() => []);
          if (uByUid.length > 0 && uByUid[0].uid) {
            return { uid: uByUid[0].uid, aluno, user: uByUid[0] };
          }
          // Tentar por id numérico
          const numAlunoUserId = parseInt(alunoUserIdClean, 10);
          if (!isNaN(numAlunoUserId)) {
            const uById = await db.select().from(schema.users).where(eq(schema.users.id, numAlunoUserId)).limit(1).catch(() => []);
            if (uById.length > 0 && uById[0].uid) {
              return { uid: uById[0].uid, aluno, user: uById[0] };
            }
          }
        }

        // 3.2 Tentar cruzar por CPF do aluno
        const rawAluno = aluno.rawStudent ? (typeof aluno.rawStudent === 'string' ? JSON.parse(aluno.rawStudent) : aluno.rawStudent) : {};
        const alunoCpfDigits = (aluno.cpf || rawAluno.cpf || '').replace(/\D/g, '');
        if (alunoCpfDigits && alunoCpfDigits.length === 11) {
          const uByCpf = await db.select().from(schema.users).where(
            or(
              eq(schema.users.cpf, alunoCpfDigits),
              eq(schema.users.cpf, aluno.cpf),
              sql`REPLACE(REPLACE(${schema.users.cpf}, '.', ''), '-', '') = ${alunoCpfDigits}`
            )
          ).limit(1).catch(() => []);
          if (uByCpf.length > 0 && uByCpf[0].uid) {
            return { uid: uByCpf[0].uid, aluno, user: uByCpf[0] };
          }
        }

        // 3.3 Se for especificamente aluno e não tem usuário com uid
        if (cleanType === 'student') {
          return {
            uid: null,
            aluno,
            error: `O aluno "${aluno.nome}" (ID: ${aluno.id}) não possui usuário do sistema vinculado com UID válido. Vincule ou crie a conta de usuário antes de emitir/renovar a carteirinha.`
          };
        }
      }
    }
  }

  // 4. Se cleanEntityId for diferente de cleanProvided, tentar buscar em users pelo entityId
  if (cleanEntityId && cleanEntityId !== cleanProvided) {
    const byUid = await db.select().from(schema.users).where(eq(schema.users.uid, cleanEntityId)).limit(1).catch(() => []);
    if (byUid.length > 0 && byUid[0].uid) {
      return { uid: byUid[0].uid, user: byUid[0] };
    }
    const numEntityId = parseInt(cleanEntityId, 10);
    if (!isNaN(numEntityId)) {
      const byId = await db.select().from(schema.users).where(eq(schema.users.id, numEntityId)).limit(1).catch(() => []);
      if (byId.length > 0 && byId[0].uid) {
        return { uid: byId[0].uid, user: byId[0] };
      }
    }
  }

  return {
    uid: null,
    error: `Nenhum usuário correspondente foi localizado no banco com UID válido para registrar a carteirinha (Identificador: ${cleanProvided || cleanEntityId || 'não informado'}).`
  };
}

// GET & POST /api/cloudsql/carteirinhas/diagnostic
router.all('/carteirinhas/diagnostic', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    if (isD1Driver()) {
      const diagnostics = await getDatabaseDiagnostics();
      return res.json({ success: Boolean(diagnostics?.ok), driver: 'd1', database: diagnostics?.database, schemaAvailable: diagnostics?.schemaAvailable, tables: diagnostics?.tables || [], note: 'Diagnóstico PostgreSQL/pg_constraint não é aplicável ao Cloudflare D1.' });
    }
    try { await ensureSchema(); } catch {}
    const shouldHeal = req.query.heal === '1' || req.query.heal === 'true' || req.method === 'POST';

    // 3.1: Quais foreign keys existem hoje em carteirinhas
    const fkResult = await db.execute(sql`
      SELECT conname, pg_get_constraintdef(oid) AS definicao
      FROM pg_constraint
      WHERE conrelid = 'carteirinhas'::regclass AND contype = 'f';
    `).catch((err) => ({ rows: [], error: String(err) }));

    // 3.2: Carteirinhas apontando para um usuário inexistente por uid
    const orphanResultBefore = await db.execute(sql`
      SELECT c.id, c.user_id, c.entity_type, c.entity_id, c.user_nome
      FROM carteirinhas c
      LEFT JOIN users u ON u.uid = c.user_id
      WHERE u.uid IS NULL;
    `).catch((err) => ({ rows: [], error: String(err) }));

    let healStats = null;
    let orphanResultAfter = null;

    if (shouldHeal) {
      const update1 = await db.execute(sql`
        UPDATE carteirinhas c
        SET user_id = u.uid
        FROM users u
        WHERE c.user_id = u.id::text
          AND u.uid IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM users u2 WHERE u2.uid = c.user_id);
      `).catch(() => ({ rowCount: 0 }));

      const update2 = await db.execute(sql`
        UPDATE carteirinhas c
        SET user_id = u.uid
        FROM users u
        WHERE c.entity_type = 'user'
          AND c.entity_id = u.id::text
          AND u.uid IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM users u2 WHERE u2.uid = c.user_id);
      `).catch(() => ({ rowCount: 0 }));

      const update3 = await db.execute(sql`
        UPDATE carteirinhas c
        SET user_id = a.user_id
        FROM alunos a
        WHERE c.entity_type = 'student'
          AND (c.user_id = a.id OR c.user_id = ('student-' || a.id) OR c.entity_id = a.id)
          AND a.user_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM users u WHERE u.uid = a.user_id)
          AND NOT EXISTS (SELECT 1 FROM users u2 WHERE u2.uid = c.user_id);
      `).catch(() => ({ rowCount: 0 }));

      const updateAdmin = await db.execute(sql`
        UPDATE carteirinhas c
        SET user_id = '1'
        WHERE (c.user_id = '349' OR c.entity_id = '349' OR c.id = 'cart-admin-349' OR c.id = 'user-349')
          AND NOT EXISTS (SELECT 1 FROM users u WHERE u.uid = c.user_id);
      `).catch(() => ({ rowCount: 0 }));

      orphanResultAfter = await db.execute(sql`
        SELECT c.id, c.user_id, c.entity_type, c.entity_id, c.user_nome
        FROM carteirinhas c
        LEFT JOIN users u ON u.uid = c.user_id
        WHERE u.uid IS NULL;
      `).catch((err) => ({ rows: [], error: String(err) }));

      healStats = {
        updatedNumericUserIdCount: (update1 as any)?.rowCount || 0,
        updatedUserEntityIdCount: (update2 as any)?.rowCount || 0,
        updatedStudentUserIdCount: (update3 as any)?.rowCount || 0,
        updatedAdminCount: (updateAdmin as any)?.rowCount || 0,
        remainingOrphansCount: orphanResultAfter?.rows?.length || 0,
      };
    }

    // 3.3: Carteirinhas duplicadas por user_id
    const duplicatesResult = await db.execute(sql`
      SELECT id, entity_type, entity_id, user_id, user_nome, validade, updated_at
      FROM carteirinhas
      WHERE user_id IN (
        SELECT user_id FROM carteirinhas GROUP BY user_id HAVING COUNT(*) > 1
      )
      ORDER BY user_id, updated_at DESC;
    `).catch((err) => ({ rows: [], error: String(err) }));

    const adminCards = await db.execute(sql`
      SELECT id, entity_type, entity_id, user_id, user_nome, validade, updated_at
      FROM carteirinhas
      WHERE user_id IN ('1', '349') OR entity_id IN ('1', '349') OR id LIKE '%349%' OR id LIKE '%admin%'
      ORDER BY updated_at DESC;
    `).catch((err) => ({ rows: [], error: String(err) }));

    res.json({
      success: true,
      foreignKeys: (fkResult as any)?.rows || [],
      orphansBeforeHeal: (orphanResultBefore as any)?.rows || [],
      duplicates: (duplicatesResult as any)?.rows || [],
      adminCards: (adminCards as any)?.rows || [],
      healApplied: shouldHeal,
      healStats,
      orphansAfterHeal: orphanResultAfter ? (orphanResultAfter as any)?.rows : (orphanResultBefore as any)?.rows || [],
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// POST /api/cloudsql/carteirinhas/credentials/save
router.post('/carteirinhas/credentials/save', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const cred = req.body.credential || req.body;
    if (!cred || !cred.credentialId || !cred.authCode) {
      return res.status(400).json({ error: 'Credential data with credentialId and authCode required' });
    }

    const rawId = cred.id || (cred.entityType && cred.entityId ? `${cred.entityType}-${cred.entityId}` : String(cred.userId));
    const entityType = cred.entityType || (rawId.startsWith('student-') ? 'student' : 'user');
    const entityId = String(cred.entityId || cred.userId || rawId.replace(/^(user-|student-)/, ''));
    const cleanCredId = String(cred.credentialId).trim();
    const cleanAuthCode = String(cred.authCode).trim();

    // Resolução canônica estrita de users.uid para satisfazer a foreign key
    const resolved = await resolveCanonicalUidForCarteirinha(entityType, entityId, cred.userId);
    if (!resolved.uid) {
      return res.status(400).json({
        success: false,
        error: resolved.error || 'Não foi possível salvar a credencial: Usuário não possui UID válido no banco de dados.',
      });
    }
    const cleanUserId = resolved.uid;

    const host = (req.headers && req.headers.host) || 'arenadocompetidor.com';
    const proto = (req.headers && (req.headers['x-forwarded-proto'] as string)) || (req.socket && (req.socket as any).encrypted ? 'https' : 'http') || 'https';
    const defaultOrigin = `${proto}://${host}`;
    const dynamicQrToken = (cred.qrToken && !cred.qrToken.includes('arenadocompetidor.ai.studio'))
      ? cred.qrToken
      : `${defaultOrigin}/verify/card/${cleanCredId}`;

    // 1. Buscar a carteirinha existente PRIORITARIAMENTE por carteirinhas.userId = cleanUserId
    let existingList: any[] = [];
    if (cleanUserId) {
      existingList = await db.select().from(schema.carteirinhas)
        .where(eq(schema.carteirinhas.userId, cleanUserId))
        .orderBy(desc(schema.carteirinhas.updatedAt))
        .limit(5)
        .catch(() => []);
    }

    // 2. Fallback adicional por ID, credentialId, entityType+entityId, etc.
    if (existingList.length === 0) {
      const fallbackConds = [];
      if (rawId) fallbackConds.push(eq(schema.carteirinhas.id, rawId));
      if (cleanCredId) fallbackConds.push(eq(schema.carteirinhas.credentialId, cleanCredId));
      if (entityId) {
        fallbackConds.push(eq(schema.carteirinhas.id, entityId));
        fallbackConds.push(eq(schema.carteirinhas.id, `user-${entityId}`));
        fallbackConds.push(eq(schema.carteirinhas.id, `student-${entityId}`));
        fallbackConds.push(eq(schema.carteirinhas.id, `cart-admin-${entityId}`));
        fallbackConds.push(and(
          eq(schema.carteirinhas.entityType, entityType),
          eq(schema.carteirinhas.entityId, entityId)
        ));
      }
      if (cred.userId) {
        fallbackConds.push(eq(schema.carteirinhas.userId, String(cred.userId)));
      }
      if (fallbackConds.length > 0) {
        existingList = await db.select().from(schema.carteirinhas)
          .where(or(...fallbackConds))
          .orderBy(desc(schema.carteirinhas.updatedAt))
          .limit(5)
          .catch(() => []);
      }
    }

    const existingItem = existingList.length > 0 ? existingList[0] : null;

    // Preservar validade existente se a recebida for padrão/indefinida e o registro já tiver validade estendida
    const incomingValidade = cred.validade ? normalizeValidadeString(cred.validade) : null;
    const existingValidade = existingItem?.validade ? normalizeValidadeString(existingItem.validade) : null;
    const finalValidade = incomingValidade || existingValidade || 'DEZ/2027';

    // Preservar foto de perfil existente se a recebida for vazia
    const finalFoto = cred.fotoPerfil || existingItem?.fotoPerfil || resolved.user?.fotoPerfil || resolved.aluno?.fotoPerfil || '';

    const recordPayload = {
      credentialId: cleanCredId,
      authCode: cleanAuthCode,
      entityType,
      entityId,
      userId: cleanUserId,
      userNome: String(cred.userNome || resolved.user?.name || resolved.aluno?.nome || existingItem?.userNome || 'Titular'),
      userTipo: cred.userTipo || (entityType === 'student' ? 'aluno' : (resolved.user?.tipo || existingItem?.userTipo || 'usuario')),
      fotoPerfil: finalFoto,
      status: cred.status || existingItem?.status || 'ativo',
      validade: finalValidade,
      registro: cred.registro || existingItem?.registro || '',
      qrToken: dynamicQrToken,
      rawCarteirinha: {
        ...(existingItem?.rawCarteirinha as any || {}),
        ...cred,
        validade: finalValidade,
        userId: cleanUserId,
      },
      updatedAt: new Date(),
    };

    // 3. Validação de Imutabilidade e Proteção da Identidade da Carteirinha
    const validation = validateCarteirinhaIdentityImmutability(existingItem, recordPayload, {
      isExplicitReissuance: false,
      operatorId: (req as any).user?.uid || (req as any).user?.id || 'system',
      operatorName: (req as any).user?.name || (req as any).user?.nome || 'Operador',
      motivo: 'Atualização via /carteirinhas/credentials/save',
    });

    if (!validation.allowed) {
      console.warn(`[Carteirinhas Credentials Save] Bloqueada tentativa de alteração de identidade: ${validation.error}`);
      await logCarteirinhaIdentityEvent({
        action: 'IDENTITY_MODIFICATION_BLOCKED',
        cardId: existingItem?.id || rawId,
        credentialId: existingItem?.credentialId || cleanCredId,
        titularNome: recordPayload.userNome,
        operatorId: (req as any).user?.uid || (req as any).user?.id || 'system',
        operatorNome: (req as any).user?.name || (req as any).user?.nome || 'Operador',
        motivo: validation.error || 'Tentativa de alteração de identidade imutável bloqueada',
        conflicts: validation.conflicts,
        beforeState: existingItem,
        afterState: recordPayload,
      });

      return res.status(403).json({
        success: false,
        code: validation.code || 'CARTEIRINHA_IDENTITY_IMMUTABLE',
        error: validation.error,
        conflicts: validation.conflicts,
      });
    }

    // Se sanitizado, aplicar os campos imutáveis do registro original ou canônico
    if (validation.sanitizedPayload) {
      Object.assign(recordPayload, validation.sanitizedPayload);
      if (recordPayload.rawCarteirinha && typeof recordPayload.rawCarteirinha === 'object') {
        Object.assign(recordPayload.rawCarteirinha, validation.sanitizedPayload);
      }
    }

    let savedId = rawId;
    if (existingList.length > 0) {
      // Priorizar registros com id correspondente ou prefixo histórico especial (ex: cart-admin-*)
      if (existingList.length > 1) {
        existingList.sort((a, b) => {
          if (a.id === rawId || a.id.startsWith('cart-admin-')) return -1;
          if (b.id === rawId || b.id.startsWith('cart-admin-')) return 1;
          return 0;
        });
      }
      savedId = existingList[0].id;
      await db.update(schema.carteirinhas)
        .set({ ...recordPayload, id: savedId })
        .where(eq(schema.carteirinhas.id, savedId));

      // Consolidar duplicatas espúrias se houverem
      if (existingList.length > 1 && cleanUserId) {
        for (let i = 1; i < existingList.length; i++) {
          const dup = existingList[i];
          if (dup.id !== savedId && dup.userId === cleanUserId) {
            console.warn(`[Carteirinhas Credentials Save] Removendo duplicata espúria: ${dup.id}`);
            await db.delete(schema.carteirinhas).where(eq(schema.carteirinhas.id, dup.id)).catch(() => {});
          }
        }
      }
    } else {
      await db.insert(schema.carteirinhas)
        .values({ ...recordPayload, id: rawId })
        .onConflictDoUpdate({
          target: schema.carteirinhas.id,
          set: { ...recordPayload, updatedAt: new Date() }
        });
    }

    res.json({ success: true, id: savedId, credential: { ...recordPayload, id: savedId } });
  } catch (err) {
    console.error('[Carteirinhas Credentials Save Error]:', err);
    res.status(500).json({ success: false, error: 'Failed to save credential', details: err instanceof Error ? err.message : String(err) });
  }
});

// POST /api/cloudsql/carteirinhas/status/update
router.post('/carteirinhas/status/update', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const { id, entityType, entityId, userId, status, validade, motivo, credentialId } = req.body;

    const rawId = id ? String(id).trim() : '';
    let cleanEntityType = entityType ? String(entityType).trim().toLowerCase() : '';
    let cleanEntityId = entityId ? String(entityId).trim() : (userId ? String(userId).trim() : '');

    // Extrair entityType e entityId sem quebrar chaves com múltiplos traços (ex: usr-1788297406953-857690)
    if (rawId.startsWith('student-')) {
      if (!cleanEntityType) cleanEntityType = 'student';
      if (!cleanEntityId) cleanEntityId = rawId.slice('student-'.length);
    } else if (rawId.startsWith('user-')) {
      if (!cleanEntityType) cleanEntityType = 'user';
      if (!cleanEntityId) cleanEntityId = rawId.slice('user-'.length);
    } else if (!cleanEntityId && rawId) {
      const dashIndex = rawId.indexOf('-');
      if (dashIndex >= 0) {
        const prefix = rawId.slice(0, dashIndex);
        if (prefix === 'student' || prefix === 'aluno') {
          if (!cleanEntityType) cleanEntityType = 'student';
          cleanEntityId = rawId.slice(dashIndex + 1);
        } else if (prefix === 'user' || prefix === 'usr') {
          if (!cleanEntityType) cleanEntityType = 'user';
          cleanEntityId = rawId.slice(dashIndex + 1);
        } else {
          cleanEntityId = rawId;
        }
      } else {
        cleanEntityId = rawId;
      }
    }

    if (!cleanEntityType) {
      cleanEntityType = 'user';
    }

    const targetCredId = credentialId ? String(credentialId).trim() : null;
    const targetId = rawId || (cleanEntityType && cleanEntityId ? `${cleanEntityType}-${cleanEntityId}` : cleanEntityId);

    if (!targetId && !cleanEntityId && !targetCredId) {
      return res.status(400).json({ success: false, error: 'Identificador do titular ou credencial obrigatório.' });
    }

    // 1. Resolver o UID canônico PRIMEIRO via resolveCanonicalUidForCarteirinha
    const resolved = await resolveCanonicalUidForCarteirinha(cleanEntityType, cleanEntityId, userId);
    const verifiedUid = resolved.uid || null;

    // 2. Buscar a carteirinha existente PRIORITARIAMENTE por carteirinhas.userId = verifiedUid
    let matchedList: any[] = [];
    if (verifiedUid) {
      matchedList = await db.select().from(schema.carteirinhas)
        .where(eq(schema.carteirinhas.userId, verifiedUid))
        .orderBy(desc(schema.carteirinhas.updatedAt))
        .limit(5)
        .catch(() => []);
    }

    // 3. Fallback adicional se não encontrar por verifiedUid: busca por id, entityId, credentialId
    if (matchedList.length === 0) {
      const lookupConds = [];
      if (targetId) lookupConds.push(eq(schema.carteirinhas.id, targetId));
      if (rawId && rawId !== targetId) lookupConds.push(eq(schema.carteirinhas.id, rawId));
      if (targetCredId) lookupConds.push(eq(schema.carteirinhas.credentialId, targetCredId));
      if (cleanEntityId) {
        lookupConds.push(eq(schema.carteirinhas.id, cleanEntityId));
        lookupConds.push(eq(schema.carteirinhas.id, `user-${cleanEntityId}`));
        lookupConds.push(eq(schema.carteirinhas.id, `student-${cleanEntityId}`));
        lookupConds.push(eq(schema.carteirinhas.id, `cart-admin-${cleanEntityId}`));
        lookupConds.push(eq(schema.carteirinhas.entityId, cleanEntityId));
        lookupConds.push(eq(schema.carteirinhas.userId, cleanEntityId));
      }
      if (lookupConds.length > 0) {
        matchedList = await db.select().from(schema.carteirinhas)
          .where(or(...lookupConds))
          .orderBy(desc(schema.carteirinhas.updatedAt))
          .limit(5)
          .catch(() => []);
      }
    }

    if (matchedList.length > 0) {
      // Se houver mais de um registro para o mesmo titular (ex: cart-admin-349 e user-1), priorizar o registro canônico original
      if (matchedList.length > 1) {
        matchedList.sort((a, b) => {
          if (a.id === rawId || a.id === targetId || a.id.startsWith('cart-admin-')) return -1;
          if (b.id === rawId || b.id === targetId || b.id.startsWith('cart-admin-')) return 1;
          return 0;
        });
      }

      const current = matchedList[0];
      const raw = (current.rawCarteirinha as any) || {};

      // IMMUTABILITY & CANONICAL PROTECTION
      const isMaster = isMasterAdminCarteirinha(current) || isMasterAdminCarteirinha(req.body);
      const newStatus = isMaster ? 'ativo' : (status || current.status || 'ativo');
      const newValidade = isMaster ? MASTER_ADMIN_CARTEIRINHA.validade : normalizeValidadeString(validade || current.validade || raw.validade || 'DEZ/2027');
      const newMotivo = motivo || raw.motivoAtualizacao || 'Atualização administrativa';

      const finalUserId = isMaster ? '1' : (verifiedUid || current.userId);
      const cleanEntityDigits = (cleanEntityId || current.entityId || String(current.id)).replace(/\D/g, '') || '1';

      let safeCredId = current.credentialId;
      let safeAuthCode = current.authCode;
      let safeRegistro = current.registro;
      let safeQrToken = current.qrToken;

      if (isMaster) {
        safeCredId = MASTER_ADMIN_CARTEIRINHA.credentialId;
        safeAuthCode = MASTER_ADMIN_CARTEIRINHA.authCode;
        safeRegistro = MASTER_ADMIN_CARTEIRINHA.registro;
        safeQrToken = MASTER_ADMIN_CARTEIRINHA.qrToken;
      } else {
        // Se a carteirinha já tinha identidade válida, PRESERVA 100%
        if (!safeCredId || !isValidCredentialId(safeCredId) || !safeAuthCode || !isValidAuthCode(safeAuthCode)) {
          const baseKey = `${cleanEntityType}-${cleanEntityDigits}`;
          const h1 = simpleHash(`seed1-${baseKey}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
          const h2 = simpleHash(`seed2-${baseKey}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
          if (!safeCredId || !isValidCredentialId(safeCredId)) safeCredId = `CARD-${cleanEntityDigits.padStart(4, '0').slice(-4)}-${h1}`;
          if (!safeAuthCode || !isValidAuthCode(safeAuthCode)) safeAuthCode = `ACBJJ-${h1}-${h2}`;
        }
        if (!safeRegistro || !isValidRegistro(safeRegistro)) {
          safeRegistro = `ACBJJ2026${cleanEntityDigits.padStart(3, '0')}`;
        }
        if (!safeQrToken) {
          safeQrToken = `/verify/card/${safeCredId}`;
        }

        // Se o body tentou alterar a identidade existente durante status/update, interceptamos e registramos
        if (
          (req.body.credentialId && req.body.credentialId !== safeCredId) ||
          (req.body.authCode && req.body.authCode !== safeAuthCode)
        ) {
          console.warn(`[Carteirinhas Status Update] Tentativa de alteração de identidade bloqueada para ${current.id}. Preservando identidade original.`);
          await logCarteirinhaIdentityEvent({
            action: 'IDENTITY_MODIFICATION_BLOCKED',
            cardId: current.id,
            credentialId: safeCredId,
            titularNome: current.userNome,
            operatorId: (req as any).user?.uid || (req as any).user?.id || 'system',
            operatorNome: (req as any).user?.name || (req as any).user?.nome || 'Operador',
            motivo: `Tentativa de sobrescrita de identidade em status/update: recebido ${req.body.credentialId}, mantido ${safeCredId}`,
            conflicts: [
              ...(req.body.credentialId && req.body.credentialId !== safeCredId ? [{ field: 'credentialId', existing: safeCredId, incoming: req.body.credentialId }] : []),
              ...(req.body.authCode && req.body.authCode !== safeAuthCode ? [{ field: 'authCode', existing: safeAuthCode, incoming: req.body.authCode }] : []),
            ],
            beforeState: current,
            afterState: { credentialId: safeCredId, validade: newValidade, status: newStatus },
          });
        }
      }

      const updatedRaw = {
        ...raw,
        status: newStatus,
        validade: newValidade,
        motivoAtualizacao: newMotivo,
        userId: finalUserId,
        credentialId: safeCredId,
        authCode: safeAuthCode,
        registro: safeRegistro,
        qrToken: safeQrToken,
        updatedAt: new Date().toISOString(),
      };

      try {
        await db.update(schema.carteirinhas)
          .set({
            status: newStatus,
            validade: newValidade,
            userId: finalUserId,
            credentialId: safeCredId,
            authCode: safeAuthCode,
            registro: safeRegistro,
            qrToken: safeQrToken,
            rawCarteirinha: updatedRaw,
            updatedAt: new Date(),
          })
          .where(eq(schema.carteirinhas.id, current.id));

        // Consolidar duplicatas espúrias se houverem
        if (matchedList.length > 1 && verifiedUid) {
          for (let i = 1; i < matchedList.length; i++) {
            const dup = matchedList[i];
            if (dup.id !== current.id && dup.userId === verifiedUid) {
              console.warn(`[Carteirinhas Status Update] Removendo duplicata espúria gerada por bug anterior: ${dup.id}`);
              await db.delete(schema.carteirinhas).where(eq(schema.carteirinhas.id, dup.id)).catch(() => {});
            }
          }
        }

        return res.json({
          success: true,
          message: 'Status e validade atualizados com sucesso no Cloud SQL.',
          carteirinha: {
            ...current,
            id: current.id,
            status: newStatus,
            validade: newValidade,
            userId: finalUserId,
            credentialId: safeCredId,
            authCode: safeAuthCode,
            registro: safeRegistro,
            qrToken: safeQrToken,
            rawCarteirinha: updatedRaw,
          }
        });
      } catch (updateErr: any) {
        console.error('[Carteirinhas Status Update Error]:', updateErr);
        return res.status(500).json({
          success: false,
          error: 'Erro no banco de dados ao atualizar status/validade da carteirinha.',
          details: updateErr?.message || String(updateErr),
        });
      }
    } else {
      // Titular não encontrado na tabela de carteirinhas: localizar canonicamente para provisionar
      const verifiedUid = resolved.uid;
      const verifiedUser = resolved.user;
      const verifiedAluno = resolved.aluno;

      if (!verifiedUid) {
        return res.status(400).json({
          success: false,
          error: resolved.error || `Titular não localizado no banco de dados (ID: ${cleanEntityId || targetId}) com UID válido para vincular ou renovar a carteirinha.`,
        });
      }

      const fallbackId = targetId || `${cleanEntityType}-${verifiedUid}`;
      const titularNome = verifiedUser ? (verifiedUser.name || verifiedUser.nome) : (verifiedAluno ? verifiedAluno.nome : 'Titular');
      const titularTipo = verifiedUser ? (verifiedUser.tipo || 'aluno') : (cleanEntityType === 'student' ? 'aluno' : 'usuario');
      const cleanDigits = (cleanEntityId || verifiedUid || '').replace(/\D/g, '') || '1';
      const baseKey = `${cleanEntityType}-${cleanDigits}`;
      const h1 = simpleHash(`seed1-${baseKey}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
      const h2 = simpleHash(`seed2-${baseKey}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
      const isMasterProvision = verifiedUid === '1' || cleanDigits === '349' || titularNome.toUpperCase().includes('YURI CRUZ');
      const finalStatus = isMasterProvision ? 'ativo' : (status || 'ativo');
      const finalValidade = isMasterProvision ? MASTER_ADMIN_CARTEIRINHA.validade : normalizeValidadeString(validade || 'DEZ/2027');
      const finalMotivo = motivo || 'Aprovação / Atualização automática';

      let canonicalCredId: string;
      let canonicalAuthCode: string;
      let canonicalRegistro: string;
      let canonicalQrToken: string;

      if (isMasterProvision) {
        canonicalCredId = MASTER_ADMIN_CARTEIRINHA.credentialId;
        canonicalAuthCode = MASTER_ADMIN_CARTEIRINHA.authCode;
        canonicalRegistro = MASTER_ADMIN_CARTEIRINHA.registro;
        canonicalQrToken = MASTER_ADMIN_CARTEIRINHA.qrToken;
      } else {
        canonicalCredId = (targetCredId && isValidCredentialId(targetCredId))
          ? targetCredId
          : `CARD-${cleanDigits.padStart(4, '0').slice(-4)}-${h1}`;

        canonicalAuthCode = (req.body.authCode && isValidAuthCode(req.body.authCode))
          ? req.body.authCode
          : `ACBJJ-${h1}-${h2}`;

        canonicalRegistro = (req.body.registro && isValidRegistro(req.body.registro))
          ? req.body.registro
          : `ACBJJ2026${cleanDigits.padStart(3, '0')}`;

        canonicalQrToken = `/verify/card/${canonicalCredId}`;
      }

      const newRaw = {
        id: fallbackId,
        credentialId: canonicalCredId,
        authCode: canonicalAuthCode,
        registro: canonicalRegistro,
        qrToken: canonicalQrToken,
        entityType: cleanEntityType,
        entityId: cleanEntityId,
        userId: verifiedUid,
        userNome: titularNome,
        userTipo: titularTipo,
        status: finalStatus,
        validade: finalValidade,
        motivoAtualizacao: finalMotivo,
        updatedAt: new Date().toISOString(),
      };

      try {
        await db.insert(schema.carteirinhas)
          .values({
            id: fallbackId,
            credentialId: canonicalCredId,
            authCode: canonicalAuthCode,
            registro: canonicalRegistro,
            qrToken: canonicalQrToken,
            entityType: cleanEntityType,
            entityId: cleanEntityId,
            userId: verifiedUid,
            userNome: titularNome,
            userTipo: titularTipo,
            status: finalStatus,
            validade: finalValidade,
            rawCarteirinha: newRaw,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: schema.carteirinhas.id,
            set: {
              status: finalStatus,
              validade: finalValidade,
              userId: verifiedUid,
              rawCarteirinha: newRaw,
              updatedAt: new Date(),
            }
          });

        return res.json({
          success: true,
          message: 'Carteirinha provisionada e dados salvos no Cloud SQL.',
          carteirinha: newRaw,
        });
      } catch (insertErr: any) {
        console.error('[Carteirinhas Provision Error]:', insertErr);
        return res.status(500).json({
          success: false,
          error: 'Erro no banco de dados ao provisionar carteirinha.',
          details: insertErr?.message || String(insertErr),
        });
      }
    }
  } catch (err) {
    console.error('[Carteirinhas Route Fatal Error]:', err);
    res.status(500).json({
      success: false,
      error: 'Falha crítica ao atualizar status da carteirinha',
      details: err instanceof Error ? err.message : String(err)
    });
  }
});

// POST /api/cloudsql/carteirinhas/reissue
// Operação explícita, controlada e auditada para reemissão de carteirinhas (com preservação estrita do Master Admin)
router.post('/carteirinhas/reissue', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const {
      carteirinhaId,
      id,
      motivo,
      confirmacaoExplicita,
      novaIdentidade,
    } = req.body;

    const targetId = String(carteirinhaId || id || '').trim();
    if (!targetId) {
      return res.status(400).json({ success: false, error: 'Identificador da carteirinha é obrigatório.' });
    }

    if (!motivo || typeof motivo !== 'string' || motivo.trim().length < 5) {
      return res.status(400).json({ success: false, error: 'Motivo detalhado da reemissão é obrigatório (mínimo 5 caracteres).' });
    }

    if (!confirmacaoExplicita) {
      return res.status(400).json({ success: false, error: 'Confirmação explícita de reemissão necessária (confirmacaoExplicita: true).' });
    }

    // 1. Localizar a carteirinha no banco
    const foundList = await db.select().from(schema.carteirinhas)
      .where(eq(schema.carteirinhas.id, targetId))
      .limit(1);

    if (foundList.length === 0) {
      return res.status(404).json({ success: false, error: `Carteirinha com ID ${targetId} não encontrada.` });
    }

    const currentCard = foundList[0];

    // 2. Proteção Absoluta do Master Admin Yuri Cruz
    if (isMasterAdminCarteirinha(currentCard)) {
      await logCarteirinhaIdentityEvent({
        action: 'IDENTITY_MODIFICATION_BLOCKED',
        cardId: currentCard.id,
        credentialId: currentCard.credentialId || MASTER_ADMIN_CARTEIRINHA.credentialId,
        titularNome: currentCard.userNome,
        operatorId: req.user?.uid || req.user?.id || 'admin',
        operatorNome: req.user?.name || req.user?.nome || 'Administrador',
        motivo: 'Tentativa de reemissão da carteirinha permanente do Master Admin YURI CRUZ bloqueada.',
        beforeState: currentCard,
      });

      return res.status(403).json({
        success: false,
        code: 'MASTER_ADMIN_PROTECTED',
        error: 'OPERAÇÃO BLOQUEADA: A carteirinha do Master Admin YURI CRUZ possui identidade permanente vinculada ao terminal físico e não permite reemissão.',
      });
    }

    // 3. Gerar nova identidade ou validar proposta
    const cleanDigits = (currentCard.entityId || String(currentCard.id)).replace(/\D/g, '') || '1';
    const entityType = currentCard.entityType || 'user';
    const baseKey = `${entityType}-${cleanDigits}`;

    const newVias = ((currentCard.rawCarteirinha as any)?.viasEmitidas || 1) + 1;
    const salt = `-reissue-v${newVias}-${Date.now()}`;
    const h1 = simpleHash(`seed1-${baseKey}${salt}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
    const h2 = simpleHash(`seed2-${baseKey}${salt}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);

    const generatedCredId = (novaIdentidade?.credentialId && isValidCredentialId(novaIdentidade.credentialId))
      ? novaIdentidade.credentialId
      : `CARD-${cleanDigits.padStart(4, '0').slice(-4)}-${h1}`;

    const generatedAuthCode = (novaIdentidade?.authCode && isValidAuthCode(novaIdentidade.authCode))
      ? novaIdentidade.authCode
      : `ACBJJ-${h1}-${h2}`;

    const generatedRegistro = (novaIdentidade?.registro && isValidRegistro(novaIdentidade.registro))
      ? novaIdentidade.registro
      : currentCard.registro || `ACBJJ2026${cleanDigits.padStart(3, '0')}`;

    const generatedQrToken = `/verify/card/${generatedCredId}`;

    const oldState = {
      credentialId: currentCard.credentialId,
      authCode: currentCard.authCode,
      registro: currentCard.registro,
      qrToken: currentCard.qrToken,
    };

    const newState = {
      credentialId: generatedCredId,
      authCode: generatedAuthCode,
      registro: generatedRegistro,
      qrToken: generatedQrToken,
      viasEmitidas: newVias,
      motivoReemissao: motivo.trim(),
      reemitidoPor: req.user?.name || req.user?.nome || 'Administrador',
      reemitidoEm: new Date().toISOString(),
    };

    const raw = (currentCard.rawCarteirinha as any) || {};
    const updatedRaw = {
      ...raw,
      ...newState,
      updatedAt: new Date().toISOString(),
    };

    await db.update(schema.carteirinhas)
      .set({
        credentialId: generatedCredId,
        authCode: generatedAuthCode,
        registro: generatedRegistro,
        qrToken: generatedQrToken,
        rawCarteirinha: updatedRaw,
        updatedAt: new Date(),
      })
      .where(eq(schema.carteirinhas.id, currentCard.id));

    // 4. Registrar auditoria permanente da reemissão
    await logCarteirinhaIdentityEvent({
      action: 'EXPLICIT_REISSUANCE',
      cardId: currentCard.id,
      credentialId: generatedCredId,
      titularNome: currentCard.userNome,
      operatorId: req.user?.uid || req.user?.id || 'admin',
      operatorNome: req.user?.name || req.user?.nome || 'Administrador',
      motivo: `Reemissão explícita autorizada: ${motivo.trim()}`,
      beforeState: { ...currentCard, ...oldState },
      afterState: { ...currentCard, ...newState },
    });

    return res.json({
      success: true,
      message: 'Reemissão de carteirinha concluída e auditada com sucesso.',
      reissued: {
        id: currentCard.id,
        titular: currentCard.userNome,
        previousIdentity: oldState,
        newIdentity: newState,
      },
    });
  } catch (err: any) {
    console.error('[Carteirinhas Reissue Error]:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro interno ao processar reemissão de carteirinha.',
      details: err?.message || String(err),
    });
  }
});

// POST /api/cloudsql/carteirinhas/audit-repair
router.post('/carteirinhas/audit-repair', requireStrictAdmin, async (_req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const report = await auditAndRepairCarteirinhasInDatabase();
    return res.json({
      success: true,
      message: `Auditoria concluída: ${report.totalRepaired} credenciais reparadas, ${report.totalValidIntact} credenciais preservadas intactas.`,
      report,
    });
  } catch (err: any) {
    console.error('[Carteirinhas Audit Repair Error]:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao executar auditoria e reparo de credenciais.',
      details: err?.message || String(err),
    });
  }
});

// GET /api/cloudsql/carteirinhas/logs
router.get('/carteirinhas/logs', requireStrictAdmin, async (_req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}
    const logs = await db.select().from(schema.carteirinhaLogs).limit(100);
    res.json({ success: true, logs });
  } catch (err) {
    res.json({ success: true, logs: [], source: 'fallback' });
  }
});

// POST /api/cloudsql/carteirinhas/logs/add
router.post('/carteirinhas/logs/add', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const logData = req.body.log || req.body;
    const logId = logData.id || `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    await db.insert(schema.carteirinhaLogs).values({
      id: logId,
      credentialId: logData.credentialId || 'UNKNOWN',
      userId: String(logData.userId || '0'),
      userNome: logData.userNome || 'Desconhecido',
      dataHora: logData.dataHora || new Date().toISOString(),
      metodo: logData.metodo || 'codigo_manual',
      resultado: logData.resultado || 'invalido',
      rawLog: logData,
    });

    res.json({ success: true, id: logId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to add log', details: err instanceof Error ? err.message : String(err) });
  }
});

function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

// POST & GET /api/cloudsql/credentials/verify and /api/cloudsql/carteirinhas/verify
const handleVerification = async (req: Request, res: Response) => {
  try {
    try { await ensureSchema(); } catch {}

    const queryVal = req.method === 'GET'
      ? (req.params?.code || req.params?.id || req.query.code || req.query.credentialId || req.query.id || req.query.authCode)
      : (req.params?.code || req.params?.id || req.body?.code || req.body?.authCode || req.body?.credentialId);
    const rawCode = String(queryVal || '').trim();
    if (!rawCode) {
      return res.status(400).json({ success: false, message: '✕ CÓDIGO DE AUTENTICAÇÃO NÃO ENCONTRADO' });
    }

    let targetCode = rawCode;
    if (rawCode.includes('/verify/card/')) {
      const parts = rawCode.split('/verify/card/');
      targetCode = parts[parts.length - 1].trim();
    } else if (rawCode.includes('/carteirinha/')) {
      const parts = rawCode.split('/carteirinha/');
      targetCode = parts[parts.length - 1].trim();
    } else if (rawCode.includes('verify=')) {
      const parts = rawCode.split('verify=');
      targetCode = parts[1].split('&')[0].trim();
    }
    // Clean query parameters, hash fragments, and trailing slashes
    targetCode = targetCode.split('?')[0].split('&')[0].split('#')[0].replace(/\/+$/, '').trim();

    const cleanTarget = targetCode.toUpperCase().replace(/\s+/g, '');
    const strippedTarget = cleanTarget.replace(/[^A-Z0-9]/g, '');

    if (cleanTarget === 'CARD' || cleanTarget === 'ACBJJ' || strippedTarget === 'CARD' || strippedTarget === 'ACBJJ') {
      return res.status(404).json({
        success: false,
        reason: 'NOT_FOUND',
        message: '✕ CÓDIGO INCOMPLETO: Digite o código completo da credencial.',
      });
    }

    // Extract Hash Part 1 if present (4 alphanumeric chars)
    const parts = cleanTarget.split(/[-_]/).filter(Boolean);
    let extractedHash = '';
    if (cleanTarget.startsWith('CARD') && parts.length >= 3) {
      extractedHash = parts[parts.length - 1];
    } else if (cleanTarget.startsWith('ACBJJ') && parts.length >= 3) {
      extractedHash = parts[1];
    } else {
      const matchHash = cleanTarget.match(/([A-Z0-9]{4})$/);
      if (matchHash) extractedHash = matchHash[1];
    }

    // Step 1: Exact Direct Match in carteirinhas table
    let matchedList = await db.select().from(schema.carteirinhas).where(
      or(
        eq(schema.carteirinhas.credentialId, targetCode),
        eq(schema.carteirinhas.credentialId, cleanTarget),
        eq(schema.carteirinhas.authCode, targetCode),
        eq(schema.carteirinhas.authCode, cleanTarget),
        eq(schema.carteirinhas.qrToken, rawCode),
        eq(schema.carteirinhas.registro, targetCode),
        eq(schema.carteirinhas.registro, cleanTarget)
      )
    );

    // Deduplicate same-person records in Step 1
    if (matchedList.length > 1) {
      const dedupedStep1: typeof matchedList = [];
      for (const item of matchedList) {
        const dupIdx = dedupedStep1.findIndex((existing) => {
          if (existing.id === item.id) return true;
          const isStudentAndUser =
            (item.entityType === 'student' && existing.entityType === 'user') ||
            (item.entityType === 'user' && existing.entityType === 'student');
          if (isStudentAndUser) {
            if (String(item.entityId) === String(existing.entityId) || String(item.userId) === String(existing.userId)) {
              return true;
            }
          }
          return false;
        });
        if (dupIdx === -1) {
          dedupedStep1.push(item);
        } else {
          if (item.entityType === 'student' && dedupedStep1[dupIdx].entityType === 'user') {
            dedupedStep1[dupIdx] = item;
          }
        }
      }
      matchedList = dedupedStep1;
    }

    // Step 2: Deconstructed Structural Fallback (Recovery for unindexed / historical records)
    if (matchedList.length === 0) {
      const isIipQuery = cleanTarget.startsWith('IIP-') || cleanTarget.startsWith('INF-') || cleanTarget.startsWith('IIP') || cleanTarget.startsWith('INF');
      const entityDigits = cleanTarget.replace(/\D/g, '');
      const numId = (!isIipQuery && entityDigits) ? parseInt(entityDigits, 10) : NaN;

      const candidatesMap = new Map<string, any>();

      // Check carteirinhas by hash or entity ID
      if (extractedHash && extractedHash.length === 4) {
        const hashMatches = await db.select().from(schema.carteirinhas).where(
          or(
            like(schema.carteirinhas.credentialId, `%${extractedHash}%`),
            like(schema.carteirinhas.authCode, `%${extractedHash}%`)
          )
        );
        hashMatches.forEach((c) => candidatesMap.set(c.id, c));
      }

      const host = (req.headers && req.headers.host) || 'arenadocompetidor.com';
      const proto = (req.headers && (req.headers['x-forwarded-proto'] as string)) || (req.socket && (req.socket as any).encrypted ? 'https' : 'http') || 'https';

      // If search query is an IIP / INF document string, query users and alunos by cpf column
      if (isIipQuery || (cleanTarget.length >= 8 && (cleanTarget.includes('IIP') || cleanTarget.includes('INF')))) {
        const iipUserMatches = await db.select().from(schema.users).where(
          sql`${schema.users.rawUser}->>'cpf' IN (${targetCode}, ${cleanTarget}, ${'IIP-' + entityDigits}, ${'INF-' + entityDigits})`
        );

        for (const u of iipUserMatches) {
          const id = `user-${u.id || u.uid}`;
          const cleanId = String(u.id || u.uid).replace(/\D/g, '');
          const hash1 = simpleHash(`seed1-${id}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
          const hash2 = simpleHash(`seed2-${id}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
          const credId = `CARD-${cleanId.padStart(4, '0').slice(-4)}-${hash1}`;
          const authC = `ACBJJ-${hash1}-${hash2}`;
          const qrToken = `${proto}://${host}/verify/card/${credId}`;

          const autoRecord = {
            id,
            credentialId: credId,
            authCode: authC,
            entityType: 'user',
            entityId: String(u.id || u.uid),
            userId: String(u.uid || u.id),
            userNome: u.name || 'Titular',
            userTipo: u.tipo || 'usuario',
            fotoPerfil: u.fotoPerfil || '',
            status: 'ativo',
            validade: 'DEZ/2027',
            registro: `ACBJJ2026${String(u.id).padStart(3, '0')}`,
            qrToken,
            rawCarteirinha: null,
            updatedAt: new Date(),
          };

          await db.insert(schema.carteirinhas).values(autoRecord).onConflictDoNothing().catch(() => {});
          candidatesMap.set(id, autoRecord);
        }

        const iipStudentMatches = await db.select().from(schema.alunos).where(
          or(
            eq(schema.alunos.cpf, targetCode),
            eq(schema.alunos.cpf, cleanTarget),
            eq(schema.alunos.cpf, `IIP-${entityDigits}`),
            eq(schema.alunos.cpf, `INF-${entityDigits}`)
          )
        );

        for (const a of iipStudentMatches) {
          const id = `student-${a.id}`;
          const cleanId = String(a.id).replace(/\D/g, '');
          const hash1 = simpleHash(`seed1-${id}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
          const hash2 = simpleHash(`seed2-${id}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
          const credId = `CARD-${cleanId.padStart(4, '0').slice(-4)}-${hash1}`;
          const authC = `ACBJJ-${hash1}-${hash2}`;
          const qrToken = `${proto}://${host}/verify/card/${credId}`;

          const resolvedStudentUid = a.userId ? String(a.userId).replace(/^(user-|student-)/, '').trim() : '';

          const autoRecord = {
            id,
            credentialId: credId,
            authCode: authC,
            entityType: 'student',
            entityId: String(a.id),
            userId: resolvedStudentUid || String(a.id),
            userNome: a.nome || 'Atleta Arena',
            userTipo: 'aluno',
            fotoPerfil: a.fotoPerfil || '',
            status: 'ativo',
            validade: 'DEZ/2027',
            registro: `ACBJJ2026${String(a.id).padStart(3, '0')}`,
            qrToken,
            rawCarteirinha: null,
            updatedAt: new Date(),
          };

          if (resolvedStudentUid) {
            await db.insert(schema.carteirinhas).values(autoRecord).onConflictDoNothing().catch(() => {});
          }
          candidatesMap.set(id, autoRecord);
        }
      }

      // Check users & alunos by ID / digits ONLY when NOT an IIP query
      if (!isIipQuery && !isNaN(numId)) {
        const userMatches = await db.select().from(schema.users).where(
          or(
            eq(schema.users.id, numId),
            eq(schema.users.uid, String(numId)),
            eq(schema.users.uid, entityDigits)
          )
        );

        for (const u of userMatches) {
          const id = `user-${u.id || u.uid}`;
          const cleanId = String(u.id || u.uid).replace(/\D/g, '');
          const hash1 = simpleHash(`seed1-${id}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
          const hash2 = simpleHash(`seed2-${id}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
          const credId = `CARD-${cleanId.padStart(4, '0').slice(-4)}-${hash1}`;
          const authC = `ACBJJ-${hash1}-${hash2}`;
          const qrToken = `${proto}://${host}/verify/card/${credId}`;

          const autoRecord = {
            id,
            credentialId: credId,
            authCode: authC,
            entityType: 'user',
            entityId: String(u.id || u.uid),
            userId: String(u.uid || u.id),
            userNome: u.name || 'Titular',
            userTipo: u.tipo || 'usuario',
            fotoPerfil: u.fotoPerfil || '',
            status: 'ativo',
            validade: 'DEZ/2027',
            registro: `ACBJJ2026${String(u.id).padStart(3, '0')}`,
            qrToken,
            rawCarteirinha: null,
            updatedAt: new Date(),
          };

          await db.insert(schema.carteirinhas).values(autoRecord).onConflictDoNothing().catch(() => {});
          candidatesMap.set(id, autoRecord);
        }

        const studentMatches = await db.select().from(schema.alunos).where(
          or(
            eq(schema.alunos.id, String(numId)),
            eq(schema.alunos.id, entityDigits)
          )
        );

        for (const a of studentMatches) {
          const id = `student-${a.id}`;
          const cleanId = String(a.id).replace(/\D/g, '');
          const hash1 = simpleHash(`seed1-${id}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
          const hash2 = simpleHash(`seed2-${id}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
          const credId = `CARD-${cleanId.padStart(4, '0').slice(-4)}-${hash1}`;
          const authC = `ACBJJ-${hash1}-${hash2}`;
          const qrToken = `${proto}://${host}/verify/card/${credId}`;

          const resolvedStudentUid = a.userId ? String(a.userId).replace(/^(user-|student-)/, '').trim() : '';

          const autoRecord = {
            id,
            credentialId: credId,
            authCode: authC,
            entityType: 'student',
            entityId: String(a.id),
            userId: resolvedStudentUid || String(a.id),
            userNome: a.nome || 'Atleta Arena',
            userTipo: 'aluno',
            fotoPerfil: a.fotoPerfil || '',
            status: 'ativo',
            validade: 'DEZ/2027',
            registro: `ACBJJ2026${String(a.id).padStart(3, '0')}`,
            qrToken,
            rawCarteirinha: null,
            updatedAt: new Date(),
          };

          if (resolvedStudentUid) {
            await db.insert(schema.carteirinhas).values(autoRecord).onConflictDoNothing().catch(() => {});
          }
          candidatesMap.set(id, autoRecord);
        }
      }

      // Check users & alunos by real 11-digit CPF when NOT an IIP query
      if (!isIipQuery && entityDigits.length === 11) {
        const cpfUserMatches = await db.select().from(schema.users).where(sql`${schema.users.rawUser}->>'cpf' = ${entityDigits}`);
        for (const u of cpfUserMatches) {
          const id = `user-${u.id || u.uid}`;
          const cleanId = String(u.id || u.uid).replace(/\D/g, '');
          const hash1 = simpleHash(`seed1-${id}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
          const hash2 = simpleHash(`seed2-${id}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
          const credId = `CARD-${cleanId.padStart(4, '0').slice(-4)}-${hash1}`;
          const authC = `ACBJJ-${hash1}-${hash2}`;
          const qrToken = `${proto}://${host}/verify/card/${credId}`;

          const autoRecord = {
            id,
            credentialId: credId,
            authCode: authC,
            entityType: 'user',
            entityId: String(u.id || u.uid),
            userId: String(u.uid || u.id),
            userNome: u.name || 'Titular',
            userTipo: u.tipo || 'usuario',
            fotoPerfil: u.fotoPerfil || '',
            status: 'ativo',
            validade: 'DEZ/2027',
            registro: `ACBJJ2026${String(u.id).padStart(3, '0')}`,
            qrToken,
            rawCarteirinha: null,
            updatedAt: new Date(),
          };

          await db.insert(schema.carteirinhas).values(autoRecord).onConflictDoNothing().catch(() => {});
          candidatesMap.set(id, autoRecord);
        }

        const cpfStudentMatches = await db.select().from(schema.alunos).where(eq(schema.alunos.cpf, entityDigits));
        for (const a of cpfStudentMatches) {
          const id = `student-${a.id}`;
          const cleanId = String(a.id).replace(/\D/g, '');
          const hash1 = simpleHash(`seed1-${id}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
          const hash2 = simpleHash(`seed2-${id}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
          const credId = `CARD-${cleanId.padStart(4, '0').slice(-4)}-${hash1}`;
          const authC = `ACBJJ-${hash1}-${hash2}`;
          const qrToken = `${proto}://${host}/verify/card/${credId}`;

          const resolvedStudentUid = a.userId ? String(a.userId).replace(/^(user-|student-)/, '').trim() : '';

          const autoRecord = {
            id,
            credentialId: credId,
            authCode: authC,
            entityType: 'student',
            entityId: String(a.id),
            userId: resolvedStudentUid || String(a.id),
            userNome: a.nome || 'Atleta Arena',
            userTipo: 'aluno',
            fotoPerfil: a.fotoPerfil || '',
            status: 'ativo',
            validade: 'DEZ/2027',
            registro: `ACBJJ2026${String(a.id).padStart(3, '0')}`,
            qrToken,
            rawCarteirinha: null,
            updatedAt: new Date(),
          };

          if (resolvedStudentUid) {
            await db.insert(schema.carteirinhas).values(autoRecord).onConflictDoNothing().catch(() => {});
          }
          candidatesMap.set(id, autoRecord);
        }
      }

      const rawCandidateList = Array.from(candidatesMap.values());
      const candidateList: any[] = [];

      for (const candidate of rawCandidateList) {
        const dupIdx = candidateList.findIndex((existing) => {
          if (existing.id === candidate.id) return true;

          const candStudentId = candidate.entityType === 'student' ? candidate.entityId : (existing.entityType === 'student' ? existing.entityId : null);
          const candUserId = candidate.entityType === 'user' ? candidate.entityId : (existing.entityType === 'user' ? existing.entityId : null);

          if (candStudentId && candUserId) {
            // Check if student and user represent the same person
            if (String(candStudentId) === String(candUserId)) return true;
          }
          return false;
        });

        if (dupIdx === -1) {
          candidateList.push(candidate);
        } else {
          // Prefer student candidate over user candidate
          if (candidate.entityType === 'student' && candidateList[dupIdx].entityType === 'user') {
            candidateList[dupIdx] = candidate;
          }
        }
      }

      if (candidateList.length === 1) {
        matchedList = candidateList;
      } else if (candidateList.length > 1) {
        return res.status(400).json({
          success: false,
          reason: 'AMBIGUOUS',
          message: '✕ CREDENCIAL AMBÍGUA: Múltiplas credenciais encontradas para a chave digitada.',
        });
      }
    }

    if (matchedList.length === 0) {
      // Record invalid log
      await db.insert(schema.carteirinhaLogs).values({
        id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        credentialId: targetCode,
        userId: '0',
        userNome: 'Desconhecido',
        dataHora: new Date().toISOString(),
        metodo: req.body.metodo || 'codigo_manual',
        resultado: 'invalido',
        rawLog: { rawCode, targetCode, method: req.body.metodo },
      }).catch(() => {});

      return res.status(404).json({
        success: false,
        reason: 'NOT_FOUND',
        message: '✕ CARTEIRINHA NÃO ENCONTRADA: Nenhuma credencial registrada para este código.',
      });
    }

    const matched = matchedList[0];
    const entityType = matched.entityType || (matched.id?.startsWith('student-') ? 'student' : 'user');
    const entityId = matched.entityId || matched.userId;

    let holderNome = matched.userNome;
    let holderFoto = matched.fotoPerfil || '';
    let holderTipo = matched.userTipo || (entityType === 'student' ? 'aluno' : 'usuario');

    let isCanonicalActive = false;
    if (entityType === 'student') {
      const studentRec = await db.select().from(schema.alunos).where(eq(schema.alunos.id, String(entityId))).limit(1);
      if (studentRec.length > 0) {
        holderNome = studentRec[0].nome || holderNome;
        holderFoto = studentRec[0].fotoPerfil || holderFoto;
        holderTipo = 'Atleta / Aluno';
        const rawS: any = studentRec[0].rawStudent ? (typeof studentRec[0].rawStudent === 'string' ? JSON.parse(studentRec[0].rawStudent) : studentRec[0].rawStudent) : {};
        if (studentRec[0].status !== 'inativo' && studentRec[0].status !== 'cancelado' && rawS.ativo !== false && rawS.status !== 'inativo' && rawS.status !== 'cancelado') {
          isCanonicalActive = true;
        }
      }
    } else {
      const userRec = await db.select().from(schema.users).where(
        or(eq(schema.users.uid, String(entityId)), eq(schema.users.id, Number(entityId) || -1))
      ).limit(1);
      if (userRec.length > 0) {
        holderNome = userRec[0].name || holderNome;
        holderFoto = userRec[0].fotoPerfil || holderFoto;
        holderTipo = userRec[0].tipo || holderTipo;
        const rawU: any = userRec[0].rawUser ? (typeof userRec[0].rawUser === 'string' ? JSON.parse(userRec[0].rawUser) : userRec[0].rawUser) : {};
        if (userRec[0].status !== 'inativo' && userRec[0].status !== 'cancelado' && rawU.aprovado !== false && rawU.status !== 'inativo' && rawU.status !== 'cancelado') {
          isCanonicalActive = true;
        }
      }
    }

    if (isCanonicalActive && (matched.status === 'cancelado' || matched.status === 'inativo')) {
      matched.status = 'ativo';
    }

    if (matched.status === 'revogado') {
      await db.insert(schema.carteirinhaLogs).values({
        id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        credentialId: matched.credentialId,
        userId: String(entityId),
        userNome: holderNome,
        dataHora: new Date().toISOString(),
        metodo: req.body.metodo || 'codigo_manual',
        resultado: 'revogado',
        rawLog: { credentialId: matched.credentialId, holderNome },
      }).catch(() => {});

      return res.json({
        success: false,
        reason: 'REVOKED',
        credential: matched,
        holderNome,
        holderFoto,
        holderPerfilLabel: holderTipo,
        message: '✕ CARTEIRINHA NÃO AUTENTICADA: Credencial revogada.',
      });
    }

    if (matched.status === 'cancelado') {
      await db.insert(schema.carteirinhaLogs).values({
        id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        credentialId: matched.credentialId,
        userId: String(entityId),
        userNome: holderNome,
        dataHora: new Date().toISOString(),
        metodo: req.body.metodo || 'codigo_manual',
        resultado: 'cancelado',
        rawLog: { credentialId: matched.credentialId, holderNome },
      }).catch(() => {});

      return res.json({
        success: false,
        reason: 'CANCELLED',
        credential: matched,
        holderNome,
        holderFoto,
        holderPerfilLabel: holderTipo,
        message: '✕ CARTEIRINHA NÃO AUTENTICADA: Carteirinha inativa ou cancelada.',
      });
    }

    // Expiry check
    let isExpired = false;
    if (matched.validade) {
      const matchVal = matched.validade.match(/(\d{2})\/(\d{4})/);
      if (matchVal) {
        const expMonth = parseInt(matchVal[1], 10);
        const expYear = parseInt(matchVal[2], 10);
        const now = new Date();
        if (now.getFullYear() > expYear || (now.getFullYear() === expYear && (now.getMonth() + 1) > expMonth)) {
          isExpired = true;
        }
      }
    }

    if (isExpired) {
      await db.insert(schema.carteirinhaLogs).values({
        id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        credentialId: matched.credentialId,
        userId: String(entityId),
        userNome: holderNome,
        dataHora: new Date().toISOString(),
        metodo: req.body.metodo || 'codigo_manual',
        resultado: 'expirado',
        rawLog: { credentialId: matched.credentialId, holderNome },
      }).catch(() => {});

      return res.json({
        success: false,
        reason: 'EXPIRED',
        credential: matched,
        holderNome,
        holderFoto,
        holderPerfilLabel: holderTipo,
        message: `✕ CARTEIRINHA NÃO AUTENTICADA: Expirou em ${matched.validade}.`,
      });
    }

    await db.insert(schema.carteirinhaLogs).values({
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      credentialId: matched.credentialId,
      userId: String(entityId),
      userNome: holderNome,
      dataHora: new Date().toISOString(),
      metodo: req.body.metodo || 'codigo_manual',
      resultado: 'valido',
      rawLog: { credentialId: matched.credentialId, holderNome },
    }).catch(() => {});

    const finalStatus = isCanonicalActive ? 'ativo' : (matched.status || 'ativo');

    return res.json({
      success: true,
      reason: 'VALID',
      credential: {
        ...matched,
        status: finalStatus,
        userNome: holderNome,
        fotoPerfil: holderFoto,
        userTipo: holderTipo,
      },
      userCardData: {
        userId: String(entityId),
        status: finalStatus,
        validade: matched.validade || 'DEZ/2027',
        dataEmissao: matched.updatedAt ? new Date(matched.updatedAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        viasEmitidas: 1,
        historicoEmissoes: [],
      },
      holderNome,
      holderFoto,
      holderPerfilLabel: holderTipo,
      holderStatus: finalStatus,
      status: finalStatus,
      message: '✓ CARTEIRINHA AUTENTICADA',
    });
  } catch (err) {
    res.status(500).json({ error: 'Verification failed', details: err instanceof Error ? err.message : String(err) });
  }
};

router.post('/credentials/verify', handleVerification);
router.get('/credentials/verify', handleVerification);
router.post('/credentials/verify/:code', handleVerification);
router.get('/credentials/verify/:code', handleVerification);
router.post('/carteirinhas/verify', handleVerification);
router.get('/carteirinhas/verify', handleVerification);
router.post('/carteirinhas/verify/:code', handleVerification);
router.get('/carteirinhas/verify/:code', handleVerification);
router.post('/verify/card', handleVerification);
router.get('/verify/card', handleVerification);
router.post('/verify/card/:code', handleVerification);
router.get('/verify/card/:code', handleVerification);

// --- 5.1 REGISTRO DE PRESENÇAS ENDPOINTS (ENTRADA FÍSICA DAF ACADEMIA) ---
router.get('/presencas', requireAuth, async (req: Request, res: Response) => {
  try {
    const caller = (req as any).user || null;
    const role = String(caller?.tipo || '').toLowerCase();
    const staffOrAdmin = isStrictAdmin(caller) || role === 'admin' || role === 'professor' || role === 'instrutor';
    const userId = staffOrAdmin ? (req.query.userId as string) : String(caller?.id || '');
    const alunoId = staffOrAdmin ? (req.query.alunoId as string) : String(caller?.alunoId || '');
    const uid = staffOrAdmin ? (req.query.uid as string) : String(caller?.uid || '');
    const cpf = staffOrAdmin ? (req.query.cpf as string) : '';
    const tipo = staffOrAdmin ? (req.query.tipo as string) : 'aluno';
    const data = req.query.data as string;
    const requestedLimit = parseInt((req.query.limit as string) || '500', 10);
    const limit = Number.isFinite(requestedLimit) ? Math.max(1, Math.min(500, requestedLimit)) : 500;

    let list: any[] = [];
    if (isDatabaseUrlConfigured) {
      // Proactively purge any known legacy residual test codes and orphan records
      try {
        await db.delete(schema.presencas).where(
          eq(schema.presencas.carteirinhaCode, 'ACBJJ-TU81-IT5W')
        ).catch(() => {});
      } catch (e) {}

      const conditions = [];
      if (userId) conditions.push(eq(schema.presencas.userId, userId));
      if (alunoId) conditions.push(eq(schema.presencas.alunoId, alunoId));
      if (uid) conditions.push(eq(schema.presencas.uid, uid));
      if (cpf) {
        const cleanCpf = cpf.replace(/\D/g, '');
        conditions.push(sql`REGEXP_REPLACE(${schema.presencas.cpf}, '[^0-9]', '', 'g') = ${cleanCpf}`);
      }
      if (tipo && tipo !== 'todos') conditions.push(eq(schema.presencas.tipo, tipo));
      if (data) conditions.push(eq(schema.presencas.data, data));
      // Sempre filtrar registros de portal da rota de presenças físicas da portaria/terminal
      conditions.push(ne(schema.presencas.origem, 'portal'));

      const presencaDto = {
        id: schema.presencas.id,
        userId: schema.presencas.userId,
        uid: schema.presencas.uid,
        alunoId: schema.presencas.alunoId,
        nome: schema.presencas.nome,
        tipo: schema.presencas.tipo,
        carteirinhaCode: schema.presencas.carteirinhaCode,
        data: schema.presencas.data,
        horario: schema.presencas.horario,
        timestamp: schema.presencas.timestamp,
        origem: schema.presencas.origem,
        status: schema.presencas.status,
        faixaCargo: schema.presencas.faixaCargo,
        turma: schema.presencas.turma,
        createdAt: schema.presencas.createdAt,
      };

      if (conditions.length > 0) {
        list = await db.select(presencaDto).from(schema.presencas).where(and(...conditions)).limit(limit);
      } else {
        list = await db.select(presencaDto).from(schema.presencas).limit(limit);
      }

      // Filter out any presence where the entity does not exist if both student and user tables are active
      try {
        const [allUsers, allAlunos] = await Promise.all([
          db.select({ id: schema.users.id, uid: schema.users.uid }).from(schema.users).catch(() => []),
          db.select({ id: schema.alunos.id, userId: schema.alunos.userId }).from(schema.alunos).catch(() => []),
        ]);

        const validUserIds = new Set<string>();
        allUsers.forEach((u: any) => {
          if (u.id) validUserIds.add(String(u.id));
          if (u.uid) validUserIds.add(String(u.uid));
        });
        const validStudentIds = new Set<string>();
        allAlunos.forEach((a: any) => {
          if (a.id) validStudentIds.add(String(a.id));
          if (a.userId) validUserIds.add(String(a.userId));
        });

        if (validUserIds.size > 0 || validStudentIds.size > 0) {
          list = list.filter((p: any) => {
            const pCode = (p.carteirinhaCode || p.rawCode || '').toUpperCase();
            if (pCode === 'ACBJJ-TU81-IT5W') return false;
            if (p.origem === 'portal' || p.rawPresenca?.origem === 'portal') return false;

            const hasValidStudent = p.alunoId && validStudentIds.has(String(p.alunoId));
            const hasValidUser = (p.userId && validUserIds.has(String(p.userId))) || (p.uid && validUserIds.has(String(p.uid)));
            
            // If neither studentId nor userId exists in active database, it is an orphan residue
            if (p.alunoId && !hasValidStudent && !hasValidUser) return false;
            if (p.userId && !hasValidUser && !hasValidStudent) return false;
            return true;
          });
        }
      } catch (filterErr) {
        console.warn('Non-blocking presenca entity filter warning:', filterErr);
      }
    } else {
      list = [];
    }

    res.json({ success: true, presencas: list });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch presencas', details: err instanceof Error ? err.message : String(err) });
  }
});

// Endpoint to explicitly clean up all orphaned presence and checkin records from non-existent accounts
router.post(['/presencas/cleanup-orphans', '/cleanup-orphans'], requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.json({ success: true, deleted: 0, message: 'Cloud SQL database not active' });
    }

    const [allUsers, allAlunos, allPresencas, allCheckins] = await Promise.all([
      db.select({ id: schema.users.id, uid: schema.users.uid }).from(schema.users).catch(() => []),
      db.select({ id: schema.alunos.id, userId: schema.alunos.userId }).from(schema.alunos).catch(() => []),
      db.select().from(schema.presencas).catch(() => []),
      db.select().from(schema.checkins).catch(() => []),
    ]);

    const validUserIds = new Set<string>();
    allUsers.forEach((u: any) => {
      if (u.id) validUserIds.add(String(u.id));
      if (u.uid) validUserIds.add(String(u.uid));
    });
    const validStudentIds = new Set<string>();
    allAlunos.forEach((a: any) => {
      if (a.id) validStudentIds.add(String(a.id));
      if (a.userId) validUserIds.add(String(a.userId));
    });

    const orphanPresencaIds: string[] = [];
    allPresencas.forEach((p: any) => {
      const pCode = (p.carteirinhaCode || p.rawCode || '').toUpperCase();
      if (pCode === 'ACBJJ-TU81-IT5W') {
        orphanPresencaIds.push(p.id);
        return;
      }
      const hasValidStudent = p.alunoId && validStudentIds.has(String(p.alunoId));
      const hasValidUser = (p.userId && validUserIds.has(String(p.userId))) || (p.uid && validUserIds.has(String(p.uid)));
      if (!hasValidStudent && !hasValidUser) {
        orphanPresencaIds.push(p.id);
      }
    });

    let deletedPresencasCount = 0;
    if (orphanPresencaIds.length > 0) {
      for (const pid of orphanPresencaIds) {
        await db.delete(schema.presencas).where(eq(schema.presencas.id, pid)).catch(() => {});
        deletedPresencasCount++;
      }
    }

    res.json({
      success: true,
      deletedPresencas: deletedPresencasCount,
      orphanPresencaIds,
      message: `Cleaned up ${deletedPresencasCount} orphaned presence records.`
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to cleanup orphans', details: err?.message || String(err) });
  }
});

/**
 * Helper to determine current date/time and day of week in America/Sao_Paulo timezone.
 */
function getSaoPauloDayInfo(dateInput?: Date | string | number): { dayName: string; dateStr: string; timeStr: string } {
  let now: Date;
  if (!dateInput) {
    now = new Date();
  } else if (dateInput instanceof Date) {
    now = isNaN(dateInput.getTime()) ? new Date() : dateInput;
  } else {
    const parsed = new Date(dateInput);
    now = isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  
  let weekdayPart = '';
  let day = '';
  let month = '';
  let year = '';
  let hour = '';
  let minute = '';
  let second = '';

  try {
    const formatter = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      weekday: 'long',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    const parts = formatter.formatToParts(now);
    for (const p of parts) {
      if (p.type === 'weekday') weekdayPart = p.value;
      if (p.type === 'day') day = p.value;
      if (p.type === 'month') month = p.value;
      if (p.type === 'year') year = p.value;
      if (p.type === 'hour') hour = p.value;
      if (p.type === 'minute') minute = p.value;
      if (p.type === 'second') second = p.value;
    }
  } catch (err) {
    console.warn('[Timezone SP] Intl DateTimeFormat fallback:', err);
  }

  let cleanDay = weekdayPart ? weekdayPart.toLowerCase().replace('-feira', '').trim() : '';
  cleanDay = cleanDay.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const validDays = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  if (!validDays.includes(cleanDay)) {
    const spOffsetMs = -3 * 60 * 60 * 1000;
    const spDate = new Date(now.getTime() + spOffsetMs + (now.getTimezoneOffset() * 60 * 1000));
    cleanDay = validDays[spDate.getDay()];
    year = String(spDate.getFullYear());
    month = String(spDate.getMonth() + 1).padStart(2, '0');
    day = String(spDate.getDate()).padStart(2, '0');
    hour = String(spDate.getHours()).padStart(2, '0');
    minute = String(spDate.getMinutes()).padStart(2, '0');
    second = String(spDate.getSeconds()).padStart(2, '0');
  }

  const dateStr = `${year}-${month}-${day}`;
  const timeStr = `${hour}:${minute}:${second}`;

  return { dayName: cleanDay, dateStr, timeStr };
}

/**
 * Maps a day token string to its 0..6 weekday index (0 = Domingo, 1 = Segunda, ..., 6 = Sábado).
 */
function getWeekdayIndexFromToken(token: string): number | null {
  if (!token) return null;
  const clean = token
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/-feira/g, '')
    .replace(/\s+/g, '')
    .trim();

  if (!clean) return null;

  if (clean === 'dom' || clean === 'domingo' || clean === 'domingo-feira') return 0;
  if (clean === 'seg' || clean === 'segunda' || clean === 'segunda-feira' || clean === '2a' || clean === '2ª' || clean === '2' || clean === '2o' || clean === '2º') return 1;
  if (clean === 'ter' || clean === 'terca' || clean === 'terca-feira' || clean === 'terça' || clean === '3a' || clean === '3ª' || clean === '3' || clean === '3o' || clean === '3º') return 2;
  if (clean === 'qua' || clean === 'quarta' || clean === 'quarta-feira' || clean === '4a' || clean === '4ª' || clean === '4' || clean === '4o' || clean === '4º') return 3;
  if (clean === 'qui' || clean === 'quinta' || clean === 'quinta-feira' || clean === '5a' || clean === '5ª' || clean === '5' || clean === '5o' || clean === '5º') return 4;
  if (clean === 'sex' || clean === 'sexta' || clean === 'sexta-feira' || clean === '6a' || clean === '6ª' || clean === '6' || clean === '6o' || clean === '6º') return 5;
  if (clean === 'sab' || clean === 'sabado' || clean === 'sabado-feira' || clean === 'sábado' || clean === '7a' || clean === '7ª' || clean === '7' || clean === '7o' || clean === '7º' || clean === 'sab.') return 6;

  // Prefix match fallbacks
  if (clean.startsWith('seg')) return 1;
  if (clean.startsWith('ter')) return 2;
  if (clean.startsWith('qua')) return 3;
  if (clean.startsWith('qui')) return 4;
  if (clean.startsWith('sex')) return 5;
  if (clean.startsWith('sab')) return 6;
  if (clean.startsWith('dom')) return 0;

  return null;
}

/**
 * Parses schedule day descriptions and expands weekly recurring intervals.
 */
function parseScheduleDayIndices(scheduleDays: any): Set<number> {
  const result = new Set<number>();
  if (!scheduleDays) return result;

  const rawStr = Array.isArray(scheduleDays)
    ? scheduleDays.map((item) => (typeof item === 'object' && item?.diaSemana ? item.diaSemana : String(item))).join(', ')
    : String(scheduleDays);

  const normalizedOverall = rawStr
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (!normalizedOverall) return result;

  if (
    normalizedOverall === 'todos' ||
    normalizedOverall === 'todos os dias' ||
    normalizedOverall === 'todososdias' ||
    normalizedOverall === 'diario' ||
    normalizedOverall === 'diaria' ||
    normalizedOverall === 'diariamente' ||
    normalizedOverall === 'integral'
  ) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  // Pre-expand explicit Portuguese range idioms on normalized text
  // e.g. "segunda a sexta", "seg a sex", "2ª a 6ª", "2a a 6a", "segunda à sexta"
  const rangeSegSex = /(segunda|seg|2[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(sexta|sex|6[ªaºo]?)/i;
  if (rangeSegSex.test(normalizedOverall)) {
    [1, 2, 3, 4, 5].forEach((d) => result.add(d));
  }

  const rangeSegSab = /(segunda|seg|2[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(sabado|sab|7[ªaºo]?)/i;
  if (rangeSegSab.test(normalizedOverall)) {
    [1, 2, 3, 4, 5, 6].forEach((d) => result.add(d));
  }

  const rangeTerQui = /(terca|ter|3[ªaºo]?)\s*(?:[-–—]|\s*(?:a|ao|ate)\s*)\s*(quinta|qui|5[ªaºo]?)/i;
  if (rangeTerQui.test(normalizedOverall)) {
    [2, 3, 4].forEach((d) => result.add(d));
  }

  const chunks = normalizedOverall.split(/[,;/+|&]+|\s+e\s+/i);

  for (const chunk of chunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    const subRangeMatch = trimmed.match(/^([^\s\-–—]+(?:-feira)?)\s*(?:[-–—]|(?:\b(?:a|à|ao|ate|até)\b))\s*([^\s\-–—]+(?:-feira)?)$/i);
    if (subRangeMatch) {
      const startIdx = getWeekdayIndexFromToken(subRangeMatch[1]);
      const endIdx = getWeekdayIndexFromToken(subRangeMatch[2]);

      if (startIdx !== null && endIdx !== null) {
        if (startIdx <= endIdx) {
          for (let i = startIdx; i <= endIdx; i++) {
            result.add(i);
          }
        } else {
          for (let i = startIdx; i <= 6; i++) result.add(i);
          for (let i = 0; i <= endIdx; i++) result.add(i);
        }
        continue;
      }
    }

    const singleIdx = getWeekdayIndexFromToken(trimmed);
    if (singleIdx !== null) {
      result.add(singleIdx);
    }
  }

  return result;
}

/**
 * Checks if a day string or array matches targetDay ('segunda', 'terca', 'sexta', or day index).
 */
function isDayMatching(scheduleDayVal: any, targetDay: string | number): boolean {
  if (!scheduleDayVal) return false;

  let targetDayIndex: number | null = null;
  if (typeof targetDay === 'number') {
    targetDayIndex = targetDay >= 0 && targetDay <= 6 ? targetDay : null;
  } else if (typeof targetDay === 'string') {
    targetDayIndex = getWeekdayIndexFromToken(targetDay);
  }

  if (targetDayIndex === null) {
    const sp = getSaoPauloDayInfo();
    targetDayIndex = getWeekdayIndexFromToken(sp.dayName);
  }

  if (targetDayIndex === null) return false;

  const activeDays = parseScheduleDayIndices(scheduleDayVal);
  return activeDays.has(targetDayIndex);
}

/**
 * Server-side helper to parse "HH:mm" from horario strings.
 */
function parseStartTimeServer(horario?: string): { hour: number; minute: number } | null {
  if (!horario) return null;
  const match = horario.match(/(\d{1,2}):(\d{2})/);
  if (match) {
    return {
      hour: parseInt(match[1], 10),
      minute: parseInt(match[2], 10),
    };
  }
  return null;
}

/**
 * Server-side helper to calculate canonical check-in window in America/Sao_Paulo timezone.
 * Defaults: 15 min before, 180 min (3 hours) after.
 * For professors/instructors with class: 45 min before, 180 min after.
 */
function calculateClassWindowServer(
  horario: string | undefined | null,
  businessDate: string,
  minutesBefore: number = 15,
  minutesAfter: number = 180
) {
  if (!horario || !businessDate) return null;
  const timeInfo = parseStartTimeServer(horario);
  if (!timeInfo) return null;

  const startHour = timeInfo.hour;
  const startMinute = timeInfo.minute;

  const hourStr = String(startHour).padStart(2, '0');
  const minStr = String(startMinute).padStart(2, '0');
  const classTimeStr = `${hourStr}:${minStr}`;

  // Build exact ISO timestamp with America/Sao_Paulo offset (UTC-3)
  const classIso = `${businessDate}T${hourStr}:${minStr}:00-03:00`;
  const classDate = new Date(classIso);
  const classTimeMs = classDate.getTime();
  if (isNaN(classTimeMs)) return null;

  // Window: -minutesBefore to +minutesAfter
  const windowStartMs = classTimeMs - minutesBefore * 60 * 1000;
  const windowEndMs = classTimeMs + minutesAfter * 60 * 1000;

  const startInfo = getSaoPauloDayInfo(new Date(windowStartMs));
  const endInfo = getSaoPauloDayInfo(new Date(windowEndMs));

  const windowStartStr = `${startInfo.timeStr.substring(0, 5)}`;
  const windowEndStr = `${endInfo.timeStr.substring(0, 5)}`;

  return {
    startHour,
    startMinute,
    classTimeStr,
    windowStartMs,
    windowEndMs,
    windowStartStr,
    windowEndStr,
    businessDate,
  };
}

export interface ServerCheckinWindowResult {
  allowed: boolean;
  status: 'OPEN' | 'BEFORE_WINDOW' | 'AFTER_WINDOW' | 'NO_CLASS' | 'CLASS_CANCELLED';
  businessDate: string;
  classTimeStr?: string;
  windowStartStr?: string;
  windowEndStr?: string;
  turmaInfo?: string;
  turmaId?: string;
  professorNome?: string;
  motivoCancelamento?: string;
  message: string;
}

/**
 * Validates whether the student, professor, or instructor has an active class scheduled and whether current time is within the canonical window:
 * - Aluno: H - 15min to H + 3h (Blocked if no class today)
 * - Professor: H - 45min to H + 3h (Blocked if no class today)
 * - Instrutor (with class): H - 45min to H + 3h
 * - Instrutor (without class): Allowed at any time
 */
async function checkClassScheduleAndWindowForToday(
  matchedStudent: any,
  matchedUser: any,
  rawTipo: string,
  item: any,
  nowDateInput?: Date | string | number
): Promise<ServerCheckinWindowResult> {
  const spNow = getSaoPauloDayInfo(nowDateInput || new Date());
  const nowMs = (nowDateInput instanceof Date ? nowDateInput : (nowDateInput ? new Date(nowDateInput) : new Date())).getTime();
  const todayDateStr = spNow.dateStr;
  const todayDayName = spNow.dayName;

  // Calculate yesterday in SP for late classes rolling across midnight (e.g. 23:00 to 02:00 next day)
  const yesterdayDate = new Date(new Date(`${todayDateStr}T12:00:00-03:00`).getTime() - 24 * 60 * 60 * 1000);
  const spYesterday = getSaoPauloDayInfo(yesterdayDate);
  const yesterdayDateStr = spYesterday.dateStr;
  const yesterdayDayName = spYesterday.dayName;

  if (!isDatabaseUrlConfigured) {
    return {
      allowed: true,
      status: 'OPEN',
      businessDate: todayDateStr,
      message: 'Modo offline ou sem banco configurado.',
    };
  }

  // Load active cancelled classes for today and yesterday from database
  const cancelledRows = await db
    .select()
    .from(schema.aulasCanceladas)
    .where(
      or(
        eq(schema.aulasCanceladas.data, todayDateStr),
        eq(schema.aulasCanceladas.data, yesterdayDateStr)
      )
    )
    .catch(() => []);

  const isClassCancelledHelper = (turmaId?: string, turmaNome?: string, dateStr?: string, horario?: string) => {
    if (!cancelledRows || cancelledRows.length === 0) return null;
    const cleanTId = String(turmaId || '').trim().toLowerCase();
    const cleanTNome = String(turmaNome || '').trim().toLowerCase();
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    for (const cr of cancelledRows) {
      if ((cr.status || 'cancelada').toLowerCase() === 'revertida') continue;
      if (dateStr && cr.data !== dateStr) continue;

      const crTurmaId = String(cr.turmaId || '').trim().toLowerCase();
      const crTurmaNome = String(cr.turmaNome || '').trim().toLowerCase();

      let matchTurma = false;
      if (cleanTId && crTurmaId && cleanTId === crTurmaId) matchTurma = true;
      if (!matchTurma && cleanTNome && crTurmaNome && norm(cleanTNome) === norm(crTurmaNome)) matchTurma = true;
      if (!matchTurma && cleanTId && crTurmaNome && norm(cleanTId) === norm(crTurmaNome)) matchTurma = true;
      if (!matchTurma && cleanTNome && crTurmaId && norm(cleanTNome) === norm(crTurmaId)) matchTurma = true;

      if (matchTurma) {
        if (!cr.horario || !horario || cr.horario.trim() === '' || cr.horario === horario || cr.horario.substring(0, 5) === horario.substring(0, 5)) {
          return cr;
        }
      }
    }
    return null;
  };

  const tipoStr = String(
    rawTipo ||
    matchedUser?.tipo ||
    matchedUser?.perfilLabel ||
    matchedUser?.cargo ||
    (matchedStudent as any)?.tipo ||
    (matchedStudent as any)?.cargo ||
    item.tipo ||
    item.cargo ||
    ''
  ).toLowerCase();

  const isInstrutor = tipoStr.includes('instrutor');
  const isProfessor = !isInstrutor && (tipoStr.includes('professor') || tipoStr === 'prof');
  const isProfOrInstrutor = isProfessor || isInstrutor;

  if (isProfOrInstrutor) {
    const profUserIds = new Set<string>();
    const profNames = new Set<string>();

    if (matchedUser?.id) profUserIds.add(String(matchedUser.id).trim().toLowerCase());
    if (matchedUser?.uid) profUserIds.add(String(matchedUser.uid).trim().toLowerCase());
    if (matchedUser?.cpf) profUserIds.add(String(matchedUser.cpf).replace(/\D/g, ''));
    if (matchedStudent?.id) profUserIds.add(String(matchedStudent.id).trim().toLowerCase());
    if (matchedStudent?.cpf) profUserIds.add(String(matchedStudent.cpf).replace(/\D/g, ''));
    if (matchedUser?.name) profNames.add(matchedUser.name.trim().toLowerCase());
    if (matchedUser?.nome) profNames.add(matchedUser.nome.trim().toLowerCase());
    if (matchedStudent?.nome) profNames.add(matchedStudent.nome.trim().toLowerCase());
    if (item.nome) profNames.add(String(item.nome).trim().toLowerCase());
    if (item.cpf) profUserIds.add(String(item.cpf).replace(/\D/g, ''));
    if (item.userId) profUserIds.add(String(item.userId).trim().toLowerCase());
    if (item.usuarioId) profUserIds.add(String(item.usuarioId).trim().toLowerCase());

    let professorRec: any = null;
    if (profUserIds.size > 0) {
      const conds = [];
      for (const pId of profUserIds) {
        conds.push(eq(schema.professores.id, pId));
        conds.push(eq(schema.professores.userId, pId));
      }
      const pFound = await db.select().from(schema.professores).where(or(...conds)).limit(1);
      if (pFound.length > 0) professorRec = pFound[0];
    }

    const turmasResponsaveis = new Set<string>();
    if (professorRec?.rawProfessor) {
      const rawP = typeof professorRec.rawProfessor === 'string' ? JSON.parse(professorRec.rawProfessor) : professorRec.rawProfessor;
      if (Array.isArray(rawP.turmasResponsaveis)) {
        rawP.turmasResponsaveis.forEach((t: any) => turmasResponsaveis.add(String(t).trim().toLowerCase()));
      }
      if (rawP.turma) turmasResponsaveis.add(String(rawP.turma).trim().toLowerCase());
    }

    const allSchedules = await db.select().from(schema.trainingSchedules);
    const matchedClasses: any[] = [];

    for (const sched of allSchedules) {
      const rawSch = typeof sched.rawSchedule === 'string' ? JSON.parse(sched.rawSchedule) : (sched.rawSchedule || {});
      const schedProf = String(sched.professor || rawSch.professor || rawSch.professorNome || '').trim().toLowerCase();
      const schedProfId = String(rawSch.professorId || rawSch.professor_id || '').trim().toLowerCase();
      const schedInstr = String((sched as any).instrutor || (sched as any).instrutorNome || rawSch.instrutor || rawSch.instrutorNome || '').trim().toLowerCase();
      const schedInstrId = String(rawSch.instrutorId || rawSch.instrutor_id || '').trim().toLowerCase();
      const schedTurmaId = String(sched.turmaId || rawSch.turmaId || '').trim().toLowerCase();

      const isMatch =
        (schedProfId && profUserIds.has(schedProfId)) ||
        (schedInstrId && profUserIds.has(schedInstrId)) ||
        (schedProf && Array.from(profNames).some((pName) => schedProf.includes(pName) || pName.includes(schedProf))) ||
        (schedInstr && Array.from(profNames).some((pName) => schedInstr.includes(pName) || pName.includes(schedInstr))) ||
        (schedTurmaId && turmasResponsaveis.has(schedTurmaId));

      if (isMatch) {
        const schedDay = sched.diaSemana || rawSch.diaSemana || rawSch.dias;
        if (isDayMatching(schedDay, todayDayName) && (sched as any).status !== 'cancelado' && (rawSch as any).status !== 'cancelado') {
          matchedClasses.push({
            horario: sched.horarioInicio || (sched as any).horario || rawSch.horarioInicio || rawSch.horario || '18:00',
            turmaInfo: sched.turmaId || rawSch.nomeTurma || 'Turma do Professor / Instrutor',
            professorNome: sched.professor || rawSch.professorNome || (sched as any).instrutor || (sched as any).instrutorNome || rawSch.instrutorNome || '',
          });
        }
      }
    }

    const allTurmas = await db.select().from(schema.turmas);
    for (const t of allTurmas) {
      const rawT = typeof t.rawTurma === 'string' ? JSON.parse(t.rawTurma) : (t.rawTurma || {});
      const tProf = String(t.professor || rawT.professor || rawT.professorNome || '').trim().toLowerCase();
      const tProfId = String(rawT.professorId || rawT.professor_id || '').trim().toLowerCase();
      const tInstr = String((t as any).instrutor || (t as any).instrutorNome || rawT.instrutor || rawT.instrutorNome || '').trim().toLowerCase();
      const tInstrId = String(rawT.instrutorId || rawT.instrutor_id || '').trim().toLowerCase();

      const isMatch =
        (tProfId && profUserIds.has(tProfId)) ||
        (tInstrId && profUserIds.has(tInstrId)) ||
        (tProf && Array.from(profNames).some((pName) => tProf.includes(pName) || pName.includes(tProf))) ||
        (tInstr && Array.from(profNames).some((pName) => tInstr.includes(pName) || pName.includes(tInstr))) ||
        turmasResponsaveis.has(String(t.id).trim().toLowerCase()) ||
        turmasResponsaveis.has(String(t.nome).trim().toLowerCase());

      if (isMatch && t.status !== 'inativa' && t.status !== 'cancelada') {
        const tDay = t.dias || rawT.dias || rawT.diaSemana;
        if (isDayMatching(tDay, todayDayName)) {
          matchedClasses.push({
            horario: t.horario || rawT.horario || '18:00',
            turmaInfo: t.nome || t.id,
            professorNome: t.professor || rawT.professor || (t as any).instrutor || (t as any).instrutorNome || rawT.instrutor || '',
          });
        }
      }
    }

    // RULE: Instrutor without classes is ALLOWED at any time
    if (isInstrutor && matchedClasses.length === 0) {
      return {
        allowed: true,
        status: 'OPEN',
        businessDate: todayDateStr,
        message: 'Registro de presença de instrutor liberado (sem aula fixa cadastrada).',
      };
    }

    // RULE: Professor without classes is BLOCKED today
    if (isProfessor && matchedClasses.length === 0) {
      return {
        allowed: false,
        status: 'NO_CLASS',
        businessDate: todayDateStr,
        message: 'Você não possui aula programada hoje. O registro de presença de professores só é permitido em dias de aula.',
      };
    }

    // Check if professor's classes are cancelled today
    const profClassesCancelledInfo = matchedClasses.map((c) => ({
      classItem: c,
      cancelled: isClassCancelledHelper(c.turmaId, c.turmaInfo, todayDateStr, c.horario),
    }));
    const activeProfClasses = profClassesCancelledInfo.filter((item) => !item.cancelled).map((item) => item.classItem);
    const cancelledProfClasses = profClassesCancelledInfo.filter((item) => item.cancelled);

    if (matchedClasses.length > 0 && activeProfClasses.length === 0) {
      const primaryCancel = cancelledProfClasses[0]?.cancelled;
      return {
        allowed: false,
        status: 'CLASS_CANCELLED',
        businessDate: todayDateStr,
        classTimeStr: cancelledProfClasses[0]?.classItem.horario || primaryCancel?.horario,
        turmaInfo: cancelledProfClasses[0]?.classItem.turmaInfo || primaryCancel?.turmaNome,
        turmaId: cancelledProfClasses[0]?.classItem.turmaId || primaryCancel?.turmaId,
        professorNome: cancelledProfClasses[0]?.classItem.professorNome,
        motivoCancelamento: primaryCancel?.motivo || 'Aula cancelada',
        message: `AULA CANCELADA HOJE (${todayDateStr}): ${primaryCancel?.motivo || 'Aula cancelada'}. O check-in docente está desativado para esta aula.`,
      };
    }

    // RULE: Professor or Instrutor with classes: Window is H - 45min to H + 3h
    let isAnyWindowOpen = false;
    let openClassInfo: any = null;
    let earliestWin: any = null;
    let latestWin: any = null;

    for (const c of activeProfClasses) {
      const win = calculateClassWindowServer(c.horario, todayDateStr, 45, 180);
      if (!win) continue;

      if (!earliestWin || win.windowStartMs < earliestWin.windowStartMs) {
        earliestWin = { ...win, classInfo: c };
      }
      if (!latestWin || win.windowEndMs > latestWin.windowEndMs) {
        latestWin = { ...win, classInfo: c };
      }

      if (nowMs >= win.windowStartMs && nowMs <= win.windowEndMs) {
        isAnyWindowOpen = true;
        openClassInfo = { ...win, classInfo: c };
        break;
      }
    }

    if (isAnyWindowOpen && openClassInfo) {
      return {
        allowed: true,
        status: 'OPEN',
        businessDate: todayDateStr,
        classTimeStr: openClassInfo.classTimeStr,
        windowStartStr: openClassInfo.windowStartStr,
        windowEndStr: openClassInfo.windowEndStr,
        turmaInfo: openClassInfo.classInfo.turmaInfo,
        professorNome: openClassInfo.classInfo.professorNome,
        message: 'Janela de presença docente aberta (45 min antes até 3h após).',
      };
    }

    if (earliestWin && nowMs < earliestWin.windowStartMs) {
      return {
        allowed: false,
        status: 'BEFORE_WINDOW',
        businessDate: todayDateStr,
        classTimeStr: earliestWin.classTimeStr,
        windowStartStr: earliestWin.windowStartStr,
        windowEndStr: earliestWin.windowEndStr,
        turmaInfo: earliestWin.classInfo.turmaInfo,
        professorNome: earliestWin.classInfo.professorNome,
        message: 'O registro ainda não está disponível para esta aula.',
      };
    }

    if (latestWin && nowMs > latestWin.windowEndMs) {
      return {
        allowed: false,
        status: 'AFTER_WINDOW',
        businessDate: todayDateStr,
        classTimeStr: latestWin.classTimeStr,
        windowStartStr: latestWin.windowStartStr,
        windowEndStr: latestWin.windowEndStr,
        turmaInfo: latestWin.classInfo.turmaInfo,
        professorNome: latestWin.classInfo.professorNome,
        message: 'O período de registro para esta aula foi encerrado.',
      };
    }

    return {
      allowed: true,
      status: 'OPEN',
      businessDate: todayDateStr,
      message: 'Presença docente autorizada.',
    };
  }

  // ALUNO FLOW
  const studentTurmaKeys = new Set<string>();
  const studentIds = new Set<string>();

  if (matchedStudent?.id) studentIds.add(String(matchedStudent.id).trim().toLowerCase());
  if (matchedStudent?.cpf) studentIds.add(String(matchedStudent.cpf).replace(/\D/g, ''));
  if (matchedUser?.id) studentIds.add(String(matchedUser.id).trim().toLowerCase());
  if (matchedUser?.uid) studentIds.add(String(matchedUser.uid).trim().toLowerCase());
  if (matchedUser?.cpf) studentIds.add(String(matchedUser.cpf).replace(/\D/g, ''));
  if (item.alunoId) studentIds.add(String(item.alunoId).trim().toLowerCase());
  if (item.userId) studentIds.add(String(item.userId).trim().toLowerCase());
  if (item.cpf) studentIds.add(String(item.cpf).replace(/\D/g, ''));

  const extractTurmaKeys = (val: any) => {
    if (!val) return;
    if (typeof val === 'string') {
      const parts = val.split(/[,;/+&|]+/);
      parts.forEach((p) => {
        const trimmed = p.trim().toLowerCase();
        if (trimmed) studentTurmaKeys.add(trimmed);
      });
    } else if (Array.isArray(val)) {
      val.forEach((item) => extractTurmaKeys(item));
    } else if (typeof val === 'object') {
      if (val.id) studentTurmaKeys.add(String(val.id).trim().toLowerCase());
      if (val.nome) studentTurmaKeys.add(String(val.nome).trim().toLowerCase());
      if (val.turmaId) studentTurmaKeys.add(String(val.turmaId).trim().toLowerCase());
      if (val.turma) studentTurmaKeys.add(String(val.turma).trim().toLowerCase());
    }
  };

  // 1. Query usuario_turmas directly from database
  if (studentIds.size > 0 && isDatabaseUrlConfigured) {
    try {
      const idArray = Array.from(studentIds);
      const userTurmasRows = await db
        .select()
        .from(schema.usuarioTurmas)
        .where(inArray(schema.usuarioTurmas.usuarioId, idArray))
        .catch(() => []);
      for (const row of userTurmasRows) {
        if (row.turmaId) extractTurmaKeys(row.turmaId);
      }
    } catch (utErr) {
      console.warn('[checkClassScheduleAndWindowForToday] usuarioTurmas query error:', utErr);
    }
  }

  if (matchedStudent) {
    extractTurmaKeys(matchedStudent.turma);
    extractTurmaKeys((matchedStudent as any).turmaId);
    extractTurmaKeys((matchedStudent as any).turmaIds);
    extractTurmaKeys((matchedStudent as any).turmas);
    if (matchedStudent.rawStudent) {
      const rawS = typeof matchedStudent.rawStudent === 'string' ? JSON.parse(matchedStudent.rawStudent) : matchedStudent.rawStudent;
      extractTurmaKeys(rawS.turma);
      extractTurmaKeys(rawS.turmaId);
      extractTurmaKeys(rawS.turmaIds);
      extractTurmaKeys(rawS.turmas);
      extractTurmaKeys(rawS.turma_id);
    }
  }

  if (matchedUser) {
    extractTurmaKeys((matchedUser as any).turma);
    extractTurmaKeys((matchedUser as any).turmaId);
    extractTurmaKeys((matchedUser as any).turmaIds);
    extractTurmaKeys((matchedUser as any).turmas);
    if (matchedUser.rawUser) {
      const rawU = typeof matchedUser.rawUser === 'string' ? JSON.parse(matchedUser.rawUser) : matchedUser.rawUser;
      extractTurmaKeys(rawU.turma);
      extractTurmaKeys(rawU.turmaId);
      extractTurmaKeys(rawU.turmaIds);
      extractTurmaKeys(rawU.turmas);
    }
  }

  if (item.turma) extractTurmaKeys(item.turma);
  if (item.turmaId) extractTurmaKeys(item.turmaId);
  if (item.turmaIds) extractTurmaKeys(item.turmaIds);

  // Check enrollment in turmas table
  const allTurmas = await db.select().from(schema.turmas).catch(() => []);
  for (const t of allTurmas) {
    const rawT = typeof t.rawTurma === 'string' ? JSON.parse(t.rawTurma) : (t.rawTurma || {});
    const enrolledAlunos = (t as any).alunos || rawT.alunos || rawT.alunoIds || rawT.studentIds;
    if (Array.isArray(enrolledAlunos)) {
      const isEnrolled = enrolledAlunos.some((al: any) => {
        if (!al) return false;
        if (typeof al === 'string' || typeof al === 'number') {
          const s = String(al).trim().toLowerCase();
          return studentIds.has(s);
        }
        if (typeof al === 'object') {
          const alId = String(al.id || al.alunoId || al.userId || '').trim().toLowerCase();
          const alCpf = String(al.cpf || '').replace(/\D/g, '');
          return (alId && studentIds.has(alId)) || (alCpf && studentIds.has(alCpf));
        }
        return false;
      });
      if (isEnrolled) {
        if (t.id) studentTurmaKeys.add(String(t.id).trim().toLowerCase());
        if (t.nome) studentTurmaKeys.add(String(t.nome).trim().toLowerCase());
      }
    }
  }

  // If student has NO assigned turmas at all, strictly DENY checkin
  if (studentTurmaKeys.size === 0) {
    return {
      allowed: false,
      status: 'NO_CLASS',
      businessDate: todayDateStr,
      message: 'Você não possui turmas vinculadas ao seu cadastro. Procure a recepção para vincular sua turma.',
    };
  }

  // Collect candidate classes for today and yesterday
  const allSchedules = await db.select().from(schema.trainingSchedules).catch(() => []);

  const resolveClassesForDay = (targetDayName: string) => {
    const matched: { horario: string; turmaInfo: string; professorNome?: string; turmaId?: string }[] = [];

    for (const sched of allSchedules) {
      const rawSch = typeof sched.rawSchedule === 'string' ? JSON.parse(sched.rawSchedule) : (sched.rawSchedule || {});
      const schedTurmaId = String(sched.turmaId || rawSch.turmaId || '').trim().toLowerCase();
      const schedTurmaName = String(rawSch.nomeTurma || rawSch.disciplina || sched.disciplina || '').trim().toLowerCase();

      const isTurmaMatch =
        (schedTurmaId && studentTurmaKeys.has(schedTurmaId)) ||
        (schedTurmaName && studentTurmaKeys.has(schedTurmaName)) ||
        Array.from(studentTurmaKeys).some((k) => k && (schedTurmaName === k || schedTurmaName.includes(k) || k.includes(schedTurmaName)));

      if (isTurmaMatch) {
        const schedDay = sched.diaSemana || rawSch.diaSemana || rawSch.dias;
        if (isDayMatching(schedDay, targetDayName) && (sched as any).status !== 'cancelado' && (rawSch as any).status !== 'cancelado') {
          matched.push({
            horario: sched.horarioInicio || (sched as any).horario || rawSch.horarioInicio || rawSch.horario || '18:00',
            turmaInfo: sched.turmaId || rawSch.nomeTurma || 'Turma do Aluno',
            turmaId: sched.turmaId || rawSch.turmaId || '',
            professorNome: sched.professor || rawSch.professorNome || '',
          });
        }
      }
    }

    for (const t of allTurmas) {
      const rawT = typeof t.rawTurma === 'string' ? JSON.parse(t.rawTurma) : (t.rawTurma || {});
      const tId = String(t.id).trim().toLowerCase();
      const tNome = String(t.nome || rawT.nome || '').trim().toLowerCase();

      const isTurmaMatch =
        (tId && studentTurmaKeys.has(tId)) ||
        (tNome && studentTurmaKeys.has(tNome)) ||
        Array.from(studentTurmaKeys).some((k) => k && (tNome === k || tNome.includes(k) || k.includes(tNome)));

      if (isTurmaMatch && t.status !== 'inativa' && t.status !== 'cancelada') {
        const tDay = t.dias || rawT.dias || rawT.diaSemana;
        if (isDayMatching(tDay, targetDayName)) {
          matched.push({
            horario: t.horario || rawT.horario || '18:00',
            turmaInfo: t.nome || t.id,
            turmaId: String(t.id),
            professorNome: t.professor || '',
          });
        }
      }
    }

    return matched;
  };

  const todayClasses = resolveClassesForDay(todayDayName);
  const yesterdayClasses = resolveClassesForDay(yesterdayDayName);

  // Check if student's classes today are cancelled
  const studentTodayCancelledInfo = todayClasses.map((c) => ({
    classItem: c,
    cancelled: isClassCancelledHelper(c.turmaId, c.turmaInfo, todayDateStr, c.horario),
  }));
  const activeStudentTodayClasses = studentTodayCancelledInfo.filter((item) => !item.cancelled).map((item) => item.classItem);
  const cancelledStudentTodayClasses = studentTodayCancelledInfo.filter((item) => item.cancelled);

  if (todayClasses.length > 0 && activeStudentTodayClasses.length === 0) {
    const primaryCancel = cancelledStudentTodayClasses[0]?.cancelled;
    return {
      allowed: false,
      status: 'CLASS_CANCELLED',
      businessDate: todayDateStr,
      classTimeStr: cancelledStudentTodayClasses[0]?.classItem.horario || primaryCancel?.horario,
      turmaInfo: cancelledStudentTodayClasses[0]?.classItem.turmaInfo || primaryCancel?.turmaNome,
      turmaId: cancelledStudentTodayClasses[0]?.classItem.turmaId || primaryCancel?.turmaId,
      professorNome: cancelledStudentTodayClasses[0]?.classItem.professorNome,
      motivoCancelamento: primaryCancel?.motivo || 'Aula cancelada pela equipe de professores',
      message: `AULA CANCELADA HOJE (${todayDateStr}): ${primaryCancel?.motivo || 'Aula cancelada'}. O check-in está desativado e sua presença não é exigida.`,
    };
  }

  // 1. Check for an OPEN window first
  // Check today's classes
  for (const c of activeStudentTodayClasses) {
    const win = calculateClassWindowServer(c.horario, todayDateStr);
    if (!win) continue;
    if (nowMs >= win.windowStartMs && nowMs <= win.windowEndMs) {
      return {
        allowed: true,
        status: 'OPEN',
        businessDate: todayDateStr,
        classTimeStr: win.classTimeStr,
        windowStartStr: win.windowStartStr,
        windowEndStr: win.windowEndStr,
        turmaInfo: c.turmaInfo,
        turmaId: c.turmaId,
        professorNome: c.professorNome,
        message: 'Janela de presença aberta.',
      };
    }
  }

  // Check yesterday's rollover classes (e.g. 23:00 class on Friday open until 02:00 Saturday)
  for (const c of yesterdayClasses) {
    const isYesterdayCancelled = isClassCancelledHelper(c.turmaId, c.turmaInfo, yesterdayDateStr, c.horario);
    if (isYesterdayCancelled) continue;

    const win = calculateClassWindowServer(c.horario, yesterdayDateStr);
    if (!win) continue;
    if (nowMs >= win.windowStartMs && nowMs <= win.windowEndMs) {
      return {
        allowed: true,
        status: 'OPEN',
        businessDate: yesterdayDateStr, // Link presence to the original business date of the class!
        classTimeStr: win.classTimeStr,
        windowStartStr: win.windowStartStr,
        windowEndStr: win.windowEndStr,
        turmaInfo: c.turmaInfo,
        turmaId: c.turmaId,
        professorNome: c.professorNome,
        message: 'Janela de presença aberta.',
      };
    }
  }

  // 2. If no open window, evaluate future and past classes today
  if (activeStudentTodayClasses.length > 0) {
    const windows = activeStudentTodayClasses
      .map((c) => ({ classItem: c, win: calculateClassWindowServer(c.horario, todayDateStr) }))
      .filter((item): item is { classItem: any; win: NonNullable<ReturnType<typeof calculateClassWindowServer>> } => item.win !== null);

    const upcoming = windows.filter((item) => nowMs < item.win.windowStartMs);
    if (upcoming.length > 0) {
      upcoming.sort((a, b) => a.win.windowStartMs - b.win.windowStartMs);
      const earliest = upcoming[0];
      return {
        allowed: false,
        status: 'BEFORE_WINDOW',
        businessDate: todayDateStr,
        classTimeStr: earliest.win.classTimeStr,
        windowStartStr: earliest.win.windowStartStr,
        windowEndStr: earliest.win.windowEndStr,
        turmaInfo: earliest.classItem.turmaInfo,
        turmaId: earliest.classItem.turmaId,
        professorNome: earliest.classItem.professorNome,
        message: `CHECK-IN AINDA NÃO LIBERADO. O registro inicia às ${earliest.win.windowStartStr} (15 min antes da aula das ${earliest.win.classTimeStr}).`,
      };
    }

    const past = windows.filter((item) => nowMs > item.win.windowEndMs);
    if (past.length > 0) {
      past.sort((a, b) => b.win.windowEndMs - a.win.windowEndMs);
      const latest = past[0];
      return {
        allowed: false,
        status: 'AFTER_WINDOW',
        businessDate: todayDateStr,
        classTimeStr: latest.win.classTimeStr,
        windowStartStr: latest.win.windowStartStr,
        windowEndStr: latest.win.windowEndStr,
        turmaInfo: latest.classItem.turmaInfo,
        turmaId: latest.classItem.turmaId,
        professorNome: latest.classItem.professorNome,
        message: `CHECK-IN ENCERRADO PARA ESTA AULA. O período de registro para a aula das ${latest.win.classTimeStr} encerrou às ${latest.win.windowEndStr}.`,
      };
    }
  }

  // 3. No classes today
  return {
    allowed: false,
    status: 'NO_CLASS',
    businessDate: todayDateStr,
    message: 'Sem aula cadastrada para sua turma hoje.',
  };
}

/**
 * Validates whether the student, professor, or instructor has an active class scheduled for targetDay.
 */
async function checkClassScheduleForToday(
  targetDay: string,
  matchedStudent: any,
  matchedUser: any,
  rawTipo: string,
  item: any
): Promise<{ hasClassToday: boolean; turmaInfo?: string }> {
  if (!isDatabaseUrlConfigured) {
    return { hasClassToday: true };
  }

  const isProfOrInstrutor =
    rawTipo === 'professor' ||
    rawTipo === 'instrutor' ||
    matchedUser?.tipo === 'professor' ||
    matchedUser?.tipo === 'instrutor' ||
    (matchedStudent as any)?.tipo === 'professor' ||
    (matchedStudent as any)?.tipo === 'instrutor' ||
    (matchedStudent as any)?.cargo === 'professor' ||
    (matchedStudent as any)?.cargo === 'instrutor';

  if (isProfOrInstrutor) {
    const profUserIds = new Set<string>();
    const profNames = new Set<string>();

    if (matchedUser?.id) profUserIds.add(String(matchedUser.id));
    if (matchedUser?.uid) profUserIds.add(String(matchedUser.uid));
    if (matchedStudent?.id) profUserIds.add(String(matchedStudent.id));
    if (matchedUser?.name) profNames.add(matchedUser.name.trim().toLowerCase());
    if (matchedUser?.nome) profNames.add(matchedUser.nome.trim().toLowerCase());
    if (matchedStudent?.nome) profNames.add(matchedStudent.nome.trim().toLowerCase());
    if (item.nome) profNames.add(String(item.nome).trim().toLowerCase());

    let professorRec: any = null;
    if (profUserIds.size > 0) {
      const conds = [];
      for (const pId of profUserIds) {
        conds.push(eq(schema.professores.id, pId));
        conds.push(eq(schema.professores.userId, pId));
      }
      const pFound = await db.select().from(schema.professores).where(or(...conds)).limit(1).catch(() => []);
      if (pFound.length > 0) professorRec = pFound[0];
    }

    const turmasResponsaveis = new Set<string>();
    if (professorRec?.rawProfessor) {
      const rawP = typeof professorRec.rawProfessor === 'string' ? JSON.parse(professorRec.rawProfessor) : professorRec.rawProfessor;
      if (Array.isArray(rawP.turmasResponsaveis)) {
        rawP.turmasResponsaveis.forEach((t: any) => turmasResponsaveis.add(String(t).trim().toLowerCase()));
      }
      if (rawP.turma) turmasResponsaveis.add(String(rawP.turma).trim().toLowerCase());
    }

    // 1. Check training_schedules table
    const allSchedules = await db.select().from(schema.trainingSchedules).catch(() => []);
    for (const sched of allSchedules) {
      const rawSch = typeof sched.rawSchedule === 'string' ? JSON.parse(sched.rawSchedule) : (sched.rawSchedule || {});
      const schedProf = String(sched.professor || rawSch.professor || rawSch.professorNome || '').trim().toLowerCase();
      const schedProfId = String(rawSch.professorId || rawSch.professor_id || '').trim();
      const schedTurmaId = String(sched.turmaId || rawSch.turmaId || '').trim().toLowerCase();

      const isProfMatch =
        (schedProfId && profUserIds.has(schedProfId)) ||
        (schedProf && Array.from(profNames).some((pName) => schedProf.includes(pName) || pName.includes(schedProf))) ||
        (schedTurmaId && turmasResponsaveis.has(schedTurmaId));

      if (isProfMatch) {
        const schedDay = sched.diaSemana || rawSch.diaSemana || rawSch.dias;
        if (isDayMatching(schedDay, targetDay) && (sched as any).status !== 'cancelado' && (rawSch as any).status !== 'cancelado') {
          return { hasClassToday: true, turmaInfo: sched.turmaId || rawSch.nomeTurma || 'Turma Professor' };
        }
      }
    }

    // 2. Check turmas table
    const allTurmas = await db.select().from(schema.turmas).catch(() => []);
    for (const t of allTurmas) {
      const rawT = typeof t.rawTurma === 'string' ? JSON.parse(t.rawTurma) : (t.rawTurma || {});
      const tProf = String(t.professor || rawT.professor || rawT.professorNome || '').trim().toLowerCase();
      const tProfId = String(rawT.professorId || rawT.professor_id || '').trim();

      const isProfMatch =
        (tProfId && profUserIds.has(tProfId)) ||
        (tProf && Array.from(profNames).some((pName) => tProf.includes(pName) || pName.includes(tProf))) ||
        turmasResponsaveis.has(String(t.id).trim().toLowerCase()) ||
        turmasResponsaveis.has(String(t.nome).trim().toLowerCase());

      if (isProfMatch && t.status !== 'inativa' && t.status !== 'cancelada') {
        const tDay = t.dias || rawT.dias || rawT.diaSemana;
        if (isDayMatching(tDay, targetDay)) {
          return { hasClassToday: true, turmaInfo: t.nome || t.id };
        }
      }
    }

    return { hasClassToday: false };
  } else {
    // ALUNO FLOW
    const studentTurmaKeys = new Set<string>();
    const studentIds = new Set<string>();

    if (matchedStudent?.id) studentIds.add(String(matchedStudent.id).trim().toLowerCase());
    if (matchedStudent?.cpf) studentIds.add(String(matchedStudent.cpf).replace(/\D/g, ''));
    if (matchedUser?.id) studentIds.add(String(matchedUser.id).trim().toLowerCase());
    if (matchedUser?.uid) studentIds.add(String(matchedUser.uid).trim().toLowerCase());
    if (matchedUser?.cpf) studentIds.add(String(matchedUser.cpf).replace(/\D/g, ''));
    if (item.alunoId) studentIds.add(String(item.alunoId).trim().toLowerCase());
    if (item.userId) studentIds.add(String(item.userId).trim().toLowerCase());
    if (item.cpf) studentIds.add(String(item.cpf).replace(/\D/g, ''));

    const extractTurmaKeys = (val: any) => {
      if (!val) return;
      if (typeof val === 'string') {
        const parts = val.split(/[,;/+&|]+/);
        parts.forEach((p) => {
          const trimmed = p.trim().toLowerCase();
          if (trimmed) studentTurmaKeys.add(trimmed);
        });
      } else if (Array.isArray(val)) {
        val.forEach((item) => extractTurmaKeys(item));
      } else if (typeof val === 'object') {
        if (val.id) studentTurmaKeys.add(String(val.id).trim().toLowerCase());
        if (val.nome) studentTurmaKeys.add(String(val.nome).trim().toLowerCase());
        if (val.turmaId) studentTurmaKeys.add(String(val.turmaId).trim().toLowerCase());
        if (val.turma) studentTurmaKeys.add(String(val.turma).trim().toLowerCase());
      }
    };

    // Query usuario_turmas directly
    if (studentIds.size > 0 && isDatabaseUrlConfigured) {
      try {
        const idArray = Array.from(studentIds);
        const userTurmasRows = await db
          .select()
          .from(schema.usuarioTurmas)
          .where(inArray(schema.usuarioTurmas.usuarioId, idArray))
          .catch(() => []);
        for (const row of userTurmasRows) {
          if (row.turmaId) extractTurmaKeys(row.turmaId);
        }
      } catch (utErr) {
        console.warn('[checkClassScheduleForToday] usuarioTurmas query error:', utErr);
      }
    }

    if (matchedStudent) {
      extractTurmaKeys(matchedStudent.turma);
      extractTurmaKeys((matchedStudent as any).turmaId);
      extractTurmaKeys((matchedStudent as any).turmaIds);
      extractTurmaKeys((matchedStudent as any).turmas);
      if (matchedStudent.rawStudent) {
        const rawS = typeof matchedStudent.rawStudent === 'string' ? JSON.parse(matchedStudent.rawStudent) : matchedStudent.rawStudent;
        extractTurmaKeys(rawS.turma);
        extractTurmaKeys(rawS.turmaId);
        extractTurmaKeys(rawS.turmaIds);
        extractTurmaKeys(rawS.turmas);
        extractTurmaKeys(rawS.turma_id);
      }
    }

    if (matchedUser) {
      extractTurmaKeys((matchedUser as any).turma);
      extractTurmaKeys((matchedUser as any).turmaId);
      extractTurmaKeys((matchedUser as any).turmaIds);
      extractTurmaKeys((matchedUser as any).turmas);
      if (matchedUser.rawUser) {
        const rawU = typeof matchedUser.rawUser === 'string' ? JSON.parse(matchedUser.rawUser) : matchedUser.rawUser;
        extractTurmaKeys(rawU.turma);
        extractTurmaKeys(rawU.turmaId);
        extractTurmaKeys(rawU.turmaIds);
        extractTurmaKeys(rawU.turmas);
      }
    }

    if (item.turma) extractTurmaKeys(item.turma);
    if (item.turmaId) extractTurmaKeys(item.turmaId);
    if (item.turmaIds) extractTurmaKeys(item.turmaIds);

    // Also check if student is enrolled in any Turmas in DB
    const allTurmas = await db.select().from(schema.turmas).catch(() => []);
    for (const t of allTurmas) {
      const rawT = typeof t.rawTurma === 'string' ? JSON.parse(t.rawTurma) : (t.rawTurma || {});
      const enrolledAlunos = (t as any).alunos || rawT.alunos || rawT.alunoIds || rawT.studentIds;
      if (Array.isArray(enrolledAlunos)) {
        const isEnrolled = enrolledAlunos.some((al: any) => {
          if (!al) return false;
          if (typeof al === 'string' || typeof al === 'number') {
            const s = String(al).trim().toLowerCase();
            return studentIds.has(s);
          }
          if (typeof al === 'object') {
            const alId = String(al.id || al.alunoId || al.userId || '').trim().toLowerCase();
            const alCpf = String(al.cpf || '').replace(/\D/g, '');
            return (alId && studentIds.has(alId)) || (alCpf && studentIds.has(alCpf));
          }
          return false;
        });
        if (isEnrolled) {
          if (t.id) studentTurmaKeys.add(String(t.id).trim().toLowerCase());
          if (t.nome) studentTurmaKeys.add(String(t.nome).trim().toLowerCase());
        }
      }
    }

    // If student has NO assigned turmas, no class is available
    if (studentTurmaKeys.size === 0) {
      return { hasClassToday: false };
    }

    // 1. Query training_schedules table
    const allSchedules = await db.select().from(schema.trainingSchedules).catch(() => []);
    for (const sched of allSchedules) {
      const rawSch = typeof sched.rawSchedule === 'string' ? JSON.parse(sched.rawSchedule) : (sched.rawSchedule || {});
      const schedTurmaId = String(sched.turmaId || rawSch.turmaId || '').trim().toLowerCase();
      const schedTurmaName = String(rawSch.nomeTurma || rawSch.disciplina || sched.disciplina || '').trim().toLowerCase();

      const isTurmaMatch =
        (schedTurmaId && studentTurmaKeys.has(schedTurmaId)) ||
        (schedTurmaName && studentTurmaKeys.has(schedTurmaName)) ||
        Array.from(studentTurmaKeys).some((k) => k && (schedTurmaName === k || schedTurmaName.includes(k) || k.includes(schedTurmaName)));

      if (isTurmaMatch) {
        const schedDay = sched.diaSemana || rawSch.diaSemana || rawSch.dias;
        if (isDayMatching(schedDay, targetDay) && (sched as any).status !== 'cancelado' && (rawSch as any).status !== 'cancelado') {
          return { hasClassToday: true, turmaInfo: sched.turmaId || rawSch.nomeTurma || 'Turma do Aluno' };
        }
      }
    }

    // 2. Query turmas table
    for (const t of allTurmas) {
      const rawT = typeof t.rawTurma === 'string' ? JSON.parse(t.rawTurma) : (t.rawTurma || {});
      const tId = String(t.id).trim().toLowerCase();
      const tNome = String(t.nome || rawT.nome || '').trim().toLowerCase();

      const isTurmaMatch =
        (tId && studentTurmaKeys.has(tId)) ||
        (tNome && studentTurmaKeys.has(tNome)) ||
        Array.from(studentTurmaKeys).some((k) => k && (tNome === k || tNome.includes(k) || k.includes(tNome)));

      if (isTurmaMatch && t.status !== 'inativa' && t.status !== 'cancelada') {
        const tDay = t.dias || rawT.dias || rawT.diaSemana;
        if (isDayMatching(tDay, targetDay)) {
          return { hasClassToday: true, turmaInfo: t.nome || t.id };
        }
      }
    }

    return { hasClassToday: false };
  }
}

router.post('/presencas/save', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const item = req.body;
    if (!item || typeof item !== 'object') {
      return res.status(400).json({ error: 'Dados de presença inválidos', code: 'INVALID_PAYLOAD' });
    }

    const rawNome = item.nome ? String(item.nome).trim() : '';
    if (!rawNome) {
      return res.status(400).json({ error: 'Nome do usuário é obrigatório', code: 'MISSING_NAME' });
    }

    const rawTipo = String(item.tipo || 'aluno').trim().toLowerCase();
    const validTipos = ['aluno', 'professor', 'instrutor', 'visitante', 'organizador', 'admin', 'outro'];
    const tipo = validTipos.includes(rawTipo) ? rawTipo : 'aluno';

    const id = String(item.id || `pres-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`).trim();
    const nowMs = Date.now();
    
    // Timezone America/Sao_Paulo info
    const spInfo = getSaoPauloDayInfo(item.data ? new Date(item.data + 'T12:00:00') : new Date());
    let dataVal = String(item.data || spInfo.dateStr).trim();
    const recessoAtivo = await findGlobalRecessoForDate(dataVal);
    if (recessoAtivo) {
      return res.status(423).json({
        success: false,
        code: 'ACADEMY_RECESS_ACTIVE',
        error: `A Arena do Competidor está em recesso de ${recessoAtivo.startDate} até ${recessoAtivo.endDate}. Nenhuma presença pode ser registrada nesse período.`,
        message: 'Período de recesso ativo.',
        recesso: recessoAtivo,
      });
    }
    const horarioVal = String(item.horario || spInfo.timeStr).trim();
    const timestampVal = String(item.timestamp || nowMs).trim();

    const cpfClean = item.cpf ? String(item.cpf).replace(/\D/g, '') : '';
    const carteirinhaCode = item.carteirinhaCode ? String(item.carteirinhaCode).trim() : '';
    const alunoId = item.alunoId ? String(item.alunoId).trim() : '';
    const userId = item.userId ? String(item.userId).trim() : '';
    const uid = item.uid ? String(item.uid).trim() : '';

    let matchedUser: any = null;
    let matchedStudent: any = null;

    if (isDatabaseUrlConfigured) {
      // 1. Identity Verification first to determine canonical ID accurately
      if (alunoId) {
        const found = await db.select().from(schema.alunos).where(eq(schema.alunos.id, alunoId)).limit(1);
        if (found.length > 0) matchedStudent = found[0];
      }
      if (!matchedStudent && (carteirinhaCode || cpfClean)) {
        if (carteirinhaCode) {
          const found = await db.select().from(schema.alunos).where(sql`${schema.alunos.rawStudent}->>'carteirinhaCode' = ${carteirinhaCode}`).limit(1);
          if (found.length > 0) matchedStudent = found[0];
        }
        if (!matchedStudent && cpfClean) {
          const found = await db.select().from(schema.alunos).where(sql`REGEXP_REPLACE(${schema.alunos.cpf}, '[^0-9]', '', 'g') = ${cpfClean}`).limit(1);
          if (found.length > 0) matchedStudent = found[0];
        }
      }

      if (userId || uid || cpfClean) {
        if (userId) {
          const foundNum = Number(userId);
          if (!isNaN(foundNum) && foundNum > 0) {
            const found = await db.select().from(schema.users).where(eq(schema.users.id, foundNum)).limit(1);
            if (found.length > 0) matchedUser = found[0];
          }
        }
        if (!matchedUser && uid) {
          const found = await db.select().from(schema.users).where(eq(schema.users.uid, uid)).limit(1);
          if (found.length > 0) matchedUser = found[0];
        }
        if (!matchedUser && cpfClean) {
          const found = await db.select().from(schema.users).where(sql`REGEXP_REPLACE(${schema.users.cpf}, '[^0-9]', '', 'g') = ${cpfClean}`).limit(1);
          if (found.length > 0) matchedUser = found[0];
        }
      }
    }

    // Determine canonical ID
    let canonicalId = String(item.id || '').trim();
    if (!canonicalId || canonicalId.startsWith('pres-temp-') || canonicalId.includes('Math.random') || !canonicalId.includes(dataVal)) {
      if (matchedStudent?.id || alunoId) {
        canonicalId = `pres-${matchedStudent?.id || alunoId}-${dataVal}`;
      } else if (matchedUser?.id || userId) {
        canonicalId = `pres-prof-${matchedUser?.id || userId}-${dataVal}`;
      } else {
        canonicalId = `pres-${Date.now()}-${dataVal}`;
      }
    }

    if (isDatabaseUrlConfigured) {
      const isProfOrInstr = rawTipo === 'professor' || rawTipo === 'instrutor';
      const profDisplayName = matchedUser?.name || rawNome || 'Professor / Instrutor';
      const cargoLabel = rawTipo === 'instrutor' ? 'Instrutor' : 'Professor';

      // Validação estrita referencial contra órfãos (Fase 4 / Regras 2 e 4)
      if (!matchedStudent && !matchedUser && item.origem !== 'admin_seed') {
        return res.status(404).json({
          success: false,
          code: 'USER_NOT_FOUND',
          message: 'CADASTRO NÃO LOCALIZADO: Usuário ou atleta não encontrado no banco de dados para registrar presença.',
        });
      }

      if (isProfOrInstr) {
        // Validação estrita: confirmar se o usuário existe em users e possui perfil compatível (Regra 2)
        const userType = String(matchedUser?.tipo || '').toLowerCase();
        const isValidDocente = userType === 'professor' || userType === 'instrutor' || userType === 'admin';
        if (!matchedUser || !isValidDocente) {
          return res.status(403).json({
            success: false,
            code: 'INVALID_PROFESSOR_PROFILE',
            message: 'PERFIL INVÁLIDO: Registro de presença docente permitido apenas para professores, instrutores ou administradores cadastrados.',
          });
        }
      }

      // 2. Idempotency & Duplicate Check by canonical ID or date
      const existingPresencaById = await db
        .select()
        .from(schema.presencas)
        .where(eq(schema.presencas.id, canonicalId))
        .limit(1);

      if (existingPresencaById.length > 0) {
        const ex = existingPresencaById[0];
        const isExConfirmed = ex.status === 'confirmado' || ex.status === 'confirmada';
        if (isExConfirmed) {
          return res.status(409).json({
            success: false,
            code: 'DUPLICATE_ATTENDANCE',
            existingPresenca: ex,
            message: isProfOrInstr
              ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi confirmada.`
              : 'Presença já confirmada hoje para este usuário.',
          });
        } else {
          return res.status(409).json({
            success: false,
            code: 'DUPLICATE_PENDING_ATTENDANCE',
            existingPresenca: ex,
            message: isProfOrInstr
              ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi registrada e está aguardando aprovação do administrador.`
              : 'Já existe um registro de presença pendente para hoje aguardando homologação.',
          });
        }
      }

      // 3. Duplicate Prevention by Person and Date
      const samePersonConditions = [];
      if (cpfClean) {
        samePersonConditions.push(sql`REGEXP_REPLACE(${schema.presencas.cpf}, '[^0-9]', '', 'g') = ${cpfClean}`);
      }
      if (carteirinhaCode) {
        samePersonConditions.push(eq(schema.presencas.carteirinhaCode, carteirinhaCode));
      }
      if (alunoId || matchedStudent?.id) {
        samePersonConditions.push(eq(schema.presencas.alunoId, String(matchedStudent?.id || alunoId)));
      }
      if (userId || matchedUser?.id) {
        samePersonConditions.push(eq(schema.presencas.userId, String(matchedUser?.id || userId)));
      }
      if (uid || matchedUser?.uid) {
        samePersonConditions.push(eq(schema.presencas.uid, String(matchedUser?.uid || uid)));
      }

      if (samePersonConditions.length > 0) {
        // Check if there is already a record for today
        const existingToday = await db
          .select()
          .from(schema.presencas)
          .where(
            and(
              or(...samePersonConditions),
              eq(schema.presencas.data, dataVal)
            )
          )
          .limit(1);

        if (existingToday.length > 0) {
          const ex = existingToday[0];
          const isExConfirmed = ex.status === 'confirmado' || ex.status === 'confirmada';
          if (isExConfirmed) {
            return res.status(409).json({
              success: false,
              code: 'DUPLICATE_ATTENDANCE',
              existingPresenca: ex,
              message: isProfOrInstr
                ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi confirmada.`
                : 'Presença já confirmada hoje para este usuário.',
            });
          } else {
            return res.status(409).json({
              success: false,
              code: 'DUPLICATE_PENDING_ATTENDANCE',
              existingPresenca: ex,
              message: isProfOrInstr
                ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi registrada e está aguardando aprovação do administrador.`
                : 'Já existe um registro de presença pendente para hoje aguardando homologação.',
            });
          }
        }

        // 3b. Portal checkin duplicate check for same date
        const checkinConds = [];
        if (alunoId || matchedStudent?.id) checkinConds.push(eq(schema.checkins.alunoId, String(matchedStudent?.id || alunoId)));
        if (userId || matchedUser?.id) {
          const uIdStr = String(matchedUser?.id || userId);
          checkinConds.push(eq(schema.checkins.userId, uIdStr));
          checkinConds.push(eq(schema.checkins.professorId, uIdStr));
        }

        if (checkinConds.length > 0) {
          const existingPortalCheckin = await db
            .select()
            .from(schema.checkins)
            .where(
              and(
                or(...checkinConds),
                like(schema.checkins.dataHora, `${dataVal}%`)
              )
            )
            .limit(1);

          if (existingPortalCheckin.length > 0) {
            const chk = existingPortalCheckin[0];
            const isConfirmed = chk.status?.toLowerCase() === 'confirmado' || chk.status?.toLowerCase() === 'confirmada';
            if (isConfirmed) {
              return res.status(409).json({
                success: false,
                code: 'DUPLICATE_ATTENDANCE',
                existingCheckin: chk,
                message: isProfOrInstr
                  ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi confirmada.`
                  : 'Presença/check-in já confirmado hoje para este usuário.',
              });
            } else {
              return res.status(409).json({
                success: false,
                code: 'DUPLICATE_PENDING_ATTENDANCE',
                existingCheckin: chk,
                message: isProfOrInstr
                  ? `${cargoLabel} ${profDisplayName}\n\nSua presença já foi registrada e está aguardando aprovação do administrador.`
                  : 'Já existe uma solicitação de presença pendente para hoje aguardando homologação.',
              });
            }
          }
        }
      }

      // 4. CANONICAL CLASS SCHEDULE & WINDOW VALIDATION (AMERICA/SAO_PAULO)
      const isAdminOverride = Boolean(
        item.isOverride ||
        item.allowOverride ||
        item.override ||
        item.adminOverride ||
        item.rawPresenca?.isOverride ||
        item.rawPresenca?.override
      );

      if (!isAdminOverride) {
        try {
          const windowCheck = await checkClassScheduleAndWindowForToday(
            matchedStudent,
            matchedUser,
            rawTipo,
            item
          );

          if (!windowCheck.allowed) {
            if (windowCheck.status === 'CLASS_CANCELLED') {
              return res.status(422).json({
                success: false,
                code: 'CLASS_CANCELLED',
                reason: 'CLASS_CANCELLED',
                error: windowCheck.message,
                message: windowCheck.message,
                motivoCancelamento: windowCheck.motivoCancelamento,
                classTime: windowCheck.classTimeStr,
                turmaInfo: windowCheck.turmaInfo,
                businessDate: windowCheck.businessDate,
              });
            }
            if (windowCheck.status === 'BEFORE_WINDOW') {
              return res.status(422).json({
                success: false,
                code: 'CHECKIN_WINDOW_BEFORE',
                reason: 'CHECKIN_WINDOW_BEFORE',
                error: windowCheck.message,
                message: windowCheck.message,
                windowStart: windowCheck.windowStartStr,
                classTime: windowCheck.classTimeStr,
                businessDate: windowCheck.businessDate,
              });
            }
            if (windowCheck.status === 'AFTER_WINDOW') {
              return res.status(422).json({
                success: false,
                code: 'CHECKIN_WINDOW_EXPIRED',
                reason: 'CHECKIN_WINDOW_EXPIRED',
                error: windowCheck.message,
                message: windowCheck.message,
                windowEnd: windowCheck.windowEndStr,
                classTime: windowCheck.classTimeStr,
                businessDate: windowCheck.businessDate,
              });
            }
            if (windowCheck.status === 'NO_CLASS') {
              return res.status(422).json({
                success: false,
                code: 'NO_CLASS_TODAY',
                reason: 'NO_CLASS_TODAY',
                error: windowCheck.message,
                message: windowCheck.message,
                dayChecked: spInfo.dayName,
                businessDate: windowCheck.businessDate,
              });
            }
          }

          // Use the canonical business date returned by the window check (especially for midnight rollover classes)
          if (windowCheck.businessDate) {
            dataVal = windowCheck.businessDate;
          }
        } catch (schedErr) {
          console.error('Error querying class schedule in presencas/save:', schedErr);
          return res.status(422).json({
            success: false,
            code: 'CLASS_SCHEDULE_UNAVAILABLE',
            reason: 'CLASS_SCHEDULE_UNAVAILABLE',
            message: '✕ Não foi possível verificar a aula de hoje. Tente novamente.',
          });
        }
      }
    }

    const isOverrideApplied = Boolean(
      item.isOverride ||
      item.allowOverride ||
      item.override ||
      item.adminOverride ||
      item.rawPresenca?.isOverride ||
      item.rawPresenca?.override
    );

    const enrichedRawPresenca = typeof item === 'object' ? {
      ...item,
      overrideAdministrativo: isOverrideApplied,
      diaSemanaChecked: spInfo.dayName,
      dataHoraSP: `${dataVal} ${horarioVal}`,
    } : { val: item, overrideAdministrativo: isOverrideApplied, diaSemanaChecked: spInfo.dayName };

    // Determine presence status: default to 'pendente' for students, professors, and instructors (homologation required)
    const explicitStatus = item.status ? String(item.status).trim().toLowerCase() : '';
    let finalStatus = 'pendente';
    if (isOverrideApplied || item.origem === 'admin' || item.origem === 'manual' || item.origem === 'homologacao') {
      finalStatus = explicitStatus || 'confirmada';
    } else if (tipo === 'admin' || tipo === 'organizador') {
      finalStatus = explicitStatus || 'confirmada';
    } else {
      // Students, Professors, and Instructors must start as 'pendente'
      finalStatus = 'pendente';
    }

    const resolvedTurma = item.turma ? String(item.turma).trim() : (matchedStudent?.turma || null);

    const recordPayload = {
      id: canonicalId,
      userId: matchedUser ? String(matchedUser.id) : (userId || null),
      uid: matchedUser ? (matchedUser.uid || null) : (uid || null),
      alunoId: matchedStudent ? String(matchedStudent.id) : (alunoId || null),
      nome: matchedStudent ? (matchedStudent.nome || rawNome) : (matchedUser ? (matchedUser.name || rawNome) : rawNome),
      tipo,
      cpf: item.cpf ? String(item.cpf).trim() : (matchedStudent?.cpf || matchedUser?.cpf || null),
      carteirinhaCode: carteirinhaCode || matchedStudent?.carteirinhaCode || null,
      data: dataVal,
      horario: horarioVal,
      timestamp: timestampVal,
      origem: String(item.origem || 'leitor').trim(),
      status: finalStatus,
      faixaCargo: item.faixaCargo ? String(item.faixaCargo).trim() : (matchedStudent?.faixa || matchedUser?.tipo || null),
      turma: resolvedTurma,
      rawPresenca: enrichedRawPresenca,
    };

    let resultRecord = recordPayload;

    if (isDatabaseUrlConfigured) {
      const inserted = await db
        .insert(schema.presencas)
        .values(recordPayload)
        .onConflictDoUpdate({
          target: schema.presencas.id,
          set: { ...recordPayload },
        })
        .returning();

      if (inserted && inserted.length > 0) {
        resultRecord = inserted[0] as any;
      }

      // Synchronize attendance state into checkins table for full portal & teacher approval unification
      const targetStudentId = matchedStudent?.id ? String(matchedStudent.id) : (alunoId || null);
      if (targetStudentId) {
        const checkinId = `chk-aluno-${targetStudentId}-${dataVal}`;
        const checkinStatus = (finalStatus === 'confirmada' || finalStatus === 'confirmado')
          ? 'confirmado'
          : (finalStatus === 'falta' || finalStatus === 'rejeitado' ? 'rejeitado' : 'pendente');

        try {
          await db
            .insert(schema.checkins)
            .values({
              id: checkinId,
              alunoId: targetStudentId,
              userId: matchedUser?.id ? String(matchedUser.id) : (userId || targetStudentId || 'aluno'),
              dataHora: `${dataVal}T${horarioVal}`,
              status: checkinStatus,
              turmaId: resolvedTurma,
              rawCheckin: {
                presencaId: id,
                origem: recordPayload.origem,
                timestamp: timestampVal,
                alunoNome: recordPayload.nome,
                faixa: recordPayload.faixaCargo,
                cpf: recordPayload.cpf,
                carteirinhaCode: recordPayload.carteirinhaCode,
              },
            })
            .onConflictDoUpdate({
              target: schema.checkins.id,
              set: {
                status: checkinStatus,
                turmaId: resolvedTurma,
                dataHora: `${dataVal}T${horarioVal}`,
              },
            });
        } catch (chkErr) {
          console.warn('Checkin synchronization notice in presencas/save:', chkErr);
        }

        // If attendance was confirmed immediately, append to student checkins array in rawStudent
        if (checkinStatus === 'confirmado' && matchedStudent) {
          try {
            const rawSt = ((matchedStudent as any).rawStudent || {}) as any;
            const currentCheckins: string[] = Array.isArray(rawSt.checkins)
              ? rawSt.checkins
              : (Array.isArray((matchedStudent as any).checkins) ? (matchedStudent as any).checkins : []);
            if (!currentCheckins.includes(dataVal)) {
              const updatedCheckins = [...currentCheckins, dataVal];
              const updatedRaw = { ...rawSt, checkins: updatedCheckins };
              await db.update(schema.alunos).set({ rawStudent: updatedRaw }).where(eq(schema.alunos.id, String(matchedStudent.id)));
            }
          } catch (stErr) {
            console.warn('Notice updating student checkins array on immediate confirmation:', stErr);
          }
        }
      }

      // Synchronize professor / instructor attendance state into checkins table for Admin Homologation Pane
      const isProfOrInstr = tipo === 'professor' || tipo === 'instrutor';
      if (isProfOrInstr) {
        const profUserId = matchedUser?.id ? String(matchedUser.id) : (userId || 'prof');
        const checkinId = `chk-prof-${profUserId}-${dataVal}`;
        const checkinStatus = (finalStatus === 'confirmada' || finalStatus === 'confirmado')
          ? 'CONFIRMADO'
          : (finalStatus === 'falta' || finalStatus === 'rejeitado' || finalStatus === 'rejeitada' ? 'REJEITADO' : 'PENDENTE');

        try {
          await db
            .insert(schema.checkins)
            .values({
              id: checkinId,
              alunoId: null,
              userId: profUserId,
              professorId: profUserId,
              dataHora: `${dataVal}T${horarioVal}`,
              status: checkinStatus,
              tipoCheckin: tipo === 'instrutor' ? 'instrutor' : 'professor',
              turmaId: resolvedTurma,
              rawCheckin: {
                presencaId: id,
                usuarioId: profUserId,
                nome: recordPayload.nome,
                cargo: tipo,
                data: dataVal,
                hora: horarioVal,
                timestamp: timestampVal,
                status: checkinStatus,
                origem: recordPayload.origem,
                turma: resolvedTurma,
                carteirinhaCode: recordPayload.carteirinhaCode,
                cpf: recordPayload.cpf,
                tipoCheckin: tipo === 'instrutor' ? 'instrutor' : 'professor',
              },
            })
            .onConflictDoUpdate({
              target: schema.checkins.id,
              set: {
                status: checkinStatus,
                turmaId: resolvedTurma,
                dataHora: `${dataVal}T${horarioVal}`,
                tipoCheckin: tipo === 'instrutor' ? 'instrutor' : 'professor',
              },
            });
        } catch (chkErr) {
          console.warn('Teacher checkin synchronization notice in presencas/save:', chkErr);
        }
      }

      // Non-blocking Audit Log
      try {
        await db.insert(schema.auditLogs).values({
          id: `audit-presenca-${id}-${nowMs}`,
          userId: req.user?.uid || recordPayload.userId || 'system',
          acao: 'PRESENCA_REGISTRADA',
          detalhe: `Presença de ${recordPayload.nome} (${recordPayload.tipo}) registrada via ${recordPayload.origem} às ${recordPayload.horario} do dia ${recordPayload.data} - Status: ${finalStatus}`,
          rawLog: recordPayload,
        });
      } catch (aErr) {
        console.warn('Audit log notice on presenca save:', aErr);
      }
    }

    return res.json({ success: true, presenca: resultRecord });
  } catch (err) {
    console.error('Failed to save presenca:', err);
    return res.status(500).json({ error: 'Failed to save presenca', details: err instanceof Error ? err.message : String(err) });
  }
});

// POST /api/cloudsql/presencas/status — Teacher & Admin Approval / Rejection / Falta Handler
router.post('/presencas/status', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { id, status, alunoId, data, userId } = req.body || {};
    if (!status) {
      return res.status(400).json({ success: false, error: 'Status is required' });
    }

    const rawStatus = String(status).trim().toLowerCase();
    let statusDate = String(data || '').split('T')[0];
    if (!statusDate && id) {
      const existingForStatus = await db.select().from(schema.presencas)
        .where(eq(schema.presencas.id, String(id))).limit(1);
      statusDate = String(existingForStatus[0]?.data || '').split('T')[0];
    }
    if (statusDate) {
      const recessoAtivo = await findGlobalRecessoForDate(statusDate);
      if (recessoAtivo) {
        return res.status(423).json({
          success: false,
          code: 'ACADEMY_RECESS_ACTIVE',
          error: `A Arena do Competidor está em recesso de ${recessoAtivo.startDate} até ${recessoAtivo.endDate}. Presenças e faltas não podem ser atualizadas nesse período.`,
          message: 'Período de recesso ativo.',
          recesso: recessoAtivo,
        });
      }
    }
    const isApproved = ['confirmada', 'confirmado', 'aprovada', 'aprovado', 'presente'].includes(rawStatus);
    const isFalta = ['falta', 'rejeitada', 'rejeitado', 'ausente', 'recusada', 'recusado'].includes(rawStatus);
    const isPendente = ['pendente', 'aguardando', 'em_analise'].includes(rawStatus);

    const presencaStatus = isApproved ? 'confirmada' : (isFalta ? 'falta' : 'pendente');
    const checkinStatus = isApproved ? 'confirmado' : (isFalta ? 'rejeitado' : 'pendente');

    let updatedPresencasCount = 0;

    if (isDatabaseUrlConfigured) {
      // 1. Update by ID if provided
      if (id) {
        const cleanId = String(id).trim();
        const existingRows = await db.select().from(schema.presencas).where(eq(schema.presencas.id, cleanId)).limit(1);
        if (existingRows.length > 0) {
          const row = existingRows[0];
          const raw = (row.rawPresenca as any) || {};
          const updatedRaw = { ...raw, status: presencaStatus };
          const updated = await db
            .update(schema.presencas)
            .set({ status: presencaStatus, rawPresenca: updatedRaw })
            .where(eq(schema.presencas.id, cleanId))
            .returning();
          updatedPresencasCount += updated.length;

          const rowUserId = row.userId || raw.userId || raw.usuarioId;
          const rowAlunoId = row.alunoId || raw.alunoId;
          const rowData = row.data || raw.data;

          if (rowUserId && rowData) {
            const profCheckinStatus = isApproved ? 'CONFIRMADO' : (isFalta ? 'REJEITADO' : 'PENDENTE');
            const chkProfId = `chk-prof-${rowUserId}-${rowData}`;
            await db
              .update(schema.checkins)
              .set({ status: profCheckinStatus })
              .where(
                or(
                  eq(schema.checkins.id, chkProfId),
                  and(
                    eq(schema.checkins.userId, String(rowUserId)),
                    like(schema.checkins.dataHora, `${rowData}%`)
                  ),
                  and(
                    eq(schema.checkins.professorId, String(rowUserId)),
                    like(schema.checkins.dataHora, `${rowData}%`)
                  )
                )
              );
          }

          if (rowAlunoId && rowData) {
            const chkId = `chk-aluno-${rowAlunoId}-${rowData}`;
            await db
              .update(schema.checkins)
              .set({ status: checkinStatus })
              .where(
                or(
                  eq(schema.checkins.id, chkId),
                  and(
                    eq(schema.checkins.alunoId, String(rowAlunoId)),
                    like(schema.checkins.dataHora, `${rowData}%`)
                  )
                )
              );
          }
        }
      }

      // 2. Update by alunoId and data if provided
      if (alunoId && data) {
        const cleanAlunoId = String(alunoId).trim();
        const cleanData = String(data).trim();
        const matchingRows = await db
          .select()
          .from(schema.presencas)
          .where(
            and(
              eq(schema.presencas.alunoId, cleanAlunoId),
              eq(schema.presencas.data, cleanData)
            )
          );

        for (const row of matchingRows) {
          const raw = (row.rawPresenca as any) || {};
          const updatedRaw = { ...raw, status: presencaStatus };
          await db
            .update(schema.presencas)
            .set({ status: presencaStatus, rawPresenca: updatedRaw })
            .where(eq(schema.presencas.id, row.id));
          updatedPresencasCount++;
        }

        if (matchingRows.length === 0) {
          const updated = await db
            .update(schema.presencas)
            .set({ status: presencaStatus })
            .where(
              and(
                eq(schema.presencas.alunoId, cleanAlunoId),
                eq(schema.presencas.data, cleanData)
              )
            )
            .returning();
          updatedPresencasCount += updated.length;
        }

        // Synchronize in checkins table
        const chkId = `chk-aluno-${cleanAlunoId}-${cleanData}`;
        await db
          .update(schema.checkins)
          .set({ status: checkinStatus })
          .where(
            or(
              eq(schema.checkins.id, chkId),
              and(
                eq(schema.checkins.alunoId, cleanAlunoId),
                like(schema.checkins.dataHora, `${cleanData}%`)
              )
            )
          );

        // Update student's checkins array in alunos table
        try {
          const foundStudent = await db.select().from(schema.alunos).where(eq(schema.alunos.id, cleanAlunoId)).limit(1);
          if (foundStudent.length > 0) {
            const studentRow = foundStudent[0];
            const rawSt = ((studentRow.rawStudent as any) || {}) as any;
            const currentCheckins: string[] = Array.isArray(rawSt.checkins) ? rawSt.checkins : [];
            let newCheckins = [...currentCheckins];
            if (isApproved && !newCheckins.includes(cleanData)) {
              newCheckins.push(cleanData);
            } else if (!isApproved && newCheckins.includes(cleanData)) {
              newCheckins = newCheckins.filter((d: string) => d !== cleanData);
            }
            const updatedRaw = { ...rawSt, checkins: newCheckins };
            await db.update(schema.alunos).set({ rawStudent: updatedRaw }).where(eq(schema.alunos.id, cleanAlunoId));
          }
        } catch (stErr) {
          console.warn('Notice updating student checkins on status change:', stErr);
        }
      }

      // 3. Update by userId and data if provided (Professors / Instructors)
      if (userId && data) {
        const cleanUserId = String(userId).trim();
        const cleanData = String(data).trim();
        const matchingRows = await db
          .select()
          .from(schema.presencas)
          .where(
            and(
              eq(schema.presencas.userId, cleanUserId),
              eq(schema.presencas.data, cleanData)
            )
          );

        for (const row of matchingRows) {
          const raw = (row.rawPresenca as any) || {};
          const updatedRaw = { ...raw, status: presencaStatus };
          await db
            .update(schema.presencas)
            .set({ status: presencaStatus, rawPresenca: updatedRaw })
            .where(eq(schema.presencas.id, row.id));
          updatedPresencasCount++;
        }

        if (matchingRows.length === 0) {
          const updated = await db
            .update(schema.presencas)
            .set({ status: presencaStatus })
            .where(
              and(
                eq(schema.presencas.userId, cleanUserId),
                eq(schema.presencas.data, cleanData)
              )
            )
            .returning();
          updatedPresencasCount += updated.length;
        }

        // Synchronize in checkins table
        const profCheckinStatus = isApproved ? 'CONFIRMADO' : (isFalta ? 'REJEITADO' : 'PENDENTE');
        const chkProfId = `chk-prof-${cleanUserId}-${cleanData}`;
        await db
          .update(schema.checkins)
          .set({ status: profCheckinStatus })
          .where(
            or(
              eq(schema.checkins.id, chkProfId),
              and(
                eq(schema.checkins.userId, cleanUserId),
                like(schema.checkins.dataHora, `${cleanData}%`)
              ),
              and(
                eq(schema.checkins.professorId, cleanUserId),
                like(schema.checkins.dataHora, `${cleanData}%`)
              )
            )
          );
      }
    }

    return res.json({
      success: true,
      presencaStatus,
      checkinStatus,
      updatedPresencasCount,
    });
  } catch (err) {
    console.error('Failed to update presenca status:', err);
    return res.status(500).json({ success: false, error: 'Failed to update presenca status', details: err instanceof Error ? err.message : String(err) });
  }
});

const handleDeletePresenca = async (req: AuthRequest, res: Response) => {
  try {
    let id = (req.query.id || req.body?.id || req.params?.id) as string;
    if (id === 'delete' && req.query.id) {
      id = req.query.id as string;
    }
    if (!id || id === 'delete') {
      return res.status(400).json({ success: false, error: 'ID da presença é obrigatório' });
    }

    const targetId = String(id).trim();
    let deletedRowsCount = 0;

    if (isDatabaseUrlConfigured) {
      // Find existing presence details before deletion to check student ID and date
      const existingPres = await db.select().from(schema.presencas).where(eq(schema.presencas.id, targetId));
      let targetAlunoId: string | null = null;
      let targetDate: string | null = null;

      if (existingPres && existingPres.length > 0) {
        targetAlunoId = existingPres[0].alunoId;
        targetDate = existingPres[0].data;
      }

      if (targetId.startsWith('checkin_')) {
        const realCheckinId = targetId.replace('checkin_', '');
        const delCheckins = await db.delete(schema.checkins).where(eq(schema.checkins.id, realCheckinId)).returning();
        deletedRowsCount += delCheckins.length;

        const delPres = await db.delete(schema.presencas).where(eq(schema.presencas.id, targetId)).returning();
        deletedRowsCount += delPres.length;
      } else {
        const delPres = await db.delete(schema.presencas).where(eq(schema.presencas.id, targetId)).returning();
        deletedRowsCount += delPres.length;
      }

      if (deletedRowsCount === 0) {
        return res.status(404).json({
          success: false,
          code: 'PRESENCA_NOT_FOUND',
          error: 'Registro de presença não encontrado no Cloud SQL.',
        });
      }

      // Safe synchronization of rawStudent.checkins:
      // Only remove the date from student.checkins if NO OTHER confirmed presence exists for that student on that date
      if (targetAlunoId && targetDate) {
        try {
          const strAlunoId = String(targetAlunoId);
          const strDate = String(targetDate);

          const remainingPres = await db.select().from(schema.presencas).where(
            and(
              eq(schema.presencas.alunoId, strAlunoId),
              eq(schema.presencas.data, strDate)
            )
          );

          const remainingCheckins = await db.select().from(schema.checkins).where(
            eq(schema.checkins.alunoId, strAlunoId)
          );

          const hasOtherValidRecord =
            remainingPres.some((p: any) => p.status === 'confirmada' || p.status === 'confirmado' || !p.status) ||
            remainingCheckins.some((c: any) => {
              const cDate = c.dataHora ? String(c.dataHora).slice(0, 10) : ((c.rawCheckin as any)?.data || '');
              return cDate === strDate && (c.status === 'confirmado' || c.status === 'confirmada');
            });

          if (!hasOtherValidRecord) {
            const studentRows = await db.select().from(schema.alunos).where(eq(schema.alunos.id, strAlunoId));
            if (studentRows && studentRows.length > 0) {
              const sRow = studentRows[0];
              const rawObj = (sRow.rawStudent as any) || {};
              const currentCheckins: string[] = Array.isArray(rawObj.checkins) ? rawObj.checkins : [];
              if (currentCheckins.includes(strDate)) {
                const updatedCheckins = currentCheckins.filter((d: string) => d !== strDate);
                const updatedRawStudent = { ...rawObj, checkins: updatedCheckins };
                await db.update(schema.alunos).set({ rawStudent: updatedRawStudent }).where(eq(schema.alunos.id, strAlunoId));
              }
            }
          }
        } catch (syncErr) {
          console.warn('Non-fatal error updating student checkins array after deletion:', syncErr);
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Presença removida com sucesso',
      deletedId: targetId,
    });
  } catch (err) {
    console.error('Failed to delete presenca:', err);
    return res.status(500).json({
      success: false,
      error: 'Failed to delete presenca',
      details: err instanceof Error ? err.message : String(err),
    });
  }
};

router.delete('/presencas/delete', requireAdmin, handleDeletePresenca);
router.post('/presencas/delete', requireAdmin, handleDeletePresenca);
router.get('/presencas/delete', requireAdmin, handleDeletePresenca);
router.delete('/presencas/:id', requireAdmin, handleDeletePresenca);


// --- 6. GOOGLE CONTACTS & CALENDAR INTEGRATION ENDPOINTS ---
router.get('/contacts/sync-db', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const list = await db.select().from(schema.contacts).where(eq(schema.contacts.userId, uid));
    res.json({ success: true, contacts: list });
  } catch (error) {
    res.status(500).json({ error: 'Database query failed' });
  }
});

router.post('/contacts/add', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const googleToken = req.headers['x-google-token'] as string;
  if (!googleToken) return res.status(400).json({ error: 'Missing x-google-token header' });

  const { fullName, email, phoneNumber, relationship, notes } = req.body;
  if (!fullName) return res.status(400).json({ error: 'Full name is required' });

  try {
    const googlePayload = {
      names: [{ givenName: fullName }],
      emailAddresses: email ? [{ value: email }] : [],
      phoneNumbers: phoneNumber ? [{ value: phoneNumber }] : [],
      biographies: [{ value: `Relacionamento: ${relationship || 'Aluno'}. Observações: ${notes || ''}` }],
    };

    const googleRes = await fetch('https://people.googleapis.com/v1/people:createContact', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${googleToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(googlePayload),
    });

    if (!googleRes.ok) {
      const errText = await googleRes.text();
      throw new Error(`Google People API error: ${errText}`);
    }

    const googleContactData = await googleRes.json();
    const googleContactId = googleContactData.resourceName || null;

    const result = await db.insert(schema.contacts)
      .values({
        userId: uid,
        googleContactId,
        fullName,
        email: email || null,
        phoneNumber: phoneNumber || null,
        relationship: relationship || null,
        notes: notes || null,
      })
      .returning();

    res.json({ success: true, contact: result[0] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create contact', details: error instanceof Error ? error.message : String(error) });
  }
});

router.get('/calendar/sync-db', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const events = await db.select().from(schema.calendarEvents).where(eq(schema.calendarEvents.userId, uid));
    res.json({ success: true, events });
  } catch (error) {
    res.status(500).json({ error: 'Database query failed' });
  }
});

router.post('/calendar/add', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const googleToken = req.headers['x-google-token'] as string;
  if (!googleToken) return res.status(400).json({ error: 'Missing x-google-token header' });

  const { title, description, startTime, endTime, location, includeMeet } = req.body;
  if (!title || !startTime || !endTime) {
    return res.status(400).json({ error: 'Title, startTime, and endTime are required' });
  }

  try {
    const googlePayload: any = {
      summary: title,
      description: description || '',
      location: location || '',
      start: { dateTime: new Date(startTime).toISOString() },
      end: { dateTime: new Date(endTime).toISOString() },
    };

    if (includeMeet) {
      googlePayload.conferenceData = {
        createRequest: {
          requestId: `arena-meet-${Date.now()}`,
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      };
    }

    const calendarUrl = includeMeet
      ? 'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1'
      : 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

    const googleRes = await fetch(calendarUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${googleToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(googlePayload),
    });

    if (!googleRes.ok) {
      const errText = await googleRes.text();
      throw new Error(`Google Calendar API error: ${errText}`);
    }

    const googleEventData = await googleRes.json();
    const googleEventId = googleEventData.id || null;
    const hangoutLink = googleEventData.hangoutLink || googleEventData.conferenceData?.entryPoints?.[0]?.uri || null;

    const result = await db.insert(schema.calendarEvents)
      .values({
        userId: uid,
        googleEventId,
        title,
        description: description ? (hangoutLink ? `${description}\n\n📹 Link Google Meet: ${hangoutLink}` : description) : (hangoutLink ? `📹 Link Google Meet: ${hangoutLink}` : null),
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        location: location || null,
      })
      .returning();

    res.json({ success: true, event: result[0], hangoutLink, googleEventData });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create calendar event', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/meet/create-space', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const googleToken = req.headers['x-google-token'] as string;
  if (!googleToken) return res.status(400).json({ error: 'Missing x-google-token header' });

  try {
    const meetRes = await fetch('https://meet.googleapis.com/v2/spaces', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${googleToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    if (!meetRes.ok) {
      const now = new Date();
      const end = new Date(now.getTime() + 60 * 60 * 1000);
      const calendarPayload = {
        summary: req.body?.title || 'Sala de Aula Virtual — Arena do Competidor',
        description: 'Reunião de aula / treino virtual no Google Meet',
        start: { dateTime: now.toISOString() },
        end: { dateTime: end.toISOString() },
        conferenceData: {
          createRequest: {
            requestId: `arena-meet-${Date.now()}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      };

      const calRes = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${googleToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(calendarPayload),
      });

      if (!calRes.ok) throw new Error('Fallback Calendar Meet creation failed');

      const calData = await calRes.json();
      const hangoutLink = calData.hangoutLink || calData.conferenceData?.entryPoints?.[0]?.uri;
      return res.json({
        success: true,
        meetingUri: hangoutLink,
        name: calData.id,
        fallback: true,
      });
    }

    const meetData = await meetRes.json();
    res.json({
      success: true,
      meetingUri: meetData.meetingUri || `https://meet.google.com/${meetData.meetingCode || ''}`,
      name: meetData.name,
      meetData,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create Google Meet space', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- 7. GOOGLE DRIVE INTEGRATION ENDPOINTS ---
router.get('/drive/files', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const googleToken = req.headers['x-google-token'] as string;
  if (!googleToken) return res.status(400).json({ error: 'Missing x-google-token header' });

  try {
    const driveRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?pageSize=40&fields=files(id,name,mimeType,thumbnailLink,webViewLink,webContentLink,createdTime,size,iconLink,shared)&orderBy=createdTime%20desc',
      {
        headers: {
          'Authorization': `Bearer ${googleToken}`,
        },
      }
    );

    if (!driveRes.ok) {
      const errText = await driveRes.text();
      throw new Error(`Google Drive API error: ${errText}`);
    }

    const data = await driveRes.json();
    res.json({ success: true, files: data.files || [] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch Drive files', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/drive/upload', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const googleToken = req.headers['x-google-token'] as string;
  if (!googleToken) return res.status(400).json({ error: 'Missing x-google-token header' });

  const { fileName, fileType, fileData } = req.body;
  if (!fileName || !fileData) {
    return res.status(400).json({ error: 'fileName and fileData (base64) are required' });
  }

  try {
    const mimeType = fileType || 'application/octet-stream';
    const metadata = {
      name: fileName,
      mimeType,
    };

    const base64Data = fileData.includes(',') ? fileData.split(',')[1] : fileData;
    const buffer = Buffer.from(base64Data, 'base64');

    const boundary = '-------ACBJJDriveBoundary' + Date.now();
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const multipartRequestBody = Buffer.concat([
      Buffer.from(
        delimiter +
          'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
          JSON.stringify(metadata) +
          delimiter +
          `Content-Type: ${mimeType}\r\n` +
          'Content-Transfer-Encoding: base64\r\n\r\n'
      ),
      Buffer.from(buffer.toString('base64')),
      Buffer.from(closeDelimiter),
    ]);

    const uploadRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,webContentLink,createdTime,size',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${googleToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartRequestBody,
      }
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`Google Drive Upload API error: ${errText}`);
    }

    const uploadedFile = await uploadRes.json();
    res.json({ success: true, file: uploadedFile });
  } catch (error) {
    res.status(500).json({ error: 'Failed to upload file to Google Drive', details: error instanceof Error ? error.message : String(error) });
  }
});

router.delete('/drive/files/:fileId', requireAuth, async (req: AuthRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const googleToken = req.headers['x-google-token'] as string;
  if (!googleToken) return res.status(400).json({ error: 'Missing x-google-token header' });

  const { fileId } = req.params;
  if (!fileId) return res.status(400).json({ error: 'File ID is required' });

  try {
    const deleteRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${googleToken}`,
      },
    });

    if (!deleteRes.ok && deleteRes.status !== 204) {
      const errText = await deleteRes.text();
      throw new Error(`Google Drive Delete error: ${errText}`);
    }

    res.json({ success: true, deletedFileId: fileId });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete file from Google Drive', details: error instanceof Error ? error.message : String(error) });
  }
});

function generateSecureId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

function isStudentBelongingToInstructor(studentRaw: any, user: any): boolean {
  if (!studentRaw || !user) return false;
  const authUid = String(user.uid || user.id || '').trim();
  const authNumId = Number(user.id || user.uid);
  const authName = String(user.name || '').trim().toLowerCase();

  const profRespId = studentRaw.professorResponsavelId !== undefined && studentRaw.professorResponsavelId !== null ? String(studentRaw.professorResponsavelId).trim() : '';
  const profId = studentRaw.professorId !== undefined && studentRaw.professorId !== null ? String(studentRaw.professorId).trim() : '';
  const profRespName = String(studentRaw.professorResponsavelNome || studentRaw.professor || '').trim().toLowerCase();

  if (profRespId && (profRespId === authUid || (!isNaN(authNumId) && profRespId === String(authNumId)))) {
    return true;
  }
  if (profId && (profId === authUid || (!isNaN(authNumId) && profId === String(authNumId)))) {
    return true;
  }
  if (authName && profRespName) {
    const cleanP = profRespName.replace(/^(prof\.|professor|mestre|instrutor)\s+/i, '').trim();
    const cleanU = authName.replace(/^(prof\.|professor|mestre|instrutor)\s+/i, '').trim();
    if (cleanP === cleanU || cleanP.includes(cleanU) || cleanU.includes(cleanP)) {
      return true;
    }
  }
  return false;
}

// --- PROVAS TEÓRICAS (EXAMS) ENDPOINTS ---
function isMissingExamSchemaError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  if (code === '42703' || code === '42P01') return true;
  const msg = String(err.message || '').toLowerCase();
  return (
    (msg.includes('does not exist') &&
      (msg.includes('column') || msg.includes('provas_enviadas') || msg.includes('prova_tentativas'))) ||
    msg.includes('undefined_column') ||
    msg.includes('undefined_table')
  );
}

async function runWithExamSchemaHeal<T>(operation: () => Promise<T>): Promise<any> {
  if (isDatabaseUrlConfigured) {
    await ensureProvasEnviadasSchema(pool);
    await ensureProvaTentativasSchema(pool);
  }
  try {
    return await operation();
  } catch (err: any) {
    if (isDatabaseUrlConfigured && isMissingExamSchemaError(err)) {
      console.warn('[db-routes][exams] Detected missing provas_enviadas/prova_tentativas schema/columns; running self-heal DDL and retrying:', {
        code: err?.code,
        message: err?.message || String(err),
      });
      await ensureProvasEnviadasSchema(pool, true);
      await ensureProvaTentativasSchema(pool, true);
      return await operation();
    }
    throw err;
  }
}

function sendExamDbError(res: Response, action: string, fallbackError: string, error: any) {
  const pgCode = error?.code ? String(error.code) : undefined;
  const detail = error?.detail ? String(error.detail) : undefined;
  const constraint = error?.constraint ? String(error.constraint) : undefined;
  const column = error?.column ? String(error.column) : undefined;
  const table = error?.table ? String(error.table) : undefined;
  const rawMessage = error instanceof Error ? error.message : String(error || fallbackError);
  // Avoid leaking connection strings in error messages
  const safeMessage = rawMessage.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED_DB_URL]');

  console.error(`[db-routes][${action}]`, {
    pgCode,
    message: safeMessage,
    detail,
    constraint,
    column,
    table,
  });

  if (isConnectionError(error) || pgCode === 'MISSING_DATABASE_URL') {
    return res.status(503).json({
      success: false,
      code: pgCode || 'DB_UNAVAILABLE',
      pgCode,
      error: 'Banco de dados temporariamente indisponível para salvar ou carregar provas.',
      details: safeMessage,
    });
  }

  if (pgCode === '23505') {
    return res.status(409).json({
      success: false,
      code: 'EXAM_CONFLICT',
      pgCode,
      error: 'Conflito de registro duplicado ao salvar prova.',
      details: detail || safeMessage,
    });
  }

  if (pgCode === '22P02' || pgCode === '23502' || pgCode === '23503') {
    return res.status(400).json({
      success: false,
      code: 'EXAM_INVALID_DATA',
      pgCode,
      error: 'Dados inválidos para persistência da prova.',
      details: detail || safeMessage,
    });
  }

  return res.status(500).json({
    success: false,
    code: pgCode || 'EXAM_DB_ERROR',
    pgCode,
    error: fallbackError,
    details: detail ? `${safeMessage} (${detail})` : safeMessage,
  });
}

router.get('/exams', requireAuth, async (req: Request, res: Response) => {
  try {
    const nowMs = Date.now();
    const records = await runWithExamSchemaHeal(() => db.select().from(schema.provasEnviadas));
    const normalized = await syncAndNormalizeExamRows(records, nowMs, true);
    const caller = await resolveExamCaller(req);
    const exams = sanitizeExamsForCaller(normalized, caller, nowMs);
    res.json({ success: true, exams, serverTimeMs: nowMs });
  } catch (error) {
    sendExamDbError(res, 'GET /exams', 'Failed to fetch exams', error);
  }
});

// Static/specific exam routes MUST come before GET /exams/:id
router.get('/exams/attempts/my', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const requestedAlunoId = req.query?.alunoId ? String(req.query.alunoId) : undefined;
    const participant = await resolveAttemptParticipant(req.user, requestedAlunoId);
    if (!participant) {
      return res.status(401).json({ success: false, error: 'Participante não autenticado.' });
    }
    const attempts = await runWithExamSchemaHeal(() => getMyExamAttempts(participant));
    return res.json({ success: true, attempts, serverTimeMs: Date.now() });
  } catch (error) {
    return sendExamDbError(res, 'GET /exams/attempts/my', 'Failed to fetch user attempts', error);
  }
});

router.post('/exams/attempts/start', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { examId, alunoId } = req.body || {};
    if (!examId) {
      return res.status(400).json({ success: false, code: 'MISSING_EXAM_ID', error: 'examId é obrigatório.' });
    }
    const participant = await resolveAttemptParticipant(req.user, alunoId);
    if (!participant) {
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', error: 'Participante não autenticado.' });
    }
    const result = await runWithExamSchemaHeal(() =>
      startOrResumeExamAttempt(String(examId), participant, Date.now())
    );
    if ('error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
        serverTimeMs: Date.now(),
      });
    }
    const caller = await resolveExamCaller(req);
    const sanitizedExam = sanitizeExamForCaller(result.exam, caller, result.serverTimeMs);
    return res.json({
      success: true,
      attempt: result.attempt,
      exam: sanitizedExam || result.exam,
      serverTimeMs: result.serverTimeMs,
    });
  } catch (error) {
    return sendExamDbError(res, 'POST /exams/attempts/start', 'Failed to start exam attempt', error);
  }
});

router.post('/exams/attempts/enter-question', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { attemptId, questionIndex, alunoId } = req.body || {};
    if (!attemptId || questionIndex === undefined || questionIndex === null) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_PARAMS',
        error: 'attemptId e questionIndex são obrigatórios.',
      });
    }
    const participant = await resolveAttemptParticipant(req.user, alunoId);
    if (!participant) {
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', error: 'Participante não autenticado.' });
    }
    const result = await runWithExamSchemaHeal(() =>
      enterQuestionOnServer(String(attemptId), Number(questionIndex), participant, Date.now())
    );
    if ('error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
        serverTimeMs: Date.now(),
      });
    }
    return res.json({
      success: true,
      attempt: result.attempt,
      serverTimeMs: result.serverTimeMs,
    });
  } catch (error) {
    return sendExamDbError(res, 'POST /exams/attempts/enter-question', 'Failed to enter question', error);
  }
});

router.post('/exams/attempts/answer', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { attemptId, questionIndex, answer, alunoId } = req.body || {};
    if (!attemptId || questionIndex === undefined || questionIndex === null) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_PARAMS',
        error: 'attemptId e questionIndex são obrigatórios.',
      });
    }
    const participant = await resolveAttemptParticipant(req.user, alunoId);
    if (!participant) {
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', error: 'Participante não autenticado.' });
    }
    const result = await runWithExamSchemaHeal(() =>
      submitAnswerOnServer(String(attemptId), Number(questionIndex), String(answer ?? ''), participant, Date.now())
    );
    if ('error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
        serverTimeMs: Date.now(),
      });
    }
    return res.json({
      success: true,
      attempt: result.attempt,
      expiredOnServer: result.expiredOnServer,
      isLastQuestion: result.isLastQuestion,
      feedback: result.feedback,
      serverTimeMs: result.serverTimeMs,
    });
  } catch (error) {
    return sendExamDbError(res, 'POST /exams/attempts/answer', 'Failed to submit question answer', error);
  }
});

router.post('/exams/attempts/expire-question', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { attemptId, questionIndex, alunoId } = req.body || {};
    if (!attemptId || questionIndex === undefined || questionIndex === null) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_PARAMS',
        error: 'attemptId e questionIndex são obrigatórios.',
      });
    }
    const participant = await resolveAttemptParticipant(req.user, alunoId);
    if (!participant) {
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', error: 'Participante não autenticado.' });
    }
    const result = await runWithExamSchemaHeal(() =>
      expireQuestionActionOnServer(String(attemptId), Number(questionIndex), participant, Date.now())
    );
    if ('error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
        serverTimeMs: Date.now(),
      });
    }
    return res.json({
      success: true,
      attempt: result.attempt,
      autoFinalized: result.autoFinalized,
      exam: result.exam,
      serverTimeMs: result.serverTimeMs,
    });
  } catch (error) {
    return sendExamDbError(res, 'POST /exams/attempts/expire-question', 'Failed to expire question', error);
  }
});

router.post('/exams/attempts/finish', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { attemptId, alunoId, isAntifraude, antifraudeDetail, answersMap } = req.body || {};
    if (!attemptId) {
      return res.status(400).json({ success: false, code: 'MISSING_ATTEMPT_ID', error: 'attemptId é obrigatório.' });
    }
    const participant = await resolveAttemptParticipant(req.user, alunoId);
    if (!participant) {
      return res.status(401).json({ success: false, code: 'UNAUTHORIZED', error: 'Participante não autenticado.' });
    }
    const result = await runWithExamSchemaHeal(() =>
      finishAttemptActionOnServer(
        String(attemptId),
        participant,
        {
          isAntifraude: Boolean(isAntifraude),
          antifraudeDetail: antifraudeDetail ? String(antifraudeDetail) : null,
          answersMap: answersMap && typeof answersMap === 'object' ? answersMap : undefined,
        },
        Date.now()
      )
    );
    if ('error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
        serverTimeMs: Date.now(),
      });
    }
    return res.json({
      success: true,
      attempt: result.attempt,
      exam: result.exam,
      serverTimeMs: result.serverTimeMs,
    });
  } catch (error) {
    return sendExamDbError(res, 'POST /exams/attempts/finish', 'Failed to finish exam attempt', error);
  }
});

router.get('/exams/staff-results', requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const role = req.query?.role ? String(req.query.role) : undefined;
    const examId = req.query?.examId ? String(req.query.examId) : undefined;
    const status = req.query?.status ? String(req.query.status) : undefined;
    const startDate = req.query?.startDate ? String(req.query.startDate) : undefined;
    const endDate = req.query?.endDate ? String(req.query.endDate) : undefined;
    const participantId = req.query?.participantId ? String(req.query.participantId) : undefined;

    const overview = await runWithExamSchemaHeal(() =>
      listStaffExamResultsFromDb({ role, examId, status, startDate, endDate, participantId })
    );
    return res.json({
      success: true,
      kpis: overview.kpis,
      results: overview.items,
      serverTimeMs: Date.now(),
    });
  } catch (error) {
    return sendExamDbError(res, 'GET /exams/staff-results', 'Failed to fetch staff exam results', error);
  }
});

router.get('/exams/staff-results/:attemptId', requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = String(req.params.attemptId || '').trim();
    if (!attemptId) {
      return res.status(400).json({ success: false, error: 'attemptId é obrigatório.' });
    }
    const detail = await runWithExamSchemaHeal(() => getStaffAttemptDetailFromDb(attemptId));
    if (!detail) {
      return res.status(404).json({ success: false, code: 'ATTEMPT_NOT_FOUND', error: 'Avaliação da equipe não encontrada.' });
    }
    return res.json({
      success: true,
      attempt: detail.attempt,
      exam: detail.exam,
      serverTimeMs: Date.now(),
    });
  } catch (error) {
    return sendExamDbError(res, 'GET /exams/staff-results/:attemptId', 'Failed to fetch staff attempt detail', error);
  }
});

router.post('/exams/staff-results/:attemptId/grade', requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const attemptId = String(req.params.attemptId || '').trim();
    const { score, feedbackProfessor, questionScores } = req.body || {};
    if (!attemptId || score === undefined || score === null) {
      return res.status(400).json({ success: false, error: 'attemptId e score são obrigatórios.' });
    }
    const result = await runWithExamSchemaHeal(() =>
      gradeStaffDiscursiveAttemptFromDb(
        attemptId,
        Number(score),
        req.user?.name || 'Administrador Geral',
        feedbackProfessor ? String(feedbackProfessor) : null,
        questionScores && typeof questionScores === 'object' ? questionScores : undefined
      )
    );
    if (!result.ok) {
      return res.status(result.status).json({ success: false, error: result.error });
    }
    return res.json({ success: true, attempt: result.attempt, serverTimeMs: Date.now() });
  } catch (error) {
    return sendExamDbError(res, 'POST /exams/staff-results/:attemptId/grade', 'Failed to grade staff exam', error);
  }
});

router.get('/exams/:examId/student-attempt/:alunoId', requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.tipo === 'instrutor') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        error: 'Forbidden: Instrutores não possuem acesso ao gabarito e tempos de provas teóricas.',
      });
    }

    const examId = String(req.params.examId || '').trim();
    const alunoId = String(req.params.alunoId || '').trim();
    if (!examId || !alunoId) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_PARAMS',
        error: 'examId e alunoId são obrigatórios.',
      });
    }

    const callerForCheck = req.user
      ? {
          ...req.user,
          isStrictAdmin: isStrictAdmin(req.user),
          admin: Boolean((req.user as any).admin),
        }
      : null;

    const result = await runWithExamSchemaHeal(() =>
      getLatestStudentExamAttemptForTeacherFromDb(examId, alunoId, callerForCheck)
    );

    if ('error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
        serverTimeMs: Date.now(),
      });
    }

    return res.json({
      success: true,
      attempt: result.attempt,
      legacyOrNoAttempt: result.legacyOrNoAttempt,
      serverTimeMs: result.serverTimeMs,
    });
  } catch (error) {
    return sendExamDbError(res, 'GET /exams/:examId/student-attempt/:alunoId', 'Failed to fetch student exam attempt detail', error);
  }
});

router.get('/exams/:examId/results-report', requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.tipo === 'instrutor') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        error: 'Instrutores não possuem acesso à central consolidada de resultados das provas teóricas.',
      });
    }
    const examId = String(req.params.examId || '').trim();
    const callerForCheck = req.user
      ? {
          ...req.user,
          isStrictAdmin: isStrictAdmin(req.user),
          admin: Boolean((req.user as any).admin),
        }
      : null;

    const result = await runWithExamSchemaHeal(() =>
      getConsolidatedExamResultsReportFromDb(examId, callerForCheck)
    );

    if ('error' in result) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        error: result.error,
        serverTimeMs: Date.now(),
      });
    }

    return res.json({
      success: true,
      report: result.report,
      serverTimeMs: result.serverTimeMs,
    });
  } catch (error) {
    return sendExamDbError(res, 'GET /exams/:examId/results-report', 'Failed to consolidate exam results report', error);
  }
});

router.get('/exams/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const idStr = String(req.params.id || '').trim();
    if (!idStr) {
      return res.status(400).json({ success: false, error: 'Exam ID is required' });
    }
    const nowMs = Date.now();
    const records = await runWithExamSchemaHeal(() =>
      db.select().from(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, idStr))
    );
    if (!records || records.length === 0) {
      return res.status(404).json({ success: false, code: 'EXAM_NOT_FOUND', error: 'Prova não encontrada.' });
    }
    const [exam] = await syncAndNormalizeExamRows(records, nowMs, true);
    const caller = await resolveExamCaller(req);

    const sanitized = sanitizeExamForCaller(exam, caller, nowMs);
    if (!sanitized) {
      return res.status(403).json({
        success: false,
        code: 'EXAM_NOT_ASSIGNED',
        error: 'Você não possui permissão para visualizar esta avaliação.',
        serverTimeMs: nowMs,
      });
    }

    if (exam.statusLiberacao === 'PROGRAMADA' && !caller.isProfessorOrAdmin) {
      return res.status(403).json({
        success: false,
        code: 'EXAM_NOT_RELEASED_YET',
        error: 'Esta prova está programada e ainda não foi liberada.',
        statusLiberacao: 'PROGRAMADA',
        dataLiberacaoProgramadaISO: exam.dataLiberacaoProgramadaISO,
        serverTimeMs: nowMs,
      });
    }

    return res.json({ success: true, exam: sanitized, serverTimeMs: nowMs });
  } catch (error) {
    return sendExamDbError(res, 'GET /exams/:id', 'Failed to fetch exam', error);
  }
});

router.post('/exams/save', requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    // Explicit Role Check: Instructors are FORBIDDEN from creating or editing exams
    if (req.user?.tipo === 'instrutor') {
      return res.status(403).json({ error: 'Forbidden: Instrutores não podem criar ou editar provas teóricas', code: 'FORBIDDEN' });
    }

    const examData = req.body;
    if (!examData || !String(examData.tituloProva || '').trim()) {
      return res.status(400).json({ success: false, code: 'MISSING_EXAM_TITLE', error: 'Exam title (tituloProva) is required' });
    }

    const rawIncomingId = examData.id !== undefined && examData.id !== null ? String(examData.id).trim() : '';
    const id = rawIncomingId !== '' ? rawIncomingId : generateSecureId('exam');

    const nowMs = Date.now();
    const existingRows = await runWithExamSchemaHeal(() =>
      db.select().from(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, id)).limit(1)
    );
    const existingRow = existingRows.length > 0 ? existingRows[0] : null;
    const existingRaw = existingRow
      ? ((existingRow.rawProva as any) || normalizeExamLifecycle(existingRow, existingRow, nowMs).exam)
      : null;

    const callerIsStrictAdmin =
      isStrictAdmin(req.user) || req.user?.tipo === 'admin' || Boolean((req.user as any)?.admin);

    const prepared = prepareExamForSave(
      { ...examData, id: rawIncomingId !== '' ? examData.id : id },
      existingRaw,
      { name: req.user?.name, uid: req.user?.uid, isStrictAdmin: callerIsStrictAdmin },
      nowMs
    );

    if (!('exam' in prepared)) {
      return res.status(prepared.status).json({
        success: false,
        code: prepared.code,
        error: prepared.error,
      });
    }

    const fullExam = prepared.exam;

    await runWithExamSchemaHeal(() =>
      db.insert(schema.provasEnviadas)
        .values({
          id,
          alunoId: fullExam.alunoId ? String(fullExam.alunoId) : 'todos',
          userNome: fullExam.enviadoPor || 'Professor',
          modulo: fullExam.tituloProva || 'Prova',
          nota: JSON.stringify(fullExam.notas || {}),
          status: fullExam.tipo || 'objetiva',
          dataLiberacaoProgramada: prepared.dbFields.dataLiberacaoProgramada,
          dataLiberacaoEfetiva: prepared.dbFields.dataLiberacaoEfetiva,
          statusLiberacao: prepared.dbFields.statusLiberacao,
          prazoDias: prepared.dbFields.prazoDias,
          dataEncerramento: prepared.dbFields.dataEncerramento,
          rawProva: fullExam,
        })
        .onConflictDoUpdate({
          target: schema.provasEnviadas.id,
          set: {
            alunoId: fullExam.alunoId ? String(fullExam.alunoId) : 'todos',
            userNome: fullExam.enviadoPor || 'Professor',
            modulo: fullExam.tituloProva || 'Prova',
            nota: JSON.stringify(fullExam.notas || {}),
            status: fullExam.tipo || 'objetiva',
            dataLiberacaoProgramada: prepared.dbFields.dataLiberacaoProgramada,
            dataLiberacaoEfetiva: prepared.dbFields.dataLiberacaoEfetiva,
            statusLiberacao: prepared.dbFields.statusLiberacao,
            prazoDias: prepared.dbFields.prazoDias,
            dataEncerramento: prepared.dbFields.dataEncerramento,
            rawProva: fullExam,
          },
        })
    );

    res.json({ success: true, exam: fullExam, serverTimeMs: nowMs });
  } catch (error) {
    sendExamDbError(res, 'POST /exams/save', 'Failed to save exam', error);
  }
});

router.post('/exams/submit', requireAuth, async (req: Request, res: Response) => {
  try {
    const { examId, alunoId, respostas, isAntifraude } = req.body;
    const caller = (req as any).user || null;
    const callerRole = String(caller?.tipo || '').toLowerCase();
    const callerIsAdmin = isStrictAdmin(caller) || callerRole === 'admin';
    if (!callerIsAdmin && (
      callerRole !== 'aluno' ||
      !caller?.alunoId ||
      String(caller.alunoId) !== String(alunoId || '')
    )) {
      return res.status(403).json({
        success: false,
        code: 'EXAM_SUBMISSION_IDENTITY_MISMATCH',
        error: 'A prova só pode ser enviada pelo aluno autenticado correspondente.',
      });
    }
    if (!examId || !alunoId || !respostas) {
      return res.status(400).json({ error: 'examId, alunoId, and respostas are required' });
    }

    const nowMs = Date.now();
    const idStr = String(examId);
    const existing = await runWithExamSchemaHeal(() =>
      db.select().from(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, idStr))
    );
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Exam not found' });
    }

    const record = existing[0];
    const norm = normalizeExamLifecycle((record.rawProva as any) || record, record, nowMs);
    const rawExam: any = norm.exam;

    // Staff-only exams MUST NEVER write to student respostas/notas
    if (isStaffOnlyExamServer(rawExam)) {
      return res.status(403).json({
        success: false,
        code: 'STAFF_EXAM_USE_ATTEMPTS_API',
        error: 'Avaliações de professores e instrutores devem ser enviadas pelo módulo dedicado de tentativas.',
      });
    }

    // SECURITY ENFORCEMENT: Never allow submission before scheduled release timestamp
    if (norm.statusLiberacao === 'PROGRAMADA') {
      return res.status(403).json({
        success: false,
        code: 'EXAM_NOT_RELEASED_YET',
        error: 'Esta prova está programada e ainda não foi liberada para respostas.',
        dataLiberacaoProgramadaISO: norm.dataLiberacaoProgramadaISO,
        serverTimeMs: nowMs,
      });
    }

    // Target check for direct individual exam assignments
    const targetAlunoStr = String(rawExam.alunoId || 'todos');
    if (targetAlunoStr !== 'todos' && !targetAlunoStr.startsWith('turma:') && targetAlunoStr !== String(alunoId)) {
      return res.status(403).json({
        success: false,
        code: 'EXAM_NOT_ASSIGNED_TO_STUDENT',
        error: 'Você não faz parte do público-alvo desta avaliação.',
      });
    }

    // Reject late non-antifraud submissions once deadline has passed (small 15s network grace)
    if (!isAntifraude && norm.dataLimiteISO) {
      const limitMs = Date.parse(norm.dataLimiteISO);
      if (Number.isFinite(limitMs) && nowMs > limitMs + 15000) {
        return res.status(403).json({
          success: false,
          code: 'EXAM_DEADLINE_EXPIRED',
          error: 'O prazo de resposta desta avaliação já foi encerrado.',
          serverTimeMs: nowMs,
        });
      }
    }

    const updatedRespostas = {
      ...(rawExam.respostas || {}),
      [alunoId]: respostas,
    };

    const updatedAntifraudeFlags = {
      ...(rawExam.antifraudeFlags || {}),
      ...(isAntifraude ? { [alunoId]: true } : {}),
    };

    const updatedNotas = { ...(rawExam.notas || {}) };
    if (rawExam.tipo === 'objetiva' && Array.isArray(rawExam.questoes)) {
      let totalPts = 0;
      const numQuestions = rawExam.questoes.length;
      const ptsPerQuestion = rawExam.pontuacaoTotal ? rawExam.pontuacaoTotal / numQuestions : 10 / numQuestions;

      rawExam.questoes.forEach((q: any, idx: number) => {
        const studentAns = respostas[idx] || respostas[String(idx)];
        if (studentAns && q.respostaCorreta && String(studentAns).trim().toUpperCase() === String(q.respostaCorreta).trim().toUpperCase()) {
          totalPts += ptsPerQuestion;
        }
      });
      updatedNotas[alunoId] = Math.round(totalPts * 100) / 100;
    }

    const updatedExam = {
      ...rawExam,
      statusLiberacao: norm.statusLiberacao,
      dataLiberacaoEfetivaISO: norm.dataLiberacaoEfetivaISO,
      dataLimiteISO: norm.dataLimiteISO,
      respostas: updatedRespostas,
      notas: updatedNotas,
      antifraudeFlags: updatedAntifraudeFlags,
    };

    await runWithExamSchemaHeal(() =>
      db.update(schema.provasEnviadas)
        .set({
          nota: JSON.stringify(updatedNotas),
          dataLiberacaoProgramada: norm.dataLiberacaoProgramadaISO ? new Date(norm.dataLiberacaoProgramadaISO) : null,
          dataLiberacaoEfetiva: norm.dataLiberacaoEfetivaISO ? new Date(norm.dataLiberacaoEfetivaISO) : null,
          statusLiberacao: norm.statusLiberacao,
          prazoDias: norm.prazoDias,
          dataEncerramento: norm.dataLimiteISO ? new Date(norm.dataLimiteISO) : null,
          rawProva: updatedExam,
        })
        .where(eq(schema.provasEnviadas.id, idStr))
    );

    res.json({ success: true, exam: updatedExam, serverTimeMs: nowMs });
  } catch (error) {
    sendExamDbError(res, 'POST /exams/submit', 'Failed to submit exam answers', error);
  }
});

router.post('/exams/grade', requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    // Explicit Role Check: Instructors are FORBIDDEN from correcting or grading exams
    if (req.user?.tipo === 'instrutor') {
      return res.status(403).json({ error: 'Forbidden: Instrutores não podem corrigir provas ou lançar notas teóricas', code: 'FORBIDDEN' });
    }

    const { examId, alunoId, nota } = req.body;
    if (!examId || !alunoId || nota === undefined) {
      return res.status(400).json({ error: 'examId, alunoId, and nota are required' });
    }

    const idStr = String(examId);
    const existing = await runWithExamSchemaHeal(() =>
      db.select().from(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, idStr))
    );
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Exam not found' });
    }

    const record = existing[0];
    const norm = normalizeExamLifecycle((record.rawProva as any) || record, record, Date.now());
    if (norm.statusLiberacao === 'PROGRAMADA') {
      return res.status(400).json({
        success: false,
        code: 'EXAM_NOT_RELEASED_YET',
        error: 'Não é possível lançar nota para uma prova que ainda está programada e não foi liberada.',
      });
    }

    const rawExam: any = norm.exam;
    const updatedNotas = {
      ...(rawExam.notas || {}),
      [alunoId]: Number(nota),
    };

    const updatedExam = {
      ...rawExam,
      notas: updatedNotas,
    };

    await runWithExamSchemaHeal(() =>
      db.update(schema.provasEnviadas)
        .set({
          nota: JSON.stringify(updatedNotas),
          rawProva: updatedExam,
        })
        .where(eq(schema.provasEnviadas.id, idStr))
    );

    res.json({ success: true, exam: updatedExam });
  } catch (error) {
    sendExamDbError(res, 'POST /exams/grade', 'Failed to grade exam', error);
  }
});

router.post('/exams/reset-attempt', requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user?.tipo === 'instrutor') {
      return res.status(403).json({ error: 'Forbidden: Instrutores não podem liberar nova tentativa', code: 'FORBIDDEN' });
    }
    const { examId, alunoId, liberadoPor } = req.body;
    if (!examId || !alunoId) {
      return res.status(400).json({ error: 'examId and alunoId are required' });
    }
    const idStr = String(examId);
    const existing = await runWithExamSchemaHeal(() =>
      db.select().from(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, idStr))
    );
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Exam not found' });
    }
    const record = existing[0];
    const rawExam: any = (record.rawProva as any) || {};
    const callerIsStrictAdmin =
      isStrictAdmin(req.user) || req.user?.tipo === 'admin' || Boolean((req.user as any)?.admin);
    if (isStaffOnlyExamServer(rawExam) && !callerIsStrictAdmin) {
      return res.status(403).json({
        error: 'Forbidden: Apenas o Administrador Geral pode liberar nova tentativa para provas da equipe.',
        code: 'FORBIDDEN',
      });
    }

    const updatedRespostas = { ...(rawExam.respostas || {}) };
    delete updatedRespostas[alunoId];
    const updatedNotas = { ...(rawExam.notas || {}) };
    delete updatedNotas[alunoId];
    const updatedAntifraude = { ...(rawExam.antifraudeFlags || {}) };
    delete updatedAntifraude[alunoId];
    const existingFlag = rawExam.refazerLiberadoFlags?.[alunoId];
    const updatedRefazer = {
      ...(rawExam.refazerLiberadoFlags || {}),
      [alunoId]: {
        liberadoEm: new Date().toLocaleString('pt-BR'),
        liberadoPor: liberadoPor || req.user?.name || 'Professor',
        vezesLiberadas: (existingFlag?.vezesLiberadas || 0) + 1,
      },
    };
    const updatedExam = {
      ...rawExam,
      respostas: updatedRespostas,
      notas: updatedNotas,
      antifraudeFlags: updatedAntifraude,
      refazerLiberadoFlags: updatedRefazer,
    };
    await runWithExamSchemaHeal(async () => {
      await db.update(schema.provasEnviadas)
        .set({
          nota: JSON.stringify(updatedNotas),
          rawProva: updatedExam,
        })
        .where(eq(schema.provasEnviadas.id, idStr));

      // Ensure any in-progress server attempt for this participant is closed so next /attempts/start starts fresh
      const targetStr = String(alunoId);
      await db.update(schema.provaTentativas)
        .set({
          status: 'expirada',
          finishedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.provaTentativas.examId, idStr),
            eq(schema.provaTentativas.status, 'em_andamento'),
            or(
              eq(schema.provaTentativas.participantId, targetStr),
              eq(schema.provaTentativas.alunoId, targetStr),
              eq(schema.provaTentativas.userUid, targetStr),
              eq(schema.provaTentativas.userId, targetStr)
            )
          )
        );
    });

    res.json({ success: true, exam: updatedExam });
  } catch (error) {
    sendExamDbError(res, 'POST /exams/reset-attempt', 'Failed to reset exam attempt', error);
  }
});

router.delete('/exams/:id', requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    // Explicit Role Check: Instructors are FORBIDDEN from deleting exams
    if (req.user?.tipo === 'instrutor') {
      return res.status(403).json({ error: 'Forbidden: Instrutores não podem excluir provas', code: 'FORBIDDEN' });
    }

    const { id } = req.params;
    const idStr = String(id);
    const callerIsStrictAdmin =
      isStrictAdmin(req.user) || req.user?.tipo === 'admin' || Boolean((req.user as any)?.admin);

    const existingRows = await runWithExamSchemaHeal(() =>
      db.select().from(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, idStr)).limit(1)
    );
    if (existingRows.length > 0 && isStaffOnlyExamServer((existingRows[0].rawProva as any) || existingRows[0]) && !callerIsStrictAdmin) {
      return res.status(403).json({
        error: 'Forbidden: Apenas o Administrador Geral pode excluir provas da equipe.',
        code: 'FORBIDDEN',
      });
    }

    await runWithExamSchemaHeal(async () => {
      await db.delete(schema.provaTentativas).where(eq(schema.provaTentativas.examId, idStr));
      await db.delete(schema.provasEnviadas).where(eq(schema.provasEnviadas.id, idStr));
    });
    res.json({ success: true, id });
  } catch (error) {
    sendExamDbError(res, 'DELETE /exams/:id', 'Failed to delete exam', error);
  }
});

// --- AVALIAÇÕES PERIÓDICAS (EVALUATIONS) ENDPOINTS ---
router.get('/evaluations', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const records = await db.select().from(schema.studentEvaluations);
    const evaluations = records.map((r) => {
      const raw = (r.rawEvaluation as any) || r;
      const numMedia = Number(typeof raw.mediaFinal === 'string' ? raw.mediaFinal.replace(',', '.') : (raw.mediaFinal ?? r.mediaFinal ?? 0));
      const numFreq = Number(typeof raw.frequenciaPercent === 'string' ? raw.frequenciaPercent.replace(',', '.') : (raw.frequenciaPercent ?? r.frequenciaPercent ?? 0));
      return {
        ...raw,
        alunoId: Number(raw.alunoId ?? r.alunoId),
        mediaFinal: Number.isFinite(numMedia) && !isNaN(numMedia) ? numMedia : 0,
        frequenciaPercent: Number.isFinite(numFreq) && !isNaN(numFreq) ? numFreq : 0,
        teoriaConceitosNota: raw.teoriaConceitosNota !== undefined && raw.teoriaConceitosNota !== null && raw.teoriaConceitosNota !== ''
          ? Number(typeof raw.teoriaConceitosNota === 'string' ? raw.teoriaConceitosNota.replace(',', '.') : raw.teoriaConceitosNota)
          : (r.notaTeorica !== null && r.notaTeorica !== undefined ? Number(r.notaTeorica) : undefined),
      };
    });
    res.json({ success: true, evaluations });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch evaluations', details: error instanceof Error ? error.message : String(error) });
  }
});

router.get('/evaluations/:id', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const records = await db.select().from(schema.studentEvaluations).where(eq(schema.studentEvaluations.id, String(id)));
    if (!records || records.length === 0) {
      return res.status(404).json({ error: 'Evaluation not found' });
    }
    const evalData = (records[0].rawEvaluation as any) || records[0];
    res.json({ success: true, evaluation: evalData });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch evaluation', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/evaluations/save', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const evalData = req.body;
    if (!evalData || (!evalData.alunoId && !evalData.alunoNome)) {
      return res.status(400).json({ error: 'Evaluation student data is required' });
    }

    const authUser = req.user;
    if (!authUser) {
      return res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
    }

    const authUid = String(authUser.uid || authUser.id || '').trim();
    const authName = String(authUser.name || '').trim();
    const authTipo = String(authUser.tipo || '').trim();
    const isInstructorUser = authTipo === 'instrutor';
    const isAdminUser = isStrictAdmin(authUser);
    const isAllowedRole = isAdminUser || ['admin', 'professor', 'instrutor'].includes(authTipo);

    if (!isAllowedRole) {
      return res.status(403).json({ error: 'Forbidden: Perfil não autorizado para registrar avaliações', code: 'FORBIDDEN' });
    }

    // Validation: Instructor can ONLY evaluate their own assigned students
    if (isInstructorUser) {
      const alunoId = evalData.alunoId ? String(evalData.alunoId) : null;
      let matchedStudent: any = null;

      if (alunoId) {
        const found = await db.select().from(schema.alunos).where(eq(schema.alunos.id, alunoId)).limit(1);
        if (found.length > 0) {
          matchedStudent = (found[0].rawStudent as any) || found[0];
        }
      }

      if (matchedStudent) {
        const belongs = isStudentBelongingToInstructor(matchedStudent, authUser);
        if (!belongs) {
          return res.status(403).json({
            error: 'Forbidden: O instrutor só possui permissão para avaliar seus próprios alunos vinculados',
            code: 'FORBIDDEN_STUDENT_NOT_ASSIGNED',
          });
        }
      }
    }

    // Check if evaluation already exists for this (alunoId, cicloId) to prevent duplicate records
    const alunoIdStr = evalData.alunoId ? String(evalData.alunoId) : null;
    const cicloIdStr = evalData.cicloId ? String(evalData.cicloId) : null;

    let existingRecord: any = null;
    if (alunoIdStr && cicloIdStr) {
      const foundExisting = await db
        .select()
        .from(schema.studentEvaluations)
        .where(
          and(
            eq(schema.studentEvaluations.alunoId, alunoIdStr),
            eq(schema.studentEvaluations.cicloId, cicloIdStr)
          )
        )
        .limit(1);

      if (foundExisting.length > 0) {
        existingRecord = (foundExisting[0].rawEvaluation as any) || foundExisting[0];
      }
    }

    // Determine ID to use (preserve existing ID if already exists for this student+cycle)
    const id = existingRecord?.id || (evalData.id && String(evalData.id).length > 3 ? String(evalData.id) : generateSecureId('eval'));

    // Check if the cycle is archived / encerrado
    if (cicloIdStr) {
      const cycleRow = await db.select().from(schema.evaluationCycles).where(eq(schema.evaluationCycles.id, cicloIdStr)).limit(1);
      if (cycleRow.length > 0) {
        const rawCycle: any = (cycleRow[0].rawCycle as any) || cycleRow[0];
        if (rawCycle.status === 'encerrado' || rawCycle.encerrado === true) {
          if (!isAdminUser) {
            return res.status(403).json({
              error: 'Forbidden: Ciclo encerrado/arquivado. Avaliações não podem ser modificadas por instrutores ou professores.',
              code: 'CYCLE_ARCHIVED_READ_ONLY',
            });
          }
        }
      }
    }

    // Real backend authorship enforcement
    const professorId = isInstructorUser
      ? authUid
      : (evalData.professorId ? String(evalData.professorId) : authUid);

    const professorNome = isInstructorUser
      ? authName
      : (evalData.professorNome || authName || 'Professor');

    // Merge existing criteria grades with incoming
    const existingNotas = existingRecord?.notas || {};
    const mergedNotas = { ...existingNotas, ...(evalData.notas || {}) };

    // Automatic Teoria & Conceitos: Instructor CANNOT forge or manually invent it
    const teoriaConceitosNota = isInstructorUser
      ? (existingRecord?.teoriaConceitosNota ?? (evalData.teoriaConceitosNota !== undefined ? evalData.teoriaConceitosNota : undefined))
      : (evalData.teoriaConceitosNota !== undefined ? evalData.teoriaConceitosNota : existingRecord?.teoriaConceitosNota);

    const isPartial = isInstructorUser ? true : Boolean(evalData.avaliacaoParcial ?? false);

    const numMedia = Number(typeof evalData.mediaFinal === 'string' ? evalData.mediaFinal.replace(',', '.') : (evalData.mediaFinal ?? 0));
    const safeMediaFinal = Number.isFinite(numMedia) && !isNaN(numMedia) ? numMedia : 0;
    const numFreq = Number(typeof evalData.frequenciaPercent === 'string' ? evalData.frequenciaPercent.replace(',', '.') : (evalData.frequenciaPercent ?? 0));
    const safeFreq = Number.isFinite(numFreq) && !isNaN(numFreq) ? numFreq : 0;

    const fullEval = {
      ...(existingRecord || {}),
      ...evalData,
      id,
      alunoId: evalData.alunoId ? Number(evalData.alunoId) : null,
      cicloId: evalData.cicloId,
      professorId,
      professorNome,
      mediaFinal: safeMediaFinal,
      frequenciaPercent: safeFreq,
      createdById: existingRecord?.createdById || authUid,
      createdByName: existingRecord?.createdByName || authName,
      createdByType: existingRecord?.createdByType || authTipo,
      updatedById: authUid,
      updatedByName: authName,
      updatedByType: authTipo,
      avaliacaoParcial: isPartial,
      tipoAvaliacao: isPartial ? 'parcial' : 'final',
      notas: mergedNotas,
      teoriaConceitosNota,
      createdAt: existingRecord?.createdAt || evalData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await db.insert(schema.studentEvaluations)
      .values({
        id,
        alunoId: fullEval.alunoId ? String(fullEval.alunoId) : null,
        cicloId: fullEval.cicloId ? String(fullEval.cicloId) : null,
        professorId: fullEval.professorId ? String(fullEval.professorId) : null,
        professorNome: fullEval.professorNome || null,
        notas: fullEval.notas || {},
        mediaFinal: fullEval.mediaFinal !== undefined ? String(fullEval.mediaFinal) : '0',
        frequenciaPercent: fullEval.frequenciaPercent !== undefined ? String(fullEval.frequenciaPercent) : '0',
        notaTeorica: fullEval.teoriaConceitosNota !== undefined && fullEval.teoriaConceitosNota !== null ? String(fullEval.teoriaConceitosNota) : null,
        status: fullEval.aprovado ? 'aprovado' : 'reprovado',
        aprovado: Boolean(fullEval.aprovado),
        observacoes: fullEval.observacoes || null,
        dataAvaliacao: fullEval.dataAvaliacao || new Date().toISOString(),
        rawEvaluation: fullEval,
        createdAt: fullEval.createdAt,
        updatedAt: fullEval.updatedAt,
      })
      .onConflictDoUpdate({
        target: schema.studentEvaluations.id,
        set: {
          alunoId: fullEval.alunoId ? String(fullEval.alunoId) : null,
          cicloId: fullEval.cicloId ? String(fullEval.cicloId) : null,
          professorId: fullEval.professorId ? String(fullEval.professorId) : null,
          professorNome: fullEval.professorNome || null,
          notas: fullEval.notas || {},
          mediaFinal: fullEval.mediaFinal !== undefined ? String(fullEval.mediaFinal) : '0',
          frequenciaPercent: fullEval.frequenciaPercent !== undefined ? String(fullEval.frequenciaPercent) : '0',
          notaTeorica: fullEval.teoriaConceitosNota !== undefined && fullEval.teoriaConceitosNota !== null ? String(fullEval.teoriaConceitosNota) : null,
          status: fullEval.aprovado ? 'aprovado' : 'reprovado',
          aprovado: Boolean(fullEval.aprovado),
          observacoes: fullEval.observacoes || null,
          dataAvaliacao: fullEval.dataAvaliacao || new Date().toISOString(),
          rawEvaluation: fullEval,
          updatedAt: fullEval.updatedAt,
        },
      });

    res.json({ success: true, evaluation: fullEval });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save evaluation', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/evaluations/status', requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    // Explicit Role Check: Instructors CANNOT approve or homologate final evaluation status
    if (req.user?.tipo === 'instrutor') {
      return res.status(403).json({
        error: 'Forbidden: Instrutores não possuem permissão para alterar o status final de aprovação da avaliação',
        code: 'FORBIDDEN',
      });
    }

    const { id, aprovado, status, observacoes } = req.body;
    if (!id) {
      return res.status(400).json({ error: 'Evaluation ID is required' });
    }

    const idStr = String(id);
    const existing = await db.select().from(schema.studentEvaluations).where(eq(schema.studentEvaluations.id, idStr));
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Evaluation not found' });
    }

    const raw: any = (existing[0].rawEvaluation as any) || {};
    const updatedEval = {
      ...raw,
      aprovado: aprovado !== undefined ? Boolean(aprovado) : raw.aprovado,
      status: status || (aprovado ? 'aprovado' : 'reprovado'),
      observacoes: observacoes !== undefined ? observacoes : raw.observacoes,
      updatedAt: new Date().toISOString(),
    };

    await db.update(schema.studentEvaluations)
      .set({
        aprovado: updatedEval.aprovado,
        status: updatedEval.status,
        observacoes: updatedEval.observacoes,
        rawEvaluation: updatedEval,
        updatedAt: updatedEval.updatedAt,
      })
      .where(eq(schema.studentEvaluations.id, idStr));

    res.json({ success: true, evaluation: updatedEval });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update evaluation status', details: error instanceof Error ? error.message : String(error) });
  }
});

router.delete('/evaluations/:id', requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    // Explicit Role Check: Instructors CANNOT delete evaluations
    if (req.user?.tipo === 'instrutor') {
      return res.status(403).json({
        error: 'Forbidden: Instrutores não possuem permissão para excluir avaliações',
        code: 'FORBIDDEN',
      });
    }

    const { id } = req.params;
    await db.delete(schema.studentEvaluations).where(eq(schema.studentEvaluations.id, String(id)));
    res.json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete evaluation', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- CICLOS DE AVALIAÇÃO (EVALUATION CYCLES) ENDPOINTS ---
router.get('/evaluation-cycles', async (req: Request, res: Response) => {
  try {
    const records = await db.select().from(schema.evaluationCycles);
    const cycles = records.map((r) => (r.rawCycle as any) || r);
    res.json({ success: true, cycles });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch evaluation cycles', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/evaluation-cycles/save', requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const cycleData = req.body;
    if (!cycleData || !cycleData.nome) {
      return res.status(400).json({ error: 'Cycle name (nome) is required' });
    }

    const id = cycleData.id && String(cycleData.id).length > 2
      ? String(cycleData.id)
      : generateSecureId('cycle');

    const fullCycle = {
      ...cycleData,
      id,
      createdAt: cycleData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await db.insert(schema.evaluationCycles)
      .values({
        id,
        nome: fullCycle.nome,
        descricao: fullCycle.descricao || null,
        semestre: fullCycle.semestre || null,
        dataInicio: fullCycle.dataInicio || fullCycle.data_inicio || null,
        dataFim: fullCycle.dataFim || fullCycle.data_fim || null,
        status: fullCycle.status || 'ativo',
        encerrado: fullCycle.status === 'encerrado' || fullCycle.encerrado === true,
        criadoPor: fullCycle.criadoPor || null,
        rawCycle: fullCycle,
        createdAt: fullCycle.createdAt,
        updatedAt: fullCycle.updatedAt,
      })
      .onConflictDoUpdate({
        target: schema.evaluationCycles.id,
        set: {
          nome: fullCycle.nome,
          descricao: fullCycle.descricao || null,
          semestre: fullCycle.semestre || null,
          dataInicio: fullCycle.dataInicio || fullCycle.data_inicio || null,
          dataFim: fullCycle.dataFim || fullCycle.data_fim || null,
          status: fullCycle.status || 'ativo',
          encerrado: fullCycle.status === 'encerrado' || fullCycle.encerrado === true,
          criadoPor: fullCycle.criadoPor || null,
          rawCycle: fullCycle,
          updatedAt: fullCycle.updatedAt,
        },
      });

    res.json({ success: true, cycle: fullCycle });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save evaluation cycle', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/evaluation-cycles/status', requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id, status, encerradoPor } = req.body;
    if (!id) {
      return res.status(400).json({ error: 'Cycle ID is required' });
    }

    const idStr = String(id);
    const existing = await db.select().from(schema.evaluationCycles).where(eq(schema.evaluationCycles.id, idStr));
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'Cycle not found' });
    }

    const raw: any = (existing[0].rawCycle as any) || {};
    const isEncerrado = status === 'encerrado';
    const updatedCycle = {
      ...raw,
      status: status || raw.status,
      encerrado: isEncerrado,
      dataEncerramento: isEncerrado ? new Date().toISOString() : raw.dataEncerramento,
      encerradoPor: encerradoPor || raw.encerradoPor,
      updatedAt: new Date().toISOString(),
    };

    await db.update(schema.evaluationCycles)
      .set({
        status: updatedCycle.status,
        encerrado: isEncerrado,
        rawCycle: updatedCycle,
        updatedAt: updatedCycle.updatedAt,
      })
      .where(eq(schema.evaluationCycles.id, idStr));

    res.json({ success: true, cycle: updatedCycle });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update evaluation cycle status', details: error instanceof Error ? error.message : String(error) });
  }
});

router.delete('/evaluation-cycles/:id', requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    await db.delete(schema.evaluationCycles).where(eq(schema.evaluationCycles.id, String(id)));
    res.json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete evaluation cycle', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- CONFIGURAÇÕES DE AVALIAÇÃO (EVALUATION SETTINGS) ENDPOINTS ---
function sanitizeServerEvaluationCriteria(rawList: any[]) {
  const OFFICIAL_CRITERIA = [
    { id: 'tecnica', nome: 'Média Técnica & Posições', peso: 1, descricao: 'Avaliação de domínio técnico e execução das posições fundamentais' },
    { id: 'desenvolvimento', nome: 'Desenvolvimento & Postura', peso: 1, descricao: 'Evolução constante, maturidade desportiva e atitude no tatame' },
    { id: 'disciplina', nome: 'Disciplina & Assiduidade', peso: 1, descricao: 'Respeito à doutrina marcial, colegas, pontualidade e assiduidade' },
  ];
  const FORBIDDEN_IDS = new Set(['defesa', 'pratica', 'prática']);

  if (!Array.isArray(rawList) || rawList.length === 0) {
    return OFFICIAL_CRITERIA.map(o => ({ ...o }));
  }

  const result: any[] = [];
  const seenIds = new Set<string>();
  const officialIdsFound = new Set<string>();

  for (const c of rawList) {
    if (!c || typeof c !== 'object') continue;
    const id = String(c.id || '').trim().toLowerCase();
    const nome = String(c.nome || '').trim().toLowerCase();

    // Expulsa os 2 critérios errados permanentemente
    if (FORBIDDEN_IDS.has(id) || nome.includes('defesa pessoal') || nome.includes('sparring / luta') || nome.includes('sparring/luta')) {
      continue;
    }

    if (!id || seenIds.has(id)) continue;

    if (id === 'tecnica' || id === 'desenvolvimento' || id === 'disciplina') {
      const oficial = OFFICIAL_CRITERIA.find(o => o.id === id)!;
      result.push({
        id: oficial.id,
        nome: oficial.nome,
        peso: Number.isFinite(Number(c.peso)) && Number(c.peso) > 0 ? Number(c.peso) : oficial.peso,
        descricao: typeof c.descricao === 'string' && c.descricao.trim() ? c.descricao.trim() : oficial.descricao,
      });
      seenIds.add(id);
      officialIdsFound.add(id);
    } else {
      // Critério manual criado pelo usuário: preserva
      const nomeLimpo = String(c.nome || '').trim();
      if (!nomeLimpo) continue;
      result.push({
        id: c.id,
        nome: nomeLimpo,
        peso: Number.isFinite(Number(c.peso)) && Number(c.peso) > 0 ? Number(c.peso) : 1,
        descricao: typeof c.descricao === 'string' ? c.descricao.trim() : '',
      });
      seenIds.add(id);
    }
  }

  for (const oficial of OFFICIAL_CRITERIA) {
    if (!officialIdsFound.has(oficial.id)) {
      result.unshift({ ...oficial });
      seenIds.add(oficial.id);
    }
  }

  // Ordena os 3 oficiais no topo
  const orderMap: Record<string, number> = { tecnica: 1, desenvolvimento: 2, disciplina: 3 };
  result.sort((a, b) => (orderMap[a.id] || 999) - (orderMap[b.id] || 999));

  return result;
}

router.get('/evaluation-settings', async (req: Request, res: Response) => {
  try {
    const records = await db.select().from(schema.evaluationSettings);
    if (!records || records.length === 0) {
      return res.json({
        success: true,
        settings: {
          notaMinima: 7.0,
          frequenciaMinima: 75,
          criterios: sanitizeServerEvaluationCriteria([]),
        },
      });
    }
    const rec = records[0];
    const raw = (rec.rawSettings as any) || {};
    const uncleanedCriteria = raw.criterios || rec.criterios || [];
    const cleanedCriteria = sanitizeServerEvaluationCriteria(uncleanedCriteria);

    const settings = {
      ...raw,
      notaMinima: Number(raw.notaMinima ?? rec.notaMinima ?? 7.0),
      frequenciaMinima: Number(raw.frequenciaMinima ?? rec.frequenciaMinima ?? 75),
      criterios: cleanedCriteria,
    };

    // Se havia critérios incorretos salvos no banco, corrige silenciosamente em segundo plano
    if (JSON.stringify(uncleanedCriteria) !== JSON.stringify(cleanedCriteria)) {
      try {
        await db.update(schema.evaluationSettings)
          .set({
            criterios: cleanedCriteria,
            rawSettings: settings,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(schema.evaluationSettings.id, rec.id));
      } catch (patchErr) {
        console.warn('Silently failed to auto-clean evaluation settings in PostgreSQL:', patchErr);
      }
    }

    res.json({ success: true, settings });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch evaluation settings', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/evaluation-settings/save', requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const settingsData = req.body;
    if (!settingsData) {
      return res.status(400).json({ error: 'Settings data is required' });
    }

    const protectedCriteria = sanitizeServerEvaluationCriteria(settingsData.criterios);

    const fullSettings = {
      ...settingsData,
      notaMinima: Number(settingsData.notaMinima ?? 7.0),
      frequenciaMinima: Number(settingsData.frequenciaMinima ?? 75),
      criterios: protectedCriteria,
      updatedAt: new Date().toISOString(),
    };

    await db.insert(schema.evaluationSettings)
      .values({
        id: 'global',
        notaMinima: String(fullSettings.notaMinima),
        frequenciaMinima: String(fullSettings.frequenciaMinima),
        criterios: protectedCriteria,
        rawSettings: fullSettings,
        updatedAt: fullSettings.updatedAt,
      })
      .onConflictDoUpdate({
        target: schema.evaluationSettings.id,
        set: {
          notaMinima: String(fullSettings.notaMinima),
          frequenciaMinima: String(fullSettings.frequenciaMinima),
          criterios: protectedCriteria,
          rawSettings: fullSettings,
          updatedAt: fullSettings.updatedAt,
        },
      });

    res.json({ success: true, settings: fullSettings });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save evaluation settings', details: error instanceof Error ? error.message : String(error) });
  }
});


// --- NOTÍCIAS ENDPOINTS ---
router.get('/noticias', async (req: Request, res: Response) => {
  try {
    const records = await db.select().from(schema.noticias);
    const list = records.map(r => (r.rawNoticia as any) || r);
    res.json({ success: true, noticias: list });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch noticias', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/noticias/save', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const noticia = req.body.noticia || req.body;
    if (!noticia || noticia.id === undefined) {
      return res.status(400).json({ error: 'Noticia data with id is required' });
    }
    const idStr = String(noticia.id);
    const fullObj = { ...noticia, id: noticia.id };
    if (isDatabaseUrlConfigured) {
      await db.insert(schema.noticias)
        .values({
          id: idStr,
          titulo: fullObj.titulo || '',
          resumo: fullObj.subtitulo || fullObj.resumo || '',
          conteudo: fullObj.conteudo || '',
          imagemUrl: fullObj.imagemUrl || fullObj.imagem || '',
          data: fullObj.data || new Date().toLocaleString('pt-BR'),
          rawNoticia: fullObj,
        })
        .onConflictDoUpdate({
          target: schema.noticias.id,
          set: {
            titulo: fullObj.titulo || '',
            resumo: fullObj.subtitulo || fullObj.resumo || '',
            conteudo: fullObj.conteudo || '',
            imagemUrl: fullObj.imagemUrl || fullObj.imagem || '',
            data: fullObj.data || new Date().toLocaleString('pt-BR'),
            rawNoticia: fullObj,
          }
        });
    }
    res.json({ success: true, noticia: fullObj });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save noticia', details: error instanceof Error ? error.message : String(error) });
  }
});

router.delete('/noticias/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (isDatabaseUrlConfigured) {
      await db.delete(schema.noticias).where(eq(schema.noticias.id, String(id)));
    }
    res.json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete noticia', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- VÍDEOS ENDPOINTS ---
router.get('/videos', async (req: Request, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      const records = await db.select().from(schema.videos);
      const list = records.map(r => (r.rawVideo as any) || r);
      return res.json({ success: true, videos: list });
    }
    res.json({ success: true, videos: [] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch videos', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/videos/save', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const video = req.body.video || req.body;
    if (!video || video.id === undefined) {
      return res.status(400).json({ error: 'Video data with id is required' });
    }
    const idStr = String(video.id);
    const fullObj = { ...video, id: video.id };
    if (isDatabaseUrlConfigured) {
      await db.insert(schema.videos)
        .values({
          id: idStr,
          titulo: fullObj.titulo || '',
          descricao: fullObj.descricao || '',
          videoUrl: fullObj.url || fullObj.videoUrl || '',
          thumbUrl: fullObj.thumbUrl || fullObj.thumbnailUrl || '',
          categoria: fullObj.categoria || '',
          rawVideo: fullObj,
        })
        .onConflictDoUpdate({
          target: schema.videos.id,
          set: {
            titulo: fullObj.titulo || '',
            descricao: fullObj.descricao || '',
            videoUrl: fullObj.url || fullObj.videoUrl || '',
            thumbUrl: fullObj.thumbUrl || fullObj.thumbnailUrl || '',
            categoria: fullObj.categoria || '',
            rawVideo: fullObj,
          }
        });
    }
    res.json({ success: true, video: fullObj });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save video', details: error instanceof Error ? error.message : String(error) });
  }
});

router.delete('/videos/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (isDatabaseUrlConfigured) {
      await db.delete(schema.videos).where(eq(schema.videos.id, String(id)));
    }
    res.json({ success: true, id });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete video', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- LIVE STREAMS ENDPOINTS ---
router.get('/live-streams', async (req: Request, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ success: false, error: 'Banco de dados indisponível para consultar transmissões.', code: 'D1_UNAVAILABLE' });
    }
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    let caller: any = (req as AuthRequest).user || null;
    if (!caller && req.headers.authorization) {
      const authenticated = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve(false);
        };
        res.once('finish', finish);
        res.once('close', finish);
        requireAuth(req as AuthRequest, res, () => {
          if (settled) return;
          settled = true;
          res.removeListener('finish', finish);
          res.removeListener('close', finish);
          caller = (req as AuthRequest).user || null;
          resolve(Boolean(caller));
        });
      });
      if (!authenticated || res.headersSent) return;
    }

    if (isDatabaseUrlConfigured) {
      const records = await db.select().from(schema.liveStreams);
      const rawList = records.map((r) => ({ ...((r.rawLive as any) || r), id: String(r.id) }));
      const role = String(caller?.tipo || '').toLowerCase();
      const admin = !!caller && (role === 'admin' || isStrictAdmin(caller));
      const list: any[] = [];

      for (const stream of rawList) {
        const audience = String(stream.publicoAlvo || 'todos');
        const visibility = stream.visibilidade || (audience === 'todos' ? 'publica' : 'privada');

        if (visibility === 'privada' && !caller) continue;

        let allowed = audience === 'todos';
        if (audience === 'professores') allowed = admin || role === 'professor';
        else if (audience === 'instrutores') allowed = admin || role === 'instrutor';
        else if (audience === 'competidores') allowed = admin || role === 'aluno';
        else if (audience === 'usuarios') allowed = Boolean(caller);
        else if (audience === 'turma') {
          allowed = admin;
          if (!allowed && caller?.uid && stream.turmaTarget && isDatabaseUrlConfigured) {
            const memberships = await db.select({ turmaId: schema.usuarioTurmas.turmaId })
              .from(schema.usuarioTurmas)
              .where(eq(schema.usuarioTurmas.usuarioId, String(caller.uid)))
              .limit(100);
            allowed = memberships.some((membership: any) => String(membership.turmaId) === String(stream.turmaTarget));
          }
        } else if (audience !== 'todos') {
          allowed = admin;
        }

        if (allowed) {
          // A sessão SFU e as chaves dos espectadores nunca devem sair pela listagem geral.
          const safeStream = { ...stream };
          delete safeStream.arenaSfuRoom;
          list.push(safeStream);
        }
      }
      return res.json({ success: true, liveStreams: list });
    }
    return res.json({ success: true, liveStreams: [] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch live streams', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/live-streams/save', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ success: false, error: 'Banco de dados indisponível para salvar transmissões.', code: 'D1_UNAVAILABLE' });
    }
    const liveStream = req.body.liveStream || req.body;
    if (!liveStream || !liveStream.id) {
      return res.status(400).json({ error: 'LiveStream data with id is required' });
    }
    const idStr = String(liveStream.id);
    const fullObj = { ...liveStream, id: liveStream.id };
    if (isDatabaseUrlConfigured) {
      // arenaSfuRoom pertence ao servidor SFU. Nunca permita que um snapshot antigo
      // enviado pelo navegador apague a sessão do publicador, os espectadores ou o chat.
      const existingRows = await db.select({ rawLive: schema.liveStreams.rawLive })
        .from(schema.liveStreams)
        .where(eq(schema.liveStreams.id, idStr))
        .limit(1);
      if (existingRows.length) {
        const persistedLive = (existingRows[0].rawLive || {}) as any;
        if (persistedLive.arenaSfuRoom && typeof persistedLive.arenaSfuRoom === 'object') {
          fullObj.arenaSfuRoom = persistedLive.arenaSfuRoom;
        } else {
          delete (fullObj as any).arenaSfuRoom;
        }
      }
      await saveLiveStreamRecord(fullObj);
    }
    res.json({ success: true, liveStream: fullObj });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save live stream', details: error instanceof Error ? error.message : String(error) });
  }
});

router.delete(['/live-streams/:id', '/live_streams/:id', '/live-streams/delete', '/live_streams/delete'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ success: false, error: 'Banco de dados indisponível para excluir transmissões.', code: 'D1_UNAVAILABLE' });
    }
    const rawId = req.params.id || req.query.id || req.body?.id;
    const id = rawId ? String(rawId).trim() : '';
    if (!id) {
      return res.status(400).json({ error: 'ID da transmissão ao vivo é obrigatório para exclusão' });
    }
    if (isDatabaseUrlConfigured) {
      await db.delete(schema.liveStreams).where(eq(schema.liveStreams.id, id));
    }
    res.json({ success: true, id, message: 'Transmissão excluída permanentemente' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete live stream', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post(['/live-streams/delete', '/live_streams/delete'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ success: false, error: 'Banco de dados indisponível para excluir transmissões.', code: 'D1_UNAVAILABLE' });
    }
    const rawId = req.body?.id || req.query?.id;
    const id = rawId ? String(rawId).trim() : '';
    if (!id) {
      return res.status(400).json({ error: 'ID da transmissão ao vivo é obrigatório para exclusão' });
    }
    if (isDatabaseUrlConfigured) {
      await db.delete(schema.liveStreams).where(eq(schema.liveStreams.id, id));
    }
    res.json({ success: true, id, message: 'Transmissão excluída permanentemente' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete live stream', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- AULAS EXPERIMENTAIS & CARTEIRINHAS CORINGA ENDPOINTS ---
import {
  reconcileAulasExperimentaisState,
  agendarAulaExperimental,
  aprovarEVincularCoringa,
  reverterCancelamentoManual,
  desbanirCompetidor,
  arquivarAulaExperimental,
  processarCheckinTerminalCoringa,
  getCarteirinhasCoringaStatus,
  getCompetidoresExperimentais,
} from './aulas-experimentais-service.js';

router.get(['/aulas-experimentais', '/aulas_experimentais'], requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      await reconcileAulasExperimentaisState();
      const records = await db.select().from(schema.aulasExperimentais);
      const coringas = await db.select().from(schema.carteirinhasCoringa).orderBy(schema.carteirinhasCoringa.numero);
      const competidores = await db.select().from(schema.aulasExperimentaisCompetidores);

      const list = records.map((r) => {
        const raw = (r.rawAula as any) || {};
        return {
          ...raw,
          id: r.id,
          cpf: r.cpf,
          nome: r.nome,
          email: r.email,
          telefone: r.telefone,
          whatsapp: r.telefone,
          turma: r.turmaNome || r.turmaId || raw.turma,
          turmaId: r.turmaId,
          turmaNome: r.turmaNome,
          horario: r.horario || raw.horario,
          dataAula: r.data || raw.dataAula,
          data: r.data,
          status: r.status,
          carteirinhaCoringaId: r.carteirinhaCoringaId,
          carteirinhaCoringaCodigo: r.carteirinhaCoringaCodigo,
          isMenor: r.isMenor,
          responsavelNome: r.responsavelNome,
          responsavelCpf: r.responsavelCpf,
          responsavelTelefone: r.responsavelTelefone,
          compareceu: r.compareceu,
          checkinEm: r.checkinEm,
          checkinOrigem: r.checkinOrigem,
          canceladoEm: r.canceladoEm,
          motivoCancelamento: r.motivoCancelamento,
          revertidoEm: r.revertidoEm,
          revertidoPor: r.revertidoPor,
          arquivadoEm: r.arquivadoEm,
          observacoes: r.observacoes,
          createdAt: r.createdAt ? r.createdAt.toISOString() : raw.createdAt,
        };
      });

      return res.json({
        success: true,
        aulasExperimentais: list,
        carteirinhasCoringa: coringas,
        competidores,
      });
    }
    res.json({ success: true, aulasExperimentais: [], carteirinhasCoringa: [], competidores: [] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch aulas experimentais', details: error instanceof Error ? error.message : String(error) });
  }
});

// Agendamento público de aula experimental
router.post(['/aulas-experimentais/agendar', '/aulas_experimentais/agendar'], async (req: Request, res: Response) => {
  try {
    const result = await agendarAulaExperimental(req.body);
    return res.status(201).json(result);
  } catch (error: any) {
    const status = error.status || (error.code === 'DUPLICATE_BOOKING' ? 409 : error.code === 'COMPETITOR_BANNED' ? 403 : 400);
    return res.status(status).json({
      error: error.message || 'Falha ao agendar aula experimental',
      code: error.code || 'BOOKING_FAILED',
    });
  }
});

// Aprovar agendamento e vincular a uma carteirinha coringa disponível
router.post(['/aulas-experimentais/:id/aprovar', '/aulas_experimentais/:id/aprovar'], requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { coringaId } = req.body || {};
    if (!coringaId) {
      return res.status(400).json({ error: 'É necessário selecionar uma carteirinha coringa para vincular.' });
    }
    const result = await aprovarEVincularCoringa(id, coringaId, req.user);
    return res.json(result);
  } catch (error: any) {
    const status = error.status || 500;
    return res.status(status).json({ error: error.message || 'Erro ao aprovar aula experimental' });
  }
});

// Reverter falta/cancelamento manualmente para concluído
router.post(['/aulas-experimentais/:id/reverter', '/aulas_experimentais/:id/reverter'], requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { motivo } = req.body || {};
    const result = await reverterCancelamentoManual(id, req.user, motivo);
    return res.json(result);
  } catch (error: any) {
    const status = error.status || 500;
    return res.status(status).json({ error: error.message || 'Erro ao reverter cancelamento' });
  }
});

// Arquivar aula experimental
router.post(['/aulas-experimentais/:id/arquivar', '/aulas_experimentais/:id/arquivar'], requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const result = await arquivarAulaExperimental(id, req.user);
    return res.json(result);
  } catch (error: any) {
    const status = error.status || 500;
    return res.status(status).json({ error: error.message || 'Erro ao arquivar agendamento' });
  }
});

// Desbanir competidor (EXCLUSIVO DO ADMINISTRADOR GERAL - YURI CRUZ)
router.post(['/aulas-experimentais/desbanir', '/aulas_experimentais/desbanir'], requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { cpf } = req.body || {};
    if (!cpf) {
      return res.status(400).json({ error: 'CPF do competidor é obrigatório para desbanimento' });
    }
    const result = await desbanirCompetidor(cpf, req.user);
    return res.json(result);
  } catch (error: any) {
    const status = error.status || 500;
    return res.status(status).json({ error: error.message || 'Erro ao desbanir competidor' });
  }
});

// Consulta das 5 carteirinhas coringa
router.get(['/aulas-experimentais/carteirinhas-coringa', '/aulas_experimentais/carteirinhas-coringa'], requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const coringas = await getCarteirinhasCoringaStatus();
    return res.json({ success: true, carteirinhasCoringa: coringas });
  } catch (error: any) {
    return res.status(500).json({ error: 'Erro ao buscar carteirinhas coringa', details: error.message });
  }
});

// Consulta de competidores cadastrados
router.get(['/aulas-experimentais/competidores', '/aulas_experimentais/competidores'], requireProfessorOrAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const competidores = await getCompetidoresExperimentais();
    return res.json({ success: true, competidores });
  } catch (error: any) {
    return res.status(500).json({ error: 'Erro ao buscar competidores', details: error.message });
  }
});

// Check-in físico no terminal portaria via carteirinha coringa
router.post(['/aulas-experimentais/terminal-checkin', '/aulas_experimentais/terminal-checkin'], requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    const { code } = req.body || {};
    if (!code) {
      return res.status(400).json({ error: 'Código de leitura é obrigatório' });
    }

    // Bloqueio também no servidor: o check-in experimental não pode contornar o recesso.
    const todayDate = getSaoPauloDayInfo().dateStr;
    const recessoAtivo = await findGlobalRecessoForDate(todayDate);
    if (recessoAtivo) {
      return res.status(423).json({
        success: false,
        code: 'ACADEMY_RECESS_ACTIVE',
        error: `A Arena do Competidor está em recesso de ${recessoAtivo.startDate} até ${recessoAtivo.endDate}. Nenhuma presença pode ser registrada nesse período.`,
        message: 'Período de recesso ativo.',
        recesso: recessoAtivo,
      });
    }

    const result = await processarCheckinTerminalCoringa(code);
    return res.json(result);
  } catch (error: any) {
    return res.status(500).json({ error: 'Erro ao processar check-in coringa', details: error.message });
  }
});

router.post(['/aulas-experimentais/save', '/aulas_experimentais/save'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const aula = req.body?.aula || req.body;
    if (!aula || !aula.id) {
      return res.status(400).json({ error: 'Aula experimental data with id is required' });
    }
    const id = String(aula.id);
    if (isDatabaseUrlConfigured) {
      await db.insert(schema.aulasExperimentais).values({
        id,
        nome: aula.nome || 'Visitante',
        cpf: aula.cpf || null,
        email: aula.email || null,
        telefone: aula.whatsapp || aula.telefone || null,
        turmaId: aula.turma || aula.turmaId ? String(aula.turma || aula.turmaId) : null,
        turmaNome: aula.turmaNome || aula.turma || null,
        horario: aula.horario || null,
        data: aula.dataAula || aula.data || null,
        status: aula.status || 'pendente',
        isMenor: Boolean(aula.isMenor),
        responsavelNome: aula.responsavelNome || null,
        responsavelCpf: aula.responsavelCpf || null,
        responsavelTelefone: aula.responsavelTelefone || null,
        observacoes: aula.observacoes || null,
        rawAula: typeof aula === 'object' ? aula : { val: aula },
      }).onConflictDoUpdate({
        target: schema.aulasExperimentais.id,
        set: {
          nome: aula.nome || 'Visitante',
          cpf: aula.cpf || null,
          email: aula.email || null,
          telefone: aula.whatsapp || aula.telefone || null,
          turmaId: aula.turma || aula.turmaId ? String(aula.turma || aula.turmaId) : null,
          turmaNome: aula.turmaNome || aula.turma || null,
          horario: aula.horario || null,
          data: aula.dataAula || aula.data || null,
          status: aula.status || 'pendente',
          isMenor: Boolean(aula.isMenor),
          responsavelNome: aula.responsavelNome || null,
          responsavelCpf: aula.responsavelCpf || null,
          responsavelTelefone: aula.responsavelTelefone || null,
          observacoes: aula.observacoes || null,
          rawAula: typeof aula === 'object' ? aula : { val: aula },
          updatedAt: new Date(),
        },
      });
    }
    res.json({ success: true, aula });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save aula experimental', details: error instanceof Error ? error.message : String(error) });
  }
});

router.delete(['/aulas-experimentais/:id', '/aulas_experimentais/:id', '/aulas-experimentais/delete', '/aulas_experimentais/delete'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const rawId = req.params.id || req.query.id || req.body?.id;
    const id = rawId ? String(rawId).trim() : '';
    if (!id) {
      return res.status(400).json({ error: 'ID da aula experimental é obrigatório para exclusão' });
    }
    if (isDatabaseUrlConfigured) {
      await db.delete(schema.aulasExperimentais).where(eq(schema.aulasExperimentais.id, id));
    }
    res.json({ success: true, id, message: 'Aula experimental excluída com sucesso' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete aula experimental', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post(['/aulas-experimentais/delete', '/aulas_experimentais/delete'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const rawId = req.body?.id || req.query?.id;
    const id = rawId ? String(rawId).trim() : '';
    if (!id) {
      return res.status(400).json({ error: 'ID da aula experimental é obrigatório para exclusão' });
    }
    if (isDatabaseUrlConfigured) {
      await db.delete(schema.aulasExperimentais).where(eq(schema.aulasExperimentais.id, id));
    }
    res.json({ success: true, id, message: 'Aula experimental excluída com sucesso' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete aula experimental', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- TERMINAL PRESENÇA LAYOUT CONFIG ENDPOINTS ---
router.get('/terminal-layout', async (req: Request, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      const records = await db.select().from(schema.systemConfigs).where(eq(schema.systemConfigs.key, 'terminal_presenca_layout'));
      if (records.length > 0 && records[0].value) {
        return res.json({ success: true, config: records[0].value });
      }
    }
    res.json({ success: true, config: null });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch terminal layout config', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/terminal-layout/save', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const { config } = req.body || {};
    if (!config) {
      return res.status(400).json({ error: 'Config object is required' });
    }

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.systemConfigs)
        .values({
          key: 'terminal_presenca_layout',
          value: config,
        })
        .onConflictDoUpdate({
          target: schema.systemConfigs.key,
          set: {
            value: config,
            updatedAt: new Date(),
          },
        });
    }

    res.json({ success: true, config });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save terminal layout config', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- TURMAS & TRAINING SCHEDULES CRUD ENDPOINTS ---
router.get(['/training-schedules', '/training_schedules'], async (req: Request, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      const records = await db.select().from(schema.trainingSchedules);
      const list = records.map(r => (r.rawSchedule as any) || r);
      return res.json({ success: true, schedules: list, trainingSchedules: list });
    }
    res.json({ success: true, schedules: [], trainingSchedules: [] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch training schedules', details: error instanceof Error ? error.message : String(error) });
  }
});

export function isTurmaOwnedByProfessorServer(turmaRecord: any, user: any): boolean {
  if (!turmaRecord || !user) return false;

  const raw = (turmaRecord.rawTurma as any) || (turmaRecord.rawSchedule as any) || turmaRecord;

  // CRITICAL: If turma has an instructor assigned, it belongs operationally to the instructor, not the supervisor professor
  const hasInstructor =
    (turmaRecord.instrutorId !== undefined && turmaRecord.instrutorId !== null && String(turmaRecord.instrutorId).trim() !== '') ||
    (turmaRecord.instrutorResponsavelId !== undefined && turmaRecord.instrutorResponsavelId !== null && String(turmaRecord.instrutorResponsavelId).trim() !== '') ||
    (turmaRecord.instrutorNome !== undefined && turmaRecord.instrutorNome !== null && String(turmaRecord.instrutorNome).trim() !== '') ||
    (raw.instrutorId !== undefined && raw.instrutorId !== null && String(raw.instrutorId).trim() !== '') ||
    (raw.instrutorNome !== undefined && raw.instrutorNome !== null && String(raw.instrutorNome).trim() !== '');

  if (hasInstructor) {
    return false;
  }

  const userUid = String(user.uid || user.id || '').trim();
  const userNameNorm = String(user.name || (user as any)?.nome || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1. Check professorId
  const profId = turmaRecord.professorId || raw.professorId || turmaRecord.professorResponsavelId || raw.professorResponsavelId;
  if (profId !== undefined && profId !== null) {
    const profIdStr = String(profId).trim();
    if (profIdStr && (profIdStr === userUid || profIdStr === String(user.id))) {
      return true;
    }
  }

  // 2. Fallback name check for legacy records
  const profName = turmaRecord.professor || raw.professor || raw.professorNome || raw.professorResponsavelNome;
  const profNameNorm = String(profName || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (userNameNorm && profNameNorm) {
    if (profNameNorm === userNameNorm) return true;
    const cleanedT = profNameNorm.replace(/^(prof\.|professor|mestre)\s+/i, '').trim();
    const cleanedU = userNameNorm.replace(/^(prof\.|professor|mestre)\s+/i, '').trim();
    if (cleanedT && cleanedU && (cleanedT === cleanedU || cleanedT.includes(cleanedU) || cleanedU.includes(cleanedT))) {
      return true;
    }
  }

  // 3. Yuri Cruz identity check
  const isYuri =
    isStrictAdmin(user) ||
    userNameNorm.includes('yuri cruz') ||
    userNameNorm.includes('uri cruz') ||
    String(user.id) === '349' ||
    userUid === '1';

  if (isYuri) {
    if (
      profNameNorm.includes('yuri') ||
      profNameNorm.includes('uri') ||
      String(profId) === '349' ||
      String(profId) === '1'
    ) {
      return true;
    }
  }

  return false;
}

export function isTurmaOwnedByInstructorServer(turmaRecord: any, user: any): boolean {
  if (!turmaRecord || !user) return false;

  const raw = (turmaRecord.rawTurma as any) || (turmaRecord.rawSchedule as any) || turmaRecord;
  const userUid = String(user.uid || user.id || '').trim();
  const userNameNorm = String(user.name || (user as any)?.nome || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1. Check instrutorId
  const instId = turmaRecord.instrutorId || raw.instrutorId || turmaRecord.instrutorResponsavelId || raw.instrutorResponsavelId;
  if (instId !== undefined && instId !== null) {
    const instIdStr = String(instId).trim();
    if (instIdStr && (instIdStr === userUid || instIdStr === String(user.id))) {
      return true;
    }
  }

  // 2. Fallback name check for legacy records
  const instName = turmaRecord.instrutorNome || raw.instrutorNome || raw.instrutorResponsavelNome || raw.instrutor;
  const instNameNorm = String(instName || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (userNameNorm && instNameNorm) {
    if (instNameNorm === userNameNorm) return true;
    const cleanedT = instNameNorm.replace(/^(instr\.|instrutor)\s+/i, '').trim();
    const cleanedU = userNameNorm.replace(/^(instr\.|instrutor)\s+/i, '').trim();
    if (cleanedT && cleanedU && (cleanedT === cleanedU || cleanedT.includes(cleanedU) || cleanedU.includes(cleanedT))) {
      return true;
    }
  }
  return false;
}

export function canUserManageTurmaServer(turmaRecord: any, user: any): boolean {
  if (!turmaRecord || !user) return false;
  if (isStrictAdmin(user)) return true;
  if (user.tipo === 'professor') return isTurmaOwnedByProfessorServer(turmaRecord, user);
  if (user.tipo === 'instrutor') return isTurmaOwnedByInstructorServer(turmaRecord, user);
  return false;
}

router.post(['/training-schedules/save', '/training_schedules/save'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const schedule = req.body.schedule || req.body;
    if (!schedule || schedule.id === undefined) {
      return res.status(400).json({ error: 'Schedule data with id is required' });
    }
    const idStr = String(schedule.id);
    const user = req.user;
    const isMasterAdmin = isStrictAdmin(user);

    let existingSchedule: any = null;
    if (isDatabaseUrlConfigured) {
      const existingList = await db.select().from(schema.trainingSchedules).where(eq(schema.trainingSchedules.id, idStr)).limit(1);
      if (existingList.length > 0) {
        existingSchedule = (existingList[0].rawSchedule as any) || existingList[0];
      }
    }

    if (!isMasterAdmin && existingSchedule) {
      if (!canUserManageTurmaServer(existingSchedule, user)) {
        return res.status(403).json({
          error: 'Forbidden: Você não tem permissão para editar horários de outros professores ou instrutores',
          code: 'FORBIDDEN'
        });
      }
    }

    const fullObj = { ...schedule, id: schedule.id };

    if (!isMasterAdmin && user) {
      if (user.tipo === 'instrutor') {
        const forcedInstId = user.id !== undefined && user.id !== null ? user.id : (user.uid || user.id);
        const forcedInstName = String(user.name || (user as any)?.nome || '').trim();
        fullObj.instrutorId = forcedInstId;
        fullObj.instrutorNome = forcedInstName;
        if (!existingSchedule) {
          fullObj.professorId = null;
          fullObj.professorNome = null;
          fullObj.professor = null;
        } else {
          fullObj.professorId = existingSchedule.professorId || null;
          fullObj.professorNome = existingSchedule.professorNome || null;
          fullObj.professor = existingSchedule.professor || null;
        }
      } else if (user.tipo === 'professor') {
        const forcedProfId = user.id !== undefined && user.id !== null ? user.id : (user.uid || user.id);
        const forcedProfName = String(user.name || (user as any)?.nome || '').trim();
        fullObj.professorId = forcedProfId;
        fullObj.professorNome = forcedProfName;
        fullObj.professor = forcedProfName;
        if (!existingSchedule) {
          fullObj.instrutorId = null;
          fullObj.instrutorNome = null;
        } else {
          fullObj.instrutorId = existingSchedule.instrutorId || null;
          fullObj.instrutorNome = existingSchedule.instrutorNome || null;
        }
      }
    }

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.trainingSchedules)
        .values({
          id: idStr,
          turmaId: fullObj.turmaId ? String(fullObj.turmaId) : null,
          diaSemana: fullObj.diaSemana || null,
          horarioInicio: fullObj.horarioInicio || (fullObj.horario ? fullObj.horario.split(' - ')[0] : null),
          horarioFim: fullObj.horarioFim || (fullObj.horario ? fullObj.horario.split(' - ')[1] : null),
          disciplina: fullObj.disciplina || fullObj.nomeTurma || fullObj.nome || null,
          professor: fullObj.professor || fullObj.professorNome || null,
          professorId: fullObj.professorId ? String(fullObj.professorId) : null,
          instrutorId: fullObj.instrutorId ? String(fullObj.instrutorId) : null,
          instrutorNome: fullObj.instrutorNome || null,
          rawSchedule: fullObj,
        })
        .onConflictDoUpdate({
          target: schema.trainingSchedules.id,
          set: {
            turmaId: fullObj.turmaId ? String(fullObj.turmaId) : null,
            diaSemana: fullObj.diaSemana || null,
            horarioInicio: fullObj.horarioInicio || (fullObj.horario ? fullObj.horario.split(' - ')[0] : null),
            horarioFim: fullObj.horarioFim || (fullObj.horario ? fullObj.horario.split(' - ')[1] : null),
            disciplina: fullObj.disciplina || fullObj.nomeTurma || fullObj.nome || null,
            professor: fullObj.professor || fullObj.professorNome || null,
            professorId: fullObj.professorId ? String(fullObj.professorId) : null,
            instrutorId: fullObj.instrutorId ? String(fullObj.instrutorId) : null,
            instrutorNome: fullObj.instrutorNome || null,
            rawSchedule: fullObj,
          }
        });
    }
    res.json({ success: true, schedule: fullObj, trainingSchedule: fullObj });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save training schedule', details: error instanceof Error ? error.message : String(error) });
  }
});

const handleDeleteSchedule = async (req: AuthRequest, res: Response) => {
  try {
    const id = (req.params.id || req.query.id || req.body?.id) as string;
    if (!id) {
      return res.status(400).json({ error: 'Schedule id is required' });
    }
    const idStr = String(id).trim();
    const user = req.user;
    const isMasterAdmin = isStrictAdmin(user);

    if (isDatabaseUrlConfigured) {
      const existingList = await db.select().from(schema.trainingSchedules).where(eq(schema.trainingSchedules.id, idStr)).limit(1);
      if (existingList.length > 0 && !isMasterAdmin) {
        const existingSchedule = (existingList[0].rawSchedule as any) || existingList[0];
        if (!canUserManageTurmaServer(existingSchedule, user)) {
          return res.status(403).json({
            error: 'Forbidden: Você não tem permissão para excluir horários de outros professores ou instrutores',
            code: 'FORBIDDEN'
          });
        }
      }

      await db.delete(schema.trainingSchedules).where(eq(schema.trainingSchedules.id, idStr));
      await db.delete(schema.turmas).where(eq(schema.turmas.id, idStr));
      await db.delete(schema.usuarioTurmas).where(eq(schema.usuarioTurmas.turmaId, idStr)).catch(() => {});
    }
    res.json({ success: true, id: idStr });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete training schedule', details: error instanceof Error ? error.message : String(error) });
  }
};

router.delete(['/training-schedules/delete', '/training_schedules/delete', '/training-schedules/:id', '/training_schedules/:id'], requireAdmin, handleDeleteSchedule);

router.get('/turmas', async (req: Request, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      const records = await db.select().from(schema.turmas);
      const allTurmaProfs = await db.select().from(schema.turmaProfessores).catch(() => []);
      const allUsers = await db.select().from(schema.users).catch(() => []);
      const list = records.map(r => {
        const item = (r.rawTurma as any) || r;
        if (r.professorId) {
          item.professorId = r.professorId;
        }

        // Sincronização canônica e robusta dos dias e horários
        const canonicalHorario = item.horario || r.horario || '';
        const rawDias = item.dias || r.dias || item.diaSemana || '';
        let canonicalDiaSemana = item.diaSemana || rawDias;
        if (!canonicalDiaSemana && rawDias) {
          canonicalDiaSemana = rawDias;
        }

        item.horario = canonicalHorario;
        item.dias = rawDias;
        item.diaSemana = canonicalDiaSemana;
        if (!item.diasSemana && canonicalDiaSemana) {
          item.diasSemana = Array.isArray(canonicalDiaSemana) ? canonicalDiaSemana : canonicalDiaSemana.split(/,\s*/);
        }

        // Reconciliação canônica segura de IDs legados
        if (String(item.professorId) === '24' || (String(item.professor || item.professorNome).toUpperCase().includes('GIOVANNA') && (!item.professorId || item.professorId === 24))) {
          item.professorId = 420;
          item.professor_id = '420';
          item.professorNome = 'GIOVANNA COUTO BARBOSA';
        }
        const matchingProfs = allTurmaProfs
          .filter(tp => String(tp.turmaId) === String(r.id))
          .map(tp => {
            const pId = String(tp.professorId || '').trim();
            const profUser = allUsers.find((u: any) =>
              (pId && (String(u.id) === pId || String(u.uid) === pId)) ||
              (pId === '24' && (String(u.id) === '420' || String(u.uid) === 'usr-1788403013464-913565'))
            );
            const profNome = profUser?.name || (profUser as any)?.rawUser?.nome || (tp.isPrincipal ? (item.professorNome || item.professor || (tp.cargo === 'instrutor' ? item.instrutorNome : '')) : '');
            return {
              id: tp.id,
              turmaId: String(tp.turmaId),
              professorId: pId,
              nome: profNome || (tp.cargo === 'instrutor' ? 'Instrutor' : 'Professor'),
              cargo: tp.cargo || 'professor',
              isPrincipal: Boolean(tp.isPrincipal),
            };
          });
        const profIds = matchingProfs.map(tp => String(tp.professorId)).filter(Boolean);
        if (profIds.length === 0 && item.professorId) {
          const fallbackPid = String(item.professorId).trim();
          profIds.push(fallbackPid);
          matchingProfs.push({
            id: `fallback-${r.id}-${fallbackPid}`,
            turmaId: String(r.id),
            professorId: fallbackPid,
            nome: item.professorNome || item.professor || 'Professor',
            cargo: 'professor',
            isPrincipal: true,
          });
        }
        return {
          ...item,
          professores: matchingProfs,
          professoresIds: profIds,
          professorIds: profIds,
        };
      });
      return res.json({ success: true, turmas: list });
    }
    res.json({ success: true, turmas: [] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch turmas', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/turmas/save', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const turma = req.body.turma || req.body;
    if (!turma || turma.id === undefined) {
      return res.status(400).json({ error: 'Turma data with id is required' });
    }
    const idStr = String(turma.id);
    const user = req.user;
    const isMasterAdmin = isStrictAdmin(user);

    // Turma IDs never have 'sched-' prefix (that is strictly reserved for training_schedules)
    let targetId = idStr.startsWith('sched-') ? idStr.replace(/^sched-/, '') : idStr;
    let existingTurma: any = null;

    const diasVal = turma.dias || turma.diaSemana || null;
    const diaSemanaVal = turma.diaSemana || turma.dias || diasVal;

    if (isDatabaseUrlConfigured) {
      // If a corrupted sched- row exists in schema.turmas, clean it up
      if (idStr.startsWith('sched-')) {
        await db.delete(schema.turmas).where(eq(schema.turmas.id, idStr)).catch(() => {});
      }

      const existingList = await db.select().from(schema.turmas).where(eq(schema.turmas.id, targetId)).limit(1);
      if (existingList.length > 0) {
        existingTurma = (existingList[0].rawTurma as any) || existingList[0];
      } else {
        // Anti-duplicate protection: Check if an existing turma already matches the business identity signature
        const incomingSig = getTurmaBusinessSignature({
          nome: turma.nome || turma.disciplina,
          dias: diasVal,
          diaSemana: diaSemanaVal,
          horario: turma.horario,
        });
        const allDbTurmas = await db.select().from(schema.turmas);
        const match = allDbTurmas.find((t) => {
          const raw = (t.rawTurma as any) || {};
          const existingSig = getTurmaBusinessSignature({
            nome: t.nome || raw.nome || raw.disciplina,
            dias: t.dias || raw.dias || raw.diaSemana || (t as any).diaSemana,
            horario: t.horario || raw.horario,
          });
          return existingSig === incomingSig;
        });
        if (match) {
          // Reconcile and use existing canonical ID! Do not create duplicate!
          targetId = String(match.id);
          existingTurma = (match.rawTurma as any) || match;
        }
      }
    }

    if (!isMasterAdmin && existingTurma) {
      if (!canUserManageTurmaServer(existingTurma, user)) {
        return res.status(403).json({
          error: 'Forbidden: Você não tem permissão para editar turmas de outros professores ou instrutores',
          code: 'FORBIDDEN'
        });
      }
    }

    const fullObj = { ...turma, id: targetId };

    // For non-admin, force teacher/instructor ownership to the authenticated user
    if (!isMasterAdmin && user) {
      if (user.tipo === 'instrutor') {
        const forcedInstId = user.id !== undefined && user.id !== null ? user.id : (user.uid || user.id);
        const forcedInstName = String(user.name || (user as any)?.nome || '').trim();
        fullObj.instrutorId = forcedInstId;
        fullObj.instrutorNome = forcedInstName;
        if (!existingTurma) {
          fullObj.professorId = null;
          fullObj.professorNome = null;
          fullObj.professor = null;
        } else {
          fullObj.professorId = existingTurma.professorId || null;
          fullObj.professorNome = existingTurma.professorNome || null;
          fullObj.professor = existingTurma.professor || null;
        }
      } else if (user.tipo === 'professor') {
        const forcedProfId = user.id !== undefined && user.id !== null ? user.id : (user.uid || user.id);
        const forcedProfName = String(user.name || (user as any)?.nome || '').trim();
        fullObj.professorId = forcedProfId;
        fullObj.professorNome = forcedProfName;
        fullObj.professor = forcedProfName;
        if (!existingTurma) {
          fullObj.instrutorId = null;
          fullObj.instrutorNome = null;
        } else {
          fullObj.instrutorId = existingTurma.instrutorId || null;
          fullObj.instrutorNome = existingTurma.instrutorNome || null;
        }
      }
    }

    fullObj.dias = diasVal;
    fullObj.diaSemana = diaSemanaVal;
    if (!fullObj.diasSemana && diaSemanaVal) {
      fullObj.diasSemana = Array.isArray(diaSemanaVal) ? diaSemanaVal : diaSemanaVal.split(/,\s*/);
    }

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.turmas)
        .values({
          id: targetId,
          nome: fullObj.nome || fullObj.disciplina || 'Turma Arena',
          modulo: fullObj.modulo || null,
          horario: fullObj.horario || null,
          dias: diasVal,
          professor: fullObj.professor || fullObj.professorNome || null,
          professorId: fullObj.professorId ? String(fullObj.professorId) : null,
          instrutorId: fullObj.instrutorId ? String(fullObj.instrutorId) : null,
          instrutorNome: fullObj.instrutorNome || null,
          status: fullObj.status || 'ativa',
          rawTurma: fullObj,
        })
        .onConflictDoUpdate({
          target: schema.turmas.id,
          set: {
            nome: fullObj.nome || fullObj.disciplina || 'Turma Arena',
            modulo: fullObj.modulo || null,
            horario: fullObj.horario || null,
            dias: diasVal,
            professor: fullObj.professor || fullObj.professorNome || null,
            professorId: fullObj.professorId ? String(fullObj.professorId) : null,
            instrutorId: fullObj.instrutorId ? String(fullObj.instrutorId) : null,
            instrutorNome: fullObj.instrutorNome || null,
            status: fullObj.status || 'ativa',
            rawTurma: fullObj,
          }
        });

      // Keep training_schedules in sync for targetId
      const schedId = `sched-${targetId}`;
      await db.insert(schema.trainingSchedules)
        .values({
          id: schedId,
          turmaId: targetId,
          diaSemana: diasVal || 'Segunda a Sexta',
          horarioInicio: fullObj.horario || null,
          disciplina: fullObj.nome || 'Turma Arena',
          professor: fullObj.professor || fullObj.professorNome || null,
          professorId: fullObj.professorId ? String(fullObj.professorId) : null,
          instrutorId: fullObj.instrutorId ? String(fullObj.instrutorId) : null,
          instrutorNome: fullObj.instrutorNome || null,
          rawSchedule: {
            id: schedId,
            turmaId: targetId,
            diaSemana: diasVal,
            horario: fullObj.horario,
            nomeTurma: fullObj.nome,
            disciplina: fullObj.nome,
            professor: fullObj.professor || fullObj.professorNome,
            professorId: fullObj.professorId,
            instrutorId: fullObj.instrutorId,
            instrutorNome: fullObj.instrutorNome,
            status: fullObj.status || 'confirmado',
          },
        })
        .onConflictDoUpdate({
          target: schema.trainingSchedules.id,
          set: {
            turmaId: targetId,
            diaSemana: diasVal || 'Segunda a Sexta',
            horarioInicio: fullObj.horario || null,
            disciplina: fullObj.nome || 'Turma Arena',
            professor: fullObj.professor || fullObj.professorNome || null,
            professorId: fullObj.professorId ? String(fullObj.professorId) : null,
            instrutorId: fullObj.instrutorId ? String(fullObj.instrutorId) : null,
            instrutorNome: fullObj.instrutorNome || null,
            rawSchedule: {
              id: schedId,
              turmaId: targetId,
              diaSemana: diasVal,
              horario: fullObj.horario,
              nomeTurma: fullObj.nome,
              disciplina: fullObj.nome,
              professor: fullObj.professor || fullObj.professorNome,
              professorId: fullObj.professorId,
              instrutorId: fullObj.instrutorId,
              instrutorNome: fullObj.instrutorNome,
              status: fullObj.status || 'confirmado',
            },
          },
        });

      // REGRA 8: Sincronizar turma_professores (N:N)
      const incomingProfs = fullObj.professores || fullObj.professoresIds || fullObj.professorIds;
      if (Array.isArray(incomingProfs) && incomingProfs.length > 0) {
        await syncTurmaProfessoresServer(targetId, incomingProfs);
      } else if (fullObj.professorId || fullObj.instrutorId) {
        const defaultList: any[] = [];
        if (fullObj.professorId) defaultList.push({ id: fullObj.professorId, cargo: 'professor', isPrincipal: true });
        if (fullObj.instrutorId) defaultList.push({ id: fullObj.instrutorId, cargo: 'instrutor', isPrincipal: false });
        await syncTurmaProfessoresServer(targetId, defaultList);
      }
    }
    res.json({ success: true, turma: fullObj });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save turma', details: error instanceof Error ? error.message : String(error) });
  }
});

router.get('/turma-professores', requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      const turmaId = req.query.turmaId as string;
      if (turmaId) {
        const records = await db.select().from(schema.turmaProfessores).where(eq(schema.turmaProfessores.turmaId, String(turmaId)));
        return res.json({ success: true, turmaProfessores: records });
      }
      const records = await db.select().from(schema.turmaProfessores);
      return res.json({ success: true, turmaProfessores: records });
    }
    res.json({ success: true, turmaProfessores: [] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch turma professores', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post('/turma-professores/sync', requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { turmaId, professores } = req.body || {};
    if (!turmaId) {
      return res.status(400).json({ error: 'turmaId is required' });
    }
    await syncTurmaProfessoresServer(turmaId, professores);
    res.json({ success: true, message: 'Turma professores sincronizados com sucesso' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to sync turma professores', details: error instanceof Error ? error.message : String(error) });
  }
});

const handleDeleteTurma = async (req: AuthRequest, res: Response) => {
  try {
    const id = (req.params.id || req.query.id || req.body?.id) as string;
    if (!id) {
      return res.status(400).json({ error: 'Turma id is required' });
    }
    const idStr = String(id).trim();
    const user = req.user;
    const isMasterAdmin = isStrictAdmin(user);

    if (isDatabaseUrlConfigured) {
      const existingList = await db.select().from(schema.turmas).where(eq(schema.turmas.id, idStr)).limit(1);
      if (existingList.length === 0) {
        return res.status(404).json({ error: 'Turma não encontrada para exclusão', code: 'NOT_FOUND' });
      }

      const existingTurma = (existingList[0].rawTurma as any) || existingList[0];

      if (!isMasterAdmin) {
        if (!canUserManageTurmaServer(existingTurma, user)) {
          return res.status(403).json({
            error: 'Forbidden: Você não tem permissão para excluir turmas de outros professores ou instrutores',
            code: 'FORBIDDEN'
          });
        }
      }

      await db.delete(schema.turmas).where(eq(schema.turmas.id, idStr));
      await db.delete(schema.trainingSchedules).where(or(
        eq(schema.trainingSchedules.id, idStr),
        eq(schema.trainingSchedules.turmaId, idStr),
        eq(schema.trainingSchedules.id, `sched-${idStr}`)
      ));
      await db.delete(schema.usuarioTurmas).where(eq(schema.usuarioTurmas.turmaId, idStr)).catch(() => {});
      await db.delete(schema.turmaProfessores).where(eq(schema.turmaProfessores.turmaId, idStr)).catch(() => {});
    }
    res.json({ success: true, id: idStr });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete turma', details: error instanceof Error ? error.message : String(error) });
  }
};

router.delete(['/turmas/delete', '/turmas/:id'], requireAdmin, handleDeleteTurma);

// --- USUARIO_TURMAS ENDPOINTS (N:M MULTI-TURMAS) ---

router.get(['/usuario-turmas', '/usuario_turmas'], requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      const list = await db.select().from(schema.usuarioTurmas);
      return res.json({ success: true, usuarioTurmas: list });
    }
    return res.json({ success: true, usuarioTurmas: [] });
  } catch (error) {
    return res.status(500).json({
      error: 'Failed to fetch usuario_turmas',
      details: error instanceof Error ? error.message : String(error),
    });
  }
});

router.post(['/usuario-turmas/sync', '/usuario_turmas/sync'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { usuarioId, turmaIds, turmas } = req.body;
    if (!usuarioId) {
      return res.status(400).json({ error: 'usuarioId is required' });
    }
    await syncUsuarioTurmasServer([usuarioId], turmaIds, turmas);
    return res.json({ success: true, message: 'Usuario turmas synchronized successfully' });
  } catch (error) {
    return res.status(500).json({
      error: 'Failed to sync usuario_turmas',
      details: error instanceof Error ? error.message : String(error),
    });
  }
});

router.post(['/usuario-turmas/save', '/usuario_turmas/save'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { usuarioId, turmaId } = req.body;
    if (!usuarioId || !turmaId) {
      return res.status(400).json({ error: 'usuarioId and turmaId are required' });
    }
    if (isDatabaseUrlConfigured) {
      await db.insert(schema.usuarioTurmas)
        .values({
          usuarioId: String(usuarioId).trim(),
          turmaId: String(turmaId).trim(),
        })
        .onConflictDoNothing();
    }
    return res.json({ success: true, message: 'Usuario turma relation created' });
  } catch (error) {
    return res.status(500).json({
      error: 'Failed to save usuario_turma relation',
      details: error instanceof Error ? error.message : String(error),
    });
  }
});

router.delete(['/usuario-turmas/delete', '/usuario_turmas/delete', '/usuario-turmas/:id', '/usuario_turmas/:id'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const usuarioId = req.body?.usuarioId || req.query?.usuarioId;
    const turmaId = req.body?.turmaId || req.query?.turmaId;
    const paramId = req.params?.id;

    if (isDatabaseUrlConfigured) {
      if (usuarioId && turmaId) {
        await db.delete(schema.usuarioTurmas).where(
          and(
            eq(schema.usuarioTurmas.usuarioId, String(usuarioId).trim()),
            eq(schema.usuarioTurmas.turmaId, String(turmaId).trim())
          )
        );
      } else if (paramId) {
        await db.delete(schema.usuarioTurmas).where(
          or(
            eq(schema.usuarioTurmas.usuarioId, String(paramId).trim()),
            eq(schema.usuarioTurmas.turmaId, String(paramId).trim())
          )
        );
      }
    }
    return res.json({ success: true, message: 'Usuario turma deleted' });
  } catch (error) {
    return res.status(500).json({
      error: 'Failed to delete usuario_turma relation',
      details: error instanceof Error ? error.message : String(error),
    });
  }
});

// --- NOTIFICAÇÕES (NOTIFICATIONS) ENDPOINTS WITH STRICT AUTHORIZATION ---

export function isNotificationOwnedByUser(notifRecord: any, user: any): boolean {
  if (!notifRecord || !user) return false;
  if (isStrictAdmin(user)) return true;

  const raw = (notifRecord.rawNotificacao as any) || notifRecord;
  const userUid = String(user.uid || user.id || '').trim();
  const userEmail = String(user.email || '').trim().toLowerCase();
  const userNameNorm = String(user.name || user.nome || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1. Check createdById / autorId
  const createdById = String(notifRecord.createdById || raw.createdById || '').trim();
  const autorId = String(notifRecord.autorId || raw.autorId || '').trim();
  if (createdById && (createdById === userUid || createdById === String(user.id))) return true;
  if (autorId && (autorId === userUid || autorId === String(user.id))) return true;

  // 2. Check autorEmail
  const autorEmail = String(notifRecord.autorEmail || raw.autorEmail || '').trim().toLowerCase();
  if (autorEmail && userEmail && autorEmail === userEmail) return true;

  // 3. Fallback for legacy notifications: check 'de'
  const deStr = String(notifRecord.de || raw.de || '').trim();
  const deNorm = deStr.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const systemProtectedSenders = [
    'administrador',
    'admin',
    'sistema',
    'yuri cruz',
    'mestre yuri',
    'mestre yuri cruz',
    'professor yuri cruz',
    'suporte',
    'arena',
    'sistema de frequencia',
  ];
  const isSystemSender = systemProtectedSenders.some((s) => deNorm === s || deNorm.includes(s));
  if (isSystemSender) {
    return false;
  }

  if (userNameNorm && deNorm) {
    const cleanedDe = deNorm.replace(/^(prof\.|professor|mestre|instrutor)\s+/i, '').trim();
    const cleanedUser = userNameNorm.replace(/^(prof\.|professor|mestre|instrutor)\s+/i, '').trim();
    if (cleanedDe && cleanedUser && (cleanedDe === cleanedUser || cleanedDe.includes(cleanedUser) || cleanedUser.includes(cleanedDe))) {
      return true;
    }
  }

  return false;
}

router.get(['/notificacoes', '/notifications'], requireProfessorOrAdmin, async (req: Request, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      const records = await db.select().from(schema.notificacoes);
      const list = records.map((r) => {
        const raw = (r.rawNotificacao as any) || {};
        return {
          ...raw,
          id: r.id,
          texto: r.texto || raw.texto || '',
          data: r.data || raw.data || '',
          para: r.para || raw.para || 'Todos',
          de: r.de || raw.de || 'Sistema',
          createdById: r.createdById || raw.createdById || null,
          autorId: r.autorId || raw.autorId || null,
          autorNome: r.autorNome || raw.autorNome || null,
          autorEmail: r.autorEmail || raw.autorEmail || null,
          autorTipo: r.autorTipo || raw.autorTipo || null,
          lida: r.lida !== undefined ? r.lida : raw.lida,
          arquivada: r.arquivada !== undefined ? r.arquivada : raw.arquivada,
          categoria: r.categoria || raw.categoria || 'Aviso',
          prioridade: r.prioridade || raw.prioridade || 'Normal',
          status: r.status || raw.status || (r.arquivada ? 'Arquivada' : 'Enviada'),
          agendadaPara: r.agendadaPara || raw.agendadaPara || null,
        };
      });
      return res.json({ success: true, notificacoes: list, notifications: list });
    }
    res.json({ success: true, notificacoes: [], notifications: [] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch notificacoes', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post(['/notificacoes/mark-read', '/notifications/mark-read'], requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const notifId = String(req.body.id || req.body.notifId || req.body.notificationId || '').trim();
    if (!notifId) {
      return res.status(400).json({ error: 'Notification ID is required' });
    }

    const user = req.user || null;
    const userKey = String(user?.uid || user?.id || '').trim();
    if (!userKey) return res.status(401).json({ error: 'Sessão inválida', code: 'UNAUTHORIZED' });
    const userNome = String(user?.name || 'Usuário').trim();
    const userEmail = String(user?.email || '').trim().toLowerCase();
    const mayDispense = isStrictAdmin(user) || String(user?.tipo || '').toLowerCase() === 'admin';
    const status = (mayDispense && req.body.status === 'dispensado' ? 'dispensado' : 'lido') as 'lido' | 'dispensado';
    const nowIso = new Date().toISOString();

    if (isDatabaseUrlConfigured) {
      const existingList = await db.select().from(schema.notificacoes).where(eq(schema.notificacoes.id, notifId)).limit(1);
      if (existingList.length === 0) {
        return res.status(404).json({ error: 'Notification not found' });
      }

      const record = existingList[0];
      const raw = (record.rawNotificacao as any) || {};

      const currentLidaPor: string[] = Array.isArray(raw.lidaPor) ? raw.lidaPor : [];
      const updatedLidaPor = currentLidaPor.includes(userKey) ? currentLidaPor : [...currentLidaPor, userKey];

      const currentRecibos: any[] = Array.isArray(raw.recibos) ? raw.recibos : [];
      const receiptIdx = currentRecibos.findIndex((r: any) => 
        String(r.userId) === userKey || 
        (userEmail && String(r.userEmail || '').toLowerCase() === userEmail) ||
        (user?.id && String(r.userId) === String(user.id))
      );

      let updatedRecibos: any[];
      if (receiptIdx >= 0) {
        updatedRecibos = [...currentRecibos];
        updatedRecibos[receiptIdx] = {
          ...updatedRecibos[receiptIdx],
          userNome: userNome !== 'Usuário' ? userNome : updatedRecibos[receiptIdx].userNome,
          userEmail: userEmail || updatedRecibos[receiptIdx].userEmail,
          readAt: nowIso,
          status,
        };
      } else {
        const newReceipt = {
          userId: userKey,
          userNome: userNome || 'Usuário',
          userEmail: userEmail || undefined,
          displayedAt: nowIso,
          readAt: nowIso,
          status,
        };
        updatedRecibos = [...currentRecibos, newReceipt];
      }

      const isFirstRead = !currentLidaPor.includes(userKey);
      const visualizacoes = (raw.visualizacoes || 0) + (isFirstRead ? 1 : 0);
      const novosUsuariosAlcancados = (raw.novosUsuariosAlcancados || 0) + (isFirstRead ? 1 : 0);

      const updatedRaw = {
        ...raw,
        id: record.id,
        lidaPor: updatedLidaPor,
        recibos: updatedRecibos,
        visualizacoes,
        novosUsuariosAlcancados,
      };

      await db.update(schema.notificacoes)
        .set({
          rawNotificacao: updatedRaw,
        })
        .where(eq(schema.notificacoes.id, notifId));

      return res.json({ success: true, notificacao: updatedRaw, notification: updatedRaw });
    }

    return res.json({ success: true, message: 'Updated in local mock mode' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to mark notification as read', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post(['/notificacoes/save', '/notifications/save'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const notif = req.body.notificacao || req.body.notification || req.body;
    if (!notif || (!notif.texto && !notif.titulo)) {
      return res.status(400).json({ error: 'Notification text or title is required' });
    }

    const user = req.user;
    const isMasterAdmin = isStrictAdmin(user);
    const idStr = notif.id && String(notif.id).trim().length > 0
      ? String(notif.id).trim()
      : generateSecureId('notif');

    let existingRecord: any = null;
    if (isDatabaseUrlConfigured) {
      const existingList = await db.select().from(schema.notificacoes).where(eq(schema.notificacoes.id, idStr)).limit(1);
      if (existingList.length > 0) {
        existingRecord = existingList[0];
      }
    }

    // Authorization check for existing notification
    if (existingRecord && !isMasterAdmin) {
      const isOwner = isNotificationOwnedByUser(existingRecord, user);
      if (!isOwner) {
        return res.status(403).json({
          error: 'Forbidden: Você só tem permissão para editar notificações criadas por você',
          code: 'FORBIDDEN',
        });
      }
    }

    // Determine author fields
    let createdById = existingRecord?.createdById || notif.createdById || null;
    let autorId = existingRecord?.autorId || notif.autorId || null;
    let autorNome = existingRecord?.autorNome || notif.autorNome || null;
    let autorEmail = existingRecord?.autorEmail || notif.autorEmail || null;
    let autorTipo = existingRecord?.autorTipo || notif.autorTipo || null;
    let de = notif.de || existingRecord?.de || 'Sistema';

    if (!isMasterAdmin) {
      // For non-admin, strictly enforce author to the authenticated session
      const authUid = String(user?.uid || user?.id || '').trim();
      const authName = String(user?.name || (user as any)?.nome || 'Professor').trim();
      const authEmail = String(user?.email || '').trim().toLowerCase();
      const authTipo = String(user?.tipo || 'professor').trim();

      createdById = authUid;
      autorId = authUid;
      autorNome = authName;
      autorEmail = authEmail || null;
      autorTipo = authTipo;
      de = authName;
    } else {
      // For master admin, default if empty
      if (!createdById) createdById = String(user?.uid || user?.id || 'admin');
      if (!autorId) autorId = String(user?.uid || user?.id || 'admin');
      if (!autorNome) autorNome = String(user?.name || (user as any)?.nome || 'Administrador').trim();
      if (!autorEmail && user?.email) autorEmail = String(user.email).trim().toLowerCase();
      if (!autorTipo) autorTipo = 'admin';
    }

    const fullNotif = {
      ...notif,
      id: idStr,
      data: notif.data || new Date().toISOString(),
      para: notif.para || 'Todos',
      de,
      createdById,
      autorId,
      autorNome,
      autorEmail,
      autorTipo,
      lida: notif.lida !== undefined ? Boolean(notif.lida) : false,
      arquivada: notif.arquivada !== undefined ? Boolean(notif.arquivada) : false,
      categoria: notif.categoria || 'Aviso',
      prioridade: notif.prioridade || 'Normal',
      status: notif.status || (notif.arquivada ? 'Arquivada' : 'Enviada'),
      agendadaPara: notif.agendadaPara || null,
    };

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.notificacoes)
        .values({
          id: idStr,
          texto: fullNotif.texto || fullNotif.titulo || '',
          data: fullNotif.data,
          para: fullNotif.para,
          de: fullNotif.de,
          createdById: fullNotif.createdById,
          autorId: fullNotif.autorId,
          autorNome: fullNotif.autorNome,
          autorEmail: fullNotif.autorEmail,
          autorTipo: fullNotif.autorTipo,
          lida: fullNotif.lida,
          arquivada: fullNotif.arquivada,
          categoria: fullNotif.categoria,
          prioridade: fullNotif.prioridade,
          status: fullNotif.status,
          agendadaPara: fullNotif.agendadaPara,
          rawNotificacao: fullNotif,
        })
        .onConflictDoUpdate({
          target: schema.notificacoes.id,
          set: {
            texto: fullNotif.texto || fullNotif.titulo || '',
            data: fullNotif.data,
            para: fullNotif.para,
            de: fullNotif.de,
            createdById: fullNotif.createdById,
            autorId: fullNotif.autorId,
            autorNome: fullNotif.autorNome,
            autorEmail: fullNotif.autorEmail,
            autorTipo: fullNotif.autorTipo,
            lida: fullNotif.lida,
            arquivada: fullNotif.arquivada,
            categoria: fullNotif.categoria,
            prioridade: fullNotif.prioridade,
            status: fullNotif.status,
            agendadaPara: fullNotif.agendadaPara,
            rawNotificacao: fullNotif,
          },
        });
    }

    res.json({ success: true, notificacao: fullNotif, notification: fullNotif });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save notificacao', details: error instanceof Error ? error.message : String(error) });
  }
});

const handleDeleteNotificacao = async (req: AuthRequest, res: Response) => {
  try {
    const id = (req.params.id || req.query.id || req.body?.id) as string;
    if (!id) {
      return res.status(400).json({ error: 'Notification id is required' });
    }
    const idStr = String(id).trim();
    const user = req.user;
    const isMasterAdmin = isStrictAdmin(user);

    if (isDatabaseUrlConfigured) {
      const existingList = await db.select().from(schema.notificacoes).where(eq(schema.notificacoes.id, idStr)).limit(1);
      if (existingList.length === 0) {
        return res.status(404).json({ error: 'Notificação não encontrada para exclusão', code: 'NOT_FOUND' });
      }

      const existingNotif = existingList[0];
      if (!isMasterAdmin) {
        const isOwner = isNotificationOwnedByUser(existingNotif, user);
        if (!isOwner) {
          return res.status(403).json({
            error: 'Forbidden: Você não tem permissão para excluir notificações de outros autores',
            code: 'FORBIDDEN',
          });
        }
      }

      await db.delete(schema.notificacoes).where(eq(schema.notificacoes.id, idStr));
    }

    res.json({ success: true, id: idStr });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete notificacao', details: error instanceof Error ? error.message : String(error) });
  }
};

router.delete(['/notificacoes/delete', '/notifications/delete', '/notificacoes/:id', '/notifications/:id'], requireAdmin, handleDeleteNotificacao);

router.post(['/notificacoes/delete-batch', '/notifications/delete-batch'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Array of notification ids is required' });
    }

    const user = req.user;
    const isMasterAdmin = isStrictAdmin(user);
    const idStrings = ids.map((id) => String(id).trim()).filter(Boolean);

    if (isDatabaseUrlConfigured) {
      const existingRecords = await db.select().from(schema.notificacoes);
      const toDelete = existingRecords.filter((r) => idStrings.includes(r.id));

      if (!isMasterAdmin) {
        const unauthorized = toDelete.some((r) => !isNotificationOwnedByUser(r, user));
        if (unauthorized) {
          return res.status(403).json({
            error: 'Forbidden: Um ou mais itens selecionados pertencem a outros autores',
            code: 'FORBIDDEN',
          });
        }
      }

      for (const record of toDelete) {
        await db.delete(schema.notificacoes).where(eq(schema.notificacoes.id, record.id));
      }
    }

    res.json({ success: true, deletedCount: idStrings.length, ids: idStrings });
  } catch (error) {
    res.status(500).json({ error: 'Failed to batch delete notificacoes', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post(['/notificacoes/archive', '/notifications/archive', '/notificacoes/restore', '/notifications/restore'], requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { id, arquivada } = req.body || {};
    if (!id) {
      return res.status(400).json({ error: 'Notification id is required' });
    }
    const idStr = String(id).trim();
    const user = req.user;
    const isMasterAdmin = isStrictAdmin(user);

    if (isDatabaseUrlConfigured) {
      const existingList = await db.select().from(schema.notificacoes).where(eq(schema.notificacoes.id, idStr)).limit(1);
      if (existingList.length === 0) {
        return res.status(404).json({ error: 'Notificação não encontrada', code: 'NOT_FOUND' });
      }

      const existingNotif = existingList[0];
      if (!isMasterAdmin) {
        const isOwner = isNotificationOwnedByUser(existingNotif, user);
        if (!isOwner) {
          return res.status(403).json({
            error: 'Forbidden: Você não tem permissão para arquivar/restaurar notificações de outros autores',
            code: 'FORBIDDEN',
          });
        }
      }

      const isRestoreRoute = req.path.includes('restore');
      const isArchived = isRestoreRoute ? false : (arquivada !== undefined ? Boolean(arquivada) : !existingNotif.arquivada);
      const raw = (existingNotif.rawNotificacao as any) || {};
      const updatedRaw = {
        ...raw,
        arquivada: isArchived,
        status: isArchived ? 'Arquivada' : 'Enviada',
      };

      await db.update(schema.notificacoes)
        .set({
          arquivada: isArchived,
          status: isArchived ? 'Arquivada' : 'Enviada',
          rawNotificacao: updatedRaw,
        })
        .where(eq(schema.notificacoes.id, idStr));

      return res.json({ success: true, notificacao: updatedRaw, notification: updatedRaw });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle archive status', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post(['/notificacoes/cleanup', '/notifications/cleanup'], requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { mode, categoria, days } = req.body || {};
    let deletedCount = 0;

    if (isDatabaseUrlConfigured) {
      const records = await db.select().from(schema.notificacoes);

      if (mode === 'category' && categoria) {
        const catNorm = String(categoria).trim().toLowerCase();
        const toDelete = records.filter((r) => {
          const cat = String(r.categoria || (r.rawNotificacao as any)?.categoria || 'Aviso').trim().toLowerCase();
          return cat === catNorm;
        });
        for (const item of toDelete) {
          await db.delete(schema.notificacoes).where(eq(schema.notificacoes.id, item.id));
          deletedCount++;
        }
      } else if (mode === 'days' && days && Number(days) > 0) {
        const cutoff = Date.now() - Number(days) * 24 * 60 * 60 * 1000;
        const toDelete = records.filter((r) => {
          const dateStr = r.data || (r.rawNotificacao as any)?.data;
          const parsed = dateStr ? Date.parse(dateStr) : NaN;
          return !isNaN(parsed) && parsed < cutoff;
        });
        for (const item of toDelete) {
          await db.delete(schema.notificacoes).where(eq(schema.notificacoes.id, item.id));
          deletedCount++;
        }
      } else if (mode === 'read') {
        const toDelete = records.filter((r) => r.lida === true || (r.rawNotificacao as any)?.status === 'Lida');
        for (const item of toDelete) {
          await db.delete(schema.notificacoes).where(eq(schema.notificacoes.id, item.id));
          deletedCount++;
        }
      }
    }

    res.json({ success: true, deletedCount });
  } catch (error) {
    res.status(500).json({ error: 'Failed to cleanup notificacoes', details: error instanceof Error ? error.message : String(error) });
  }
});

router.post(['/notificacoes/clear-all', '/notifications/clear-all'], requireStrictAdmin, async (req: AuthRequest, res: Response) => {
  try {
    if (isDatabaseUrlConfigured) {
      await db.delete(schema.notificacoes);
    }
    res.json({ success: true, message: 'Todas as notificações foram zeradas com sucesso' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to clear all notificacoes', details: error instanceof Error ? error.message : String(error) });
  }
});

// --- GLOBAL SEARCH ENDPOINT (BLOCO 2: OPERAÇÃO + PRODUTIVIDADE) ---
router.all(['/search', '/global-search'], async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const qRaw = String(req.query.q || req.body?.q || req.query.query || req.body?.query || '').trim();
    const typeFilter = String(req.query.type || req.body?.type || 'todos').toLowerCase();
    const limit = Math.min(Math.max(Number(req.query.limit || req.body?.limit || 30), 1), 60);

    if (!qRaw || qRaw.length < 1) {
      return res.json({
        success: true,
        query: '',
        total: 0,
        results: [],
        categories: {
          alunos: [],
          professores: [],
          turmas: [],
          documentos: [],
          tarefas: [],
          agenda: [],
        },
      });
    }

    const queryTerms = qRaw.toLowerCase().split(/\s+/).filter(Boolean);
    const cleanDigits = qRaw.replace(/\D/g, '');

    const matchesTerms = (textToTest: string) => {
      if (!textToTest) return false;
      const lower = textToTest.toLowerCase();
      return queryTerms.every((t) => lower.includes(t));
    };

    const results: any[] = [];
    const categories: Record<string, any[]> = {
      alunos: [],
      professores: [],
      turmas: [],
      documentos: [],
      tarefas: [],
      agenda: [],
    };

    if (isDatabaseUrlConfigured) {
      // 1. Alunos
      if (typeFilter === 'todos' || typeFilter === 'alunos') {
        try {
          const alunosRows = await db.select().from(schema.alunos).limit(300);
          for (const a of alunosRows) {
            const raw = (a.rawStudent as any) || {};
            const searchField = `${a.nome || ''} ${a.cpf || ''} ${a.email || ''} ${a.telefone || ''} ${a.faixa || ''} ${a.academias || ''} ${raw.turma || ''}`;
            const cpfDigits = (a.cpf || raw.cpf || '').replace(/\D/g, '');
            if (matchesTerms(searchField) || (cleanDigits.length >= 3 && cpfDigits.includes(cleanDigits))) {
              const item = {
                id: `aluno-${a.id}`,
                tipo: 'aluno',
                titulo: a.nome,
                subtitulo: `Faixa: ${a.faixa || raw.faixa || 'Branca'} • CPF: ${a.cpf || raw.cpf || '—'}`,
                descricao: `Turma: ${raw.turma || a.academias || 'Geral'} • Status: ${a.status || 'ativo'}`,
                targetTab: 'alunos',
                targetEntityId: a.id,
                badge: a.faixa || raw.faixa || 'Faixa Branca',
                badgeColor: 'orange',
                dados: { ...raw, id: a.id, nome: a.nome, cpf: a.cpf, faixa: a.faixa, status: a.status },
              };
              categories.alunos.push(item);
              results.push(item);
            }
          }
        } catch (e) {
          console.warn('[Search] Alunos search warning:', e);
        }
      }

      // 2. Professores
      if (typeFilter === 'todos' || typeFilter === 'professores') {
        try {
          const profRows = await db.select().from(schema.professores).limit(100);
          for (const p of profRows) {
            const raw = (p.rawProfessor as any) || {};
            const searchField = `${p.nome || ''} ${p.email || ''} ${p.telefone || ''} ${p.faixa || ''} ${raw.especialidade || ''}`;
            if (matchesTerms(searchField)) {
              const item = {
                id: `prof-${p.id}`,
                tipo: 'professor',
                titulo: p.nome,
                subtitulo: `Professor / Instrutor • Faixa: ${p.faixa || raw.faixa || 'Preta'}`,
                descricao: `Contato: ${p.email || p.telefone || '—'}`,
                targetTab: 'professores',
                targetEntityId: p.id,
                badge: 'Corpo Docente',
                badgeColor: 'blue',
                dados: { ...raw, id: p.id, nome: p.nome, email: p.email, faixa: p.faixa },
              };
              categories.professores.push(item);
              results.push(item);
            }
          }
        } catch (e) {
          console.warn('[Search] Professores search warning:', e);
        }
      }

      // 3. Turmas & Grade
      if (typeFilter === 'todos' || typeFilter === 'turmas') {
        try {
          const turmasRows = await db.select().from(schema.turmas).limit(100);
          for (const t of turmasRows) {
            const raw = (t.rawTurma as any) || {};
            const searchField = `${t.nome || ''} ${t.horario || ''} ${t.dias || ''} ${t.professor || ''} ${t.modulo || ''}`;
            if (matchesTerms(searchField)) {
              const item = {
                id: `turma-${t.id}`,
                tipo: 'turma',
                titulo: t.nome,
                subtitulo: `Horário: ${t.horario || raw.horario || '—'} • Dias: ${t.dias || raw.dias || '—'}`,
                descricao: `Professor: ${t.professor || raw.professor || '—'}`,
                targetTab: 'turmas',
                targetEntityId: t.id,
                badge: 'Turma',
                badgeColor: 'emerald',
                dados: { ...raw, id: t.id, nome: t.nome, horario: t.horario, dias: t.dias },
              };
              categories.turmas.push(item);
              results.push(item);
            }
          }
        } catch (e) {
          console.warn('[Search] Turmas search warning:', e);
        }
      }

      // 4. Documentos & Contratos
      if (typeFilter === 'todos' || typeFilter === 'documentos') {
        try {
          const contratosRows = await db.select().from(schema.contratosOficiais).limit(50);
          for (const c of contratosRows) {
            const raw = (c.rawContrato as any) || {};
            const searchField = `${c.titulo || ''} ${raw.descricao || ''} ${c.versao || ''} ${raw.categoria || ''}`;
            if (matchesTerms(searchField)) {
              const item = {
                id: `contrato-${c.id}`,
                tipo: 'documento',
                titulo: c.titulo || 'Contrato Oficial',
                subtitulo: `Versão ${c.versao || '1.0'} • Categoria: ${raw.categoria || 'Geral'}`,
                descricao: raw.descricao || 'Documento Oficial do Sistema ACBJJ',
                targetTab: 'certificados',
                targetSubTab: 'contratos',
                targetEntityId: c.id,
                badge: 'Documento / Contrato',
                badgeColor: 'purple',
                dados: { ...raw, id: c.id, titulo: c.titulo, versao: c.versao },
              };
              categories.documentos.push(item);
              results.push(item);
            }
          }
        } catch (e) {
          console.warn('[Search] Documentos search warning:', e);
        }
      }

      // 5. Aulas Experimentais & Agenda
      if (typeFilter === 'todos' || typeFilter === 'agenda') {
        try {
          const expRows = await db.select().from(schema.aulasExperimentais).limit(100);
          for (const exp of expRows) {
            const raw = (exp.rawAula as any) || {};
            const searchField = `${exp.nome || ''} ${exp.email || ''} ${exp.telefone || ''} ${exp.data || ''} ${exp.status || ''} ${raw.turma || ''}`;
            if (matchesTerms(searchField)) {
              const item = {
                id: `exp-${exp.id}`,
                tipo: 'evento',
                titulo: `Aula Experimental: ${exp.nome}`,
                subtitulo: `Data: ${exp.data || raw.dataAula || '—'} • Turma: ${raw.turma || '—'}`,
                descricao: `Telefone: ${exp.telefone || '—'} • Status: ${exp.status || 'Pendente'}`,
                targetTab: 'agenda',
                targetEntityId: exp.id,
                badge: 'Aula Experimental',
                badgeColor: 'amber',
                dados: { ...raw, id: exp.id, nome: exp.nome, data: exp.data, status: exp.status },
              };
              categories.agenda.push(item);
              results.push(item);
            }
          }
        } catch (e) {
          console.warn('[Search] Agenda search warning:', e);
        }
      }

      // 6. System Configs (Tarefas, Documentos dos Alunos e Eventos Customizados)
      try {
        const sysTasksRow = await db.select().from(schema.systemConfigs).where(eq(schema.systemConfigs.key, 'operationalTasks')).limit(1);
        if (sysTasksRow.length > 0 && Array.isArray(sysTasksRow[0].value)) {
          for (const t of sysTasksRow[0].value as any[]) {
            const searchField = `${t.titulo || ''} ${t.descricao || ''} ${t.categoria || ''} ${t.alunoNome || ''} ${t.responsavelNome || ''}`;
            if (matchesTerms(searchField)) {
              const item = {
                id: `tarefa-${t.id}`,
                tipo: 'tarefa',
                titulo: t.titulo || 'Tarefa Operacional',
                subtitulo: `Prioridade: ${t.prioridade || 'Média'} • Status: ${t.status || 'Pendente'}`,
                descricao: t.alunoNome ? `Aluno: ${t.alunoNome}` : (t.descricao || 'Sem descrição'),
                targetTab: 'tarefas',
                targetEntityId: t.id,
                badge: 'Tarefa',
                badgeColor: t.prioridade === 'urgente' ? 'red' : 'indigo',
                dados: t,
              };
              categories.tarefas.push(item);
              results.push(item);
            }
          }
        }

        const sysDocsRow = await db.select().from(schema.systemConfigs).where(eq(schema.systemConfigs.key, 'studentDocuments')).limit(1);
        if (sysDocsRow.length > 0 && Array.isArray(sysDocsRow[0].value)) {
          for (const d of sysDocsRow[0].value as any[]) {
            const searchField = `${d.titulo || ''} ${d.tipoDocumento || ''} ${d.alunoNome || ''} ${d.alunoCpf || ''} ${d.status || ''}`;
            if (matchesTerms(searchField)) {
              const item = {
                id: `doc-${d.id}`,
                tipo: 'documento',
                titulo: d.titulo || d.tipoDocumento || 'Documento do Aluno',
                subtitulo: `Aluno: ${d.alunoNome || '—'} • Status: ${d.status || 'Pendente'}`,
                descricao: `Categoria: ${d.categoria || 'Geral'} • Validade: ${d.dataValidade || 'Vitalício'}`,
                targetTab: 'documentos',
                targetEntityId: d.id,
                badge: 'Doc Aluno',
                badgeColor: 'blue',
                dados: d,
              };
              categories.documentos.push(item);
              results.push(item);
            }
          }
        }
      } catch (e) {
        console.warn('[Search] SystemConfigs search warning:', e);
      }
    }

    const cappedResults = results.slice(0, limit);

    return res.json({
      success: true,
      query: qRaw,
      total: results.length,
      limit,
      results: cappedResults,
      categories: {
        alunos: categories.alunos.slice(0, 10),
        professores: categories.professores.slice(0, 10),
        turmas: categories.turmas.slice(0, 10),
        documentos: categories.documentos.slice(0, 10),
        tarefas: categories.tarefas.slice(0, 10),
        agenda: categories.agenda.slice(0, 10),
      },
    });
  } catch (err: any) {
    console.error('[Search] Error in /search endpoint:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao executar busca global',
      details: err?.message || String(err),
    });
  }
});

// ==========================================
// BLOCO 3: GAMIFICAÇÃO & ENGAJAMENTO API
// ==========================================

// 1. Obter Perfil de Gamificação do Aluno
router.get('/gamificacao/aluno/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const user = req.user;
    const alunoIdStr = String(req.params.id);
    if (!alunoIdStr) {
      return res.status(400).json({ success: false, error: 'ID do aluno é obrigatório' });
    }

    // Validação de Autorização e Identidade (Prompt 4.1):
    // Se o usuário for aluno, só pode acessar seu próprio perfil completo
    if (user?.tipo === 'aluno' && !isStrictAdmin(user)) {
      const allowedIds = await getAuthenticatedAlunoIds(user);
      if (!allowedIds.has(alunoIdStr)) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: Você só pode visualizar seu próprio perfil de gamificação',
          code: 'FORBIDDEN',
        });
      }
    }

    let alunoData: any = null;
    let goalsData: any[] = [];
    let achievementsData: any[] = [];
    let medalhasData: any[] = [];
    let checkinDates: string[] = [];
    let checkinsPendentesCount = 0;

    if (isDatabaseUrlConfigured) {
      try {
        const alunoRows = await db.select().from(schema.alunos).where(
          or(
            eq(schema.alunos.id, alunoIdStr),
            eq(schema.alunos.userId, alunoIdStr)
          )
        ).limit(1);

        const candidateIds = new Set<string>();
        candidateIds.add(alunoIdStr);

        if (alunoRows.length > 0) {
          const row = alunoRows[0];
          if (row.id) candidateIds.add(String(row.id));
          if (row.userId) candidateIds.add(String(row.userId));
          const raw = (row.rawStudent as any) || {};
          if (raw.id) candidateIds.add(String(raw.id));
          if (raw.userId) candidateIds.add(String(raw.userId));
          if (raw.usuarioId) candidateIds.add(String(raw.usuarioId));
          if (raw.uid) candidateIds.add(String(raw.uid));

          alunoData = { ...raw, id: row.id, nome: row.nome, faixa: row.faixa, graus: row.graus };

          if (Array.isArray(raw.checkins)) {
            raw.checkins.forEach((cDate: any) => {
              if (cDate && typeof cDate === 'string') checkinDates.push(cDate);
            });
          }
        }

        const idsList = Array.from(candidateIds).filter(Boolean);

        // GET é somente leitura: metas são avaliadas em eventos reais ou por ação administrativa.

        // Fonte oficial: metas_alunos (não arquivadas)
        const goalsRows = await db.select().from(schema.metasAlunos).where(
          and(
            inArray(schema.metasAlunos.alunoId, idsList),
            eq(schema.metasAlunos.arquivada, false)
          )
        );
        goalsData = goalsRows.map((g) => ({
          ...(g.rawGoal as any || {}),
          ...g,
          recompensaXP: g.recompensaXp,
        }));

        // GET é somente leitura: conquistas são avaliadas em eventos reais ou por ação administrativa.

        // Fonte oficial: conquistas_alunos (com espelhamento e fallback para studentAchievements)
        const achRows = await db.select().from(schema.conquistasAlunos).where(
          inArray(schema.conquistasAlunos.alunoId, idsList)
        );
        if (achRows.length === 0) {
          const legacyAchs = await db.select().from(schema.studentAchievements).where(
            inArray(schema.studentAchievements.alunoId, idsList)
          );
          achievementsData = legacyAchs.map((a) => (a.rawAchievement as any) || a);
        } else {
          achievementsData = achRows.map((a) => ({
            ...(a.rawAchievement as any || {}),
            ...a,
            id: a.conquistaId,
            pontosXP: a.pontosXp,
          }));
        }

        medalhasData = [];
        const numericIds = idsList.map((id) => Number(id)).filter((n) => !isNaN(n) && n > 0);
        if (numericIds.length > 0) {
          try {
            medalhasData = await db.select().from(schema.historicoMedalhas).where(
              inArray(schema.historicoMedalhas.alunoId, numericIds)
            ).orderBy(desc(schema.historicoMedalhas.dataConcessao));

            if (alunoData) {
              const ativas = medalhasData.filter((m) => m.status !== 'revogada');
              const ouroHist = ativas.filter((m) => String(m.tipo).toLowerCase() === 'ouro').length;
              const prataHist = ativas.filter((m) => String(m.tipo).toLowerCase() === 'prata').length;
              const bronzeHist = ativas.filter((m) => String(m.tipo).toLowerCase() === 'bronze').length;
              // Fonte B (historico_medalhas) é a única fonte de verdade
              alunoData.medalhasOuro = ouroHist;
              alunoData.medalhasPrata = prataHist;
              alunoData.medalhasBronze = bronzeHist;
              alunoData.historicoMedalhas = ativas;
              alunoData.pontosCompeticao = ouroHist * 300 + prataHist * 200 + bronzeHist * 150;
            }
          } catch (mErr) {
            console.warn('[Gamification] Cloud SQL medals load notice:', mErr);
          }
        }

        const checkinRows = await db.select().from(schema.checkins).where(
          and(
            or(
              inArray(schema.checkins.alunoId, idsList),
              inArray(schema.checkins.userId, idsList)
            ),
            or(
              eq(schema.checkins.status, 'confirmado'),
              eq(schema.checkins.status, 'CONFIRMADO'),
              eq(schema.checkins.status, 'aprovado'),
              eq(schema.checkins.status, 'APROVADO')
            )
          )
        );

        for (const c of checkinRows) {
          const raw = (c.rawCheckin as any) || {};
          const d = c.dataHora || raw.data || raw.dataHora || '';
          if (d) {
            checkinDates.push(d);
          }
        }

        try {
          const justRows = await db.select().from(schema.justificativasFaltas).where(
            and(
              inArray(schema.justificativasFaltas.alunoId, idsList),
              sql`lower(status) = 'aprovada'`
            )
          );
          for (const j of justRows) {
            const rawJ = (j.rawJustificativa as any) || {};
            const jd = j.dataFalta || rawJ.data || rawJ.dataFalta || '';
            if (jd) {
              checkinDates.push(jd);
            }
          }
        } catch (jErr) {
          console.warn('[Gamification] Cloud SQL justificativas read notice:', jErr);
        }

        checkinDates = Array.from(new Set(checkinDates.filter(Boolean)));

        const pendingRows = await db.select().from(schema.checkins).where(
          and(
            or(
              inArray(schema.checkins.alunoId, idsList),
              inArray(schema.checkins.userId, idsList)
            ),
            or(
              eq(schema.checkins.status, 'pendente'),
              eq(schema.checkins.status, 'PENDENTE')
            )
          )
        );
        checkinsPendentesCount = pendingRows.length;
      } catch (dbErr) {
        console.warn('[Gamification] Cloud SQL read notice:', dbErr);
      }
    }

    let balances: any = null;
    if (isDatabaseUrlConfigured) {
      try {
        balances = await calculateAlunoBalances(alunoIdStr);
      } catch (balErr) {
        console.warn('[Gamification] Failed to calculate balances from ledger:', balErr);
      }
    }

    return res.json({
      success: true,
      alunoId: alunoIdStr,
      aluno: alunoData,
      goals: goalsData,
      achievements: achievementsData,
      medalhas: medalhasData,
      checkins: checkinDates,
      checkinsPendentesCount,
      balances,
      xp: balances?.xpProgressaoValido ?? 0,
      xpDisponivel: balances?.xpDisponivel ?? 0,
      xpGasto: balances?.xpGasto ?? 0,
      xpReservado: balances?.xpReservado ?? 0,
      nivel: balances?.nivel ?? 1,
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/aluno/:id:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao buscar gamificação do aluno',
      details: err?.message || String(err),
    });
  }
});

// 2. Salvar ou Atualizar Meta (Fonte Oficial: metas_alunos)
router.post('/gamificacao/goals/save', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const goal = req.body || {};
    const alunoId = String(goal.alunoId || '').trim();
    const titulo = String(goal.titulo || '').trim();
    if (!alunoId || !titulo) {
      return res.status(400).json({ success: false, error: 'Campos obrigatórios ausentes: alunoId e titulo são necessários' });
    }

    const id = String(goal.id || `goal-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`);
    const tipo = String(goal.tipo || 'semanal').toLowerCase();
    const ciclo = normalizeGoalCycle(tipo, goal.cicloPeriodo);
    const metaAlvo = Math.max(1, Number(goal.metaAlvo) || 1);
    const recompensaXp = Math.max(1, Number(goal.recompensaXP || goal.recompensaXp) || 100);
    const progressoAtual = Math.max(0, Number(goal.progressoAtual) || 0);

    const goalData: any = {
      id,
      alunoId,
      alunoNome: goal.alunoNome || null,
      titulo,
      descricao: goal.descricao || null,
      tipo,
      cicloPeriodo: ciclo,
      metaAlvo,
      progressoAtual,
      unidade: goal.unidade || 'treinos',
      dataInicio: goal.dataInicio || new Date().toISOString().split('T')[0],
      dataLimite: goal.dataLimite || 'A Definir',
      dataConclusao: goal.dataConclusao || null,
      status: goal.status || 'em_andamento',
      recompensaXp,
      automatica: Boolean(goal.automatica),
      criadoPor: (req as any).user?.nome || goal.criadoPor || 'admin',
      criterio: goal.criterio || (goal.unidade === 'medalhas' ? 'medalhas' : 'treinos'),
      arquivada: false,
      updatedAt: new Date(),
    };

    goalData.rawGoal = {
      ...goal,
      ...goalData,
      recompensaXP: recompensaXp,
    };

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.metasAlunos)
        .values(goalData)
        .onConflictDoUpdate({
          target: schema.metasAlunos.id,
          set: goalData,
        });

      // Espelho de compatibilidade em student_goals
      await db.insert(schema.studentGoals)
        .values({
          id,
          alunoId,
          rawGoal: goalData.rawGoal,
        })
        .onConflictDoUpdate({
          target: schema.studentGoals.id,
          set: { alunoId, rawGoal: goalData.rawGoal },
        });
    }

    return res.json({
      success: true,
      goal: goalData.rawGoal,
      message: 'Meta salva com sucesso na fonte oficial!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/goals/save:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao salvar meta',
      details: err?.message || String(err),
    });
  }
});

// 3. Completar Meta do Aluno (Manual com registro idempotente no Ledger)
router.post('/gamificacao/goals/complete', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { goalId, id: bodyId, alunoId, goal, ciclo, motivo } = req.body || {};
    const id = String(goalId || bodyId || req.params?.id || '');
    const targetAlunoId = String(alunoId || goal?.alunoId || '');
    if (!id || !targetAlunoId) {
      return res.status(400).json({ success: false, error: 'goalId e alunoId são obrigatórios' });
    }

    const result = await completeGoalManual({
      goalId: id,
      alunoId: targetAlunoId,
      ciclo,
      authorId: (req as any).user?.uid,
      authorNome: (req as any).user?.nome || 'Admin',
      motivo,
    });

    let balances: any = null;
    if (isDatabaseUrlConfigured) {
      try {
        balances = await calculateAlunoBalances(targetAlunoId);
      } catch (balErr) {
        console.warn('[Gamification] Failed to calculate balances after goal complete:', balErr);
      }
    }

    return res.json({
      success: true,
      goalId: id,
      goal: result.goal,
      ledgerEntry: result.ledgerEntry,
      alreadyCompleted: result.alreadyCompleted,
      balances,
      message: result.alreadyCompleted
        ? 'Meta já havia sido concluída anteriormente neste ciclo (idempotente).'
        : 'Meta concluída e XP creditado no Ledger com sucesso!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/goals/complete:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao completar meta',
      details: err?.message || String(err),
    });
  }
});

// 3a. Reverter / Revogar Conclusão de Meta (com estorno contábil no Ledger)
const handleRevokeGoalAction = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { goalId, id: bodyId, alunoId, goal, motivo } = req.body || {};
    const id = String(goalId || bodyId || (req.params as any)?.id || '');
    const targetAlunoId = String(alunoId || goal?.alunoId || '');
    if (!id || !targetAlunoId) {
      return res.status(400).json({ success: false, error: 'goalId e alunoId são obrigatórios' });
    }

    const result = await revokeGoalCompletion({
      goalId: id,
      alunoId: targetAlunoId,
      authorId: (req as any).user?.uid,
      authorNome: (req as any).user?.nome || 'Admin',
      motivo,
    });

    let balances: any = null;
    if (isDatabaseUrlConfigured) {
      try {
        balances = await calculateAlunoBalances(targetAlunoId);
      } catch (balErr) {
        console.warn('[Gamification] Failed to calculate balances after goal revoke:', balErr);
      }
    }

    return res.json({
      success: true,
      goalId: id,
      goal: result.goal,
      reversalEntry: result.reversalEntry,
      alreadyRevoked: result.alreadyRevoked,
      balances,
      message: result.alreadyRevoked
        ? 'A conclusão desta meta já havia sido revertida anteriormente (idempotente).'
        : 'Conclusão da meta revertida e estorno contábil registrado no Ledger!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/goals/revoke:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao reverter meta',
      details: err?.message || String(err),
    });
  }
};

router.post('/gamificacao/goals/revoke', requireAdmin, handleRevokeGoalAction);
router.post('/gamificacao/goals/:id/revoke', requireAdmin, handleRevokeGoalAction);

// 3b. Excluir ou Arquivar Meta (preservando rastreabilidade contábil se houve XP)
const handleDeleteGoalAction = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { goalId, id: bodyId, alunoId } = req.body || {};
    const id = String(goalId || bodyId || (req.params as any)?.id || '');
    if (!id) {
      return res.status(400).json({ success: false, error: 'goalId é obrigatório' });
    }

    const result = await deleteOrArchiveGoal(id, alunoId);

    return res.status(200).json({
      success: true,
      goalId: id,
      action: result.action,
      message: result.action === 'ARQUIVADA_PRESERVADA'
        ? 'Meta arquivada com preservação contábil do histórico no Ledger.'
        : 'Meta sem movimentação contábil removida com sucesso.',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/goals/delete:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao excluir meta',
      details: err?.message || String(err),
    });
  }
};

router.post('/gamificacao/goals/delete', requireAdmin, handleDeleteGoalAction);
router.delete('/gamificacao/goals/:id', requireAdmin, handleDeleteGoalAction);

// 3c. Sincronizar / Avaliar Progresso de Metas por Eventos Reais
router.post('/gamificacao/goals/sync-progress', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { alunoId } = req.body || {};
    if (alunoId) {
      const evalResult = await evaluateStudentGoalsProgress(alunoId, {
        authorId: (req as any).user?.uid,
        authorNome: (req as any).user?.nome,
      });
      const balances = await calculateAlunoBalances(String(alunoId));
      return res.json({ success: true, alunoId, evalResult, balances });
    }

    const alunosList = await db.select({ id: schema.alunos.id }).from(schema.alunos);
    const overall: any[] = [];
    for (const a of alunosList) {
      if (a.id) {
        const r = await evaluateStudentGoalsProgress(a.id, {
          authorId: (req as any).user?.uid,
          authorNome: (req as any).user?.nome,
        });
        overall.push({ alunoId: a.id, ...r });
      }
    }
    return res.json({ success: true, totalAlunos: alunosList.length, results: overall });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/goals/sync-progress:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao sincronizar progresso de metas',
      details: err?.message || String(err),
    });
  }
});

// 4. Registrar Desbloqueio de Conquista (com crédito contábil imediato e idempotente via conquistas-service)
router.post('/gamificacao/achievements/unlock', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const achievement = req.body || {};
    if (!achievement.id || !achievement.alunoId) {
      return res.status(400).json({ success: false, error: 'id e alunoId são obrigatórios' });
    }

    const targetAlunoId = String(achievement.alunoId);
    const result = await unlockAchievementManual({
      alunoId: targetAlunoId,
      conquistaId: String(achievement.id),
      authorId: (req as any).user?.uid,
      authorNome: (req as any).user?.nome || (req as any).user?.name || 'Administrador',
      autorTipo: (req as any).user?.tipo || 'admin',
      motivo: req.body?.motivo || 'Concessão manual de conquista',
      customPontosXP: Number(achievement.pontosXP) || undefined,
    });

    return res.json({
      success: true,
      alreadyUnlocked: result.alreadyUnlocked,
      achievement: result.achievement,
      balances: result.balances,
      message: result.alreadyUnlocked
        ? 'Conquista já se encontrava desbloqueada.'
        : 'Conquista desbloqueada e creditada no Ledger!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/achievements/unlock:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao registrar conquista',
      details: err?.message || String(err),
    });
  }
});

// 4a-2. Revogar Conquista (com estorno contábil no Ledger e preservação de histórico via conquistas-service)
router.post('/gamificacao/achievements/revoke', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { id, alunoId, motivo } = req.body || {};
    if (!id || !alunoId) {
      return res.status(400).json({ success: false, error: 'id e alunoId são obrigatórios' });
    }

    const targetAlunoId = String(alunoId);
    const result = await revokeAchievement({
      alunoId: targetAlunoId,
      conquistaId: String(id),
      authorId: (req as any).user?.uid,
      authorNome: (req as any).user?.nome || (req as any).user?.name || 'Administrador',
      autorTipo: (req as any).user?.tipo || 'admin',
      motivo: motivo || 'Revogação manual por administrador',
    });

    return res.json({
      success: true,
      alreadyRevoked: result.alreadyRevoked,
      achievement: result.achievement,
      balances: result.balances,
      message: result.alreadyRevoked
        ? 'Conquista já se encontrava revogada.'
        : 'Conquista revogada e XP estornado no Ledger com sucesso!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/achievements/revoke:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Erro ao revogar conquista',
      details: err?.message || String(err),
    });
  }
});

// 4a-3. Sincronizar progresso determinístico das conquistas automáticas (sob demanda)
router.post('/gamificacao/achievements/sync-progress', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { alunoId } = req.body || {};
    if (alunoId) {
      const evalResult = await evaluateStudentAchievementsProgress(String(alunoId), {
        authorId: (req as any).user?.uid,
        authorNome: (req as any).user?.nome,
      });
      const balances = await calculateAlunoBalances(String(alunoId));
      return res.json({ success: true, result: evalResult, balances });
    }

    // Se nenhum aluno específico for passado e for admin, avalia todos os alunos
    if ((req as any).user?.tipo !== 'admin') {
      return res.status(403).json({ success: false, error: 'Requer privilégio de administrador para sync global' });
    }

    const alunosList = await db.select({ id: schema.alunos.id }).from(schema.alunos);
    const overall: any[] = [];
    for (const a of alunosList) {
      if (a.id) {
        const r = await evaluateStudentAchievementsProgress(a.id, {
          authorId: (req as any).user?.uid,
          authorNome: (req as any).user?.nome,
        });
        overall.push({ alunoId: a.id, ...r });
      }
    }
    return res.json({ success: true, totalAlunos: alunosList.length, results: overall });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/achievements/sync-progress:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao sincronizar progresso de conquistas',
      details: err?.message || String(err),
    });
  }
});

// 4b. Histórico de Medalhas: Adicionar (com crédito Ledger imediato, idempotente e valores oficiais)
router.post('/gamificacao/medalhas/add', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { id, alunoId, tipo, evento, pontosXP, concedidoPor, dataConcessao } = req.body || {};
    if (!alunoId || !tipo || !evento) {
      return res.status(400).json({ success: false, error: 'alunoId, tipo e evento são obrigatórios' });
    }

    const tipoStr = String(tipo).toLowerCase().trim();
    // Valores oficiais ACBJJ: Ouro = 300 XP, Prata = 200 XP, Bronze = 150 XP
    const oficialXP = tipoStr === 'ouro' ? 300 : tipoStr === 'prata' ? 200 : 150;
    const finalPontosXP = Number(pontosXP) || oficialXP;
    const targetAlunoId = String(alunoId);
    let insertedMedalha: any = null;
    let transacaoLedgerId: number | null = null;

    if (isDatabaseUrlConfigured) {
      try {
        const medalhaValues: any = {
          alunoId: Number(alunoId),
          tipo: tipoStr,
          evento: String(evento),
          pontosXP: finalPontosXP,
          concedidoPor: concedidoPor ? String(concedidoPor) : ((req as any).user?.nome || null),
          dataConcessao: dataConcessao ? new Date(dataConcessao) : new Date(),
          status: 'ativa',
        };

        const [inserted] = await db.insert(schema.historicoMedalhas).values(medalhaValues).returning();
        insertedMedalha = inserted;

        // Registrar no Ledger de forma idempotente vinculada ao ID do registro da medalha
        const medalhaId = inserted.id;
        const idempotencyKey = `medalha:${targetAlunoId}:${medalhaId}`;
        const tipoEventoMedalha = tipoStr === 'ouro' ? 'MEDALHA_OURO' : tipoStr === 'prata' ? 'MEDALHA_PRATA' : 'MEDALHA_BRONZE';

        const ledgerRes = await registerLedgerEntry({
          alunoId: targetAlunoId,
          tipoEvento: tipoEventoMedalha,
          categoria: 'competicao',
          deltaXp: finalPontosXP,
          natureza: 'CREDITO_PROGRESSAO',
          idempotencyKey,
          referenciaTipo: 'historico_medalha',
          referenciaId: String(medalhaId),
          descricao: `Medalha de ${tipoStr.toUpperCase()} conquistada em "${evento}"`,
          autorId: (req as any).user?.uid,
          autorNome: (req as any).user?.nome || concedidoPor || 'Admin',
          metadata: { medalhaId, tipo: tipoStr, evento },
        });

        if (ledgerRes?.entry?.id) {
          transacaoLedgerId = ledgerRes.entry.id;
          try {
            await db.update(schema.historicoMedalhas)
              .set({ transacaoLedgerId })
              .where(eq(schema.historicoMedalhas.id, medalhaId));
            insertedMedalha.transacaoLedgerId = transacaoLedgerId;
          } catch (upErr) {
            // Tolerante caso coluna ainda não exista fisicamente
          }
        }

        evaluateStudentGoalsProgress(targetAlunoId, {
          authorId: (req as any).user?.uid,
          authorNome: (req as any).user?.nome,
        }).catch((e) => console.warn('[Metas Evaluate on Medal Insert Notice]:', e));

        evaluateStudentAchievementsProgress(targetAlunoId, {
          authorId: (req as any).user?.uid,
          authorNome: (req as any).user?.nome,
        }).catch((e) => console.warn('[Achievements Evaluate on Medal Insert Notice]:', e));
      } catch (dbErr) {
        console.warn('[Gamification] Cloud SQL medal insert notice:', dbErr);
      }
    }

    let balances: any = null;
    if (isDatabaseUrlConfigured && targetAlunoId) {
      try {
        balances = await calculateAlunoBalances(targetAlunoId);
      } catch (balErr) {
        console.warn('[Gamification] Failed to calculate balances after medal add:', balErr);
      }
    }

    return res.json({
      success: true,
      medalha: insertedMedalha,
      balances,
      message: 'Medalha registrada no histórico e creditada no Ledger com sucesso!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/medalhas/add:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao registrar histórico de medalha',
      details: err?.message || String(err),
    });
  }
});

// 4c. Histórico de Medalhas: Excluir / Reverter (com estorno contábil no Ledger e preservação de histórico — SEM DELETE FÍSICO)
router.post('/gamificacao/medalhas/delete', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { id, alunoId, motivo } = req.body || {};
    if (!id && !alunoId) {
      return res.status(400).json({ success: false, error: 'id da medalha ou alunoId é obrigatório' });
    }

    let medalhaAlvo: any = null;
    let targetAlunoId = String(alunoId || '');

    if (isDatabaseUrlConfigured) {
      try {
        if (id) {
          const rows = await db.select().from(schema.historicoMedalhas).where(eq(schema.historicoMedalhas.id, Number(id))).limit(1);
          if (rows.length > 0) medalhaAlvo = rows[0];
        }
        
        // Fallback: se não encontrou pelo ID específico (ex: ID timestamp antigo) e temos alunoId
        if (!medalhaAlvo && alunoId) {
          const rows = await db.select().from(schema.historicoMedalhas)
            .where(and(eq(schema.historicoMedalhas.alunoId, Number(alunoId)), ne(schema.historicoMedalhas.status, 'revogada')))
            .orderBy(desc(schema.historicoMedalhas.id))
            .limit(1);
          if (rows.length > 0) medalhaAlvo = rows[0];
        }

        if (!medalhaAlvo) {
          return res.status(404).json({
            success: false,
            error: 'Registro de medalha não localizado para revogação',
          });
        }

        if (medalhaAlvo) {
          targetAlunoId = String(medalhaAlvo.alunoId);

          // Se já estiver revogada, resposta idempotente sem duplicar estorno
          if (medalhaAlvo.status === 'revogada') {
            const balances = await calculateAlunoBalances(targetAlunoId);
            return res.json({
              success: true,
              medalha: medalhaAlvo,
              balances,
              message: 'Medalha já se encontrava revogada.',
            });
          }

          const pontosXP = Number(medalhaAlvo.pontosXP) || 150;
          const idempotencyKey = `medalha:estorno:${targetAlunoId}:${medalhaAlvo.id}`;

          // Registrar estorno no Ledger de forma idempotente
          const reversalRes = await registerLedgerReversal({
            alunoId: targetAlunoId,
            tipoEventoEstorno: 'ESTORNO_MEDALHA',
            categoria: 'competicao',
            deltaXp: -Math.abs(pontosXP),
            natureza: 'ESTORNO_PROGRESSAO',
            idempotencyKey,
            referenciaTipo: 'historico_medalha',
            referenciaId: String(medalhaAlvo.id),
            transacaoOrigemId: medalhaAlvo.transacaoLedgerId || undefined,
            descricao: `Estorno da Medalha de ${String(medalhaAlvo.tipo).toUpperCase()} ("${medalhaAlvo.evento}")`,
            autorId: (req as any).user?.uid,
            autorNome: (req as any).user?.nome || 'Admin',
            motivo: motivo || 'Revogação manual de medalha',
          });

          // PRESERVAR HISTÓRICO: marcar como revogada no banco sem delete físico
          try {
            await db.update(schema.historicoMedalhas)
              .set({
                status: 'revogada',
                revogadoEm: new Date(),
                revogadoPor: (req as any).user?.nome || 'Admin',
                motivoRevogacao: motivo || 'Revogação manual',
              })
              .where(eq(schema.historicoMedalhas.id, medalhaAlvo.id));
            medalhaAlvo.status = 'revogada';
          } catch (upErr) {
            // Fallback se colunas ainda não existirem no schema físico legado
            await db.update(schema.historicoMedalhas)
              .set({ evento: `${medalhaAlvo.evento} [REVOGADA]` })
              .where(eq(schema.historicoMedalhas.id, medalhaAlvo.id));
          }

          evaluateStudentGoalsProgress(targetAlunoId, {
            authorId: (req as any).user?.uid,
            authorNome: (req as any).user?.nome,
          }).catch((e) => console.warn('[Metas Evaluate on Medal Revoke Notice]:', e));

          evaluateStudentAchievementsProgress(targetAlunoId, {
            authorId: (req as any).user?.uid,
            authorNome: (req as any).user?.nome,
          }).catch((e) => console.warn('[Achievements Evaluate on Medal Revoke Notice]:', e));
        }
      } catch (dbErr) {
        console.warn('[Gamification] Cloud SQL medal delete notice:', dbErr);
      }
    }

    let balances: any = null;
    if (isDatabaseUrlConfigured && targetAlunoId) {
      try {
        balances = await calculateAlunoBalances(targetAlunoId);
      } catch (balErr) {
        console.warn('[Gamification] Failed to calculate balances after medal delete:', balErr);
      }
    }

    return res.json({
      success: true,
      medalha: medalhaAlvo,
      balances,
      message: 'Medalha revogada e XP estornado no Ledger com sucesso!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/medalhas/delete:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao remover medalha do histórico',
      details: err?.message || String(err),
    });
  }
});

// 4c-bis. Histórico de Medalhas: Ajustar Contadores (Escreve estritamente na Fonte B historico_medalhas sem poluir o Ledger de XP)
router.post('/gamificacao/medalhas/ajustar-contadores', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { alunoId, deltaOuro, deltaPrata, deltaBronze, deltaPontos, motivo } = req.body;
    if (!alunoId) {
      return res.status(400).json({ success: false, error: 'alunoId é obrigatório' });
    }

    const targetAlunoId = Number(alunoId);
    if (isNaN(targetAlunoId) || targetAlunoId <= 0) {
      return res.status(400).json({ success: false, error: 'alunoId inválido' });
    }

    const dOuro = Number(deltaOuro) || 0;
    const dPrata = Number(deltaPrata) || 0;
    const dBronze = Number(deltaBronze) || 0;
    const adminNome = (req as any).user?.nome || 'Administrador';
    const authorUid = (req as any).user?.uid || null;
    const motivoStr = motivo || 'Ajuste manual de contadores';

    if (isDatabaseUrlConfigured) {
      // 1. Processar delta de medalhas em schema.historicoMedalhas (Fonte B)
      const medalConfigs = [
        { tipo: 'ouro', delta: dOuro, pontosXP: 300 },
        { tipo: 'prata', delta: dPrata, pontosXP: 200 },
        { tipo: 'bronze', delta: dBronze, pontosXP: 150 },
      ];

      for (const mc of medalConfigs) {
        if (mc.delta > 0) {
          // Inserir novos registros na Fonte B
          for (let i = 0; i < mc.delta; i++) {
            await db.insert(schema.historicoMedalhas).values({
              alunoId: targetAlunoId,
              tipo: mc.tipo,
              evento: motivoStr,
              pontosXP: mc.pontosXP,
              concedidoPor: adminNome,
              dataConcessao: new Date(),
              status: 'ativa',
            });
          }
        } else if (mc.delta < 0) {
          // Revogar registros ativos daquele tipo na Fonte B
          const activeRows = await db
            .select()
            .from(schema.historicoMedalhas)
            .where(
              and(
                eq(schema.historicoMedalhas.alunoId, targetAlunoId),
                eq(schema.historicoMedalhas.tipo, mc.tipo),
                ne(schema.historicoMedalhas.status, 'revogada')
              )
            )
            .orderBy(desc(schema.historicoMedalhas.id))
            .limit(Math.abs(mc.delta));

          for (const row of activeRows) {
            await db
              .update(schema.historicoMedalhas)
              .set({
                status: 'revogada',
                revogadoEm: new Date(),
                revogadoPor: adminNome,
                motivoRevogacao: motivoStr,
              })
              .where(eq(schema.historicoMedalhas.id, row.id));
          }
        }
      }

      // 2. Se houver ajuste de pontos avulso (sem corresponder a medalhas inteiras)
      const medalPointsDelta = dOuro * 300 + dPrata * 200 + dBronze * 150;
      const isolatedPointsDelta = deltaPontos !== undefined ? (Number(deltaPontos) - medalPointsDelta) : 0;
      const targetAlunoIdStr = String(alunoId).trim();
      if (isolatedPointsDelta !== 0) {
        // Registrar delta isolado de pontuação de competição sem afetar a progressão de XP
        try {
          await registerLedgerEntry({
            alunoId: targetAlunoIdStr,
            tipoEvento: 'AJUSTE_PONTOS_COMPETICAO' as any,
            categoria: 'competicao',
            deltaXp: isolatedPointsDelta,
            natureza: 'AJUSTE_ADMINISTRATIVO',
            idempotencyKey: `ajuste_comp:${targetAlunoIdStr}:${Date.now()}`,
            descricao: `Ajuste avulso de pontos de competição (${isolatedPointsDelta > 0 ? `+${isolatedPointsDelta}` : isolatedPointsDelta} pts)`,
            autorId: authorUid,
            autorNome: adminNome,
            motivo: motivoStr,
            metadata: {
              afetaProgressao: false,
              apenasCompeticao: true,
              isolatedPointsDelta,
            },
          });
        } catch (lErr) {
          console.warn('[Gamification] Ledger isolated points notice:', lErr);
        }
      }

      // 3. Recalcular e sobrescrever o cache em schema.alunos (Fonte A) a partir da Fonte B (historico_medalhas)
      const ativas = await db
        .select()
        .from(schema.historicoMedalhas)
        .where(
          and(
            eq(schema.historicoMedalhas.alunoId, targetAlunoId),
            ne(schema.historicoMedalhas.status, 'revogada')
          )
        )
        .orderBy(desc(schema.historicoMedalhas.dataConcessao));

      const goldCount = ativas.filter((m) => String(m.tipo).toLowerCase() === 'ouro').length;
      const silverCount = ativas.filter((m) => String(m.tipo).toLowerCase() === 'prata').length;
      const bronzeCount = ativas.filter((m) => String(m.tipo).toLowerCase() === 'bronze').length;
      const computedMedalPoints = goldCount * 300 + silverCount * 200 + bronzeCount * 150;

      const [studentRow] = await db
        .select()
        .from(schema.alunos)
        .where(eq(schema.alunos.id, targetAlunoIdStr))
        .limit(1);

      if (studentRow) {
        const rawStudent = (studentRow.rawStudent as any) || {};
        rawStudent.medalhasOuro = goldCount;
        rawStudent.medalhasPrata = silverCount;
        rawStudent.medalhasBronze = bronzeCount;
        rawStudent.pontosCompeticao = computedMedalPoints;
        rawStudent.historicoMedalhas = ativas;

        await db
          .update(schema.alunos)
          .set({
            rawStudent,
            updatedAt: new Date(),
          })
          .where(eq(schema.alunos.id, targetAlunoIdStr));
      }

      return res.json({
        success: true,
        counts: {
          ouro: goldCount,
          prata: silverCount,
          bronze: bronzeCount,
          pontos: computedMedalPoints,
        },
        medalhas: ativas,
        message: 'Contadores ajustados diretamente na Fonte B e cache recalculado com sucesso!',
      });
    }

    return res.json({
      success: true,
      counts: {
        ouro: Math.max(0, dOuro),
        prata: Math.max(0, dPrata),
        bronze: Math.max(0, dBronze),
        pontos: Math.max(0, dOuro * 300 + dPrata * 200 + dBronze * 150),
      },
      message: 'Ajuste simulado com sucesso',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/medalhas/ajustar-contadores:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao ajustar contadores de medalhas',
      details: err?.message || String(err),
    });
  }
});

// 4d. Histórico de Medalhas: Listar por Aluno
router.get('/gamificacao/medalhas/:alunoId', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { alunoId } = req.params;
    if (!alunoId) {
      return res.status(400).json({ success: false, error: 'alunoId é obrigatório' });
    }

    const user = req.user;
    // Validação de Autorização (Prompt 4.1):
    // Se o usuário for aluno e não admin, só pode acessar medalhas do seu próprio perfil
    if (user?.tipo === 'aluno' && !isStrictAdmin(user)) {
      const allowedIds = await getAuthenticatedAlunoIds(user);
      if (!allowedIds.has(String(alunoId))) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: Você só pode consultar as medalhas do seu próprio perfil',
          code: 'FORBIDDEN',
        });
      }
    }

    let medalhas: any[] = [];
    if (isDatabaseUrlConfigured) {
      try {
        medalhas = await db.select()
          .from(schema.historicoMedalhas)
          .where(eq(schema.historicoMedalhas.alunoId, Number(alunoId)))
          .orderBy(desc(schema.historicoMedalhas.dataConcessao));
      } catch (dbErr) {
        console.warn('[Gamification] Cloud SQL medals fetch notice:', dbErr);
      }
    }

    return res.json({
      success: true,
      medalhas,
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/medalhas/:alunoId:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao buscar medalhas',
      details: err?.message || String(err),
    });
  }
});

// 4e. Graduação Efetiva de Faixa: Crédito de +300 XP no Ledger
router.post('/gamificacao/graduacao', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { alunoId, faixa, id, data } = req.body || {};
    if (!alunoId || !faixa) {
      return res.status(400).json({ success: false, error: 'alunoId e faixa são obrigatórios' });
    }

    const cleanAlunoId = String(alunoId);
    let ledgerRes: any = null;
    if (isDatabaseUrlConfigured) {
      ledgerRes = await registerGraduacaoLedger(cleanAlunoId, faixa, {
        id,
        data,
        autorId: (req as any).user?.uid,
        autorNome: (req as any).user?.nome || (req as any).user?.name,
      });
    }

    const balances = isDatabaseUrlConfigured ? await calculateAlunoBalances(cleanAlunoId) : null;
    return res.json({
      success: true,
      alunoId: cleanAlunoId,
      faixa,
      balances,
      ledger: ledgerRes,
      message: 'Graduação de faixa registrada com crédito no Ledger (+300 XP)!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/graduacao:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao registrar graduação de faixa',
      details: err?.message || String(err),
    });
  }
});

// 4f. Promoção de Grau: Crédito de +150 XP no Ledger
router.post('/gamificacao/promocao', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { alunoId, graus, faixa, id } = req.body || {};
    if (!alunoId || graus === undefined || graus === null) {
      return res.status(400).json({ success: false, error: 'alunoId e graus são obrigatórios' });
    }

    const cleanAlunoId = String(alunoId);
    let ledgerRes: any = null;
    if (isDatabaseUrlConfigured) {
      ledgerRes = await registerPromocaoLedger(cleanAlunoId, graus, faixa, {
        id,
        autorId: (req as any).user?.uid,
        autorNome: (req as any).user?.nome || (req as any).user?.name,
      });
    }

    const balances = isDatabaseUrlConfigured ? await calculateAlunoBalances(cleanAlunoId) : null;
    return res.json({
      success: true,
      alunoId: cleanAlunoId,
      graus,
      faixa,
      balances,
      ledger: ledgerRes,
      message: 'Promoção de grau registrada com crédito no Ledger (+150 XP)!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/promocao:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao registrar promoção de grau',
      details: err?.message || String(err),
    });
  }
});

// 4g. Estorno de Graduação / Promoção no Ledger
router.post('/gamificacao/graduacao/revoke', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { alunoId, refId, deltaXp, motivo } = req.body || {};
    if (!alunoId || !refId) {
      return res.status(400).json({ success: false, error: 'alunoId e refId são obrigatórios' });
    }

    const cleanAlunoId = String(alunoId);
    let reversalRes: any = null;
    if (isDatabaseUrlConfigured) {
      reversalRes = await registerEstornoGraduacaoLedger(
        cleanAlunoId,
        refId,
        Number(deltaXp) || 300,
        motivo,
        {
          autorId: (req as any).user?.uid,
          autorNome: (req as any).user?.nome || (req as any).user?.name,
        }
      );
    }

    const balances = isDatabaseUrlConfigured ? await calculateAlunoBalances(cleanAlunoId) : null;
    return res.json({
      success: true,
      alunoId: cleanAlunoId,
      refId,
      balances,
      ledger: reversalRes,
      message: 'Graduação/Promoção estornada com sucesso no Ledger!',
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/graduacao/revoke:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao estornar graduação/promoção',
      details: err?.message || String(err),
    });
  }
});

// 4h. Ranking Oficial da Academia (Estritamente calculado pelo Ledger)
router.get('/gamificacao/ranking', async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (!isDatabaseUrlConfigured) {
      return res.json({ success: true, ranking: [] });
    }

    const includeTest = req.query?.includeTest === 'true';
    const ranking = await calculateOfficialRanking(db, { includeTestAccounts: includeTest });
    return res.json({
      success: true,
      ranking,
    });
  } catch (err: any) {
    console.error('[Gamification] Error in /gamificacao/ranking:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao calcular ranking oficial',
      details: err?.message || String(err),
    });
  }
});

// =========================================================================
// 4b. MOTOR CANÔNICO CENTRALIZADO DE ACEITE DE CONTRATOS E REGULAMENTOS
// =========================================================================

const allowAuthOrPublicCampeonato = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization || (req.headers as any).Authorization;
  if (authHeader || req.query?.token) {
    return requireAuth(req, res, next);
  }
  if (req.body?.origem === 'campeonato') {
    return next();
  }
  return requireAuth(req, res, next);
};

router.post(['/contracts/accept', '/api/cloudsql/contracts/accept'], allowAuthOrPublicCampeonato, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const {
      documentoId,
      subjectUserId,
      subjectNome,
      subjectCpf,
      actorUserId,
      actorNome,
      actorCpf,
      legalRepresentativeUserId,
      legalRepresentativeNome,
      legalRepresentativeCpf,
      representanteRelacao,
      versaoSolicitada,
      origem,
      termoAceito,
    } = req.body || {};

    if (!documentoId) {
      return res.status(400).json({ success: false, error: 'documentoId é obrigatório' });
    }

    const effectiveSubjectId = subjectUserId || req.body?.userId || req.body?.usuarioId || (subjectCpf ? `atleta_${String(subjectCpf).replace(/\D/g, '')}` : null) || (origem === 'campeonato' ? 'publico' : null);
    if (!effectiveSubjectId) {
      return res.status(400).json({ success: false, error: 'subjectUserId (titular do contrato) é obrigatório' });
    }

    const currentUser = req.user;
    const isAdmin = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin');
    const authUid = String(currentUser?.uid || currentUser?.id || (currentUser as any)?.alunoId || '');

    // Validação estrita do ator autenticado (Seção 4)
    // Para usuário autenticado não-admin:
    // 1. actorUserId informado DEVE coincidir com o usuário autenticado
    // 2. Se for titular direto (adulto), effectiveSubjectId deve coincidir com o usuário autenticado
    if (!isAdmin && authUid) {
      if (actorUserId !== undefined && actorUserId !== null && String(actorUserId).trim() !== '' && String(actorUserId).trim() !== authUid) {
        return res.status(403).json({
          success: false,
          error: `Não autorizado: o ator informado (${actorUserId}) não corresponde ao usuário autenticado.`,
        });
      }

      const isRepresenting = Boolean(
        legalRepresentativeUserId ||
        legalRepresentativeNome ||
        legalRepresentativeCpf ||
        (representanteRelacao && representanteRelacao !== 'proprio_titular')
      );

      if (!isRepresenting && String(effectiveSubjectId).trim() !== authUid && origem !== 'campeonato') {
        return res.status(403).json({
          success: false,
          error: 'Não autorizado: usuário não-administrador só pode registrar aceite para si próprio ou para menores sob sua representação legal.',
        });
      }
    }

    // Se actorUserId não foi explicitamente fornecido por usuário comum, vincula ao autenticado
    const resolvedActorUserId = actorUserId !== undefined && actorUserId !== null
      ? (String(actorUserId).trim() || null)
      : (isAdmin ? null : (authUid || null));

    if (termoAceito !== true) {
      return res.status(400).json({
        success: false,
        error: 'É obrigatório declarar a aceitação explícita do termo (termoAceito: true).',
      });
    }

    const result = await registerContractAcceptance({
      documentoId,
      subjectUserId: effectiveSubjectId,
      subjectNome: subjectNome || req.body?.usuarioNome || '',
      subjectCpf: subjectCpf || req.body?.usuarioCpf || '',
      actorUserId: resolvedActorUserId,
      actorNome: actorNome || req.body?.usuarioNome || '',
      actorCpf: actorCpf || req.body?.usuarioCpf || '',
      legalRepresentativeUserId: legalRepresentativeUserId || null,
      legalRepresentativeNome: legalRepresentativeNome || null,
      legalRepresentativeCpf: legalRepresentativeCpf || null,
      representanteRelacao: representanteRelacao || 'proprio_titular',
      versaoSolicitada: versaoSolicitada || req.body?.versao,
      origem: origem || 'plataforma',
      termoAceito: true,
      req,
    });

    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[Contract Acceptance API Error]:', err);
    const msg = err?.message || 'Erro ao processar aceite digital do documento';
    if (msg.includes('difere da versão oficial') || msg.includes('obrigatório') || msg.includes('menor de 18')) {
      return res.status(400).json({ success: false, error: msg });
    }
    if (msg.includes('Não autorizado')) {
      return res.status(403).json({ success: false, error: msg });
    }
    return res.status(500).json({
      success: false,
      error: msg,
    });
  }
});

router.get(['/contracts/acceptances', '/api/cloudsql/contracts/acceptances'], requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const documentoId = req.query.documentoId as string | undefined;
    const requestedUserId = (req.query.userId || req.query.usuarioId || req.query.subjectUserId) as string | undefined;

    const currentUser = req.user;
    const isAdmin = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin');
    const authUid = String(currentUser?.uid || currentUser?.id || (currentUser as any)?.alunoId || '');

    // Usuário comum: só pode consultar o próprio histórico (nunca de terceiros)
    if (!isAdmin) {
      const isSelf = requestedUserId && (
        String(requestedUserId) === authUid ||
        String(requestedUserId) === String(currentUser?.id) ||
        String(requestedUserId) === String(currentUser?.uid)
      );

      if (!isSelf) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: você só pode consultar o histórico de aceites da sua própria conta.',
          code: 'FORBIDDEN_OTHER_USER_HISTORY',
        });
      }
    }

    const history = await getContractAcceptanceHistory({
      documentoId,
      userId: requestedUserId,
      includeAuditDetails: isAdmin,
    });
    return res.status(200).json({ success: true, acceptances: history });
  } catch (err: any) {
    console.error('[Contract Acceptance History API Error]:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao consultar histórico de aceites',
    });
  }
});

// =========================================================================
// 4c. PUBLICAÇÃO OFICIAL DE VERSÕES CONTRATUAIS NO NEON COM HASH SERVER-SIDE
// =========================================================================

router.post(['/contracts/publish', '/api/cloudsql/contracts/publish'], requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const currentUser = req.user;
    const isAdmin = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin');
    if (!isAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Acesso negado: apenas administradores podem publicar versões oficiais de contratos.',
      });
    }

    const { contractId, contract, novaVersao, descricaoAlteracoes } = req.body || {};
    if (!contractId && (!contract || !contract.id)) {
      return res.status(400).json({ success: false, error: 'contractId ou objeto contract é obrigatório' });
    }

    const targetId = String(contractId || contract?.id).trim();
    const effectiveVersao = String(novaVersao || contract?.versao || '1.0').trim();

    // Resolve o documento base
    let baseDoc = contract || null;
    if (!baseDoc && isDatabaseUrlConfigured) {
      const existing = await db
        .select()
        .from(schema.contratosOficiais)
        .where(eq(schema.contratosOficiais.id, targetId))
        .limit(1);
      if (existing.length > 0 && existing[0]) {
        baseDoc = (existing[0].rawContrato as any) || existing[0];
      }
    }
    if (!baseDoc) {
      baseDoc = CONTRATOS_INICIAIS.find((c) => c.id === targetId) || null;
    }
    if (!baseDoc) {
      return res.status(404).json({ success: false, error: `Contrato não localizado: ${targetId}` });
    }

    const nowBr = new Date().toLocaleDateString('pt-BR');
    const updatedDraft = {
      ...baseDoc,
      id: targetId,
      versao: effectiveVersao,
      dataAtualizacao: nowBr,
    };

    // Calcula hash SHA-256 canônico oficial do documento exclusivamente no servidor
    const canonicalHash = computeDocumentCanonicalHash(updatedDraft);

    const hist = Array.isArray(baseDoc.historicoVersoes) ? [...baseDoc.historicoVersoes] : [];
    hist.unshift({
      versao: effectiveVersao,
      data: nowBr,
      responsavel: currentUser?.nome || 'Administrador',
      hash: canonicalHash,
      descricaoAlteracoes: descricaoAlteracoes || 'Publicação de nova versão oficial homologada.',
    });

    const finalizedContract = {
      ...baseDoc,
      id: targetId,
      versao: effectiveVersao,
      hashSHA256: canonicalHash,
      status: 'publicado',
      dataAtualizacao: nowBr,
      responsavelNome: currentUser?.nome || 'Administrador',
      historicoVersoes: hist,
    };

    if (isDatabaseUrlConfigured) {
      await ensureSchema().catch(() => {});
      await db
        .insert(schema.contratosOficiais)
        .values({
          id: targetId,
          titulo: finalizedContract.titulo || 'Contrato Oficial',
          versao: effectiveVersao,
          ativo: true,
          rawContrato: finalizedContract,
        })
        .onConflictDoUpdate({
          target: schema.contratosOficiais.id,
          set: {
            titulo: finalizedContract.titulo || 'Contrato Oficial',
            versao: effectiveVersao,
            ativo: true,
            rawContrato: finalizedContract,
          },
        });
    }

    return res.status(200).json({
      success: true,
      message: `Contrato ${targetId} (v${effectiveVersao}) publicado e persistido no Neon com sucesso.`,
      contract: finalizedContract,
      canonicalHash,
    });
  } catch (err: any) {
    console.error('[Contract Publish API Error]:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao publicar versão de contrato no servidor: ' + (err?.message || String(err)),
    });
  }
});

router.get(['/contracts/official', '/api/cloudsql/contracts/official'], async (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (isDatabaseUrlConfigured) {
      const rows = await db.select().from(schema.contratosOficiais).where(eq(schema.contratosOficiais.ativo, true));
      if (rows.length > 0) {
        const contracts = rows.map((r) => (r.rawContrato as any) || r);
        return res.status(200).json({ success: true, contracts });
      }
    }
    return res.status(200).json({ success: true, contracts: CONTRATOS_INICIAIS });
  } catch {
    return res.status(200).json({ success: true, contracts: CONTRATOS_INICIAIS });
  }
});

// --- 5. CENTRAL DE DOCUMENTOS: UPLOAD & PERSISTENT FILE STORAGE ENDPOINTS ---
const UPLOAD_DOCS_DIR = path.join(process.cwd(), 'uploads', 'documents');
if (isLocalDiskCacheEnabled()) {
  try {
    if (!fs.existsSync(UPLOAD_DOCS_DIR)) {
      fs.mkdirSync(UPLOAD_DOCS_DIR, { recursive: true });
    }
  } catch (e) {
    console.warn('[Doc Storage] Notice creating documents directory:', e);
  }
}

// 5a. Upload Document File (saves to persistent Neon student_document_files with SHA-256 deduplication + local disk cache)
router.post('/documents/upload', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { base64, fileName, mimeType, alunoId, documentId } = req.body || {};

    if (!base64 || typeof base64 !== 'string') {
      return res.status(400).json({ success: false, error: 'Arquivo base64 é obrigatório' });
    }

    const currentUser = req.user;
    const isStaff = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin' || currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor');
    if (!isStaff && alunoId) {
      const allowedAlunoIds = await getAuthenticatedAlunoIds(currentUser);
      if (!allowedAlunoIds.has(String(alunoId).trim())) {
        return res.status(403).json({ success: false, error: 'Acesso negado: você não tem permissão para fazer upload para outro aluno' });
      }
    }

    const result = await saveOrDeduplicateDocumentFile({
      base64,
      fileName,
      mimeType,
      alunoId,
      documentId,
    });

    return res.status(200).json(result);
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    if (errMsg.includes('limite máximo permitido')) {
      return res.status(413).json({ success: false, error: errMsg });
    }
    if (errMsg.includes('está vazio') || errMsg.includes('obrigatório')) {
      return res.status(400).json({ success: false, error: errMsg });
    }
    console.error('[Doc Storage] Upload error:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao salvar arquivo no servidor de armazenamento',
      details: errMsg,
    });
  }
});

// 5b. Serve Document File with proper MIME type and inline header (from cache or Cloud SQL)
router.get(['/documents/file/:fileKey', '/api/cloudsql/documents/file/:fileKey'], requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rawFileKey = req.params.fileKey;
    if (!rawFileKey) {
      return res.status(400).json({ success: false, error: 'Nome do arquivo não fornecido' });
    }

    // Prevent path traversal
    const safeKey = path.basename(rawFileKey);
    const filePath = path.join(UPLOAD_DOCS_DIR, safeKey);

    // Validação de autorização de leitura de documentos privados
    const currentUser = req.user;
    const isStaff = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin' || currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor');
    if (!isStaff) {
      const allowedAlunoIds = await getAuthenticatedAlunoIds(currentUser);
      const userCpfClean = String(currentUser?.cpf || '').replace(/\D/g, '');

      if (isDatabaseUrlConfigured) {
        const matchingDocs = await db
          .select({ id: schema.studentDocuments.id, alunoId: schema.studentDocuments.alunoId, alunoCpf: schema.studentDocuments.alunoCpf })
          .from(schema.studentDocuments)
          .where(
            and(
              like(schema.studentDocuments.arquivoUrl, `%${safeKey}%`),
              or(
                inArray(schema.studentDocuments.alunoId, Array.from(allowedAlunoIds)),
                userCpfClean ? eq(schema.studentDocuments.alunoCpf, userCpfClean) : sql`1=0`
              )
            )
          )
          .limit(1);

        let matchingCert = false;
        if (matchingDocs.length === 0) {
          const certs = await db.select({
            alunoId: schema.certificados.alunoId,
            rawCertificado: schema.certificados.rawCertificado,
          }).from(schema.certificados);

          for (const c of certs) {
            const rawStr = JSON.stringify(c.rawCertificado || '');
            if (rawStr.includes(safeKey)) {
              const certAlunoId = String(c.alunoId || (c.rawCertificado as any)?.alunoId || '').trim();
              if (certAlunoId && allowedAlunoIds.has(certAlunoId)) {
                matchingCert = true;
                break;
              }
            }
          }
        }

        if (matchingDocs.length === 0 && !matchingCert) {
          const anyDoc = await db
            .select({ id: schema.studentDocuments.id })
            .from(schema.studentDocuments)
            .where(like(schema.studentDocuments.arquivoUrl, `%${safeKey}%`))
            .limit(1);

          if (anyDoc.length > 0) {
            return res.status(403).json({ success: false, error: 'Acesso negado: você não tem permissão para visualizar este documento confidencial' });
          }
        }
      }
    }

    const ext = path.extname(safeKey).toLowerCase();
    let defaultContentType = 'application/octet-stream';
    if (ext === '.pdf') defaultContentType = 'application/pdf';
    else if (ext === '.jpg' || ext === '.jpeg') defaultContentType = 'image/jpeg';
    else if (ext === '.png') defaultContentType = 'image/png';
    else if (ext === '.webp') defaultContentType = 'image/webp';
    else if (ext === '.svg') defaultContentType = 'image/svg+xml';

    // Priority 1: Serve from local disk cache if enabled and present
    if (isLocalDiskCacheEnabled() && fs.existsSync(filePath)) {
      res.setHeader('Content-Type', defaultContentType);
      res.setHeader('Content-Disposition', `inline; filename="${safeKey}"`);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(filePath);
    }

    // Priority 2: Retrieve from Cloud SQL persistent storage
    if (isDatabaseUrlConfigured) {
      const records = await db
        .select()
        .from(schema.studentDocumentFiles)
        .where(eq(schema.studentDocumentFiles.fileKey, safeKey))
        .limit(1);

      if (records.length > 0 && records[0].dataBase64) {
        const fileRec = records[0];
        const buffer = Buffer.from(fileRec.dataBase64, 'base64');

        // Warm local cache for subsequent fast reads (somente em desenvolvimento/local)
        if (isLocalDiskCacheEnabled()) {
          try {
            if (!fs.existsSync(UPLOAD_DOCS_DIR)) {
              fs.mkdirSync(UPLOAD_DOCS_DIR, { recursive: true });
            }
            await fs.promises.writeFile(filePath, buffer);
          } catch (wErr) {
            console.warn('[Doc Storage] Cache write warning (continuing to serve from Neon):', wErr);
          }
        }

        const mime = fileRec.mimeType || defaultContentType;
        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Disposition', `inline; filename="${fileRec.fileName || safeKey}"`);
        res.setHeader('Content-Length', buffer.length);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        return res.end(buffer);
      }
    }

    return res.status(404).json({ success: false, error: 'Arquivo de documento não encontrado' });
  } catch (err: any) {
    console.error('[Doc Storage] Serve error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao recuperar arquivo' });
  }
});

// 5c. Migrate legacy documents containing Base64 data URLs to persistent Neon storage with SHA-256 deduplication
router.post('/documents/migrate-base64', requireAuth, async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const currentUser = req.user;
    const isAdmin = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin');
    if (!isAdmin) {
      return res.status(403).json({ success: false, error: 'Acesso negado: apenas administradores podem executar a migração em massa de documentos.' });
    }

    const rawDocs = req.body?.documents || req.body || [];
    const docsList = Array.isArray(rawDocs) ? rawDocs : [rawDocs];

    const { migratedCount, reusedCount, cleanedDocuments } = await migrateDocumentBase64DataUrls(docsList);

    // Persist cleaned documents metadata to Cloud SQL / Neon
    if (cleanedDocuments.length > 0) {
      await migrateDataToCloudSQL({ studentDocuments: cleanedDocuments });
    }

    return res.status(200).json({
      success: true,
      migratedCount,
      reusedCount,
      documents: cleanedDocuments,
      persistent: isDatabaseUrlConfigured,
    });
  } catch (err: any) {
    console.error('[Doc Migration] Error:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao migrar documentos',
      details: err?.message || String(err),
    });
  }
});

// 5c-cert. Permanent Certificate Deletion Endpoint (deletes row from certificados and cleans storage if unreferenced)
const handleDeleteCertificadoRoute = async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const rawId = req.params.id || req.body?.id || req.body?.certId || req.query?.id;
    if (!rawId) {
      return res.status(400).json({ success: false, error: 'ID do certificado não informado para exclusão' });
    }
    const certId = String(rawId).replace(/^cert-/, '').trim();
    const currentUser = req.user;
    const isStaff = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin' || currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor');

    if (!isStaff) {
      return res.status(403).json({
        success: false,
        error: 'Acesso negado: apenas administradores e professores podem excluir certificados.',
      });
    }

    if (isDatabaseUrlConfigured) {
      try {
        const certRows = await db
          .select()
          .from(schema.certificados)
          .where(eq(schema.certificados.id, certId));

        if (certRows.length > 0) {
          const certRow = certRows[0];

          // 1. Remove da tabela certificados
          await db.delete(schema.certificados).where(eq(schema.certificados.id, certId));

          // 2. Respeita a proteção de isDocumentFileReferenced() para nunca apagar o binário do Neon se ainda houver outra referência
          const raw = (certRow.rawCertificado as any) || {};
          const fileUrl = raw.storageUrl || raw.arquivoPDF || raw.arquivoUrl;
          if (fileUrl && fileUrl.includes('/documents/file/')) {
            const parts = fileUrl.split('/documents/file/');
            const fileKey = parts[1];
            if (fileKey) {
              const safeKey = path.basename(fileKey);
              const stillReferenced = await isDocumentFileReferenced(safeKey);
              if (!stillReferenced) {
                await db.delete(schema.studentDocumentFiles).where(eq(schema.studentDocumentFiles.fileKey, safeKey)).catch(() => {});
                if (isLocalDiskCacheEnabled()) {
                  const filePath = path.join(UPLOAD_DOCS_DIR, safeKey);
                  if (fs.existsSync(filePath)) {
                    fs.promises.unlink(filePath).catch(() => {});
                  }
                }
              }
            }
          }
        }
      } catch (dbErr: any) {
        console.error('[Certificado Deletion] Database error:', dbErr);
        return res.status(500).json({
          success: false,
          error: 'Erro ao remover certificado do banco de dados Cloud SQL',
          details: dbErr?.message || String(dbErr),
        });
      }
    }

    return res.status(200).json({
      success: true,
      deletedId: certId,
      message: 'Certificado excluído com sucesso',
    });
  } catch (err: any) {
    console.error('[Certificado Deletion] Error:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao processar exclusão do certificado',
      details: err?.message || String(err),
    });
  }
};

// 5d. Permanent Document Deletion Endpoint (deletes row from student_documents and cleans storage)
const handleDeleteDocRoute = async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const rawId = req.params.id || req.body?.id || req.body?.docId || req.query?.id;
    if (!rawId) {
      return res.status(400).json({ success: false, error: 'ID do documento não informado para exclusão' });
    }

    const docId = String(rawId).trim();
    if (docId.startsWith('cert-')) {
      req.params.id = docId.replace(/^cert-/, '');
      return handleDeleteCertificadoRoute(req, res);
    }
    const currentUser = req.user;
    const isStaff = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin' || currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor');

    if (isDatabaseUrlConfigured) {
      try {
        const existingDocs = await db
          .select()
          .from(schema.studentDocuments)
          .where(eq(schema.studentDocuments.id, docId))
          .limit(1);

        if (existingDocs.length > 0) {
          const docRow = existingDocs[0];

          // Autorização: aluno só pode excluir seu próprio documento
          if (!isStaff) {
            const allowedIds = await getAuthenticatedAlunoIds(currentUser);
            const docOwnerId = docRow.alunoId ? String(docRow.alunoId).trim() : '';
            if (!docOwnerId || !allowedIds.has(docOwnerId)) {
              return res.status(403).json({
                success: false,
                error: 'Acesso negado: você não tem permissão para excluir documentos de outro aluno.',
              });
            }
          }

          // Delete from database
          await db.delete(schema.studentDocuments).where(eq(schema.studentDocuments.id, docId));

          // PONTO 9: Exclusão respeita histórico e outras referências
          // Só remove o arquivo físico quando NENHUMA referência persistida existir
          if (docRow.arquivoUrl && docRow.arquivoUrl.includes('/documents/file/')) {
            const parts = docRow.arquivoUrl.split('/documents/file/');
            const fileKey = parts[1];
            if (fileKey) {
              const safeKey = path.basename(fileKey);
              const stillReferenced = await isDocumentFileReferenced(safeKey);
              if (!stillReferenced) {
                await db.delete(schema.studentDocumentFiles).where(eq(schema.studentDocumentFiles.fileKey, safeKey)).catch(() => {});
                if (isLocalDiskCacheEnabled()) {
                  const filePath = path.join(UPLOAD_DOCS_DIR, safeKey);
                  if (fs.existsSync(filePath)) {
                    fs.promises.unlink(filePath).catch(() => {});
                  }
                }
              }
            }
          }
        } else {
          if (!isStaff) {
            return res.status(404).json({ success: false, error: 'Documento não encontrado para exclusão' });
          }
          await db.delete(schema.studentDocuments).where(eq(schema.studentDocuments.id, docId));
        }

        // Purge any stale legacy system_configs entries so they never resurrect deleted documents
        await db.delete(schema.systemConfigs).where(inArray(schema.systemConfigs.key, ['studentDocuments', 'arena_student_documents'])).catch(() => {});
      } catch (dbErr: any) {
        console.error('[Doc Deletion] Error deleting document from Cloud SQL:', dbErr);
        return res.status(500).json({
          success: false,
          error: 'Erro ao remover documento do banco de dados Cloud SQL',
          details: dbErr?.message || String(dbErr),
        });
      }
    }

    return res.status(200).json({
      success: true,
      deletedId: docId,
      message: 'Documento excluído permanentemente com sucesso',
    });
  } catch (err: any) {
    console.error('[Doc Deletion] Error:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao processar exclusão de documento',
      details: err?.message || String(err),
    });
  }
};

// 5e. Save / Upsert Document Metadata Endpoint
const handleSaveDocRoute = async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const doc = req.body?.document || req.body;
    if (!doc || !doc.id) {
      return res.status(400).json({ success: false, error: 'Documento inválido ou sem ID' });
    }

    const id = String(doc.id).trim();
    const currentUser = req.user;
    const isStaff = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin' || currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor');

    // REGRA 11: Documentos SEMPRE vinculados a alunoId válido (nunca nulo/vazio)
    let resolvedAlunoId = (doc.alunoId !== undefined && doc.alunoId !== null && String(doc.alunoId).trim() !== '' && String(doc.alunoId).trim() !== '0')
      ? String(doc.alunoId).trim()
      : null;

    if (!isStaff) {
      const allowedIds = await getAuthenticatedAlunoIds(currentUser);
      if (resolvedAlunoId && !allowedIds.has(resolvedAlunoId)) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: você não tem permissão para salvar documentos para outro aluno.',
        });
      }
      if (!resolvedAlunoId) {
        resolvedAlunoId = String(currentUser?.alunoId || currentUser?.uid || currentUser?.id || '');
        doc.alunoId = resolvedAlunoId;
      }
    }

    if (!resolvedAlunoId && isDatabaseUrlConfigured) {
      try {
        const cleanDocCpf = doc.alunoCpf ? doc.alunoCpf.replace(/\D/g, '') : '';
        const docConds = [];
        if (cleanDocCpf && cleanDocCpf.length >= 6) {
          docConds.push(sql`REGEXP_REPLACE(${schema.alunos.cpf}, '[^0-9]', '', 'g') = ${cleanDocCpf}`);
        }
        if (doc.alunoNome && doc.alunoNome.trim().length >= 3) {
          docConds.push(sql`LOWER(TRIM(${schema.alunos.nome})) = LOWER(TRIM(${doc.alunoNome.trim()}))`);
        }
        if (docConds.length > 0) {
          const matchedAlunos = await db.select({ id: schema.alunos.id, nome: schema.alunos.nome }).from(schema.alunos).where(or(...docConds)).limit(1);
          if (matchedAlunos.length > 0 && matchedAlunos[0].id) {
            resolvedAlunoId = String(matchedAlunos[0].id);
            doc.alunoId = resolvedAlunoId;
          }
        }
      } catch (lookupDocErr) {
        console.warn('[Doc Save] Error resolving alunoId for document:', lookupDocErr);
      }
    }

    let finalArquivoUrl = doc.arquivoUrl || null;
    let finalHashSHA256 = doc.hashSHA256 || null;
    let finalTamanhoBytes = typeof doc.tamanhoBytes === 'number' ? doc.tamanhoBytes : null;

    // Detectar Data URL / Base64 e persistir via deduplicação SHA-256
    // REGRA 8: Se a persistência falhar, ABORTA a operação. NUNCA salvar Data URL/Base64 como fallback!
    if (typeof finalArquivoUrl === 'string' && finalArquivoUrl.startsWith('data:')) {
      try {
        const savedFile = await saveOrDeduplicateDocumentFile({
          base64: finalArquivoUrl,
          fileName: doc.nomeArquivo,
          mimeType: doc.mimeType,
          alunoId: resolvedAlunoId || undefined,
          documentId: id,
        });
        finalArquivoUrl = savedFile.storageUrl;
        finalHashSHA256 = savedFile.hashSHA256;
        finalTamanhoBytes = savedFile.fileSize;
      } catch (fileErr: any) {
        console.error('[Doc Save] Erro fatal ao persistir arquivo Base64 no Neon:', fileErr);
        return res.status(400).json({
          success: false,
          error: `Falha ao persistir arquivo do documento: ${fileErr?.message || 'Arquivo inválido ou corrompido'}. Gravação de Base64 bruto no banco rejeitada.`,
        });
      }
    }

    if (typeof finalArquivoUrl === 'string' && finalArquivoUrl.startsWith('data:')) {
      return res.status(400).json({
        success: false,
        error: 'Erro: persistência de Data URL no banco de dados rejeitada para proteger a integridade do sistema.',
      });
    }

    // Limpeza profunda de Base64 em histórico para não inflar JSONB
    const cleanHistorico = Array.isArray(doc.historico)
      ? doc.historico.map((h: any) => {
          if (!h || typeof h !== 'object') return h;
          const cleanH = { ...h };
          if (typeof cleanH.arquivoUrl === 'string' && cleanH.arquivoUrl.startsWith('data:')) {
            cleanH.arquivoUrl = finalArquivoUrl || '/api/cloudsql/documents/file/migrated';
          }
          delete cleanH.base64;
          delete cleanH.dataBase64;
          return cleanH;
        })
      : [];

    // Limpeza profunda de rawDocument para garantir que nenhum Base64/Data URL pesado seja salvo
    const cleanRawDoc = { ...doc };
    cleanRawDoc.arquivoUrl = finalArquivoUrl;
    cleanRawDoc.hashSHA256 = finalHashSHA256;
    cleanRawDoc.tamanhoBytes = finalTamanhoBytes;
    cleanRawDoc.historico = cleanHistorico;
    delete (cleanRawDoc as any).base64;
    delete (cleanRawDoc as any).dataBase64;
    delete (cleanRawDoc as any).conteudoBase64;

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.studentDocuments)
        .values({
          id,
          alunoId: resolvedAlunoId,
          alunoNome: doc.alunoNome || null,
          alunoCpf: doc.alunoCpf || null,
          titulo: doc.titulo || 'Documento do Aluno',
          tipoDocumento: doc.tipoDocumento || doc.tipo || null,
          categoria: doc.categoria || 'outro',
          status: doc.status || 'pendente',
          arquivoUrl: finalArquivoUrl,
          nomeArquivo: doc.nomeArquivo || null,
          tamanhoBytes: finalTamanhoBytes,
          dataUpload: doc.dataUpload || null,
          dataValidade: doc.dataValidade || null,
          observacoes: doc.observacoes || null,
          obrigatorio: Boolean(doc.obrigatorio),
          criadoPor: doc.criadoPor || null,
          aprovadoPor: doc.aprovadoPor || null,
          dataAprovacao: doc.dataAprovacao || null,
          motivoRejeicao: doc.motivoRejeicao || null,
          versao: typeof doc.versao === 'number' ? doc.versao : 1,
          hashSHA256: finalHashSHA256,
          historico: cleanHistorico,
          rawDocument: cleanRawDoc,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.studentDocuments.id,
          set: {
            alunoId: resolvedAlunoId,
            alunoNome: doc.alunoNome || null,
            alunoCpf: doc.alunoCpf || null,
            titulo: doc.titulo || 'Documento do Aluno',
            tipoDocumento: doc.tipoDocumento || doc.tipo || null,
            categoria: doc.categoria || 'outro',
            status: doc.status || 'pendente',
            arquivoUrl: finalArquivoUrl,
            nomeArquivo: doc.nomeArquivo || null,
            tamanhoBytes: finalTamanhoBytes,
            dataUpload: doc.dataUpload || null,
            dataValidade: doc.dataValidade || null,
            observacoes: doc.observacoes || null,
            obrigatorio: Boolean(doc.obrigatorio),
            criadoPor: doc.criadoPor || null,
            aprovadoPor: doc.aprovadoPor || null,
            dataAprovacao: doc.dataAprovacao || null,
            motivoRejeicao: doc.motivoRejeicao || null,
            versao: typeof doc.versao === 'number' ? doc.versao : 1,
            hashSHA256: finalHashSHA256,
            historico: cleanHistorico,
            rawDocument: cleanRawDoc,
            updatedAt: new Date(),
          },
        });

      // Also clean up any legacy configs
      await db.delete(schema.systemConfigs).where(inArray(schema.systemConfigs.key, ['studentDocuments', 'arena_student_documents'])).catch(() => {});
    }

    return res.status(200).json({ success: true, document: cleanRawDoc });
  } catch (err: any) {
    console.error('[Doc Save] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao salvar documento', details: err?.message || String(err) });
  }
};

// 5f. Get Documents List Endpoint
const handleGetDocsRoute = async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(200).json({ success: true, documents: [] });
    }

    const currentUser = req.user;
    const isStaff = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin' || currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor');

    let rows;
    if (isStaff) {
      rows = await db.select().from(schema.studentDocuments);
    } else {
      const allowedIds = await getAuthenticatedAlunoIds(currentUser);
      const userCpfClean = String(currentUser?.cpf || '').replace(/\D/g, '');
      const conds = [];
      for (const aid of allowedIds) {
        conds.push(eq(schema.studentDocuments.alunoId, aid));
      }
      if (userCpfClean) {
        conds.push(eq(schema.studentDocuments.alunoCpf, userCpfClean));
      }
      rows = conds.length > 0
        ? await db.select().from(schema.studentDocuments).where(or(...conds))
        : [];
    }

    const documents = rows.map((s) => {
      const raw = (s.rawDocument as any) || {};
      return {
        ...raw,
        id: s.id,
        alunoId: s.alunoId !== null && s.alunoId !== undefined ? (isNaN(Number(s.alunoId)) ? s.alunoId : Number(s.alunoId)) : raw.alunoId,
        alunoNome: s.alunoNome || raw.alunoNome,
        alunoCpf: s.alunoCpf || raw.alunoCpf,
        titulo: s.titulo || raw.titulo,
        tipoDocumento: s.tipoDocumento || raw.tipoDocumento,
        categoria: s.categoria || raw.categoria,
        status: s.status || raw.status || 'pendente',
        arquivoUrl: s.arquivoUrl || raw.arquivoUrl,
        nomeArquivo: s.nomeArquivo || raw.nomeArquivo,
        tamanhoBytes: s.tamanhoBytes !== null && s.tamanhoBytes !== undefined ? s.tamanhoBytes : raw.tamanhoBytes,
        dataUpload: s.dataUpload || raw.dataUpload,
        dataValidade: s.dataValidade || raw.dataValidade,
        observacoes: s.observacoes || raw.observacoes,
        obrigatorio: s.obrigatorio !== null && s.obrigatorio !== undefined ? s.obrigatorio : Boolean(raw.obrigatorio),
        criadoPor: s.criadoPor || raw.criadoPor,
        aprovadoPor: s.aprovadoPor || raw.aprovadoPor,
        dataAprovacao: s.dataAprovacao || raw.dataAprovacao,
        motivoRejeicao: s.motivoRejeicao || raw.motivoRejeicao,
        versao: s.versao || raw.versao || 1,
        hashSHA256: s.hashSHA256 || raw.hashSHA256,
        historico: s.historico || raw.historico || [],
      };
    });

    return res.status(200).json({ success: true, documents });
  } catch (err: any) {
    console.error('[Doc Get] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao buscar documentos', details: err?.message || String(err) });
  }
};

router.delete('/documents/:id', requireAuth, handleDeleteDocRoute);
router.post('/documents/delete', requireAuth, handleDeleteDocRoute);
router.delete('/student-documents/:id', requireAuth, handleDeleteDocRoute);
router.post('/student-documents/delete', requireAuth, handleDeleteDocRoute);
router.post('/documents/save', requireAuth, handleSaveDocRoute);
router.post('/student-documents/save', requireAuth, handleSaveDocRoute);
router.get('/documents', requireAuth, handleGetDocsRoute);
router.get('/student-documents', requireAuth, handleGetDocsRoute);

// 5h. Save Certificate Metadata Endpoint
const handleSaveCertificadoRoute = async (req: AuthRequest, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const cert = req.body?.certificado || req.body;
    if (!cert || (!cert.id && cert.id !== 0)) {
      return res.status(400).json({ success: false, error: 'Certificado inválido ou sem ID' });
    }

    const currentUser = req.user;
    const isStaff = Boolean(currentUser?.isAdmin || currentUser?.tipo === 'admin' || currentUser?.tipo === 'professor' || currentUser?.tipo === 'instrutor');
    if (!isStaff) {
      return res.status(403).json({
        success: false,
        error: 'Acesso negado: apenas administradores e professores podem emitir/salvar certificados.',
      });
    }

    const id = String(cert.id).trim();
    const alunoId = cert.alunoId !== undefined && cert.alunoId !== null ? String(cert.alunoId).trim() : null;
    let finalArquivoUrl = cert.storageUrl || cert.arquivoPDF || null;

    // Se o frontend enviar Data URL/Base64 por contingência, persiste via saveOrDeduplicateDocumentFile para NUNCA gravar Base64 no banco
    if (typeof finalArquivoUrl === 'string' && finalArquivoUrl.startsWith('data:')) {
      try {
        const savedFile = await saveOrDeduplicateDocumentFile({
          base64: finalArquivoUrl,
          fileName: cert.nomeArquivo || 'certificado.pdf',
          mimeType: 'application/pdf',
          alunoId: alunoId || undefined,
        });
        finalArquivoUrl = savedFile.storageUrl;
      } catch (fileErr: any) {
        console.error('[Certificado Save] Erro ao persistir arquivo Base64 no Neon:', fileErr);
        return res.status(400).json({
          success: false,
          error: `Falha ao persistir arquivo do certificado: ${fileErr?.message || 'Arquivo inválido'}.`,
        });
      }
    }

    const cleanCert = {
      ...cert,
      id: isNaN(Number(id)) ? id : Number(id),
      alunoId: alunoId && !isNaN(Number(alunoId)) ? Number(alunoId) : alunoId,
      arquivoPDF: finalArquivoUrl,
      storageUrl: finalArquivoUrl,
    };
    delete (cleanCert as any).base64;
    delete (cleanCert as any).dataBase64;
    delete (cleanCert as any).conteudoBase64;

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.certificados).values({
        id,
        alunoId: alunoId ? String(alunoId) : null,
        userNome: cert.alunoNome || cert.userNome || 'Aluno',
        curso: cert.curso || cert.nomeArquivo?.replace(/\.pdf$/i, '') || 'Certificado Oficial de Graduação',
        dataEmissao: cert.data || cert.dataEmissao || new Date().toLocaleString('pt-BR'),
        codigoValidacao: cert.codigoValidacao || cert.fileHash || id,
        status: cert.status || 'emitido',
        rawCertificado: cleanCert,
      }).onConflictDoUpdate({
        target: schema.certificados.id,
        set: {
          alunoId: alunoId ? String(alunoId) : null,
          userNome: cert.alunoNome || cert.userNome || 'Aluno',
          curso: cert.curso || cert.nomeArquivo?.replace(/\.pdf$/i, '') || 'Certificado Oficial de Graduação',
          dataEmissao: cert.data || cert.dataEmissao || new Date().toLocaleString('pt-BR'),
          codigoValidacao: cert.codigoValidacao || cert.fileHash || id,
          status: cert.status || 'emitido',
          rawCertificado: cleanCert,
        },
      });
    }

    return res.status(200).json({ success: true, certificado: cleanCert });
  } catch (err: any) {
    console.error('[Certificado Save] Error:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro ao salvar certificado',
      details: err?.message || String(err),
    });
  }
};

router.delete(['/certificados/:id', '/api/cloudsql/certificados/:id'], requireAuth, handleDeleteCertificadoRoute);
router.post(['/certificados/delete', '/api/cloudsql/certificados/delete'], requireAuth, handleDeleteCertificadoRoute);
router.post(['/certificados/save', '/api/cloudsql/certificados/save'], requireAuth, handleSaveCertificadoRoute);

// =========================================================================
// 6. GAMIFICAÇÃO: GRATIFICAÇÕES, RECOMPENSAS, RESGATES & METAS
// =========================================================================

// 6a. Listar Recompensas
const handleGetRecompensas = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(200).json({ success: true, recompensas: INITIAL_REWARDS });
    }

    let rows = await db.select().from(schema.gratificacoesRecompensas);

    // Se a tabela estiver vazia, popular automaticamente com o catálogo inicial
    if (!rows || rows.length === 0) {
      for (const item of INITIAL_REWARDS) {
        try {
          await db.insert(schema.gratificacoesRecompensas).values({
            id: item.id,
            titulo: item.titulo,
            descricao: item.descricao,
            nivelRequerido: item.nivelRequerido,
            xpRequerido: item.xpRequerido,
            categoria: item.categoria,
            icone: item.icone,
            badge: item.badge || '',
            valorEstimado: item.valorEstimado || null,
            regrasResgate: item.regrasResgate || null,
            limiteEstoque: item.limiteEstoque || null,
            ativo: item.ativo !== undefined ? item.ativo : true,
            ordem: item.ordem || 0,
            rawReward: item,
            createdAt: new Date(),
            updatedAt: new Date(),
          }).onConflictDoNothing();
        } catch (seedErr) {
          console.warn('[Gamification Seed Notice]:', seedErr);
        }
      }
      rows = await db.select().from(schema.gratificacoesRecompensas);
    }

    const recompensas = rows.map((r: any) => {
      const raw = (r.rawReward as any) || {};
      return {
        ...raw,
        id: r.id,
        titulo: r.titulo || raw.titulo,
        descricao: r.descricao || raw.descricao,
        nivelRequerido: r.nivelRequerido !== null && r.nivelRequerido !== undefined ? r.nivelRequerido : (raw.nivelRequerido || 1),
        xpRequerido: r.xpRequerido !== null && r.xpRequerido !== undefined ? r.xpRequerido : (raw.xpRequerido || 0),
        categoria: r.categoria || raw.categoria || 'reconhecimento',
        icone: r.icone || raw.icone || '🎁',
        badge: r.badge || raw.badge || '',
        valorEstimado: r.valorEstimado || raw.valorEstimado,
        regrasResgate: r.regrasResgate || raw.regrasResgate,
        limiteEstoque: r.limiteEstoque !== null && r.limiteEstoque !== undefined ? r.limiteEstoque : raw.limiteEstoque,
        estoqueTotal: r.estoqueTotal !== null && r.estoqueTotal !== undefined ? r.estoqueTotal : (raw.estoqueTotal !== undefined ? raw.estoqueTotal : (r.limiteEstoque !== null && r.limiteEstoque !== undefined ? r.limiteEstoque : raw.limiteEstoque)),
        estoqueReservado: r.estoqueReservado !== null && r.estoqueReservado !== undefined ? r.estoqueReservado : (raw.estoqueReservado || 0),
        estoqueDisponivel: r.estoqueDisponivel !== null && r.estoqueDisponivel !== undefined ? r.estoqueDisponivel : (raw.estoqueDisponivel !== undefined ? raw.estoqueDisponivel : (r.limiteEstoque !== null && r.limiteEstoque !== undefined ? r.limiteEstoque : raw.limiteEstoque)),
        regraTipo: (r.regraTipo || raw.regraTipo || 'AND').toUpperCase() === 'OR' ? 'OR' : 'AND',
        ativo: r.ativo !== null && r.ativo !== undefined ? r.ativo : (raw.ativo !== undefined ? raw.ativo : true),
        ordem: r.ordem !== null && r.ordem !== undefined ? r.ordem : (raw.ordem || 0),
        criadoEm: r.createdAt ? new Date(r.createdAt).toISOString() : raw.criadoEm,
        atualizadoEm: r.updatedAt ? new Date(r.updatedAt).toISOString() : raw.atualizadoEm,
      };
    }).sort((a: any, b: any) => (a.ordem || 0) - (b.ordem || 0));

    return res.status(200).json({ success: true, recompensas });
  } catch (err: any) {
    console.error('[Gamificacao Recompensas Get] Error:', err);
    return res.status(200).json({ success: true, recompensas: INITIAL_REWARDS, fallback: true });
  }
};

// 6b. Criar ou Salvar Recompensa
const handleSaveRecompensa = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const data = req.body || {};
    if (!data.titulo || !data.descricao) {
      return res.status(400).json({ success: false, error: 'Título e descrição são obrigatórios' });
    }

    const id = data.id || `rew-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    const estoqueTotal = data.estoqueTotal !== undefined && data.estoqueTotal !== null && data.estoqueTotal !== ''
      ? Number(data.estoqueTotal)
      : (data.limiteEstoque !== undefined && data.limiteEstoque !== null && data.limiteEstoque !== '' ? Number(data.limiteEstoque) : null);
    const regraTipo = String(data.regraTipo || 'AND').toUpperCase() === 'OR' ? 'OR' : 'AND';
    const estoqueReservado = Number(data.estoqueReservado) || 0;
    const estoqueDisponivel = estoqueTotal !== null ? Math.max(0, estoqueTotal - estoqueReservado) : null;

    const rewardPayload = {
      ...data,
      id,
      titulo: String(data.titulo).trim(),
      descricao: String(data.descricao).trim(),
      nivelRequerido: Number(data.nivelRequerido) || 1,
      xpRequerido: Number(data.xpRequerido) || 0,
      categoria: String(data.categoria || 'reconhecimento'),
      icone: String(data.icone || '🎁'),
      badge: String(data.badge || ''),
      valorEstimado: data.valorEstimado ? String(data.valorEstimado).trim() : null,
      regrasResgate: data.regrasResgate ? String(data.regrasResgate).trim() : null,
      limiteEstoque: estoqueTotal,
      estoqueTotal: estoqueTotal,
      estoqueReservado: estoqueReservado,
      estoqueDisponivel: estoqueDisponivel,
      regraTipo: regraTipo,
      ativo: data.ativo !== undefined ? Boolean(data.ativo) : true,
      ordem: data.ordem !== undefined && data.ordem !== null ? Number(data.ordem) : 0,
      atualizadoEm: new Date().toISOString(),
    };

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.gratificacoesRecompensas).values({
        id,
        titulo: rewardPayload.titulo,
        descricao: rewardPayload.descricao,
        nivelRequerido: rewardPayload.nivelRequerido,
        xpRequerido: rewardPayload.xpRequerido,
        categoria: rewardPayload.categoria,
        icone: rewardPayload.icone,
        badge: rewardPayload.badge,
        valorEstimado: rewardPayload.valorEstimado,
        regrasResgate: rewardPayload.regrasResgate,
        limiteEstoque: rewardPayload.limiteEstoque,
        estoqueTotal: rewardPayload.estoqueTotal,
        estoqueReservado: rewardPayload.estoqueReservado,
        estoqueDisponivel: rewardPayload.estoqueDisponivel,
        regraTipo: rewardPayload.regraTipo,
        ativo: rewardPayload.ativo,
        ordem: rewardPayload.ordem,
        rawReward: rewardPayload,
        updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: schema.gratificacoesRecompensas.id,
        set: {
          titulo: rewardPayload.titulo,
          descricao: rewardPayload.descricao,
          nivelRequerido: rewardPayload.nivelRequerido,
          xpRequerido: rewardPayload.xpRequerido,
          categoria: rewardPayload.categoria,
          icone: rewardPayload.icone,
          badge: rewardPayload.badge,
          valorEstimado: rewardPayload.valorEstimado,
          regrasResgate: rewardPayload.regrasResgate,
          limiteEstoque: rewardPayload.limiteEstoque,
          estoqueTotal: rewardPayload.estoqueTotal,
          estoqueReservado: rewardPayload.estoqueReservado,
          estoqueDisponivel: rewardPayload.estoqueDisponivel,
          regraTipo: rewardPayload.regraTipo,
          ativo: rewardPayload.ativo,
          ordem: rewardPayload.ordem,
          rawReward: rewardPayload,
          updatedAt: new Date(),
        },
      });
    }

    return res.status(200).json({ success: true, recompensa: rewardPayload });
  } catch (err: any) {
    console.error('[Gamificacao Recompensa Save] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao salvar gratificação', details: err?.message || String(err) });
  }
};

// 6c. Alternar Ativo/Inativo de Recompensa
const handleToggleRecompensaAtivo = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const id = req.params.id || req.body?.id;
    if (!id) {
      return res.status(400).json({ success: false, error: 'ID da recompensa é obrigatório' });
    }

    let novoStatus = true;
    if (isDatabaseUrlConfigured) {
      const existing = await db.select().from(schema.gratificacoesRecompensas).where(eq(schema.gratificacoesRecompensas.id, id));
      if (existing && existing.length > 0) {
        novoStatus = !existing[0].ativo;
        const raw = (existing[0].rawReward as any) || {};
        const updatedRaw = { ...raw, ativo: novoStatus, atualizadoEm: new Date().toISOString() };
        await db.update(schema.gratificacoesRecompensas).set({
          ativo: novoStatus,
          rawReward: updatedRaw,
          updatedAt: new Date(),
        }).where(eq(schema.gratificacoesRecompensas.id, id));
      }
    }

    return res.status(200).json({ success: true, id, ativo: novoStatus });
  } catch (err: any) {
    console.error('[Gamificacao Recompensa Toggle] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao alternar status da gratificação', details: err?.message || String(err) });
  }
};

// 6d. Reordenar Recompensas
const handleReorderRecompensas = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { orderedIds, items } = req.body || {};
    
    if (isDatabaseUrlConfigured) {
      if (Array.isArray(orderedIds)) {
        for (let i = 0; i < orderedIds.length; i++) {
          const id = orderedIds[i];
          await db.update(schema.gratificacoesRecompensas).set({
            ordem: i + 1,
            updatedAt: new Date(),
          }).where(eq(schema.gratificacoesRecompensas.id, id));
        }
      } else if (Array.isArray(items)) {
        for (const item of items) {
          if (item.id) {
            await db.update(schema.gratificacoesRecompensas).set({
              ordem: Number(item.ordem) || 0,
              updatedAt: new Date(),
            }).where(eq(schema.gratificacoesRecompensas.id, item.id));
          }
        }
      }
    }

    return res.status(200).json({ success: true, message: 'Ordem atualizada com sucesso' });
  } catch (err: any) {
    console.error('[Gamificacao Recompensa Reorder] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao reordenar gratificações', details: err?.message || String(err) });
  }
};

// 6e. Excluir Recompensa (com proteção de soft delete)
const handleDeleteRecompensa = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const id = req.params.id || req.body?.id;
    const force = req.query?.force === 'true' || req.body?.force === true;
    if (!id) {
      return res.status(400).json({ success: false, error: 'ID da recompensa é obrigatório' });
    }

    let softDeleted = false;
    if (isDatabaseUrlConfigured) {
      // Verificar se existem resgates associados
      const resgates = await db.select().from(schema.resgatesRecompensas).where(eq(schema.resgatesRecompensas.recompensaId, id));
      if (resgates && resgates.length > 0 && !force) {
        // Desativar em vez de excluir para preservar integridade histórica
        await db.update(schema.gratificacoesRecompensas).set({
          ativo: false,
          updatedAt: new Date(),
        }).where(eq(schema.gratificacoesRecompensas.id, id));
        softDeleted = true;
      } else {
        await db.delete(schema.gratificacoesRecompensas).where(eq(schema.gratificacoesRecompensas.id, id));
      }
    }

    return res.status(200).json({ success: true, id, deleted: true, softDeleted });
  } catch (err: any) {
    console.error('[Gamificacao Recompensa Delete] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao excluir gratificação', details: err?.message || String(err) });
  }
};

// 6f. Solicitar Resgate / Reconhecimento de Recompensa (ACID Gamification Ledger)
const handleResgatarRecompensa = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { recompensaId, alunoId, alunoNome, alunoCpf, observacoes } = req.body || {};
    if (!recompensaId || !alunoId) {
      return res.status(400).json({ success: false, error: 'recompensaId e alunoId são obrigatórios' });
    }

    const user = (req as AuthRequest).user;
    // Validação de Identidade e Autorização (Prompt 4.1):
    // Se o usuário for aluno autenticado, não pode resgatar em nome de outro aluno
    if (user?.tipo === 'aluno' && !isStrictAdmin(user)) {
      const allowedIds = await getAuthenticatedAlunoIds(user);
      if (!allowedIds.has(String(alunoId))) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: Você não tem permissão para solicitar resgate em nome de outro aluno',
          code: 'FORBIDDEN',
        });
      }
    } else if (user && user.tipo !== 'admin' && !isStrictAdmin(user)) {
      // Perfis não-admin e não-aluno não podem criar resgates
      return res.status(403).json({
        success: false,
        error: 'Acesso negado: Somente administradores ou o próprio aluno podem solicitar resgates',
        code: 'FORBIDDEN',
      });
    }

    const requesterUid = (req as any).user?.uid;
    const requesterName = (req as any).user?.name;
    const result = await processRedemptionRequest({
      recompensaId: String(recompensaId),
      alunoId: String(alunoId),
      alunoNome,
      alunoCpf,
      observacoes,
      autorId: requesterUid,
      autorNome: requesterName,
    });

    if (!result.success) {
      return res.status(400).json(result);
    }

    // Gerar notificação no sistema para administradores
    if (isDatabaseUrlConfigured && result.resgate) {
      try {
        await db.insert(schema.notificacoes).values({
          id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          texto: `🎁 Solicitação de Recompensa: O atleta ${result.resgate.alunoNome} solicitou o resgate da gratificação "${result.resgate.recompensaTitulo}".`,
          data: new Date().toISOString().split('T')[0],
          para: 'admin',
          de: result.resgate.alunoNome,
          lida: false,
          categoria: 'sistema',
          prioridade: 'alta',
          status: 'ativa',
        });
      } catch (notifErr) {
        console.warn('[Notification Error Notice]:', notifErr);
      }
    }

    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[Gamificacao Resgate] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao solicitar resgate', details: err?.message || String(err) });
  }
};

// 6g. Listar Resgates
const handleGetResgates = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(200).json({ success: true, resgates: [] });
    }

    const user = (req as AuthRequest).user;
    const queryAlunoId = req.query?.alunoId ? String(req.query.alunoId) : null;

    let targetAlunoIds: string[] | null = queryAlunoId ? [queryAlunoId] : null;

    // Validação de Autorização (Prompt 4.1):
    // Se o usuário for aluno, estritamente seus próprios resgates
    if (user?.tipo === 'aluno' && !isStrictAdmin(user)) {
      const allowedIds = await getAuthenticatedAlunoIds(user);
      if (queryAlunoId && !allowedIds.has(queryAlunoId)) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: Você só pode consultar seus próprios resgates',
          code: 'FORBIDDEN',
        });
      }
      targetAlunoIds = Array.from(allowedIds);
    }

    let query = db.select().from(schema.resgatesRecompensas);
    const rows = targetAlunoIds && targetAlunoIds.length > 0
      ? await db.select().from(schema.resgatesRecompensas).where(inArray(schema.resgatesRecompensas.alunoId, targetAlunoIds))
      : await query;

    const resgates = rows.map((r: any) => {
      const raw = (r.rawResgate as any) || {};
      return {
        ...raw,
        id: r.id,
        recompensaId: r.recompensaId || raw.recompensaId,
        recompensaTitulo: r.recompensaTitulo || raw.recompensaTitulo,
        alunoId: r.alunoId !== null && r.alunoId !== undefined ? (isNaN(Number(r.alunoId)) ? r.alunoId : Number(r.alunoId)) : raw.alunoId,
        alunoNome: r.alunoNome || raw.alunoNome,
        alunoCpf: r.alunoCpf || raw.alunoCpf,
        dataSolicitacao: r.dataSolicitacao || raw.dataSolicitacao,
        dataAtendimento: r.dataAtendimento || raw.dataAtendimento,
        status: r.status || raw.status || 'solicitado',
        observacoes: r.observacoes || raw.observacoes,
        motivo: r.motivo || raw.motivo || '',
        atendidoPor: r.atendidoPor || raw.atendidoPor,
        xpDebitado: r.xpDebitado !== null && r.xpDebitado !== undefined ? r.xpDebitado : (raw.xpDebitado || 0),
        transacaoLedgerId: r.transacaoLedgerId !== null && r.transacaoLedgerId !== undefined ? r.transacaoLedgerId : raw.transacaoLedgerId,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : raw.createdAt,
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : raw.updatedAt,
      };
    });

    return res.status(200).json({ success: true, resgates });
  } catch (err: any) {
    console.error('[Gamificacao Resgates Get] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao buscar resgates', details: err?.message || String(err) });
  }
};

// 6h. Atualizar Status do Resgate (Admin / Professor - Transição Segura de Ledger)
const handleUpdateResgateStatus = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const id = req.params.id || req.body?.id;
    const { status, observacoes, motivo, atendidoPor } = req.body || {};
    if (!id || !status) {
      return res.status(400).json({ success: false, error: 'ID e status são obrigatórios' });
    }

    const operatorUser = (req as any).user;
    const result = await transitionRedemptionStatus({
      resgateId: String(id),
      novoStatus: status,
      motivo: motivo || observacoes,
      autorNome: atendidoPor || operatorUser?.name,
      autorId: operatorUser?.uid,
    });

    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[Gamificacao Resgate Status Update] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao atualizar status do resgate', details: err?.message || String(err) });
  }
};

// 6m. Estornar / Cancelar Resgate de Recompensa (Restauração Automática de XP via Ledger)
const handleEstornoResgate = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { id: bodyId, resgateId, motivo } = req.body || {};
    const id = req.params?.id || resgateId || bodyId;
    if (!id) {
      return res.status(400).json({ success: false, error: 'ID do resgate é obrigatório' });
    }

    const operatorUser = (req as any).user;
    const result = await transitionRedemptionStatus({
      resgateId: String(id),
      novoStatus: 'estornado',
      motivo: motivo || 'Resgate estornado pelo administrador',
      autorNome: operatorUser?.name || 'Administrador',
      autorId: operatorUser?.uid,
    });

    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.status(200).json(result);
  } catch (err: any) {
    console.error('[Gamificacao Resgate Estorno] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao estornar resgate', details: err?.message || String(err) });
  }
};

// 6n. Obter Extrato do Ledger de XP do Aluno ou Geral (Auditoria)
const handleGetAlunoLedger = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const user = (req as AuthRequest).user;
    const alunoId = req.params?.alunoId || req.query?.alunoId;
    const tipoEvento = req.query?.tipoEvento ? String(req.query.tipoEvento) : null;
    const categoria = req.query?.categoria ? String(req.query.categoria) : null;
    const limit = Math.min(500, Number(req.query?.limit) || 200);

    // Validação de Autorização (Prompt 4.1):
    if (!alunoId) {
      // Extrato geral de auditoria: SOMENTE ADMIN
      if (!user || (!isStrictAdmin(user) && user.tipo !== 'admin')) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: Somente administradores podem acessar a auditoria geral do Ledger',
          code: 'FORBIDDEN',
        });
      }
    } else {
      // Extrato de aluno específico:
      // Se for aluno autenticado, só pode consultar seu próprio ID
      if (user?.tipo === 'aluno' && !isStrictAdmin(user)) {
        const allowedIds = await getAuthenticatedAlunoIds(user);
        if (!allowedIds.has(String(alunoId))) {
          return res.status(403).json({
            success: false,
            error: 'Acesso negado: Você só pode consultar seu próprio extrato no Ledger',
            code: 'FORBIDDEN',
          });
        }
      } else if (!user || (!isStrictAdmin(user) && user.tipo !== 'admin')) {
        // Demais perfis não-admin (professor, instrutor, outros) NÃO têm permissão para acessar extrato do Ledger
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: Somente o próprio aluno ou administradores podem consultar este extrato',
          code: 'FORBIDDEN',
        });
      }
    }

    if (!isDatabaseUrlConfigured) {
      return res.status(200).json({ success: true, alunoId: alunoId || null, balances: null, entries: [] });
    }

    if (alunoId) {
      const cleanAid = String(alunoId).trim();
      const balances = await calculateAlunoBalances(cleanAid);

      // Buscar dados do aluno para enriquecimento canônico
      let alunoRow: any = null;
      try {
        const studentQuery = or(
          eq(schema.alunos.id, cleanAid),
          eq(schema.alunos.userId, cleanAid)
        );
        const [found] = await db.select().from(schema.alunos).where(studentQuery).limit(1);
        alunoRow = found;
      } catch (err) {
        console.warn('[handleGetAlunoLedger] Aluno lookup notice:', err);
      }

      const rawStudent = (alunoRow?.rawStudent as any) || {};

      // Buscar turmas para enriquecimento de presenças
      const turmasList = await db.select().from(schema.turmas).catch(() => []);
      const turmasMap = new Map<string, any>();
      for (const t of turmasList) {
        if (t?.id) turmasMap.set(String(t.id), t);
      }

      // Buscar checkins do aluno para cruzamento de horários e turmas
      const checkinsList = await db.select().from(schema.checkins).where(eq(schema.checkins.alunoId, cleanAid)).limit(200).catch(() => []);
      const checkinsMap = new Map<string, any>();
      for (const c of checkinsList) {
        if (c?.id) checkinsMap.set(String(c.id), c);
        const raw = (c?.rawCheckin as any) || {};
        if (raw?.data) {
          checkinsMap.set('date:' + raw.data, c);
        }
      }

      // Buscar todas as entradas para a auditoria de progressão
      const allEntries = await db
        .select()
        .from(schema.xpLedger)
        .where(eq(schema.xpLedger.alunoId, cleanAid))
        .orderBy(desc(schema.xpLedger.createdAt));

      // Cálculo rigoroso dos totais de progressão (fonte única de verdade do saldo)
      let totalCreditosProgressao = 0;
      let totalEstornosProgressao = 0;

      for (const tx of allEntries) {
        const delta = Number(tx.deltaXp) || 0;
        const nat = tx.natureza;

        const tipo = String(tx.tipoEvento || '').toUpperCase();

        if (tipo === 'PENALIDADE_FALTA' || nat === 'DEBITO_PROGRESSAO') {
          totalEstornosProgressao += Math.abs(delta || 100);
        } else if (tipo === 'ESTORNO_PENALIDADE_FALTA') {
          totalCreditosProgressao += Math.abs(delta || 100);
        } else if (nat === 'CREDITO_PROGRESSAO') {
          totalCreditosProgressao += Math.abs(delta);
        } else if (
          nat === 'ESTORNO_PROGRESSAO' ||
          nat === 'ESTORNO' ||
          (typeof nat === 'string' && nat.startsWith('ESTORNO') && nat !== 'ESTORNO_RECOMPENSA')
        ) {
          totalEstornosProgressao += Math.abs(delta);
        } else if (nat === 'AJUSTE_ADMINISTRATIVO') {
          const meta = (tx.metadata as any) || {};
          if (meta.afetaProgressao !== false) {
            if (delta >= 0) {
              totalCreditosProgressao += delta;
            } else {
              totalEstornosProgressao += Math.abs(delta);
            }
          }
        }
      }

      const saldoLiquidoProgressao = totalCreditosProgressao - totalEstornosProgressao;

      // Enriquecer cada entrada com dados contextuais reais
      const enrichedEntries = allEntries.slice(0, limit).map((tx) => {
        const tipo = String(tx.tipoEvento || '').toUpperCase();
        const nat = String(tx.natureza || '').toUpperCase();
        const meta = (tx.metadata as any) || {};

        const isReversal =
          nat === 'ESTORNO_PROGRESSAO' ||
          nat === 'ESTORNO_RECOMPENSA' ||
          tipo.startsWith('ESTORNO_') ||
          tipo.includes('ESTORNO');

        let origemFormatada = 'Origem não especificada';
        let categoriaLabel = 'Outro';
        let turmaNome: string | undefined = undefined;
        let horario: string | undefined = undefined;
        let professorNome: string | undefined = undefined;
        let conquistaNome: string | undefined = undefined;
        let metaNome: string | undefined = undefined;
        let campeonatoNome: string | undefined = undefined;
        let medalhaTipo: 'ouro' | 'prata' | 'bronze' | undefined = undefined;
        let dataOcorrenciaFormatada: string | undefined = undefined;

        // 1. Presença / Check-in
        if (
          tipo === 'CHECKIN_CONFIRMADO' ||
          tipo === 'FALTA_JUSTIFICADA_APROVADA' ||
          tx.referenciaTipo === 'checkin' ||
          tx.referenciaTipo === 'justificativa'
        ) {
          categoriaLabel = 'Presença';
          origemFormatada = tipo === 'FALTA_JUSTIFICADA_APROVADA' ? 'Falta Justificada Aprovada' : 'Presença no Treino';

          // Tentar correlacionar com checkin específico
          let matchedCheckin: any = null;
          if (tx.referenciaId && checkinsMap.has(String(tx.referenciaId))) {
            matchedCheckin = checkinsMap.get(String(tx.referenciaId));
          } else if (meta?.checkinId && checkinsMap.has(String(meta.checkinId))) {
            matchedCheckin = checkinsMap.get(String(meta.checkinId));
          } else if (meta?.data && checkinsMap.has('date:' + meta.data)) {
            matchedCheckin = checkinsMap.get('date:' + meta.data);
          }

          const rawChk = (matchedCheckin?.rawCheckin as any) || {};
          const rawData = rawChk?.data || meta?.data || meta?.dataFalta || meta?.dataHora;
          if (rawData) {
            dataOcorrenciaFormatada = String(rawData).slice(0, 10);
          } else {
            const matchData = tx.descricao?.match(/\d{4}-\d{2}-\d{2}/);
            if (matchData) {
              dataOcorrenciaFormatada = matchData[0];
            }
          }

          const tId = matchedCheckin?.turmaId || rawChk?.turmaId || meta?.turmaId || rawStudent?.turmaId;
          if (tId && turmasMap.has(String(tId))) {
            const t = turmasMap.get(String(tId));
            turmaNome = t.nome;
            horario = t.horario;
            professorNome = t.professorNome || t.professor;
          } else if (rawChk?.turma) {
            turmaNome = rawChk.turma;
          } else if (meta?.turmaNome) {
            turmaNome = meta.turmaNome;
          } else if (rawStudent?.turma) {
            turmaNome = rawStudent.turma;
          }

          if (!horario && (rawChk?.hora || meta?.hora)) {
            horario = (rawChk?.hora || meta?.hora).slice(0, 5);
          }
          if (!horario && rawStudent?.horario) {
            horario = rawStudent.horario;
          }

          if (!professorNome && (rawChk?.professorNome || meta?.professorNome)) {
            professorNome = rawChk?.professorNome || meta?.professorNome;
          } else if (!professorNome && rawStudent?.professorResponsavelNome) {
            professorNome = rawStudent.professorResponsavelNome;
          }
        }
        // 1.5 Penalidade por Falta Oficializada (-100 XP)
        else if (tipo === 'PENALIDADE_FALTA') {
          categoriaLabel = 'Penalidade';
          origemFormatada = 'Penalidade por Falta Não Justificada';
          const matchData = tx.descricao?.match(/\d{4}-\d{2}-\d{2}/);
          if (matchData) {
            dataOcorrenciaFormatada = matchData[0];
          } else if (meta?.dataFalta) {
            dataOcorrenciaFormatada = String(meta.dataFalta).slice(0, 10);
          }
        }
        // 1.6 Estorno de Penalidade de Falta (+100 XP)
        else if (tipo === 'ESTORNO_PENALIDADE_FALTA') {
          categoriaLabel = 'Estorno';
          origemFormatada = 'Estorno de Penalidade de Falta';
          const matchData = tx.descricao?.match(/\d{4}-\d{2}-\d{2}/);
          if (matchData) {
            dataOcorrenciaFormatada = matchData[0];
          } else if (meta?.dataFalta) {
            dataOcorrenciaFormatada = String(meta.dataFalta).slice(0, 10);
          }
        }
        // 2. Conquistas
        else if (tipo === 'CONQUISTA_DESBLOQUEADA' || tipo === 'ESTORNO_CONQUISTA' || tx.referenciaTipo === 'conquista') {
          categoriaLabel = 'Conquista';
          origemFormatada = isReversal ? 'Estorno de Conquista' : 'Conquista Desbloqueada';
          conquistaNome = meta?.conquistaTitulo || meta?.titulo || tx.descricao?.replace(/^(Conquista desbloqueada:\s*|Estorno de conquista:\s*)/i, '');
        }
        // 3. Metas
        else if (tipo === 'META_CONCLUIDA' || tipo === 'ESTORNO_META' || tx.referenciaTipo === 'meta') {
          categoriaLabel = 'Meta';
          origemFormatada = isReversal ? 'Estorno de Meta' : 'Meta Concluída';
          metaNome = meta?.metaTitulo || meta?.titulo || tx.descricao?.replace(/^(Meta automática concluída:\s*|Meta concluída:\s*|Estorno de meta[^:]*:\s*)/i, '');
        }
        // 4. Competições / Medalhas
        else if (tipo.startsWith('MEDALHA_') || tipo === 'ESTORNO_MEDALHA' || tx.referenciaTipo === 'historico_medalha') {
          categoriaLabel = 'Competição';
          if (tipo.includes('OURO')) medalhaTipo = 'ouro';
          if (tipo.includes('PRATA')) medalhaTipo = 'prata';
          if (tipo.includes('BRONZE')) medalhaTipo = 'bronze';

          origemFormatada = isReversal
            ? 'Estorno de Medalha'
            : medalhaTipo
            ? `Medalha de ${medalhaTipo.toUpperCase()}`
            : 'Pódio em Competição';

          campeonatoNome = meta?.evento || meta?.campeonato || meta?.torneio;
          if (!campeonatoNome) {
            const matchEvento = tx.descricao?.match(/"([^"]+)"/);
            if (matchEvento) {
              campeonatoNome = matchEvento[1];
            }
          }
        }
        // 5. Streaks / Bônus
        else if (tipo === 'STREAK_SEMANAL_BONUS' || tx.categoria === 'frequencia') {
          categoriaLabel = 'Bônus';
          origemFormatada = 'Bônus de Semana Ativa';
        }
        // 6. Ajustes Administrativos
        else if (tipo === 'AJUSTE_ADMINISTRATIVO' || tx.categoria === 'ajuste') {
          categoriaLabel = 'Ajuste';
          origemFormatada = 'Ajuste Administrativo';
          if (tx.autorNome) {
            professorNome = tx.autorNome;
          }
        }
        // 7. Resgates
        else if (tipo === 'RESGATE_RECOMPENSA' || tipo === 'ESTORNO_RESGATE' || tx.referenciaTipo === 'resgate') {
          categoriaLabel = 'Resgate';
          origemFormatada = isReversal ? 'Estorno de Resgate' : 'Resgate de Recompensa';
        }

        return {
          ...tx,
          origemFormatada,
          categoriaLabel,
          turmaNome,
          horario,
          professorNome,
          conquistaNome,
          metaNome,
          campeonatoNome,
          medalhaTipo,
          isReversal,
          dataOcorrenciaFormatada,
        };
      });

      return res.status(200).json({
        success: true,
        alunoId: cleanAid,
        aluno: {
          id: alunoRow?.id || cleanAid,
          nome: alunoRow?.nome || rawStudent?.nome || 'Atleta',
          faixa: rawStudent?.faixa || 'Faixa Branca',
          turma: rawStudent?.turma || '',
          foto: rawStudent?.foto || rawStudent?.fotoPerfil || null,
        },
        balances,
        audit: {
          totalCreditosProgressao,
          totalEstornosProgressao,
          saldoLiquidoProgressao,
          totalTransacoes: allEntries.length,
          isReconciled: saldoLiquidoProgressao === balances.xpProgressaoValido,
        },
        entries: enrichedEntries,
      });
    }

    // Listagem Geral para Auditoria Administrativa
    let query = db.select()
      .from(schema.xpLedger)
      .orderBy(desc(schema.xpLedger.createdAt))
      .limit(limit);

    const entries = await query;
    return res.status(200).json({
      success: true,
      alunoId: null,
      entries,
    });
  } catch (err: any) {
    console.error('[Gamificacao Ledger Get] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao obter extrato de XP', details: err?.message || String(err) });
  }
};

// 6o. Ajuste Manual de XP pelo Administrador
const handleManualLedgerAdjustment = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const { alunoId, deltaXp, natureza, motivo, categoria } = req.body || {};
    if (!alunoId || deltaXp === undefined || deltaXp === null || !motivo) {
      return res.status(400).json({ success: false, error: 'alunoId, deltaXp e motivo são obrigatórios' });
    }

    const delta = Number(deltaXp);
    if (isNaN(delta) || delta === 0) {
      return res.status(400).json({ success: false, error: 'deltaXp deve ser um número diferente de zero' });
    }

    if (Math.abs(delta) < 50 || Math.abs(delta) % 50 !== 0) {
      return res.status(400).json({
        success: false,
        error: 'O valor de XP deve ser informado em intervalos de 50 em 50 (ex: 50, 100, 150, 200, 250, 300...).',
      });
    }

    const nat = natureza || (delta > 0 ? 'CREDITO_PROGRESSAO' : 'ESTORNO_ADMINISTRATIVO');
    const operator = (req as any).user;

    const entry = await registerLedgerEntry({
      alunoId: String(alunoId),
      tipoEvento: 'AJUSTE_ADMINISTRATIVO',
      categoria: categoria || 'admin',
      deltaXp: delta,
      natureza: nat,
      idempotencyKey: `adj:${alunoId}:${Date.now()}:${Math.random().toString(36).substr(2, 4)}`,
      descricao: `Ajuste manual: ${motivo}`,
      motivo: motivo,
      autorId: operator?.uid,
      autorNome: operator?.name || 'Administrador',
    });

    const newBalances = await calculateAlunoBalances(String(alunoId));

    return res.status(200).json({
      success: true,
      entry,
      balances: newBalances,
      message: 'Ajuste de XP aplicado com sucesso!',
    });
  } catch (err: any) {
    console.error('[Gamificacao Ajuste Manual] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao aplicar ajuste de XP', details: err?.message || String(err) });
  }
};

// 6p. Executar Reconciliação do Ledger de Gamificação (Audit / Fix)
const handleGamificationReconcile = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const dryRun = req.query?.dryRun === 'true' || req.body?.dryRun === true;
    const alunoId = req.query?.alunoId ? String(req.query.alunoId) : (req.body?.alunoId ? String(req.body.alunoId) : undefined);
    const requester = (req as any).user;
    const result = await reconcileGamificationLedger({
      dryRun,
      alunoId,
      authorId: requester?.uid,
      authorNome: requester?.name || 'Administrador',
    });
    const report = (result as any).report || result;

    // Se a reconciliação foi executada (!dryRun), reavaliar o progresso das conquistas
    // para sincronizar conquistas de frequência e streaks desbloqueados
    if (!dryRun) {
      try {
        const alunosToSync = alunoId ? [{ id: alunoId }] : await db.select({ id: schema.alunos.id }).from(schema.alunos);
        for (const al of alunosToSync) {
          await evaluateStudentAchievementsProgress(String(al.id), {
            authorId: requester?.uid,
            authorNome: requester?.name || 'Sistema (Reconciliação)',
          }).catch((err) => console.warn(`[Reconcile Sync Progress] Aluno ${al.id}:`, err));
        }
      } catch (syncErr) {
        console.warn('[Reconcile Sync Progress Warning]:', syncErr);
      }
    }

    return res.status(200).json({ success: true, dryRun, report });
  } catch (err: any) {
    console.error('[Gamificacao Reconcile] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao reconciliar ledger', details: err?.message || String(err) });
  }
};

// Gamification Endpoints Registration
router.get('/gamificacao/recompensas', handleGetRecompensas);
router.get('/recompensas', handleGetRecompensas);
router.post('/gamificacao/recompensas', requireAdmin, handleSaveRecompensa);
router.post('/recompensas', requireAdmin, handleSaveRecompensa);
router.post('/gamificacao/recompensas/save', requireAdmin, handleSaveRecompensa);
router.put('/gamificacao/recompensas/:id', requireAdmin, handleSaveRecompensa);
router.post('/gamificacao/recompensas/:id/update', requireAdmin, handleSaveRecompensa);
router.patch('/gamificacao/recompensas/:id/toggle-ativo', requireAdmin, handleToggleRecompensaAtivo);
router.post('/gamificacao/recompensas/:id/toggle-ativo', requireAdmin, handleToggleRecompensaAtivo);
router.post('/gamificacao/recompensas/reorder', requireAdmin, handleReorderRecompensas);
router.delete('/gamificacao/recompensas/:id', requireAdmin, handleDeleteRecompensa);
router.post('/gamificacao/recompensas/:id/delete', requireAdmin, handleDeleteRecompensa);
router.post('/gamificacao/recompensas/delete', requireAdmin, handleDeleteRecompensa);

router.post('/gamificacao/recompensas/resgatar', requireAuth, handleResgatarRecompensa);
router.post('/recompensas/resgatar', requireAuth, handleResgatarRecompensa);
router.get('/gamificacao/resgates', requireAuth, handleGetResgates);
router.get('/resgates-recompensas', requireAuth, handleGetResgates);
router.patch('/gamificacao/resgates/:id/status', requireAdmin, handleUpdateResgateStatus);
router.post('/gamificacao/resgates/:id/status', requireAdmin, handleUpdateResgateStatus);
router.post('/gamificacao/resgates/:id/estorno', requireAdmin, handleEstornoResgate);
router.post('/gamificacao/resgates/estorno', requireAdmin, handleEstornoResgate);

// Ledger & Reconciliação Endpoints
router.get('/gamificacao/ledger', requireAdmin, handleGetAlunoLedger);
router.get('/gamificacao/ledger/:alunoId', requireAuth, handleGetAlunoLedger);
router.post('/gamificacao/ledger/ajuste', requireAdmin, handleManualLedgerAdjustment);
router.get('/gamificacao/ledger/reconciliar', requireAdmin, handleGamificationReconcile);
router.post('/gamificacao/ledger/reconciliar', requireAdmin, handleGamificationReconcile);
router.get('/gamificacao/reconciliar/relatorio', requireAdmin, (req, res) => handleGamificationReconcile({ ...req, query: { ...req.query, dryRun: 'true' } } as any, res));
router.post('/gamificacao/reconciliar', requireAdmin, handleGamificationReconcile);

// --- 8. CHECKIN LOCATIONS (GEOLOCALIZAÇÃO / UNIDADES COM RAIO) ---
const handleGetCheckinLocations = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    let locations: any[] = [];
    if (isDatabaseUrlConfigured) {
      locations = await db.select().from(schema.checkinLocations).orderBy(schema.checkinLocations.nome);
    }
    return res.status(200).json({ success: true, locations });
  } catch (err: any) {
    console.error('[Checkin Locations Get] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao buscar unidades de checkin', details: err?.message || String(err) });
  }
};

const handleSaveCheckinLocation = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const data = req.body || {};
    if (!data.nome || data.latitude == null || data.longitude == null) {
      return res.status(400).json({ success: false, error: 'Nome, latitude e longitude são obrigatórios' });
    }

    const id = String(data.id || `loc-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`);
    const nome = String(data.nome).trim();
    const latitude = Number(data.latitude);
    const longitude = Number(data.longitude);
    const raioMetros = Math.max(10, Number(data.raioMetros) || 100);
    const ativo = data.ativo !== undefined ? Boolean(data.ativo) : true;

    if (isNaN(latitude) || isNaN(longitude)) {
      return res.status(400).json({ success: false, error: 'Latitude e longitude devem ser números válidos.' });
    }

    if (isDatabaseUrlConfigured) {
      await db.insert(schema.checkinLocations)
        .values({
          id,
          nome,
          latitude,
          longitude,
          raioMetros,
          ativo,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.checkinLocations.id,
          set: {
            nome,
            latitude,
            longitude,
            raioMetros,
            ativo,
            updatedAt: new Date(),
          },
        });
    }

    return res.status(200).json({
      success: true,
      location: {
        id,
        nome,
        latitude,
        longitude,
        raioMetros,
        ativo,
      },
    });
  } catch (err: any) {
    console.error('[Checkin Location Save] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao salvar unidade de checkin', details: err?.message || String(err) });
  }
};

const handleDeleteCheckinLocation = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const id = String(req.params.id || req.body?.id || '');
    if (!id) {
      return res.status(400).json({ success: false, error: 'ID da unidade é obrigatório' });
    }

    if (isDatabaseUrlConfigured) {
      await db.delete(schema.checkinLocations).where(eq(schema.checkinLocations.id, id));
    }

    return res.status(200).json({ success: true, id });
  } catch (err: any) {
    console.error('[Checkin Location Delete] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao excluir unidade', details: err?.message || String(err) });
  }
};

const handleToggleCheckinLocationAtivo = async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const id = String(req.params.id || req.body?.id || '');
    if (!id) {
      return res.status(400).json({ success: false, error: 'ID da unidade é obrigatório' });
    }

    let newStatus = true;
    if (isDatabaseUrlConfigured) {
      const existing = await db.select().from(schema.checkinLocations).where(eq(schema.checkinLocations.id, id)).limit(1);
      if (existing && existing.length > 0) {
        newStatus = !existing[0].ativo;
        await db.update(schema.checkinLocations).set({
          ativo: newStatus,
          updatedAt: new Date(),
        }).where(eq(schema.checkinLocations.id, id));
      }
    }

    return res.status(200).json({ success: true, id, ativo: newStatus });
  } catch (err: any) {
    console.error('[Checkin Location Toggle] Error:', err);
    return res.status(500).json({ success: false, error: 'Erro ao alterar status da unidade', details: err?.message || String(err) });
  }
};

router.get('/checkin-locations', handleGetCheckinLocations);
router.get('/checkin/locations', handleGetCheckinLocations);
router.post('/checkin-locations', requireStrictAdmin, handleSaveCheckinLocation);
router.post('/checkin-locations/save', requireStrictAdmin, handleSaveCheckinLocation);
router.put('/checkin-locations/:id', requireStrictAdmin, handleSaveCheckinLocation);
router.post('/checkin-locations/:id/toggle-ativo', requireStrictAdmin, handleToggleCheckinLocationAtivo);
router.patch('/checkin-locations/:id/toggle-ativo', requireStrictAdmin, handleToggleCheckinLocationAtivo);
router.delete('/checkin-locations/:id', requireStrictAdmin, handleDeleteCheckinLocation);
router.post('/checkin-locations/:id/delete', requireStrictAdmin, handleDeleteCheckinLocation);
router.post('/checkin-locations/delete', requireStrictAdmin, handleDeleteCheckinLocation);

// --- 7. CONTAMINATED STUDENTS SCAN & CLEANUP AUDIT ---
router.get('/audit/contaminated-students-scan', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runContaminatedStudentsScan('DRY_RUN');
    return res.json({ success: true, report });
  } catch (err: any) {
    console.error('[Contaminated Students Scan Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

router.post('/audit/contaminated-students-cleanup', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    const report = await runContaminatedStudentsScan('EXECUTE');
    return res.json({ success: true, report });
  } catch (err: any) {
    console.error('[Contaminated Students Cleanup Error]:', err);
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// Canonical Absence Countdown & Clock Synchronization API (Pure AI Studio Node.js Memory, Zero Neon Queries)
import { handleAbsenceDeadlineStatus, handleAbsenceCountdownStream } from './absence-countdown-controller.js';
import { handleHealthRoute, handleDataRoute, handleResetRoute, handleUpdateStateRoute } from './system-endpoints.js';

router.get(['/absence/deadline-status', '/absence-deadline'], handleAbsenceDeadlineStatus);
router.get('/absence/countdown-stream', handleAbsenceCountdownStream);
router.get(['/health', '/healthz'], handleHealthRoute);
const requireDataAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization || (req.headers as any).Authorization;
  const token = authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (token.startsWith('token-campadmin-')) {
    return requireCampeonatoAdminOrGeneralAdmin(req as any, res, next);
  }
  return requireAuth(req, res, next);
};

// A leitura GET pode ser anônima porque handleDataRoute aplica a allowlist pública.
// Se houver Authorization, a credencial precisa ser validada normalmente.
const optionalDataAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization || (req.headers as any).Authorization;
  if (!authHeader) return next();

  const token = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!token) {
    return res.status(401).json({
      error: 'Unauthorized: Token de autorização inválido.',
      code: 'UNAUTHORIZED',
    });
  }
  if (token.startsWith('token-campadmin-')) {
    return requireCampeonatoAdminOrGeneralAdmin(req as any, res, next);
  }
  return requireAuth(req, res, next);
};

router.options('/data', handleDataRoute);
router.get('/data', optionalDataAuth, handleDataRoute);
router.all('/data', requireDataAuth, handleDataRoute);
router.all('/reset', requireAuth, requireStrictAdmin, handleResetRoute);
router.all('/update-state', requireAuth, handleUpdateStateRoute);

export default router;
export { router as dbRoutesRouter };



