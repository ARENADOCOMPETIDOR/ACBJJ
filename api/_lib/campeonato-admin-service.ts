// [ACBJJ Oficial] Serviço de Governança, Autenticação e Autorização de Administradores de Campeonatos (Terceiros)
import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { db, pool, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, and, or, sql } from 'drizzle-orm';
import { isStrictAdmin } from './auth.js';

export interface CampeonatoAdminRecord {
  id: string;
  cpf: string;
  nome: string;
  email: string;
  telefone?: string | null;
  dataNascimento?: string | null;
  projetoNome?: string | null;
  senhaHash: string;
  senhaSalt?: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado' | 'bloqueado' | 'inativo';
  limiteCampeonatos: number;
  token?: string | null;
  pixKey?: string | null;
  motivoRejeicao?: string | null;
  motivoBloqueio?: string | null;
  resetStatus?: string | null;
  resetToken?: string | null;
  resetTokenExpiresAt?: Date | null;
  aprovadoPor?: string | null;
  aprovadoEm?: Date | null;
  rawAdmin?: any;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface CampeonatoAdminAuthRequest extends Request {
  campeonatoAdmin?: CampeonatoAdminRecord;
  campeonatoAdminId?: string;
  isGeneralAdmin?: boolean;
}

/**
 * Utilitário de Hashing seguro com Salt para senhas de administradores terceiros
 */
export function hashAdminPassword(password: string, existingSalt?: string | null): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return { hash, salt };
}

export function verifyAdminPassword(password: string, storedHash: string, salt?: string | null): boolean {
  if (!password || !storedHash) return false;
  if (!salt) {
    // Fallback para SHA-256 simples se nenhum salt foi providenciado
    const simpleHash = crypto.createHash('sha256').update(password).digest('hex');
    return simpleHash === storedHash || password === storedHash;
  }
  const { hash } = hashAdminPassword(password, salt);
  return hash === storedHash;
}

export function generateAdminSessionToken(adminId: string): string {
  const randomSuffix = crypto.randomBytes(16).toString('hex');
  return `token-campadmin-${adminId}-${randomSuffix}`;
}

export function extractRequestToken(req: Request): string {
  const authHeader = req.headers.authorization || (req.headers as any).Authorization;
  if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.split('Bearer ')[1]?.trim() || '';
  }
  if (req.query?.token && typeof req.query.token === 'string') {
    return req.query.token.trim();
  }
  return '';
}

export function extractClientNetwork(req: Request): { ip: string; userAgent: string } {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket?.remoteAddress || '127.0.0.1';
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'Unknown';
  return { ip, userAgent };
}

/**
 * Registra auditoria de ações no ecossistema de administradores de campeonatos
 */
export async function logCampeonatoAdminAction(data: {
  adminId?: string;
  adminNome?: string;
  acao: string;
  alvoTipo?: string;
  alvoId?: string;
  detalhe?: string;
  ip?: string;
  userAgent?: string;
  rawLog?: any;
}) {
  try {
    if (!isDatabaseUrlConfigured) return;
    await db.insert(schema.campeonatoAdminLogs).values({
      adminId: data.adminId || null,
      adminNome: data.adminNome || null,
      acao: data.acao,
      alvoTipo: data.alvoTipo || null,
      alvoId: data.alvoId || null,
      detalhe: data.detalhe || null,
      ip: data.ip || null,
      userAgent: data.userAgent || null,
      rawLog: data.rawLog || {},
    });
  } catch (err) {
    console.warn('[CampeonatoAdminLog] Notice inserting audit log:', err);
  }
}

/**
 * Middleware: Exige autenticação estrita de Administrador de Campeonato Aprovado
 */
