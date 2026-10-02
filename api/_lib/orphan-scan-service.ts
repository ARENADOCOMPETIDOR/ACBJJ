import crypto from 'crypto';
import { db, ensureSchema, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { sql } from 'drizzle-orm';
import {
  discoverDatabaseTables,
  TableAuditCategory,
  AnomalySeverity,
  DiscoveredTableInfo,
} from './audit-catalog.js';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_NAME,
  isCanonicalMasterAdminUser,
  isEmbeddedMasterAdminProfessorReference,
  isMasterAdminReservedCpf,
} from './master-admin-guard.js';

export type ExtendedIssueType =
  | 'ORPHAN_NO_PARENT'
  | 'CORRUPTED_NAME'
  | 'CORRUPTED_CPF'
  | 'MISSING_MANDATORY_FIELD'
  | 'INVALID_JSON'
  | 'SUSPICIOUS_TEST_RECORD'
  | 'INVALID_FOREIGN_KEY'
  | 'BROKEN_RELATION'
  | 'DUPLICATE_STRONG_IDENTIFIER'
  | 'INCONSISTENT_STATUS'
  | 'INVALID_REFERENCE'
  | 'MISSING_CANONICAL_ID'
  | 'INCONSISTENT_ROLE'
  | 'INVALID_RELATIONAL_STATE';

export interface RelationalContext {
  brokenRelation: string;
  expectedParent: string;
  parentLookupValue?: string;
  explanation?: string;
}

export interface OrphanIssueItem {
  id: string;
  tableName: string;
  identifier?: string;
  name?: string;
  email?: string;
  cpf?: string;
  foreignKeyRef?: string;
  issueType: ExtendedIssueType;
  severity: AnomalySeverity;
  details: string;
  humanSummary?: string;
  relationalContext?: RelationalContext;
  probableCause?: string;
  probableImpact?: string;
  correctionGuidance?: string;
  rawSnapshot?: any;
}

export interface TableScanSummary {
  tableName: string;
  category?: TableAuditCategory;
  totalRecords: number;
  orphansCount: number;
  corruptedCount: number;
  issuesCount: number;
  status: 'CLEAN' | 'HAS_ISSUES';
  maxSeverity?: AnomalySeverity;
  items: OrphanIssueItem[];
}

export interface TableCategoryStats {
  critical: number;
  operational: number;
  auxiliary: number;
  logHistory: number;
  config: number;
  backup: number;
}

export interface RecognizedSpecialCase {
  type: 'MASTER_ADMIN_EMBEDDED_PROFESSOR' | 'MASTER_ADMIN_RESERVED_CPF' | string;
  identity: string;
  userId: number;
  uid: string;
  tableName: string;
  recordIdentifier?: string;
  reason: string;
  details?: string;
}

export interface OrphanScanReport {
  scanId: string;
  timestamp: string;
  databaseConnected: boolean;
  totalTablesScanned: number;
  totalRecordsScanned: number;
  discoveryMode: 'DYNAMIC_WITH_REGISTRY';
  scanDurationMs: number;
  tableCategories: TableCategoryStats;
  summary: {
    totalOrphans: number;
    totalCorrupted: number;
    totalIssues: number;
    status: 'CLEAN' | 'WARNING' | 'CRITICAL';
  };
  tables: Record<string, TableScanSummary>;
  recognizedSpecialCases?: RecognizedSpecialCase[];
  recommendations: string[];
}

