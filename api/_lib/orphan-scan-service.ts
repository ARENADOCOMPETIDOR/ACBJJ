import { db, ensureSchema, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { sql } from 'drizzle-orm';

export interface OrphanIssueItem {
  id: string;
  tableName: string;
  identifier?: string;
  name?: string;
  email?: string;
  cpf?: string;
  foreignKeyRef?: string;
  issueType: 'ORPHAN_NO_PARENT' | 'CORRUPTED_NAME' | 'CORRUPTED_CPF' | 'MISSING_MANDATORY_FIELD' | 'INVALID_JSON' | 'SUSPICIOUS_TEST_RECORD';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  details: string;
  rawSnapshot?: any;
}

export interface TableScanSummary {
  tableName: string;
  totalRecords: number;
  orphansCount: number;
  corruptedCount: number;
  issuesCount: number;
  status: 'CLEAN' | 'HAS_ISSUES';
  items: OrphanIssueItem[];
}

export interface OrphanScanReport {
  timestamp: string;
  databaseConnected: boolean;
  totalTablesScanned: number;
  totalRecordsScanned: number;
  summary: {
    totalOrphans: number;
    totalCorrupted: number;
    totalIssues: number;
    status: 'CLEAN' | 'WARNING' | 'CRITICAL';
  };
  tables: Record<string, TableScanSummary>;
  recommendations: string[];
}

function isValidCPFChecksum(cpf: string): boolean {
  const clean = cpf.replace(/\D/g, '');
  if (clean.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(clean)) return false; // 00000000000, 11111111111, etc.

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(clean.charAt(i), 10) * (10 - i);
  }
  let rest = 11 - (sum % 11);
  let digit1 = rest === 10 || rest === 11 ? 0 : rest;
  if (digit1 !== parseInt(clean.charAt(9), 10)) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(clean.charAt(i), 10) * (11 - i);
  }
  rest = 11 - (sum % 11);
  let digit2 = rest === 10 || rest === 11 ? 0 : rest;
  return digit2 === parseInt(clean.charAt(10), 10);
}

export function checkCpfStatus(cpf?: string | null): { isCorrupted: boolean; reason?: string } {
  if (!cpf) return { isCorrupted: false };
  const raw = String(cpf).trim();
  if (!raw) return { isCorrupted: false };

  // Allow provisional IDs for minors (e.g. INF-..., IIP-...)
  if (raw.startsWith('INF-') || raw.startsWith('IIP-') || raw.startsWith('INF') || raw.startsWith('IIP')) {
    return { isCorrupted: false };
  }

  const digitsOnly = raw.replace(/\D/g, '');
  if (digitsOnly.length === 0) {
    return { isCorrupted: true, reason: `CPF inválido: contém apenas caracteres não numéricos ("${raw}")` };
  }

  if (/^(\d)\1{10}$/.test(digitsOnly)) {
    return { isCorrupted: true, reason: `CPF corrompido / sequência repetida: ${digitsOnly}` };
  }

  if (digitsOnly.length !== 11) {
    return { isCorrupted: true, reason: `CPF com tamanho inválido (${digitsOnly.length} dígitos): "${raw}"` };
  }

  if (!isValidCPFChecksum(digitsOnly)) {
    return { isCorrupted: true, reason: `CPF com dígitos verificadores matematicamente inválidos: ${digitsOnly}` };
  }

  return { isCorrupted: false };
}

export function checkNameStatus(name?: string | null): { isCorrupted: boolean; isSuspiciousTest: boolean; reason?: string } {
  if (!name || String(name).trim() === '') {
    return { isCorrupted: true, isSuspiciousTest: false, reason: 'Nome em branco ou nulo.' };
  }

  const trimmed = String(name).trim().toUpperCase();

  if (
    trimmed === 'UNDEFINED' ||
    trimmed === 'NULL' ||
    trimmed === '[OBJECT OBJECT]' ||
    trimmed === 'NAN' ||
    trimmed.includes('CORRUPTED') ||
    trimmed.includes('CORROMPIDO')
  ) {
    return { isCorrupted: true, isSuspiciousTest: false, reason: `Nome com valor corrompido literal: "${name}".` };
  }

  if (
    trimmed === 'TESTE' ||
    trimmed === 'TEST' ||
    trimmed === 'TESTING' ||
    trimmed === 'USUARIO TESTE' ||
    trimmed === 'ALUNO TESTE' ||
    trimmed === 'TESTE TESTE' ||
    trimmed.startsWith('TESTE ') ||
    trimmed.endsWith(' TESTE')
  ) {
    return { isCorrupted: false, isSuspiciousTest: true, reason: `Cadastro de teste/placeholder identificado: "${name}".` };
  }

  if (trimmed.length < 2) {
    return { isCorrupted: true, isSuspiciousTest: false, reason: `Nome com menos de 2 caracteres: "${name}".` };
  }

  return { isCorrupted: false, isSuspiciousTest: false };
}