export const requireCampeonatoAdmin = async (
  req: CampeonatoAdminAuthRequest,
  res: Response,
  next: NextFunction
) => {
  const token = extractRequestToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Unauthorized: Token de autorização não fornecido.',
      code: 'UNAUTHORIZED',
    });
  }

  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Database not available', code: 'DB_UNAVAILABLE' });
    }

    // Busca o administrador terceiro por token de sessão ou ID embutido
    let adminRecord: any = null;
    const directMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.token, token)).limit(1);
    if (directMatches.length > 0) {
      adminRecord = directMatches[0];
    } else if (token.startsWith('token-campadmin-')) {
      const parts = token.replace('token-campadmin-', '').split('-');
      const adminId = parts[0];
      if (adminId) {
        const idMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, adminId)).limit(1);
        if (idMatches.length > 0) {
          adminRecord = idMatches[0];
        }
      }
    }

    if (!adminRecord) {
      return res.status(401).json({
        error: 'Sessão inválida ou expirada. Efetue login novamente.',
        code: 'INVALID_CREDENTIALS',
      });
    }

    // Verificação de Status
    if (adminRecord.status === 'pendente') {
      return res.status(403).json({
        error: 'Seu cadastro de Administrador de Campeonato está em análise pelo Administrador Geral do ACBJJ. Aguarde a aprovação.',
        code: 'ACCOUNT_PENDING_APPROVAL',
      });
    }

    if (adminRecord.status === 'rejeitado') {
      return res.status(403).json({
        error: `Seu cadastro de Administrador de Campeonato foi recusado. Motivo: ${adminRecord.motivoRejeicao || 'Não informado.'}`,
        code: 'ACCOUNT_REJECTED',
      });
    }

    if (adminRecord.status === 'bloqueado' || adminRecord.status === 'inativo') {
      return res.status(403).json({
        error: `Sua conta de Administrador de Campeonato está bloqueada ou inativa. Motivo: ${adminRecord.motivoBloqueio || 'Contate a administração geral.'}`,
        code: 'ACCOUNT_BLOCKED',
      });
    }

    if (adminRecord.status !== 'aprovado') {
      return res.status(403).json({
        error: 'Acesso não autorizado para este status de conta.',
        code: 'FORBIDDEN',
      });
    }

    req.campeonatoAdmin = adminRecord as CampeonatoAdminRecord;
    req.campeonatoAdminId = adminRecord.id;
    req.isGeneralAdmin = false;
    next();
  } catch (err: any) {
    console.error('[requireCampeonatoAdmin] Erro na validação de sessão:', err);
    return res.status(500).json({ error: 'Erro interno ao validar autenticação', details: err?.message || String(err) });
  }
};

/**
 * Helper unificado para resolver o perfil de quem está fazendo a requisição:
 * - Administrador Geral (Yuri Cruz / admin)
 * - Administrador de Campeonato (Organizador Terceiro aprovado)
 */
export async function resolveRequestAuth(req: Request): Promise<{
  isGeneralAdmin: boolean;
  campeonatoAdmin?: CampeonatoAdminRecord;
  campeonatoAdminId?: string;
  isThirdPartyAdmin: boolean;
}> {
  const token = extractRequestToken(req);
  if (!token) {
    return { isGeneralAdmin: false, isThirdPartyAdmin: false };
  }

  // 1. Se for token com prefixo canônico de organizador terceiro
  if (token.startsWith('token-campadmin-')) {
    const parts = token.replace('token-campadmin-', '').split('-');
    const adminId = parts[0];
    if (adminId) {
      const match = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, adminId)).limit(1);
      if (match.length > 0 && match[0].status === 'aprovado') {
        return {
          isGeneralAdmin: false,
          isThirdPartyAdmin: true,
          campeonatoAdmin: match[0] as CampeonatoAdminRecord,
          campeonatoAdminId: match[0].id,
        };
      }
    }
  }

  // 2. Token exato persistido na tabela campeonatoAdmins
  const directMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.token, token)).limit(1);
  if (directMatches.length > 0 && directMatches[0].status === 'aprovado') {
    return {
      isGeneralAdmin: false,
      isThirdPartyAdmin: true,
      campeonatoAdmin: directMatches[0] as CampeonatoAdminRecord,
      campeonatoAdminId: directMatches[0].id,
    };
  }

  // 3. Testa se é Administrador Geral (via tabela users)
  const tokenUid = token.startsWith('token-') && !token.startsWith('token-campadmin-')
    ? token.replace('token-', '').trim()
    : token.trim();
  if (tokenUid) {
    const userMatches = await db.select().from(schema.users).where(eq(schema.users.uid, tokenUid)).limit(1);
    if (userMatches.length > 0) {
      const u = userMatches[0];
      const isGenAdmin = u.tipo === 'admin' || isStrictAdmin(u) || (u.rawUser as any)?.tipo === 'admin';
      if (isGenAdmin) {
        return { isGeneralAdmin: true, isThirdPartyAdmin: false };
      }
    }
  }

  return { isGeneralAdmin: false, isThirdPartyAdmin: false };
}