export function isValidCPFChecksum(cpf: string): boolean {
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

const SEVERITY_WEIGHT: Record<AnomalySeverity, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

/**
 * Varredura completa de integridade referencial, detecção de órfãos e dados corrompidos.
 * Executa descoberta dinâmica de tabelas e classificação automática por categoria.
 */
export async function runOrphanScan(): Promise<OrphanScanReport> {
  const startTime = Date.now();
  const scanId = crypto.randomUUID ? crypto.randomUUID() : `scan-${Date.now()}`;
  const timestamp = new Date().toISOString();

  if (isDatabaseUrlConfigured) {
    await ensureSchema().catch(() => {});
  }

  // 1. Descoberta dinâmica de tabelas físicas no PostgreSQL
  const discoveredTables: DiscoveredTableInfo[] = await discoverDatabaseTables();

  const tables: Record<string, TableScanSummary> = {};
  const categoryStats: TableCategoryStats = {
    critical: 0,
    operational: 0,
    auxiliary: 0,
    logHistory: 0,
    config: 0,
    backup: 0,
  };

  for (const t of discoveredTables) {
    tables[t.tableName] = {
      tableName: t.tableName,
      category: t.category,
      totalRecords: 0,
      orphansCount: 0,
      corruptedCount: 0,
      issuesCount: 0,
      status: 'CLEAN',
      maxSeverity: 'LOW',
      items: [],
    };

    if (t.category === 'RELATIONAL_CRITICAL') categoryStats.critical++;
    else if (t.category === 'OPERATIONAL') categoryStats.operational++;
    else if (t.category === 'AUXILIARY') categoryStats.auxiliary++;
    else if (t.category === 'LOG_HISTORY') categoryStats.logHistory++;
    else if (t.category === 'CONFIG') categoryStats.config++;
    else if (t.category === 'BACKUP') categoryStats.backup++;
  }

  // 2. Coleta segura das entidades canônicas centrais
  let usersRows: any[] = [];
  let alunosRows: any[] = [];
  let professoresRows: any[] = [];
  let turmasRows: any[] = [];
  let carteirinhasRows: any[] = [];
  let presencasRows: any[] = [];
  let checkinsRows: any[] = [];
  let justificativasRows: any[] = [];
  let justificativasProfRows: any[] = [];
  let usuarioTurmasRows: any[] = [];
  let turmaProfessoresRows: any[] = [];
  let certificadosRows: any[] = [];
  let studentDocsRows: any[] = [];
  let studentDocFilesRows: any[] = [];
  let userDigitalDocsRows: any[] = [];
  let contratosOficiaisRows: any[] = [];
  let contratoAceitesRows: any[] = [];
  let digitalContractsRows: any[] = [];
  let provasEnviadasRows: any[] = [];
  let mensalidadesRows: any[] = [];
  let campeonatosRows: any[] = [];
  let campeonatoAdminsRows: any[] = [];
  let inscricoesRows: any[] = [];
  let metasAlunosRows: any[] = [];
  let historicoMedalhasRows: any[] = [];
  let resgatesRecompensasRows: any[] = [];

  if (isDatabaseUrlConfigured) {
    try { usersRows = await db.select().from(schema.users); } catch (e) {}
    try { alunosRows = await db.select().from(schema.alunos); } catch (e) {}
    try { professoresRows = await db.select().from(schema.professores); } catch (e) {}
    try { turmasRows = await db.select().from(schema.turmas); } catch (e) {}
    try { carteirinhasRows = await db.select().from(schema.carteirinhas); } catch (e) {}
    try { presencasRows = await db.select().from(schema.presencas); } catch (e) {}
    try { checkinsRows = await db.select().from(schema.checkins); } catch (e) {}
    try { justificativasRows = await db.select().from(schema.justificativasFaltas); } catch (e) {}
    try { justificativasProfRows = await db.select().from(schema.justificativasFaltasProfessor); } catch (e) {}
    try { usuarioTurmasRows = await db.select().from(schema.usuarioTurmas); } catch (e) {}
    try { turmaProfessoresRows = await db.select().from(schema.turmaProfessores); } catch (e) {}
    try { certificadosRows = await db.select().from(schema.certificados); } catch (e) {}
    try { studentDocsRows = await db.select().from(schema.studentDocuments); } catch (e) {}
    try { studentDocFilesRows = await db.select().from(schema.studentDocumentFiles); } catch (e) {}
    try { userDigitalDocsRows = await db.select().from(schema.userDigitalDocuments); } catch (e) {}
    try { contratosOficiaisRows = await db.select().from(schema.contratosOficiais); } catch (e) {}
    try { contratoAceitesRows = await db.select().from(schema.contratoAceites); } catch (e) {}
    try { digitalContractsRows = await db.select().from(schema.digitalContracts); } catch (e) {}
    try { provasEnviadasRows = await db.select().from(schema.provasEnviadas); } catch (e) {}
    try { mensalidadesRows = await db.select().from(schema.mensalidadesAlunos); } catch (e) {}
    try { campeonatosRows = await db.select().from(schema.campeonatos); } catch (e) {}
    try { campeonatoAdminsRows = await db.select().from(schema.campeonatoAdmins); } catch (e) {}
    try { inscricoesRows = await db.select().from(schema.campeonatoInscricoes); } catch (e) {}
    try { metasAlunosRows = await db.select().from(schema.metasAlunos); } catch (e) {}
    try { historicoMedalhasRows = await db.select().from(schema.historicoMedalhas); } catch (e) {}
    try { resgatesRecompensasRows = await db.select().from(schema.resgatesRecompensas); } catch (e) {}
  }

  // Preencher contagem das tabelas canônicas
  if (tables.users) tables.users.totalRecords = usersRows.length;
  if (tables.alunos) tables.alunos.totalRecords = alunosRows.length;
  if (tables.professores) tables.professores.totalRecords = professoresRows.length;
  if (tables.turmas) tables.turmas.totalRecords = turmasRows.length;
  if (tables.carteirinhas) tables.carteirinhas.totalRecords = carteirinhasRows.length;
  if (tables.presencas) tables.presencas.totalRecords = presencasRows.length;
  if (tables.checkins) tables.checkins.totalRecords = checkinsRows.length;
  if (tables.justificativas_faltas) tables.justificativas_faltas.totalRecords = justificativasRows.length;
  if (tables.justificativas_faltas_professor) tables.justificativas_faltas_professor.totalRecords = justificativasProfRows.length;
  if (tables.usuario_turmas) tables.usuario_turmas.totalRecords = usuarioTurmasRows.length;
  if (tables.turma_professores) tables.turma_professores.totalRecords = turmaProfessoresRows.length;
  if (tables.certificados) tables.certificados.totalRecords = certificadosRows.length;
  if (tables.student_documents) tables.student_documents.totalRecords = studentDocsRows.length;
  if (tables.student_document_files) tables.student_document_files.totalRecords = studentDocFilesRows.length;
  if (tables.user_digital_documents) tables.user_digital_documents.totalRecords = userDigitalDocsRows.length;
  if (tables.contratos_oficiais) tables.contratos_oficiais.totalRecords = contratosOficiaisRows.length;
  if (tables.contrato_aceites) tables.contrato_aceites.totalRecords = contratoAceitesRows.length;
  if (tables.digital_contracts) tables.digital_contracts.totalRecords = digitalContractsRows.length;
  if (tables.provas_enviadas) tables.provas_enviadas.totalRecords = provasEnviadasRows.length;
  if (tables.mensalidades_alunos) tables.mensalidades_alunos.totalRecords = mensalidadesRows.length;
  if (tables.campeonatos) tables.campeonatos.totalRecords = campeonatosRows.length;
  if (tables.campeonato_admins) tables.campeonato_admins.totalRecords = campeonatoAdminsRows.length;
  if (tables.campeonato_inscricoes) tables.campeonato_inscricoes.totalRecords = inscricoesRows.length;
  if (tables.metas_alunos) tables.metas_alunos.totalRecords = metasAlunosRows.length;
  if (tables.historico_medalhas) tables.historico_medalhas.totalRecords = historicoMedalhasRows.length;
  if (tables.resgates_recompensas) tables.resgates_recompensas.totalRecords = resgatesRecompensasRows.length;

  // 3. Contagem rápida para tabelas descobertas que ainda não foram consultadas
  if (isDatabaseUrlConfigured) {
    const countedTables = new Set([
      'users', 'alunos', 'professores', 'turmas', 'carteirinhas', 'presencas', 'checkins',
      'justificativas_faltas', 'justificativas_faltas_professor', 'usuario_turmas', 'turma_professores',
      'certificados', 'student_documents', 'student_document_files', 'user_digital_documents',
      'contratos_oficiais', 'contrato_aceites', 'digital_contracts', 'provas_enviadas',
      'mensalidades_alunos', 'campeonatos', 'campeonato_admins', 'campeonato_inscricoes', 'metas_alunos',
      'historico_medalhas', 'resgates_recompensas'
    ]);

    for (const dt of discoveredTables) {
      if (!countedTables.has(dt.tableName) && tables[dt.tableName]) {
        try {
          const res = await db.execute(sql.raw(`SELECT COUNT(*)::int AS count FROM "${dt.tableName}"`));
          const cnt = Number((res.rows?.[0] as any)?.count || 0);
          tables[dt.tableName].totalRecords = cnt;
        } catch (e) {
          tables[dt.tableName].totalRecords = 0;
        }
      }
    }
  }

  // 4. Mapeamento de índices canônicos para busca O(1)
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

  const validCampeonatoIds = new Set<string>();
  campeonatosRows.forEach((c) => {
    if (c.id != null) validCampeonatoIds.add(String(c.id).trim());
  });

  const validCampAdminIds = new Set<string>();
  const validCampAdminCpfs = new Set<string>();
  campeonatoAdminsRows.forEach((ca) => {
    if (ca.id != null) validCampAdminIds.add(String(ca.id).trim());
    if (ca.cpf) {
      const clean = String(ca.cpf).replace(/\D/g, '');
      if (clean.length === 11) validCampAdminCpfs.add(clean);
    }
  });

  const recognizedSpecialCases: RecognizedSpecialCase[] = [];

  const isUserValid = (ref?: string | number | null): boolean => {
    if (ref == null) return false;
    let str = String(ref).trim();
    if (!str) return false;
    if (validUserUids.has(str)) return true;
    const num = Number(str);
    if (!isNaN(num) && validUserDbIds.has(num)) return true;
    if (str.startsWith('user-')) {
      const sub = str.slice(5);
      if (validUserUids.has(sub)) return true;
      const subNum = Number(sub);
      if (!isNaN(subNum) && validUserDbIds.has(subNum)) return true;
    }
    return false;
  };

  const isAlunoValid = (ref?: string | number | null): boolean => {
    if (ref == null) return false;
    let str = String(ref).trim();
    if (!str) return false;
    if (validAlunoIds.has(str)) return true;
    if (validAlunoUserIds.has(str)) return true;
    if (str.startsWith('student-')) {
      const sub = str.slice(8);
      if (validAlunoIds.has(sub)) return true;
      if (validAlunoUserIds.has(sub)) return true;
    }
    if (str.startsWith('aluno-')) {
      const sub = str.slice(6);
      if (validAlunoIds.has(sub)) return true;
      if (validAlunoUserIds.has(sub)) return true;
    }
    return false;
  };

  const isPersonValid = (ref?: string | number | null): boolean => {
    if (ref == null) return false;
    const str = String(ref).trim();
    if (!str) return false;
    return isAlunoValid(str) || isUserValid(str);
  };

  const isProfessorValidNormal = (ref?: string | number | null): boolean => {
    if (ref == null) return false;
    const str = String(ref).trim();
    if (!str) return false;
    if (validProfIds.has(str)) return true;
    if (validProfUserIds.has(str)) return true;
    if (validUserUids.has(str)) return true;
    return false;
  };

  const isProfessorValid = (ref?: string | number | null): boolean => {
    if (isProfessorValidNormal(ref)) return true;
    if (isEmbeddedMasterAdminProfessorReference(ref, usersRows)) return true;
    return false;
  };

  const isTurmaValid = (ref?: string | number | null): boolean => {
    if (ref == null) return false;
    const str = String(ref).trim();
    if (!str) return false;
    return validTurmaIds.has(str);
  };

  // Helper para adicionar anomalias
  const addIssue = (tKey: string, issue: OrphanIssueItem) => {
    if (!tables[tKey]) {
      tables[tKey] = {
        tableName: tKey,
        totalRecords: 0,
        orphansCount: 0,
        corruptedCount: 0,
        issuesCount: 0,
        status: 'HAS_ISSUES',
        maxSeverity: issue.severity,
        items: [],
      };
    }
    tables[tKey].items.push(issue);

    if (
      issue.issueType === 'ORPHAN_NO_PARENT' ||
      issue.issueType === 'BROKEN_RELATION' ||
      issue.issueType === 'INVALID_FOREIGN_KEY'
    ) {
      tables[tKey].orphansCount++;
    } else if (
      issue.issueType === 'CORRUPTED_CPF' ||
      issue.issueType === 'CORRUPTED_NAME' ||
      issue.issueType === 'INVALID_JSON'
    ) {
      tables[tKey].corruptedCount++;
    }

    const currentMax = tables[tKey].maxSeverity || 'LOW';
    if (SEVERITY_WEIGHT[issue.severity] > SEVERITY_WEIGHT[currentMax]) {
      tables[tKey].maxSeverity = issue.severity;
    }
  };

  // --- SCAN 1: USERS ---
  const userCpfCounts = new Map<string, number>();
  usersRows.forEach((u) => {
    if (u.cpf) {
      const clean = String(u.cpf).replace(/\D/g, '');
      if (clean.length === 11) {
        // Exceção exclusiva do Master Admin: não contar '00000000000' em contagem de duplicidade comum
        const isMaster = isCanonicalMasterAdminUser(u);
        if (isMaster && clean === '00000000000') {
          // CPF reservado sistêmico da conta administradora
        } else {
          userCpfCounts.set(clean, (userCpfCounts.get(clean) || 0) + 1);
        }
      }
    }
  });

  for (const u of usersRows) {
    const raw = (u.rawUser as any) || {};
    const effectiveCpf = u.cpf || raw.cpf;
    const effectiveName = u.name || raw.nome || raw.name;
    const isMaster = isCanonicalMasterAdminUser(u);
    const cleanCpf = effectiveCpf ? String(effectiveCpf).replace(/\D/g, '') : '';
    const isMasterReservedCpf = isMaster && cleanCpf === '00000000000';

    if (isMasterReservedCpf) {
      recognizedSpecialCases.push({
        type: 'MASTER_ADMIN_RESERVED_CPF',
        identity: MASTER_ADMIN_NAME,
        userId: MASTER_ADMIN_USER_ID,
        uid: MASTER_ADMIN_UID,
        tableName: 'users',
        recordIdentifier: String(u.id),
        reason: 'Identificador reservado sistêmico da conta administradora Master Admin',
        details: `Usuário #${u.id} (${MASTER_ADMIN_NAME}): CPF reservado sistêmico 00000000000 reconhecido como válido para a conta administradora geral.`,
      });
    } else {
      const cpfCheck = checkCpfStatus(effectiveCpf);
      if (cpfCheck.isCorrupted) {
        addIssue('users', {
          id: `users-${u.id}-cpf`,
          tableName: 'users',
          identifier: u.uid || String(u.id),
          name: effectiveName,
          email: u.email,
          cpf: effectiveCpf,
          issueType: 'CORRUPTED_CPF',
          severity: 'HIGH',
          details: `Usuário #${u.id} (${effectiveName}): ${cpfCheck.reason}`,
          humanSummary: `O cadastro do usuário #${u.id} possui um CPF com formato inválido ou corrompido ("${effectiveCpf}"). Isso impede a validação de identidade e acesso ao sistema.`,
          probableCause: 'Cadastro efetuado sem máscara de validação de CPF ou digitação incorreta.',
          probableImpact: 'Bloqueio de login, falha na emissão de carteirinha e erro em checagens de unicidade.',
          correctionGuidance: 'Solicitar saneamento do CPF do usuário no módulo de administração ou via tela de perfil.',
          rawSnapshot: { id: u.id, uid: u.uid, name: effectiveName, cpf: effectiveCpf },
        });
      }
    }

    if (effectiveCpf && !isMasterReservedCpf) {
      const clean = String(effectiveCpf).replace(/\D/g, '');
      if (clean.length === 11 && (userCpfCounts.get(clean) || 0) > 1) {
        addIssue('users', {
          id: `users-${u.id}-dup-cpf`,
          tableName: 'users',
          identifier: u.uid || String(u.id),
          name: effectiveName,
          email: u.email,
          cpf: effectiveCpf,
          issueType: 'DUPLICATE_STRONG_IDENTIFIER',
          severity: 'CRITICAL',
          details: `Usuário #${u.id} compartilha o CPF ${effectiveCpf} com outro registro ativo em users.`,
          humanSummary: `Existe duplicidade de CPF forte no cadastro #${u.id}. Múltiplas contas cadastradas com o mesmo CPF violam a unicidade do sistema.`,
          probableCause: 'Criação de conta duplicada antes da implementação da constraint de unicidade estrita.',
          probableImpact: 'Conflito de autenticação, login direcionando para o perfil errado ou erro 409 em edições.',
          correctionGuidance: 'Identificar qual das contas é a principal e unificar históricos ou inativar o registro fantasma.',
          rawSnapshot: { id: u.id, uid: u.uid, name: effectiveName, cpf: effectiveCpf },
        });
      }
    }

    const nameCheck = checkNameStatus(effectiveName);
    if (nameCheck.isCorrupted) {
      addIssue('users', {
        id: `users-${u.id}-name`,
        tableName: 'users',
        identifier: u.uid || String(u.id),
        name: effectiveName,
        email: u.email,
        issueType: 'CORRUPTED_NAME',
        severity: 'HIGH',
        details: `Usuário #${u.id}: ${nameCheck.reason}`,
        humanSummary: `O nome do usuário #${u.id} está corrompido ou vazio.`,
        probableCause: 'Payload corrompido ou cadastro incompleto.',
        probableImpact: 'Exibição de "undefined" em relatórios e cabeçalhos.',
        correctionGuidance: 'Atualizar o nome canônico do usuário.',
        rawSnapshot: { id: u.id, uid: u.uid, name: effectiveName },
      });
    } else if (nameCheck.isSuspiciousTest) {
      addIssue('users', {
        id: `users-${u.id}-test`,
        tableName: 'users',
        identifier: u.uid || String(u.id),
        name: effectiveName,
        email: u.email,
        issueType: 'SUSPICIOUS_TEST_RECORD',
        severity: 'LOW',
        details: `Usuário #${u.id}: ${nameCheck.reason}`,
        humanSummary: `O usuário #${u.id} aparenta ser um cadastro de teste ("${effectiveName}").`,
        probableCause: 'Massa de testes de desenvolvimento mantida no banco.',
        probableImpact: 'Poluição visual nas listagens operacionais.',
        correctionGuidance: 'Revisar se o registro de teste pode ser arquivado ou inativado.',
        rawSnapshot: { id: u.id, uid: u.uid, name: effectiveName },
      });
    }
  }

  // --- SCAN 2: ALUNOS ---
  for (const a of alunosRows) {
    const raw = (a.rawStudent as any) || {};
    const effectiveCpf = a.cpf || raw.cpf;
    const effectiveName = a.nome || raw.nome;

    if (a.userId && a.userId.trim() !== '') {
      if (!isUserValid(a.userId)) {
        addIssue('alunos', {
          id: `alunos-${a.id}-orphan`,
          tableName: 'alunos',
          identifier: a.id,
          name: effectiveName,
          email: a.email,
          cpf: effectiveCpf,
          foreignKeyRef: `user_id="${a.userId}"`,
          issueType: 'ORPHAN_NO_PARENT',
          severity: 'HIGH',
          details: `Aluno #${a.id} (${effectiveName}) aponta para user_id="${a.userId}" que não existe na tabela users.`,
          humanSummary: `O aluno #${a.id} está vinculado a um usuário mestre inexistente (user_id="${a.userId}").`,
          relationalContext: {
            brokenRelation: 'alunos.user_id',
            expectedParent: 'users.uid',
            parentLookupValue: a.userId,
            explanation: `O UID "${a.userId}" foi excluído ou gerado com chave inconsistente.`,
          },
          probableCause: 'Usuário foi excluído diretamente sem cascata para a tabela de alunos, ou cadastrado sem sincronização.',
          probableImpact: 'O aluno não consegue autenticar no app nem sincronizar histórico de treinos com o painel.',
          correctionGuidance: 'Vincular o aluno a uma conta válida em users ou limpar a foreign key órfã preservando o aluno.',
          rawSnapshot: { id: a.id, userId: a.userId, nome: effectiveName },
        });
      }
    }

    const cpfCheck = checkCpfStatus(effectiveCpf);
    if (cpfCheck.isCorrupted) {
      addIssue('alunos', {
        id: `alunos-${a.id}-cpf`,
        tableName: 'alunos',
        identifier: a.id,
        name: effectiveName,
        email: a.email,
        cpf: effectiveCpf,
        issueType: 'CORRUPTED_CPF',
        severity: 'HIGH',
        details: `Aluno #${a.id} (${effectiveName}): ${cpfCheck.reason}`,
        humanSummary: `O cadastro do aluno #${a.id} possui um CPF com formato inválido ("${effectiveCpf}").`,
        probableCause: 'Inserção manual de documento sem máscara.',
        probableImpact: 'Impossibilita confirmação no terminal presencial e em campeonatos.',
        correctionGuidance: 'Corrigir o CPF do aluno pelo módulo de alunos.',
        rawSnapshot: { id: a.id, nome: effectiveName, cpf: effectiveCpf },
      });
    }

    const nameCheck = checkNameStatus(effectiveName);
    if (nameCheck.isCorrupted) {
      addIssue('alunos', {
        id: `alunos-${a.id}-name`,
        tableName: 'alunos',
        identifier: a.id,
        name: effectiveName,
        issueType: 'CORRUPTED_NAME',
        severity: 'HIGH',
        details: `Aluno #${a.id}: ${nameCheck.reason}`,
        humanSummary: `O nome do aluno #${a.id} está corrompido ou vazio.`,
        probableCause: 'Payload corrompido em rota de importação.',
        probableImpact: 'Listagens do professor com campos vazios.',
        correctionGuidance: 'Preencher o nome real do atleta.',
        rawSnapshot: { id: a.id, nome: effectiveName },
      });
    } else if (nameCheck.isSuspiciousTest) {
      addIssue('alunos', {
        id: `alunos-${a.id}-test`,
        tableName: 'alunos',
        identifier: a.id,
        name: effectiveName,
        issueType: 'SUSPICIOUS_TEST_RECORD',
        severity: 'LOW',
        details: `Aluno #${a.id}: ${nameCheck.reason}`,
        humanSummary: `Aluno #${a.id} aparenta ser um cadastro de teste ("${effectiveName}").`,
        probableCause: 'Massa de teste criada para homologação.',
        probableImpact: 'Altera métricas de quantidade de alunos ativos.',
        correctionGuidance: 'Remover ou inativar cadastro de teste.',
        rawSnapshot: { id: a.id, nome: effectiveName },
      });
    }
  }

  // --- SCAN 3: PROFESSORES ---
  for (const p of professoresRows) {
    const raw = (p.rawProfessor as any) || {};
    const effectiveName = p.nome || raw.nome;

    if (p.userId && p.userId.trim() !== '') {
      if (!isUserValid(p.userId)) {
        addIssue('professores', {
          id: `prof-${p.id}-orphan`,
          tableName: 'professores',
          identifier: p.id,
          name: effectiveName,
          foreignKeyRef: `user_id="${p.userId}"`,
          issueType: 'ORPHAN_NO_PARENT',
          severity: 'HIGH',
          details: `Professor #${p.id} (${effectiveName}) aponta para user_id="${p.userId}" inexistente em users.`,
          humanSummary: `O professor #${p.id} está vinculado a um usuário inexistente (user_id="${p.userId}").`,
          relationalContext: {
            brokenRelation: 'professores.user_id',
            expectedParent: 'users.uid',
            parentLookupValue: p.userId,
            explanation: 'Conta de acesso em users foi desvinculada ou excluída.',
          },
          probableCause: 'Usuário mestre de login excluído ou ID alterado.',
          probableImpact: 'Professor não consegue acessar seu painel pedagógico.',
          correctionGuidance: 'Associar o registro do professor ao usuário correspondente.',
          rawSnapshot: { id: p.id, userId: p.userId, nome: effectiveName },
        });
      }
    }

    const nameCheck = checkNameStatus(effectiveName);
    if (nameCheck.isCorrupted) {
      addIssue('professores', {
        id: `prof-${p.id}-name`,
        tableName: 'professores',
        identifier: p.id,
        name: effectiveName,
        issueType: 'CORRUPTED_NAME',
        severity: 'HIGH',
        details: `Professor #${p.id}: ${nameCheck.reason}`,
        humanSummary: `O nome do professor #${p.id} está corrompido.`,
        probableCause: 'Dado corrompido na criação.',
        probableImpact: 'Turmas exibem instrutor sem nome.',
        correctionGuidance: 'Atualizar cadastro do professor.',
        rawSnapshot: { id: p.id, nome: effectiveName },
      });
    }
  }

  // --- SCAN 4: TURMAS ---
  for (const t of turmasRows) {
    if (t.professorId && t.professorId.trim() !== '') {
      const isMasterProf = isEmbeddedMasterAdminProfessorReference(t.professorId, usersRows);
      if (isMasterProf) {
        recognizedSpecialCases.push({
          type: 'MASTER_ADMIN_EMBEDDED_PROFESSOR',
          identity: MASTER_ADMIN_NAME,
          userId: MASTER_ADMIN_USER_ID,
          uid: MASTER_ADMIN_UID,
          tableName: 'turmas',
          recordIdentifier: t.id,
          reason: 'Professor embutido na conta administrativa Master Admin',
          details: `Turma #${t.id} (${t.nome}): professor_id="${t.professorId}" reconhecido como Master Admin YURI CRUZ (conta administrativa com papel docente embutido).`,
        });
      } else if (!isProfessorValid(t.professorId)) {
        addIssue('turmas', {
          id: `turmas-${t.id}-prof`,
          tableName: 'turmas',
          identifier: t.id,
          name: t.nome,
          foreignKeyRef: `professor_id="${t.professorId}"`,
          issueType: 'BROKEN_RELATION',
          severity: 'MEDIUM',
          details: `Turma #${t.id} (${t.nome}) possui professor_id="${t.professorId}" não localizado em professores/users.`,
          humanSummary: `A turma #${t.id} tem como responsável um professor cujo ID não existe no corpo docente.`,
          relationalContext: {
            brokenRelation: 'turmas.professor_id',
            expectedParent: 'professores.id / users.uid',
            parentLookupValue: t.professorId,
            explanation: 'O professor responsável foi excluído ou o ID está desatualizado.',
          },
          probableCause: 'Exclusão do professor sem reatribuição da turma.',
          probableImpact: 'Nenhum professor recebe permissão para homologar presenças dessa turma.',
          correctionGuidance: 'Atribuir um novo professor responsável na edição da turma.',
          rawSnapshot: { id: t.id, nome: t.nome, professorId: t.professorId },
        });
      }
    }
  }

  // --- SCAN 5: USUARIO_TURMAS (N:N) ---
  const seenUsuarioTurmaPairs = new Set<string>();
  for (const ut of usuarioTurmasRows) {
    const userValid = isUserValid(ut.usuarioId) || isAlunoValid(ut.usuarioId);
    const turmaValid = isTurmaValid(ut.turmaId);
    const pairKey = `${ut.usuarioId}-${ut.turmaId}`;

    if (seenUsuarioTurmaPairs.has(pairKey)) {
      addIssue('usuario_turmas', {
        id: `ut-${ut.id}-dup`,
        tableName: 'usuario_turmas',
        identifier: String(ut.id),
        foreignKeyRef: `usuario_id="${ut.usuarioId}", turma_id="${ut.turmaId}"`,
        issueType: 'DUPLICATE_STRONG_IDENTIFIER',
        severity: 'MEDIUM',
        details: `Vínculo usuario_turmas duplicado #${ut.id}: Usuário ${ut.usuarioId} já possui matrícula ativa na turma ${ut.turmaId}.`,
        humanSummary: `Matrícula duplicada: o usuário está vinculado mais de uma vez à mesma turma.`,
        probableCause: 'Chamadas concorrentes ou ausência de constraint UNIQUE na tabela usuario_turmas.',
        probableImpact: 'Aluno listado em duplicidade no painel de chamada do professor.',
        correctionGuidance: 'Remover o registro duplicado na tabela usuario_turmas.',
        rawSnapshot: { id: ut.id, usuarioId: ut.usuarioId, turmaId: ut.turmaId },
      });
    }
    seenUsuarioTurmaPairs.add(pairKey);

    if (!userValid || !turmaValid) {
      let reason = '';
      if (!userValid && !turmaValid) reason = 'Usuário e Turma inexistentes no banco';
      else if (!userValid) reason = `Usuário (usuario_id="${ut.usuarioId}") não existe no banco`;
      else reason = `Turma (turma_id="${ut.turmaId}") não existe no banco`;

      addIssue('usuario_turmas', {
        id: `ut-${ut.id}-orphan`,
        tableName: 'usuario_turmas',
        identifier: String(ut.id),
        foreignKeyRef: `usuario_id="${ut.usuarioId}", turma_id="${ut.turmaId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Vínculo usuario_turma órfão #${ut.id}: ${reason}`,
        humanSummary: `Vínculo de matrícula órfão: ${reason}.`,
        relationalContext: {
          brokenRelation: !userValid ? 'usuario_turmas.usuario_id -> users.uid' : 'usuario_turmas.turma_id -> turmas.id',
          expectedParent: !userValid ? 'users' : 'turmas',
          parentLookupValue: !userValid ? ut.usuarioId : ut.turmaId,
          explanation: 'O usuário ou a turma foram excluídos sem a remoção correspondente na tabela associativa.',
        },
        probableCause: 'Exclusão direta de usuário ou turma sem limpeza transacional em usuario_turmas.',
        probableImpact: 'Registros fantasmas em consultas relacionais e contagens de vagas incorretas.',
        correctionGuidance: 'Excluir o vínculo órfão na tabela usuario_turmas.',
        rawSnapshot: { id: ut.id, usuarioId: ut.usuarioId, turmaId: ut.turmaId },
      });
    }
  }

  // --- SCAN 6: TURMA_PROFESSORES (N:N) ---
  for (const tp of turmaProfessoresRows) {
    const isMasterProf = isEmbeddedMasterAdminProfessorReference(tp.professorId, usersRows);
    const profValid = isMasterProf || isProfessorValid(tp.professorId);
    const turmaValid = isTurmaValid(tp.turmaId);

    if (isMasterProf && turmaValid) {
      recognizedSpecialCases.push({
        type: 'MASTER_ADMIN_EMBEDDED_PROFESSOR',
        identity: MASTER_ADMIN_NAME,
        userId: MASTER_ADMIN_USER_ID,
        uid: MASTER_ADMIN_UID,
        tableName: 'turma_professores',
        recordIdentifier: String(tp.id),
        reason: 'Professor embutido na conta administrativa Master Admin',
        details: `Vínculo docente N:N #${tp.id} (Turma #${tp.turmaId}): professor_id="${tp.professorId}" reconhecido como Master Admin YURI CRUZ (docente embutido).`,
      });
    }

    if (!profValid || !turmaValid) {
      let reason = '';
      if (!profValid && !turmaValid) reason = 'Professor e Turma inexistentes';
      else if (!profValid) reason = `Professor #${tp.professorId} inexistente`;
      else reason = `Turma #${tp.turmaId} inexistente`;

      addIssue('turma_professores', {
        id: `tp-${tp.id}-orphan`,
        tableName: 'turma_professores',
        identifier: String(tp.id),
        foreignKeyRef: `professor_id="${tp.professorId}", turma_id="${tp.turmaId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Vínculo turma_professores órfão #${tp.id}: ${reason}`,
        humanSummary: `Vínculo docente órfão: ${reason}.`,
        relationalContext: {
          brokenRelation: !profValid ? 'turma_professores.professor_id -> professores.id' : 'turma_professores.turma_id -> turmas.id',
          expectedParent: !profValid ? 'professores' : 'turmas',
          parentLookupValue: !profValid ? tp.professorId : tp.turmaId,
        },
        probableCause: 'Exclusão de turma ou professor sem limpeza da tabela N:N.',
        probableImpact: 'Inconsistência de permissões e relatórios de docentes.',
        correctionGuidance: 'Remover o vínculo órfão em turma_professores.',
        rawSnapshot: { id: tp.id, turmaId: tp.turmaId, professorId: tp.professorId },
      });
    }
  }

  // --- SCAN 7: CARTEIRINHAS ---
  for (const c of carteirinhasRows) {
    const raw = (c.rawCarteirinha as any) || {};
    const refUserId = c.userId || raw.userId;
    const refAlunoId = c.alunoId || raw.alunoId;
    const refEntityId = c.entityId || raw.entityId;
    const hasValidParent = isPersonValid(refUserId) || isPersonValid(refAlunoId) || isPersonValid(refEntityId);

    if (!hasValidParent) {
      addIssue('carteirinhas', {
        id: `cart-${c.id}-orphan`,
        tableName: 'carteirinhas',
        identifier: c.id,
        name: c.nome || raw.nome,
        foreignKeyRef: `user_id="${refUserId}", aluno_id="${refAlunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Carteirinha órfã #${c.id}: Titular não localizado em users nem em alunos (user_id="${refUserId}", aluno_id="${refAlunoId}").`,
        humanSummary: `A carteirinha digital #${c.id} aponta para um usuário/aluno que não existe no banco.`,
        relationalContext: {
          brokenRelation: 'carteirinhas.user_id / aluno_id',
          expectedParent: 'users.uid ou alunos.id',
          parentLookupValue: refUserId || refAlunoId,
          explanation: 'O usuário dono da carteirinha foi excluído do sistema.',
        },
        probableCause: 'Exclusão do aluno/usuário sem cascata para a tabela de carteirinhas.',
        probableImpact: 'Carteirinha inválida no terminal da catraca/portaria física.',
        correctionGuidance: 'Remover o registro órfão de carteirinha ou revinculá-lo.',
        rawSnapshot: { id: c.id, userId: refUserId, alunoId: refAlunoId, nome: c.nome },
      });
    }
  }

  // --- SCAN 8: CHECKINS ---
  for (const ck of checkinsRows) {
    const raw = (ck.rawCheckin as any) || {};
    const refAlunoId = ck.alunoId || raw.alunoId || raw.studentId;
    const refUserId = ck.userId || raw.userId;
    const hasValidPerson = isPersonValid(refAlunoId) || isPersonValid(refUserId);

    if (!hasValidPerson) {
      addIssue('checkins', {
        id: `checkin-${ck.id}-orphan`,
        tableName: 'checkins',
        identifier: ck.id,
        name: ck.alunoNome || raw.alunoNome || raw.nome,
        foreignKeyRef: `aluno_id="${refAlunoId}", user_id="${refUserId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Check-in órfão #${ck.id}: Aluno/usuário não localizado (aluno_id="${refAlunoId}", user_id="${refUserId}").`,
        humanSummary: `Check-in #${ck.id} registrado para um atleta não cadastrado no banco.`,
        relationalContext: {
          brokenRelation: 'checkins.aluno_id -> alunos.id',
          expectedParent: 'alunos',
          parentLookupValue: refAlunoId || refUserId,
        },
        probableCause: 'Exclusão de atleta do banco sem apagar seu histórico de check-ins.',
        probableImpact: 'Registros fantasmas no ranking de presença.',
        correctionGuidance: 'Remover o check-in órfão ou associar ao aluno correto.',
        rawSnapshot: { id: ck.id, alunoId: refAlunoId, data: ck.dataCheckin || raw.dataCheckin },
      });
    }
  }

  // --- SCAN 9: PRESENCAS ---
  for (const pr of presencasRows) {
    const raw = (pr.rawPresenca as any) || {};
    const isProfPresence =
      pr.tipo === 'professor' ||
      pr.tipo === 'instrutor' ||
      (pr.id && String(pr.id).startsWith('pres-prof-'));

    let hasValidParent = false;
    let expectedParentDesc = 'alunos';
    let brokenRelationDesc = 'presencas.aluno_id -> alunos.id';
    let lookupVal: any = pr.alunoId;

    if (isProfPresence) {
      expectedParentDesc = 'users ou professores';
      brokenRelationDesc = 'presencas.user_id/uid -> users.uid/id';
      lookupVal = pr.userId || pr.uid || raw.userId || raw.uid;
      hasValidParent = isProfessorValid(lookupVal) || isPersonValid(lookupVal);
    } else {
      lookupVal = pr.alunoId || raw.alunoId || pr.userId || raw.userId;
      hasValidParent = isPersonValid(lookupVal);
    }

    if (!hasValidParent) {
      addIssue('presencas', {
        id: `presenca-${pr.id}-orphan`,
        tableName: 'presencas',
        identifier: pr.id,
        foreignKeyRef: isProfPresence
          ? `user_id="${pr.userId}", uid="${pr.uid}"`
          : `aluno_id="${pr.alunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: isProfPresence
          ? `Presença docente órfã #${pr.id}: Professor/instrutor não localizado no banco (user_id="${pr.userId}", uid="${pr.uid}").`
          : `Presença órfã #${pr.id}: Aluno inexistente no banco (aluno_id="${pr.alunoId}").`,
        humanSummary: isProfPresence
          ? `Presença computada para um professor/instrutor que não consta no banco de dados.`
          : `Presença computada para um aluno que não consta no banco de dados.`,
        relationalContext: {
          brokenRelation: brokenRelationDesc,
          expectedParent: expectedParentDesc,
          parentLookupValue: lookupVal,
        },
        probableCause: isProfPresence
          ? 'Professor/instrutor excluído sem cascata para a tabela presencas.'
          : 'Aluno excluído sem cascata para a tabela presencas.',
        probableImpact: 'Contagem incorreta de frequência geral da academia.',
        correctionGuidance: 'Remover o registro órfão em presencas ou associar ao docente correto.',
        rawSnapshot: { id: pr.id, alunoId: pr.alunoId, userId: pr.userId, data: pr.data },
      });
    }
  }

  // --- SCAN 10: JUSTIFICATIVAS DE FALTAS ---
  for (const j of justificativasRows) {
    const raw = (j.rawJustificativa as any) || {};
    const refAlunoId = j.alunoId || raw.alunoId;
    const hasValidStudent = isPersonValid(refAlunoId);

    if (!hasValidStudent) {
      addIssue('justificativas_faltas', {
        id: `just-${j.id}-orphan`,
        tableName: 'justificativas_faltas',
        identifier: j.id,
        name: j.alunoNome || raw.alunoNome,
        foreignKeyRef: `aluno_id="${refAlunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Justificativa órfã #${j.id}: Aluno inexistente no banco (aluno_id="${refAlunoId}").`,
        humanSummary: `Justificativa de falta apontando para um aluno não cadastrado.`,
        relationalContext: {
          brokenRelation: 'justificativas_faltas.aluno_id -> alunos.id',
          expectedParent: 'alunos',
          parentLookupValue: refAlunoId,
        },
        probableCause: 'Exclusão do aluno mantendo registros de justificativas pendentes.',
        probableImpact: 'Item fantasma na fila de aprovação de justificativas.',
        correctionGuidance: 'Excluir a justificativa órfã.',
        rawSnapshot: { id: j.id, alunoId: refAlunoId, dataFalta: j.dataFalta },
      });
    }
  }

  // --- SCAN 11: CERTIFICADOS ---
  for (const cert of certificadosRows) {
    const raw = (cert.rawCertificado as any) || {};
    const refAlunoId = cert.alunoId || raw.alunoId;
    const refUserId = cert.userId || raw.userId;
    const hasValid = isPersonValid(refAlunoId) || isPersonValid(refUserId);

    if (!hasValid) {
      addIssue('certificados', {
        id: `cert-${cert.id}-orphan`,
        tableName: 'certificados',
        identifier: cert.id,
        name: cert.alunoNome || raw.alunoNome,
        foreignKeyRef: `aluno_id="${refAlunoId}", user_id="${refUserId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Certificado órfão #${cert.id}: Aluno/usuário não existe no banco (aluno_id="${refAlunoId}").`,
        humanSummary: `Certificado oficial emitido para um atleta cujo registro não existe no banco.`,
        relationalContext: {
          brokenRelation: 'certificados.aluno_id -> alunos.id',
          expectedParent: 'alunos',
          parentLookupValue: refAlunoId || refUserId,
        },
        probableCause: 'Aluno desativado/excluído sem arquivamento do certificado.',
        probableImpact: 'Falha na validação do QR Code do certificado.',
        correctionGuidance: 'Vincular ao ID canônico correto do atleta.',
        rawSnapshot: { id: cert.id, alunoId: refAlunoId, faixa: cert.faixa },
      });
    }
  }

  // --- SCAN 12: MENSALIDADES ALUNOS ---
  for (const m of mensalidadesRows) {
    const raw = (m.rawMensalidade as any) || {};
    const hasValidStudent = isPersonValid(m.alunoId) || isPersonValid(raw.alunoId);

    if (!hasValidStudent) {
      addIssue('mensalidades_alunos', {
        id: `mens-${m.id}-orphan`,
        tableName: 'mensalidades_alunos',
        identifier: m.id,
        name: m.nomeAluno || raw.nomeAluno,
        foreignKeyRef: `aluno_id="${m.alunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Mensalidade órfã #${m.id} (${m.mesReferencia || ''}): Aluno não existe no banco (aluno_id="${m.alunoId}").`,
        humanSummary: `Lançamento financeiro de mensalidade apontando para um aluno não cadastrado.`,
        relationalContext: {
          brokenRelation: 'mensalidades_alunos.aluno_id -> alunos.id',
          expectedParent: 'alunos',
          parentLookupValue: m.alunoId,
        },
        probableCause: 'Exclusão de aluno mantendo registros na tabela financeira.',
        probableImpact: 'Distorção do fluxo de caixa e relatórios financeiros por aluno.',
        correctionGuidance: 'Regularizar o vínculo do aluno ou arquivar o registro financeiro órfão.',
        rawSnapshot: { id: m.id, alunoId: m.alunoId, mesReferencia: m.mesReferencia },
      });
    }
  }

  // --- SCAN 13: CAMPEONATO INSCRICOES ---
  for (const inc of inscricoesRows) {
    const raw = (inc.rawInscricao as any) || {};
    const hasValidAtleta = isPersonValid(inc.atletaId) || isPersonValid(raw.atletaId);
    const hasValidCamp = !inc.campeonatoId || validCampeonatoIds.has(String(inc.campeonatoId).trim());

    if (!hasValidAtleta || !hasValidCamp) {
      const reason = !hasValidAtleta
        ? `Atleta não cadastrado (atleta_id="${inc.atletaId}")`
        : `Campeonato inexistente (campeonato_id="${inc.campeonatoId}")`;

      addIssue('campeonato_inscricoes', {
        id: `inc-${inc.id}-orphan`,
        tableName: 'campeonato_inscricoes',
        identifier: inc.id,
        name: inc.atletaNome || raw.atletaNome,
        foreignKeyRef: `atleta_id="${inc.atletaId}", campeonato_id="${inc.campeonatoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'MEDIUM',
        details: `Inscrição de campeonato órfã #${inc.id}: ${reason}.`,
        humanSummary: `Inscrição em campeonato inconsistente: ${reason}.`,
        relationalContext: {
          brokenRelation: !hasValidAtleta ? 'campeonato_inscricoes.atleta_id -> alunos.id' : 'campeonato_inscricoes.campeonato_id -> campeonatos.id',
          expectedParent: !hasValidAtleta ? 'alunos' : 'campeonatos',
          parentLookupValue: !hasValidAtleta ? inc.atletaId : inc.campeonatoId,
        },
        probableCause: 'Atleta ou campeonato excluído sem cancelamento da inscrição.',
        probableImpact: 'Inconsistência nas chaves de luta do campeonato.',
        correctionGuidance: 'Remover a inscrição órfã.',
        rawSnapshot: { id: inc.id, atletaId: inc.atletaId, campeonatoId: inc.campeonatoId },
      });
    }
  }

  // --- SCAN 14: DOCUMENTOS DE ALUNOS ---
  for (const doc of studentDocsRows) {
    if (doc.alunoId && !isPersonValid(doc.alunoId)) {
      addIssue('student_documents', {
        id: `doc-${doc.id}-orphan`,
        tableName: 'student_documents',
        identifier: doc.id,
        foreignKeyRef: `aluno_id="${doc.alunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'MEDIUM',
        details: `Documento de aluno órfão #${doc.id}: Aluno inexistente (aluno_id="${doc.alunoId}").`,
        humanSummary: `Documento cadastrado pertencente a um aluno inexistente.`,
        relationalContext: {
          brokenRelation: 'student_documents.aluno_id -> alunos.id',
          expectedParent: 'alunos',
          parentLookupValue: doc.alunoId,
        },
        probableCause: 'Aluno removido sem limpeza de documentos.',
        probableImpact: 'Espaço em disco ocupado sem vínculo de titular.',
        correctionGuidance: 'Excluir o registro de documento órfão.',
        rawSnapshot: { id: doc.id, alunoId: doc.alunoId },
      });
    }
  }

  // --- SCAN 15: CONTRATOS ACEITES ---
  for (const ca of contratoAceitesRows) {
    const raw = (ca.rawAceite as any) || {};
    const isCampAdmin =
      ca.subjectType === 'campeonato_admin' ||
      raw.subjectType === 'campeonato_admin' ||
      Boolean(ca.campeonatoAdminId) ||
      Boolean(raw.campeonatoAdminId) ||
      String(ca.subjectUserId || '').startsWith('camp_admin_') ||
      String(ca.userId || '').startsWith('camp_admin_');

    if (isCampAdmin) {
      const campAdminId = ca.campeonatoAdminId || ca.subjectUserId || raw.campeonatoAdminId || ca.userId;
      const rawCpf = raw.organizadorCpf || raw.subjectCpf || raw.usuarioCpf || raw.cpf;
      const cleanCpf = rawCpf ? String(rawCpf).replace(/\D/g, '') : '';
      const hasValidCampAdmin =
        (campAdminId && validCampAdminIds.has(String(campAdminId).trim())) ||
        (cleanCpf && validCampAdminCpfs.has(cleanCpf));

      if (!hasValidCampAdmin) {
        addIssue('contrato_aceites', {
          id: `ca-${ca.id}-orphan`,
          tableName: 'contrato_aceites',
          identifier: ca.id,
          foreignKeyRef: `campeonato_admin_id="${campAdminId}"`,
          issueType: 'ORPHAN_NO_PARENT',
          severity: 'HIGH',
          details: `Aceite de contrato #${ca.id}: Administrador de campeonato signatário não localizado no banco.`,
          humanSummary: `Termo de aceite eletrônico com organizador não cadastrado.`,
          relationalContext: {
            brokenRelation: 'contrato_aceites.campeonato_admin_id -> campeonato_admins.id',
            expectedParent: 'campeonato_admins',
            parentLookupValue: campAdminId,
          },
          probableCause: 'Organizador excluído ou reprovado após o aceite.',
          probableImpact: 'Insegurança jurídica de termos de responsabilidade do organizador.',
          correctionGuidance: 'Verificar se o organizador pode ser recuperado por CPF.',
          rawSnapshot: { id: ca.id, campeonatoAdminId: campAdminId },
        });
      }
      continue;
    }

    const refUserId = ca.userId || raw.userId || raw.usuarioId;
    const refAlunoId = ca.alunoId || raw.alunoId;
    const rawCpf = raw.usuarioCpf || raw.cpf;
    const cleanCpf = rawCpf ? String(rawCpf).replace(/\D/g, '') : '';
    const hasCpfMatch = cleanCpf && cleanCpf.length === 11 && (validUserCpfs.has(cleanCpf) || validAlunoCpfs.has(cleanCpf));
    const hasValidParent = isPersonValid(refUserId) || isPersonValid(refAlunoId) || hasCpfMatch;

    if (refUserId && !hasValidParent) {
      addIssue('contrato_aceites', {
        id: `ca-${ca.id}-orphan`,
        tableName: 'contrato_aceites',
        identifier: ca.id,
        foreignKeyRef: `user_id="${refUserId}", aluno_id="${refAlunoId}"`,
        issueType: 'ORPHAN_NO_PARENT',
        severity: 'HIGH',
        details: `Aceite de contrato órfão #${ca.id}: Usuário/aluno signatário não localizado no banco.`,
        humanSummary: `Termo de aceite eletrônico com titular não cadastrado.`,
        relationalContext: {
          brokenRelation: 'contrato_aceites.user_id -> users.uid',
          expectedParent: 'users',
          parentLookupValue: refUserId || refAlunoId,
        },
        probableCause: 'Usuário desativado ou deletado após o aceite.',
        probableImpact: 'Insegurança jurídica de termos de responsabilidade.',
        correctionGuidance: 'Verificar se o titular pode ser recuperado por CPF.',
        rawSnapshot: { id: ca.id, userId: refUserId, alunoId: refAlunoId },
      });
    }
  }

  // 5. Ordenação inteligente dos itens dentro de cada tabela (por severidade)
  for (const tKey of Object.keys(tables)) {
    const t = tables[tKey];
    t.issuesCount = t.items.length;
    t.status = t.issuesCount > 0 ? 'HAS_ISSUES' : 'CLEAN';

    // Ordenar itens: CRITICAL > HIGH > MEDIUM > LOW
    t.items.sort((a, b) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity]);
  }

  // 6. Ordenação inteligente das tabelas no relatório:
  // Primeiro as tabelas que têm problemas (ordenadas por maxSeverity descendente e issuesCount descendente),
  // depois as tabelas limpas (com tabelas críticas no topo).
  const sortedTableKeys = Object.keys(tables).sort((a, b) => {
    const tA = tables[a];
    const tB = tables[b];

    const hasIssuesA = tA.issuesCount > 0 ? 1 : 0;
    const hasIssuesB = tB.issuesCount > 0 ? 1 : 0;

    if (hasIssuesA !== hasIssuesB) return hasIssuesB - hasIssuesA;

    if (hasIssuesA === 1) {
      const wA = SEVERITY_WEIGHT[tA.maxSeverity || 'LOW'];
      const wB = SEVERITY_WEIGHT[tB.maxSeverity || 'LOW'];
      if (wA !== wB) return wB - wA;
      return tB.issuesCount - tA.issuesCount;
    }

    // Se ambas estão limpas: RELATIONAL_CRITICAL primeiro
    const catPriority = (cat?: TableAuditCategory) => {
      if (cat === 'RELATIONAL_CRITICAL') return 5;
      if (cat === 'OPERATIONAL') return 4;
      if (cat === 'AUXILIARY') return 3;
      if (cat === 'LOG_HISTORY') return 2;
      return 1;
    };
    return catPriority(tB.category) - catPriority(tA.category);
  });

  const sortedTables: Record<string, TableScanSummary> = {};
  let totalOrphans = 0;
  let totalCorrupted = 0;
  let totalIssues = 0;
  let totalRecordsScanned = 0;

  for (const k of sortedTableKeys) {
    const t = tables[k];
    sortedTables[k] = t;
    totalOrphans += t.orphansCount;
    totalCorrupted += t.corruptedCount;
    totalIssues += t.issuesCount;
    totalRecordsScanned += t.totalRecords;
  }

  const recommendations: string[] = [];
  if (totalIssues === 0) {
    recommendations.push('Banco de dados 100% íntegro. Nenhuma anomalia, registro órfão ou dado corrompido foi detectado em nenhuma das tabelas.');
    recommendations.push('É seguro manter as Foreign Keys definitivas com integridade referencial cascade no schema.');
  } else {
    if (totalOrphans > 0) {
      recommendations.push(`Foram localizados ${totalOrphans} registro(s) órfão(s). Utilize o módulo "Inteligência Artificial para Correção" para gerar o prompt de correção de código e saneamento.`);
    }
    if (totalCorrupted > 0) {
      recommendations.push(`Foram localizados ${totalCorrupted} registro(s) com dados corrompidos (CPFs inválidos/repetidos ou nomes corrompidos).`);
    }
    recommendations.push('Lembre-se: o diagnóstico é estritamente somente-leitura. O AI Studio deve implementar a correção no código para evitar reincidência antes de qualquer limpeza de dados.');
  }

  if (recognizedSpecialCases.length > 0) {
    const profCount = recognizedSpecialCases.filter((c) => c.type === 'MASTER_ADMIN_EMBEDDED_PROFESSOR').length;
    const cpfCount = recognizedSpecialCases.filter((c) => c.type === 'MASTER_ADMIN_RESERVED_CPF').length;
    const details: string[] = [];
    if (profCount > 0) details.push(`${profCount} vínculo(s) docente(s) de turmas`);
    if (cpfCount > 0) details.push(`CPF reservado sistêmico`);
    recommendations.push(
      `Regra arquitetural canônica reconhecida: Master Admin YURI CRUZ (ID ${MASTER_ADMIN_USER_ID}, UID ${MASTER_ADMIN_UID}) validado com sucesso (${details.join(', ')}). Excluído de falsos positivos de órfãos e corrupção.`
    );
  }

  const scanDurationMs = Date.now() - startTime;

  return {
    scanId,
    timestamp,
    databaseConnected: isDatabaseUrlConfigured,
    totalTablesScanned: Object.keys(sortedTables).length,
    totalRecordsScanned,
    discoveryMode: 'DYNAMIC_WITH_REGISTRY',
    scanDurationMs,
    tableCategories: categoryStats,
    summary: {
      totalOrphans,
      totalCorrupted,
      totalIssues,
      status: totalIssues === 0 ? 'CLEAN' : (totalOrphans > 5 || totalCorrupted > 5 ? 'CRITICAL' : 'WARNING'),
    },
    tables: sortedTables,
    recognizedSpecialCases,
    recommendations,
  };
}