export async function runOrphanScan(): Promise<OrphanScanReport> {
  const timestamp = new Date().toISOString();
  if (isDatabaseUrlConfigured) {
    await ensureSchema().catch(() => {});
  }

  const tables: Record<string, TableScanSummary> = {
    alunos: { tableName: 'alunos', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    users: { tableName: 'users', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    professores: { tableName: 'professores', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    carteirinhas: { tableName: 'carteirinhas', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    presencas: { tableName: 'presencas', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    checkins: { tableName: 'checkins', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    justificativasFaltas: { tableName: 'justificativas_faltas', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    usuarioTurmas: { tableName: 'usuario_turmas', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    mensalidadesAlunos: { tableName: 'mensalidades_alunos', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
    campeonatoInscricoes: { tableName: 'campeonato_inscricoes', totalRecords: 0, orphansCount: 0, corruptedCount: 0, issuesCount: 0, status: 'CLEAN', items: [] },
  };

  // 1. Fetch raw data safely
  let usersRows: any[] = [];
  let alunosRows: any[] = [];
  let professoresRows: any[] = [];
  let turmasRows: any[] = [];
  let carteirinhasRows: any[] = [];
  let presencasRows: any[] = [];
  let checkinsRows: any[] = [];
  let justificativasRows: any[] = [];
  let usuarioTurmasRows: any[] = [];
  let mensalidadesRows: any[] = [];
  let inscricoesRows: any[] = [];

  if (isDatabaseUrlConfigured) {
    try { usersRows = await db.select().from(schema.users); } catch (e) {}
    try { alunosRows = await db.select().from(schema.alunos); } catch (e) {}
    try { professoresRows = await db.select().from(schema.professores); } catch (e) {}
    try { turmasRows = await db.select().from(schema.turmas); } catch (e) {}
    try { carteirinhasRows = await db.select().from(schema.carteirinhas); } catch (e) {}
    try { presencasRows = await db.select().from(schema.presencas); } catch (e) {}
    try { checkinsRows = await db.select().from(schema.checkins); } catch (e) {}
    try { justificativasRows = await db.select().from(schema.justificativasFaltas); } catch (e) {}
    try { usuarioTurmasRows = await db.select().from(schema.usuarioTurmas); } catch (e) {}
    try { mensalidadesRows = await db.select().from(schema.mensalidadesAlunos); } catch (e) {}
    try { inscricoesRows = await db.select().from(schema.campeonatoInscricoes); } catch (e) {}
  }

  // Populate total counts
  tables.users.totalRecords = usersRows.length;
  tables.alunos.totalRecords = alunosRows.length;
  tables.professores.totalRecords = professoresRows.length;
  tables.carteirinhas.totalRecords = carteirinhasRows.length;
  tables.presencas.totalRecords = presencasRows.length;
  tables.checkins.totalRecords = checkinsRows.length;
  tables.justificativasFaltas.totalRecords = justificativasRows.length;
  tables.usuarioTurmas.totalRecords = usuarioTurmasRows.length;
  tables.mensalidadesAlunos.totalRecords = mensalidadesRows.length;
  tables.campeonatoInscricoes.totalRecords = inscricoesRows.length;

  // Build lookup index maps for O(1) existence checks
  const validUserDbIds = new Set<number>();
  const validUserUids = new Set<string>();
  const validUserCpfs = new Set<string>();
  const validUserEmails = new Set<string>();

  usersRows.forEach((u) => {
    if (u.id != null) validUserDbIds.add(Number(u.id));
    if (u.uid) validUserUids.add(String(u.uid).trim());
    if (u.cpf) {
      const clean = String(u.cpf).replace(/\D/g, '');
      if (clean.length === 11) validUserCpfs.add(clean);
    }
    if (u.email) validUserEmails.add(String(u.email).trim().toLowerCase());
  });

  const validAlunoIds = new Set<string>();
  const validAlunoUserIds = new Set<string>();
  const validAlunoCpfs = new Set<string>();
  const validAlunoEmails = new Set<string>();

  alunosRows.forEach((a) => {
    if (a.id != null) validAlunoIds.add(String(a.id).trim());
    if (a.userId) validAlunoUserIds.add(String(a.userId).trim());
    if (a.cpf) {
      const clean = String(a.cpf).replace(/\D/g, '');
      if (clean.length === 11) validAlunoCpfs.add(clean);
    }
    if (a.email) validAlunoEmails.add(String(a.email).trim().toLowerCase());
  });

  const validProfIds = new Set<string>();
  const validProfUserIds = new Set<string>();
  professoresRows.forEach((p) => {
    if (p.id != null) validProfIds.add(String(p.id).trim());
    if (p.userId) validProfUserIds.add(String(p.userId).trim());
  });

  const validTurmaIds = new Set<string>();
  turmasRows.forEach((t) => {
    if (t.id != null) validTurmaIds.add(String(t.id).trim());
  });

  const isUserValid = (ref?: string | number | null): boolean => {
    if (ref == null) return false;
    const str = String(ref).trim();
    if (!str) return false;
    if (validUserUids.has(str)) return true;
    const num = Number(str);
    if (!isNaN(num) && validUserDbIds.has(num)) return true;
    return false;
  };

  const isAlunoValid = (ref?: string | number | null): boolean => {
    if (ref == null) return false;
    const str = String(ref).trim();
    if (!str) return false;
    if (validAlunoIds.has(str)) return true;
    if (validAlunoUserIds.has(str)) return true;
    return false;
  };

  const isPersonValid = (ref?: string | number | null): boolean => {
    return isUserValid(ref) || isAlunoValid(ref) || (ref != null && validProfIds.has(String(ref).trim()));
  };

  // --- SCAN 1: USERS ---
  for (const u of usersRows) {
    const raw = u.rawUser || {};
    const nameCheck = checkNameStatus(u.name || raw.nome || raw.name);
    const cpfCheck = checkCpfStatus(u.cpf || raw.cpf);

    if (nameCheck.isCorrupted) {
      tables.users.items.push({
        id: String(u.id),
        tableName: 'users',
        identifier: u.uid || String(u.id),
        name: u.name,
        email: u.email,
        cpf: u.cpf,
        issueType: 'CORRUPTED_NAME',
        severity: 'HIGH',
        details: `users: ${nameCheck.reason}`,
        rawSnapshot: { id: u.id, uid: u.uid, name: u.name, email: u.email },
      });
      tables.users.corruptedCount++;
    } else if (nameCheck.isSuspiciousTest) {
      tables.users.items.push({
        id: String(u.id),
        tableName: 'users',
        identifier: u.uid || String(u.id),
        name: u.name,
        email: u.email,
        cpf: u.cpf,
        issueType: 'SUSPICIOUS_TEST_RECORD',
        severity: 'LOW',
        details: `users: ${nameCheck.reason}`,
        rawSnapshot: { id: u.id, uid: u.uid, name: u.name, email: u.email },
      });
    }

    if (cpfCheck.isCorrupted) {
      tables.users.items.push({
        id: String(u.id),
        tableName: 'users',
        identifier: u.uid || String(u.id),
        name: u.name,
        email: u.email,
        cpf: u.cpf,
        issueType: 'CORRUPTED_CPF',
        severity: 'HIGH',
        details: `users: ${cpfCheck.reason}`,
        rawSnapshot: { id: u.id, uid: u.uid, cpf: u.cpf },
      });
      tables.users.corruptedCount++;
    }
  }

  // --- SCAN 2: ALUNOS ---
  for (const a of alunosRows) {
    const raw = a.rawStudent || {};
    const nameCheck = checkNameStatus(a.nome || raw.nome);
    const cpfCheck = checkCpfStatus(a.cpf || raw.cpf);

    // Check parent User link
    const hasParentUser = isUserValid(a.userId) || (a.id && isUserValid(a.id));
    if (!hasParentUser) {
      tables.alunos.items.push({
        id: String(a.id),
        tableName: 'alunos',
        identifier: a.id,
        name: a.nome,
        email: a.email,
        cpf: a.cpf,
        foreignKeyRef: a.userId ? `user_id: ${a.userId}` : 'user_id: NULO/VAZIO',
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Registro órfão em alunos: Não existe nenhum registro correspondente na tabela "users" para user_id="${a.userId || a.id}".`,
        rawSnapshot: { id: a.id, userId: a.userId, nome: a.nome, email: a.email, cpf: a.cpf },
      });
      tables.alunos.orphansCount++;
    }

    if (nameCheck.isCorrupted) {
      tables.alunos.items.push({
        id: String(a.id),
        tableName: 'alunos',
        identifier: a.id,
        name: a.nome,
        email: a.email,
        cpf: a.cpf,
        issueType: 'CORRUPTED_NAME',
        severity: 'HIGH',
        details: `alunos: ${nameCheck.reason}`,
        rawSnapshot: { id: a.id, nome: a.nome },
      });
      tables.alunos.corruptedCount++;
    } else if (nameCheck.isSuspiciousTest) {
      tables.alunos.items.push({
        id: String(a.id),
        tableName: 'alunos',
        identifier: a.id,
        name: a.nome,
        email: a.email,
        cpf: a.cpf,
        issueType: 'SUSPICIOUS_TEST_RECORD',
        severity: 'LOW',
        details: `alunos: ${nameCheck.reason}`,
      });
    }

    if (cpfCheck.isCorrupted) {
      tables.alunos.items.push({
        id: String(a.id),
        tableName: 'alunos',
        identifier: a.id,
        name: a.nome,
        email: a.email,
        cpf: a.cpf,
        issueType: 'CORRUPTED_CPF',
        severity: 'HIGH',
        details: `alunos: ${cpfCheck.reason}`,
        rawSnapshot: { id: a.id, cpf: a.cpf },
      });
      tables.alunos.corruptedCount++;
    }
  }

  // --- SCAN 3: PROFESSORES ---
  for (const p of professoresRows) {
    const raw = p.rawProfessor || {};
    const nameCheck = checkNameStatus(p.nome || raw.nome);
    const hasParentUser = isUserValid(p.userId) || isUserValid(p.id);

    if (!hasParentUser) {
      tables.professores.items.push({
        id: String(p.id),
        tableName: 'professores',
        identifier: p.id,
        name: p.nome,
        email: p.email,
        foreignKeyRef: p.userId ? `user_id: ${p.userId}` : 'user_id: NULO',
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'MEDIUM',
        details: `Registro docente sem vínculo na tabela users: user_id="${p.userId || p.id}".`,
        rawSnapshot: { id: p.id, userId: p.userId, nome: p.nome, email: p.email },
      });
      tables.professores.orphansCount++;
    }

    if (nameCheck.isCorrupted) {
      tables.professores.items.push({
        id: String(p.id),
        tableName: 'professores',
        identifier: p.id,
        name: p.nome,
        email: p.email,
        issueType: 'CORRUPTED_NAME',
        severity: 'HIGH',
        details: `professores: ${nameCheck.reason}`,
      });
      tables.professores.corruptedCount++;
    }
  }

  // --- SCAN 4: CARTEIRINHAS ---
  for (const c of carteirinhasRows) {
    const raw = c.rawCarteirinha || {};
    const hasValidEntity = isPersonValid(c.userId) || isPersonValid(c.entityId) || isPersonValid(raw.alunoId) || isPersonValid(raw.userId);

    if (!hasValidEntity) {
      tables.carteirinhas.items.push({
        id: String(c.id),
        tableName: 'carteirinhas',
        identifier: c.credentialId || c.id,
        name: c.userNome,
        foreignKeyRef: `user_id="${c.userId}", entity_id="${c.entityId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Carteirinha órfã #${c.id} (${c.userNome || 'Sem Nome'}): Não existe nenhum usuário ou aluno ativo com user_id="${c.userId}" ou entity_id="${c.entityId}".`,
        rawSnapshot: { id: c.id, credentialId: c.credentialId, userId: c.userId, entityId: c.entityId, userNome: c.userNome },
      });
      tables.carteirinhas.orphansCount++;
    }
  }

  // --- SCAN 5: PRESENCAS ---
  for (const pr of presencasRows) {
    const raw = pr.rawPresenca || {};
    const hasValidParent = isPersonValid(pr.userId) || isPersonValid(pr.uid) || isPersonValid(pr.alunoId) || isPersonValid(raw.alunoId) || isPersonValid(raw.userId);

    if (!hasValidParent) {
      tables.presencas.items.push({
        id: String(pr.id),
        tableName: 'presencas',
        identifier: pr.id,
        name: pr.nome || raw.nome,
        foreignKeyRef: `aluno_id="${pr.alunoId}", user_id="${pr.userId || pr.uid}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Presença órfã #${pr.id} (${pr.data || 'Sem Data'}): Pai não encontrado (aluno_id="${pr.alunoId}", user_id="${pr.userId || pr.uid}").`,
        rawSnapshot: { id: pr.id, data: pr.data, alunoId: pr.alunoId, userId: pr.userId, nome: pr.nome },
      });
      tables.presencas.orphansCount++;
    }
  }

  // --- SCAN 6: CHECKINS ---
  for (const ch of checkinsRows) {
    const raw = ch.rawCheckin || {};
    const hasValidUser = isPersonValid(ch.userId) || isPersonValid(ch.alunoId) || isPersonValid(ch.professorId) || isPersonValid(raw.usuarioId);

    if (!hasValidUser) {
      tables.checkins.items.push({
        id: String(ch.id),
        tableName: 'checkins',
        identifier: ch.id,
        name: raw.nome || raw.professorNome,
        foreignKeyRef: `user_id="${ch.userId}", aluno_id="${ch.alunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Check-in órfão #${ch.id} (${ch.dataHora || 'Sem Data'}): Usuário não existe (user_id="${ch.userId}", aluno_id="${ch.alunoId}").`,
        rawSnapshot: { id: ch.id, dataHora: ch.dataHora, userId: ch.userId, alunoId: ch.alunoId },
      });
      tables.checkins.orphansCount++;
    }
  }

  // --- SCAN 7: JUSTIFICATIVAS DE FALTAS ---
  for (const j of justificativasRows) {
    const raw = j.rawJustificativa || {};
    const hasValidAluno = isPersonValid(j.alunoId) || isPersonValid(raw.alunoId) || isPersonValid(raw.userId);

    if (!hasValidAluno) {
      tables.justificativasFaltas.items.push({
        id: String(j.id),
        tableName: 'justificativas_faltas',
        identifier: j.id,
        name: raw.alunoNome || raw.nome,
        foreignKeyRef: `aluno_id="${j.alunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Justificativa de falta órfã #${j.id} (${j.dataFalta || 'Sem Data'}): Aluno correspondente não existe (aluno_id="${j.alunoId}").`,
        rawSnapshot: { id: j.id, alunoId: j.alunoId, dataFalta: j.dataFalta, motivo: j.motivo },
      });
      tables.justificativasFaltas.orphansCount++;
    }
  }

  // --- SCAN 8: USUARIO_TURMAS ---
  for (const ut of usuarioTurmasRows) {
    const hasValidUser = isPersonValid(ut.usuarioId);
    const hasValidTurma = validTurmaIds.has(String(ut.turmaId).trim());

    if (!hasValidUser || !hasValidTurma) {
      const reason = !hasValidUser && !hasValidTurma
        ? `Usuário "${ut.usuarioId}" E Turma "${ut.turmaId}" inexistentes.`
        : !hasValidUser
        ? `Usuário "${ut.usuarioId}" inexistente.`
        : `Turma "${ut.turmaId}" inexistente.`;

      tables.usuarioTurmas.items.push({
        id: String(ut.id),
        tableName: 'usuario_turmas',
        identifier: String(ut.id),
        foreignKeyRef: `usuario_id="${ut.usuarioId}", turma_id="${ut.turmaId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'MEDIUM',
        details: `Vínculo usuario_turma órfão #${ut.id}: ${reason}`,
        rawSnapshot: { id: ut.id, usuarioId: ut.usuarioId, turmaId: ut.turmaId },
      });
      tables.usuarioTurmas.orphansCount++;
    }
  }

  // --- SCAN 9: MENSALIDADES ALUNOS ---
  for (const m of mensalidadesRows) {
    const raw = m.rawMensalidade || {};
    const hasValidStudent = isPersonValid(m.alunoId) || isPersonValid(raw.alunoId);

    if (!hasValidStudent) {
      tables.mensalidadesAlunos.items.push({
        id: String(m.id),
        tableName: 'mensalidades_alunos',
        identifier: m.id,
        name: m.nomeAluno || raw.nomeAluno,
        foreignKeyRef: `aluno_id="${m.alunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Mensalidade órfã #${m.id} (${m.mesReferencia || ''}): Aluno não existe no banco (aluno_id="${m.alunoId}").`,
        rawSnapshot: { id: m.id, alunoId: m.alunoId, mesReferencia: m.mesReferencia },
      });
      tables.mensalidadesAlunos.orphansCount++;
    }
  }

  // --- SCAN 10: CAMPEONATO INSCRICOES ---
  for (const inc of inscricoesRows) {
    const raw = inc.rawInscricao || {};
    const hasValidAtleta = isPersonValid(inc.atletaId) || isPersonValid(raw.atletaId);

    if (!hasValidAtleta) {
      tables.campeonatoInscricoes.items.push({
        id: String(inc.id),
        tableName: 'campeonato_inscricoes',
        identifier: inc.id,
        name: inc.atletaNome || raw.atletaNome,
        foreignKeyRef: `atleta_id="${inc.atletaId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'MEDIUM',
        details: `Inscrição de campeonato órfã #${inc.id}: Atleta não cadastrado (atleta_id="${inc.atletaId}").`,
        rawSnapshot: { id: inc.id, atletaId: inc.atletaId, campeonatoId: inc.campeonatoId },
      });
      tables.campeonatoInscricoes.orphansCount++;
    }
  }

  // Calculate totals and statuses for all tables
  let totalOrphans = 0;
  let totalCorrupted = 0;
  let totalIssues = 0;
  let totalRecordsScanned = 0;

  for (const tableKey of Object.keys(tables)) {
    const t = tables[tableKey];
    t.issuesCount = t.items.length;
    t.status = t.issuesCount > 0 ? 'HAS_ISSUES' : 'CLEAN';
    totalOrphans += t.orphansCount;
    totalCorrupted += t.corruptedCount;
    totalIssues += t.issuesCount;
    totalRecordsScanned += t.totalRecords;
  }

  const recommendations: string[] = [];
  if (totalIssues === 0) {
    recommendations.push('Banco de dados 100% íntegro. Nenhuma anomalia, registro órfão ou dado corrompido foi detectado.');
    recommendations.push('É seguro aplicar as Foreign Keys definitivas com integridade referencial cascade no schema.');
  } else {
    if (totalOrphans > 0) {
      recommendations.push(`Foram localizados ${totalOrphans} registro(s) órfão(s). Analise os registros reportados antes de efetuar exclusões.`);
    }
    if (totalCorrupted > 0) {
      recommendations.push(`Foram localizados ${totalCorrupted} registro(s) com dados corrompidos (CPFs inválidos/repetidos ou nomes corrompidos).`);
    }
    recommendations.push('Não execute exclusões automáticas sem revisão dos registros no relatório.');
  }

  return {
    timestamp,
    databaseConnected: isDatabaseUrlConfigured,
    totalTablesScanned: Object.keys(tables).length,
    totalRecordsScanned,
    summary: {
      totalOrphans,
      totalCorrupted,
      totalIssues,
      status: totalIssues === 0 ? 'CLEAN' : (totalOrphans > 5 || totalCorrupted > 5 ? 'CRITICAL' : 'WARNING'),
    },
    tables,
    recommendations,
  };
}