/**
 * Middleware Dual: Permite tanto o Administrador Geral quanto o Administrador de Campeonato
 */
export const requireCampeonatoAdminOrGeneralAdmin = async (
  req: CampeonatoAdminAuthRequest,
  res: Response,
  next: NextFunction
) => {
  const token = extractRequestToken(req);
  if (!token) {
    return res.status(401).json({
      error: 'Unauthorized: Token de autorização não fornecido.',
      code: 'UNAUTHORIZED',
    });
  }

  try {
    if (!isDatabaseUrlConfigured) {
      return res.status(503).json({ error: 'Database not available', code: 'DB_UNAVAILABLE' });
    }

    const auth = await resolveRequestAuth(req);

    if (auth.isGeneralAdmin) {
      req.isGeneralAdmin = true;
      req.campeonatoAdminId = undefined;
      return next();
    }

    if (auth.isThirdPartyAdmin && auth.campeonatoAdmin) {
      req.isGeneralAdmin = false;
      req.campeonatoAdmin = auth.campeonatoAdmin;
      req.campeonatoAdminId = auth.campeonatoAdminId;
      return next();
    }

    return res.status(401).json({
      error: 'Sessão inválida ou não autorizada para gestão de campeonatos.',
      code: 'UNAUTHORIZED',
    });
  } catch (err: any) {
    console.error('[requireCampeonatoAdminOrGeneralAdmin] Erro na validação:', err);
    return res.status(500).json({ error: 'Erro interno ao validar autorização', details: err?.message || String(err) });
  }
};

/**
 * Regra Canônica de Ownership de Campeonatos:
 * Um campeonato pertence ao organizador terceiro (adminId) se e somente se:
 * 1. Não foi criado pela Administração Geral (criadoPorAdminGeral !== true)
 * 2. O campo campeonatoAdminId corresponde estritamente ao adminId do organizador.
 */
export function isChampionshipOwnedBy(champ: any, adminId: string | number | undefined | null): boolean {
  if (!champ || !adminId) return false;
  const raw = (champ.rawCampeonato as any) || champ;
  
  // Campeonatos criados pela Administração Geral / Yuri Cruz pertencem exclusivamente ao Admin Geral
  if (champ.criadoPorAdminGeral === true || raw.criadoPorAdminGeral === true) {
    return false;
  }
  
  const ownerId = champ.campeonatoAdminId || raw.campeonatoAdminId;
  if (!ownerId) return false;
  
  const cleanOwnerId = String(ownerId).trim();
  const cleanAdminId = String(adminId).trim();
  return cleanOwnerId !== '' && cleanOwnerId === cleanAdminId;
}

export function isChampionshipOwnedByGeneralAdmin(champ: any): boolean {
  if (!champ) return false;
  const raw = (champ.rawCampeonato as any) || champ;
  if (champ.criadoPorAdminGeral === true || raw.criadoPorAdminGeral === true) {
    return true;
  }
  const ownerId = champ.campeonatoAdminId || raw.campeonatoAdminId;
  return !ownerId || ownerId === 'admin_geral';
}

/**
 * Validação de propriedade e autorização sobre um campeonato específico
 */
export async function assertChampionshipOwnership(
  campeonatoId: string,
  adminId: string | undefined,
  isGeneralAdmin: boolean | undefined
): Promise<{ allowed: boolean; campeonato?: any; reason?: string }> {
  const list = await db.select().from(schema.campeonatos).where(eq(schema.campeonatos.id, campeonatoId)).limit(1);
  if (list.length === 0) {
    return { allowed: false, reason: 'Campeonato não encontrado' };
  }

  const champ = list[0];

  if (isGeneralAdmin) {
    return { allowed: true, campeonato: champ };
  }

  if (!adminId) {
    return { allowed: false, reason: 'Identificador do administrador não fornecido' };
  }

  if (isChampionshipOwnedBy(champ, adminId)) {
    return { allowed: true, campeonato: champ };
  }

  return {
    allowed: false,
    reason: 'Você não tem permissão para gerenciar este campeonato pertencente a outro organizador ou à Administração Geral.',
  };
}

/**
 * Verifica se o administrador terceiro já atingiu o limite de campeonatos criados
 */
export async function checkChampionshipCreationLimit(adminId: string): Promise<{
  canCreate: boolean;
  currentCount: number;
  limit: number;
}> {
  const adminMatches = await db.select().from(schema.campeonatoAdmins).where(eq(schema.campeonatoAdmins.id, adminId)).limit(1);
  if (adminMatches.length === 0) {
    return { canCreate: false, currentCount: 0, limit: 0 };
  }

  const limit = adminMatches[0].limiteCampeonatos ?? 1;

  // Conta quantos campeonatos estão vinculados canonicamente a este adminId
  const allChamps = await db.select().from(schema.campeonatos);
  const currentCount = allChamps.filter((c) => isChampionshipOwnedBy(c, adminId)).length;

  return {
    canCreate: currentCount < limit,
    currentCount,
    limit,
  };
}

// =========================================================================
// 5. UTILITÁRIOS SERVER-SAFE DE NORMALIZAÇÃO E SEGURANÇA (SEM DEPENDÊNCIA DE FRONTEND)
// =========================================================================

/**
 * Normaliza e-mail no padrão canônico do sistema: minúsculas, sem espaços e sanitizado.
 */
export function normalizeEmail(raw: string): string {
  if (!raw) return '';
  let clean = raw.toLowerCase().replace(/\s+/g, '');
  const atCount = (clean.match(/@/g) || []).length;
  if (atCount > 1) {
    const firstAtIdx = clean.indexOf('@');
    const local = clean.substring(0, firstAtIdx);
    const rest = clean.substring(firstAtIdx + 1).replace(/@/g, '');
    clean = `${local}@${rest}`;
  }
  return clean;
}

/**
 * Formata telefone/WhatsApp no padrão canônico:
 * (99) 9 9999-9999 (11 dígitos) ou (99) 9999-9999 (10 dígitos).
 */
export function formatWhatsApp(value: string): string {
  const nums = (value || '').replace(/\D/g, '');
  const limited = nums.slice(0, 11);
  if (limited.length <= 2) return limited.length > 0 ? `(${limited}` : '';
  if (limited.length <= 6) return `(${limited.slice(0, 2)}) ${limited.slice(2)}`;
  if (limited.length <= 10) return `(${limited.slice(0, 2)}) ${limited.slice(2, 6)}-${limited.slice(6)}`;
  return `(${limited.slice(0, 2)}) ${limited.slice(2, 3)} ${limited.slice(3, 7)}-${limited.slice(7)}`;
}

export interface PasswordStrengthResult {
  bits: number;
  tier: 0 | 1 | 2 | 3 | 4;
  label: string;
  iconTitle: string;
  crackTimeLabel: string;
  isStrongEnough: boolean;
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  hasUpper: boolean;
}

const COMMON_WEAK_PASSWORDS = [
  '123456', '12345678', '123456789', '1234567890', 'password', 'senha',
  'qwerty', 'asdfgh', 'abcdefgh', '11111111', '00000000', 'letmein',
  'admin123', 'senha123', 'brasil123', 'acbjj123', 'jiujitsu',
];

function isAllSameCharacter(password: string): boolean {
  return /^(.)\1+$/.test(password);
}

function isRepeatingCycle(password: string): boolean {
  for (let cycle = 1; cycle <= Math.floor(password.length / 2); cycle++) {
    const chunk = password.slice(0, cycle);
    const repeated = chunk.repeat(Math.ceil(password.length / cycle)).slice(0, password.length);
    if (repeated === password) return true;
  }
  return false;
}

function longestSequentialRun(password: string): number {
  let maxRun = 1;
  let currentRun = 1;
  for (let i = 1; i < password.length; i++) {
    const diff = password.charCodeAt(i) - password.charCodeAt(i - 1);
    if (diff === 1 || diff === -1) {
      currentRun += 1;
      maxRun = Math.max(maxRun, currentRun);
    } else {
      currentRun = 1;
    }
  }
  return maxRun;
}

function longestCharacterRun(password: string): number {
  let maxRun = 1;
  let currentRun = 1;
  for (let i = 1; i < password.length; i++) {
    if (password[i] === password[i - 1]) {
      currentRun += 1;
      maxRun = Math.max(maxRun, currentRun);
    } else {
      currentRun = 1;
    }
  }
  return maxRun;
}

/**
 * Avaliação rigorosa e determinística de entropia de senha server-safe.
 */
export function calculatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password || password.length === 0) {
    return {
      bits: 0,
      tier: 0,
      label: 'Nenhuma proteção',
      iconTitle: 'Porta aberta',
      crackTimeLabel: 'A porta está totalmente aberta',
      isStrongEnough: false,
      hasMinLength: false,
      hasLetter: false,
      hasNumber: false,
      hasSymbol: false,
      hasUpper: false,
    };
  }

  let poolSize = 0;
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);

  if (hasLower) poolSize += 26;
  if (hasUpper) poolSize += 26;
  if (hasNumber) poolSize += 10;
  if (hasSymbol) poolSize += 33;
  if (poolSize === 0) poolSize = 1;

  const rawBits = password.length * Math.log2(poolSize);

  const lowerPw = password.toLowerCase();
  const isCommonWeak = COMMON_WEAK_PASSWORDS.some((w) => lowerPw === w || lowerPw.includes(w));
  const allSameChar = isAllSameCharacter(password);
  const repeatingCycle = !allSameChar && isRepeatingCycle(password);
  const seqRun = longestSequentialRun(password);
  const charRun = longestCharacterRun(password);

  const hasSevereWeakPattern = isCommonWeak || allSameChar || repeatingCycle;

  let patternPenaltyFactor = 1;
  if (!hasSevereWeakPattern) {
    if (charRun >= 4) patternPenaltyFactor = Math.min(patternPenaltyFactor, 0.35);
    else if (charRun >= 3) patternPenaltyFactor = Math.min(patternPenaltyFactor, 0.6);

    if (seqRun >= 5) patternPenaltyFactor = Math.min(patternPenaltyFactor, 0.35);
    else if (seqRun >= 4) patternPenaltyFactor = Math.min(patternPenaltyFactor, 0.6);
  }

  const bits = hasSevereWeakPattern
    ? Math.min(10, Math.round(rawBits * 0.1))
    : Math.round(rawBits * patternPenaltyFactor);

  let tier: 0 | 1 | 2 | 3 | 4 = 1;
  let label = 'Fraca';
  let iconTitle = 'Um clipe de papel';
  let crackTimeLabel = 'Quebrada instantaneamente';

  if (hasSevereWeakPattern || bits < 30) {
    tier = 1;
    label = 'Fraca';
    iconTitle = 'Um clipe de papel';
    crackTimeLabel = hasSevereWeakPattern
      ? 'Padrão previsível — quebrada instantaneamente'
      : 'Quebrada instantaneamente';
  } else if (bits < 50) {
    tier = 2;
    label = 'Razoável';
    iconTitle = 'Um cadeado';
    crackTimeLabel = 'Quebrada em 2 segundos';
  } else if (bits < 70) {
    tier = 3;
    label = 'Boa';
    iconTitle = 'Uma fechadura (Deadbolt)';
    crackTimeLabel = 'Quebrada em 5 dias';
  } else {
    tier = 4;
    label = 'Forte';
    iconTitle = 'Cofre de banco';
    crackTimeLabel = 'Levaria 3 mil anos';
  }

  const hasLetter = /[a-zA-Z]/.test(password);
  const hasMinLength = password.length >= 8;
  const isStrongEnough = hasMinLength && hasLetter && hasNumber && !hasSevereWeakPattern;

  return {
    bits,
    tier,
    label,
    iconTitle,
    crackTimeLabel,
    isStrongEnough,
    hasMinLength,
    hasLetter,
    hasNumber,
    hasSymbol,
    hasUpper,
  };
}

/**
 * IDs Canônicos dos Documentos Oficiais Pertinentes ao Cadastro de Administradores de Campeonatos (Organizadores Terceiros)
 * Alinhado estritamente à governança oficial da ACBJJ.
 */
export const CHAMPIONSHIP_ADMIN_DOCUMENT_IDS = [
  'doc_regulamento_geral',
  'doc_lgpd_privacidade',
  'doc_imagem_voz',
  'doc_politica_transmissoes_estudio',
] as const;

export type ChampionshipAdminDocumentId = typeof CHAMPIONSHIP_ADMIN_DOCUMENT_IDS[number];
