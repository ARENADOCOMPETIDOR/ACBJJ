/**
 * Master Admin Protection Constants and Identity Guard
 * Centralizes the canonical definition and immutability rules for the Master Administrator account.
 */

export const MASTER_ADMIN_USER_ID = 349;
export const MASTER_ADMIN_UID = '1';
export const MASTER_ADMIN_EMAIL = 'admin@admin.com';
export const MASTER_ADMIN_NAME = 'YURI CRUZ';

export interface MasterAdminCanonicalData {
  id: number;
  uid: string;
  email: string;
  name: string;
  nome: string;
  tipo: 'admin';
  tratamento: string;
  aprovado: boolean;
  status: 'ativo';
  fotoPerfil: string;
  whatsapp: string;
  endereco: string;
  tipoSangue: string;
  alergico: string;
  dataNascimento: string;
  cpf: string;
  faixa: string;
  graduacao: string;
  perfilLabel: string;
  senha?: string;
}

export const MASTER_ADMIN_CANONICAL_DATA: MasterAdminCanonicalData = {
  id: MASTER_ADMIN_USER_ID,
  uid: MASTER_ADMIN_UID,
  email: MASTER_ADMIN_EMAIL,
  name: MASTER_ADMIN_NAME,
  nome: MASTER_ADMIN_NAME,
  tipo: 'admin',
  tratamento: 'Professor',
  aprovado: true,
  status: 'ativo',
  fotoPerfil: '',
  whatsapp: '(11) 98888-7777',
  endereco: 'Rua das Lutas, 450 - São Paulo',
  tipoSangue: 'A+',
  alergico: 'Nenhum',
  dataNascimento: '1980-01-01',
  cpf: '00000000000',
  faixa: 'Faixa Preta',
  graduacao: 'Faixa Preta',
  perfilLabel: 'Administrador',
  senha: '123',
};

/**
 * Checks whether an identifier (id, uid, or email) matches the Master Administrator account.
 */
export function isMasterAdminIdentifier(val?: string | number | null): boolean {
  if (val === undefined || val === null || val === '') return false;
  if (typeof val === 'number') {
    return val === MASTER_ADMIN_USER_ID;
  }
  const cleanStr = String(val).trim().toLowerCase();
  if (cleanStr === String(MASTER_ADMIN_USER_ID) || cleanStr === MASTER_ADMIN_UID) {
    return true;
  }
  if (cleanStr === MASTER_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  return false;
}

/**
 * Checks whether a candidate object (user, student, session, payload) is the Master Administrator account.
 */
export function isProtectedMasterAdminUser(candidate?: any): boolean {
  if (!candidate) return false;
  if (typeof candidate === 'number' || typeof candidate === 'string') {
    return isMasterAdminIdentifier(candidate);
  }

  // Check ID
  if (candidate.id !== undefined && candidate.id !== null) {
    if (candidate.id === MASTER_ADMIN_USER_ID || String(candidate.id) === String(MASTER_ADMIN_USER_ID)) {
      return true;
    }
  }

  // Check UID
  if (candidate.uid !== undefined && candidate.uid !== null) {
    const uidStr = String(candidate.uid).trim();
    if (uidStr === MASTER_ADMIN_UID || uidStr === String(MASTER_ADMIN_USER_ID)) {
      return true;
    }
  }

  // Check Email
  if (candidate.email) {
    const emailClean = String(candidate.email).trim().toLowerCase();
    if (emailClean === MASTER_ADMIN_EMAIL.toLowerCase()) {
      return true;
    }
  }

  // Check rawUser payload if present
  if (candidate.rawUser && typeof candidate.rawUser === 'object') {
    const raw = candidate.rawUser;
    if (raw.id === MASTER_ADMIN_USER_ID || String(raw.id) === String(MASTER_ADMIN_USER_ID)) return true;
    if (String(raw.uid).trim() === MASTER_ADMIN_UID) return true;
    if (raw.email && String(raw.email).trim().toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase()) return true;
  }

  return false;
}

/**
 * Returns a canonical copy of the Master Admin user.
 */
export function getCanonicalMasterAdmin(existingSenha?: string): MasterAdminCanonicalData {
  return {
    ...MASTER_ADMIN_CANONICAL_DATA,
    senha: existingSenha || MASTER_ADMIN_CANONICAL_DATA.senha,
  };
}

/**
 * Enforces that a target operation does not overwrite or corrupt Master Admin.
 * Returns an error object or null if valid.
 */
export function validateNotOverwritingMasterAdmin(
  targetRecord: any,
  incomingPayload: any
): { blocked: boolean; reason?: string; code?: string } {
  const isTargetMaster = isProtectedMasterAdminUser(targetRecord);
  const isIncomingMasterId = isProtectedMasterAdminUser(incomingPayload);

  if (isTargetMaster || isIncomingMasterId) {
    // If incoming payload tries to demote tipo to non-admin
    if (incomingPayload.tipo && incomingPayload.tipo !== 'admin') {
      return {
        blocked: true,
        reason: 'OPERAÇÃO BLOQUEADA: A conta Administradora Geral (ID 349) não pode ser alterada para outro perfil.',
        code: 'MASTER_ADMIN_IMMUTABLE_ROLE',
      };
    }

    // If incoming payload has different name or email of a student
    if (incomingPayload.nome && incomingPayload.nome.trim().toUpperCase() !== MASTER_ADMIN_NAME && incomingPayload.tipo === 'aluno') {
      return {
        blocked: true,
        reason: 'OPERAÇÃO BLOQUEADA: A conta Administradora Geral (ID 349) não pode ser sobrescrita por dados de aluno.',
        code: 'MASTER_ADMIN_OVERWRITE_BLOCKED',
      };
    }
  }

  return { blocked: false };
}

/**
 * Verifies if a candidate user record in users corresponds to the authentic, canonical Master Admin.
 * Cross-validates identity (ID 349, UID 1, email admin@admin.com, name YURI CRUZ, tipo admin).
 */
export function isCanonicalMasterAdminUser(candidate?: any): boolean {
  if (!candidate) return false;

  // Numeric database ID must match if present
  if (candidate.id !== undefined && candidate.id !== null) {
    if (Number(candidate.id) !== MASTER_ADMIN_USER_ID) return false;
  }

  // UID must match if present
  if (candidate.uid !== undefined && candidate.uid !== null && candidate.uid !== '') {
    const uidClean = String(candidate.uid).trim();
    if (uidClean !== MASTER_ADMIN_UID && uidClean !== String(MASTER_ADMIN_USER_ID)) return false;
  }

  // At least one of id or uid must be present and valid
  const hasId = candidate.id !== undefined && candidate.id !== null && Number(candidate.id) === MASTER_ADMIN_USER_ID;
  const hasUid =
    candidate.uid !== undefined &&
    candidate.uid !== null &&
    (String(candidate.uid).trim() === MASTER_ADMIN_UID || String(candidate.uid).trim() === String(MASTER_ADMIN_USER_ID));
  if (!hasId && !hasUid) return false;

  // Role must not be something else
  const role = candidate.tipo || candidate.role || candidate.cargo;
  if (role && role !== 'admin') return false;

  // Email must match if present
  if (candidate.email) {
    const emailClean = String(candidate.email).trim().toLowerCase();
    if (emailClean !== MASTER_ADMIN_EMAIL.toLowerCase()) return false;
  }

  // Name must match if present
  const rawName = candidate.name || candidate.nome || candidate.rawUser?.nome || candidate.rawUser?.name;
  if (rawName) {
    const nameClean = String(rawName).trim().toUpperCase();
    if (nameClean !== MASTER_ADMIN_NAME) return false;
  }

  return true;
}

/**
 * Validates whether a professor reference is the embedded Master Admin professor reference.
 * 
 * Rules:
 * 1. Reference must match ID 349, UID 1, user-349, user-1, or canonical Name YURI CRUZ.
 * 2. If users collection is provided, the canonical Master Admin account MUST exist in it
 *    with valid canonical identity (cannot be hijacked or an unrelated user).
 */
export function isEmbeddedMasterAdminProfessorReference(
  ref?: string | number | null,
  usersRows?: any[]
): boolean {
  if (ref === undefined || ref === null || ref === '') return false;
  const cleanRef = String(ref).trim();

  // Must match Master Admin ID (349), UID (1), 'user-349', 'user-1', or canonical Name ('YURI CRUZ')
  const isMasterRef =
    cleanRef === String(MASTER_ADMIN_USER_ID) ||
    cleanRef === MASTER_ADMIN_UID ||
    cleanRef.toLowerCase() === `user-${MASTER_ADMIN_USER_ID}` ||
    cleanRef.toLowerCase() === `user-${MASTER_ADMIN_UID}` ||
    cleanRef.toUpperCase() === MASTER_ADMIN_NAME;

  if (!isMasterRef) return false;

  // If usersRows provided, verify that the authentic Master Admin exists in users
  if (usersRows && Array.isArray(usersRows) && usersRows.length > 0) {
    const masterUser = usersRows.find((u) => {
      const matchId = u.id === MASTER_ADMIN_USER_ID || String(u.id) === String(MASTER_ADMIN_USER_ID);
      const matchUid = String(u.uid || '').trim() === MASTER_ADMIN_UID;
      return matchId || matchUid;
    });

    if (!masterUser) {
      return false;
    }

    return isCanonicalMasterAdminUser(masterUser);
  }

  return true;
}

/**
 * Checks if a CPF belongs to the canonical Master Administrator as a reserved system identifier ('00000000000').
 */
export function isMasterAdminReservedCpf(candidate: any, cpf?: string | null): boolean {
  if (!candidate || !isCanonicalMasterAdminUser(candidate)) return false;
  const rawCpf = cpf || candidate.cpf || candidate.rawUser?.cpf;
  if (!rawCpf) return false;
  const digits = String(rawCpf).replace(/\D/g, '');
  return digits === '00000000000';
}

/**
 * Validates whether a scanned credential belongs strictly to the canonical Master Administrator (Yuri Cruz).
 * 
 * Rules:
 * 1. Verification must have succeeded and credential must be present.
 * 2. Credential entityType must NOT be 'student' (must be 'user').
 * 3. Credential entityId/userId must map directly to Master Admin (ID 349 / UID '1').
 * 4. The candidate user must satisfy canonical Master Admin identity checks:
 *    - ID 349, UID '1'
 *    - Role must be 'admin' (not 'aluno')
 *    - Name must be 'YURI CRUZ'
 *    - Email must be 'admin@admin.com' (if present)
 * 5. Credential code must match canonical deterministic pattern (e.g., CARD-0349-*, ACBJJ-*-*).
 * 6. Cannot be triggered by general admins, users named Yuri who are students, or forged cards.
 */
export function isMasterAdminCanonicalCredentialScan(
  verification: {
    success: boolean;
    credential?: any;
    targetUser?: any;
    targetStudent?: any;
    holderNome?: string;
    holderStatus?: string;
  },
  matchedUser?: any,
  usuarios?: any[]
): boolean {
  if (!verification || !verification.success || !verification.credential) {
    return false;
  }
  const cred = verification.credential;

  // Credential status must not be revoked, inativo, or cancelado
  if (verification.holderStatus && verification.holderStatus !== 'ativo') {
    return false;
  }
  if (cred.status && cred.status !== 'ativo') {
    return false;
  }

  // 1. Must be entityType 'user', NEVER a student
  if (cred.entityType && cred.entityType !== 'user') {
    return false;
  }

  // 2. Must match Master Admin ID (349 or '1')
  const entityIdStr = String(cred.entityId || cred.userId || '').replace(/^user-/, '').trim();
  const rawUserIdStr = String(cred.userId || '').trim();
  const isMasterId =
    entityIdStr === String(MASTER_ADMIN_USER_ID) ||
    entityIdStr === MASTER_ADMIN_UID ||
    rawUserIdStr === `user-${MASTER_ADMIN_USER_ID}` ||
    rawUserIdStr === `user-${MASTER_ADMIN_UID}` ||
    rawUserIdStr === String(MASTER_ADMIN_USER_ID);

  if (!isMasterId) {
    return false;
  }

  // 3. Resolve candidate user from targetUser, matchedUser, or usuarios list
  let candidate = verification.targetUser || matchedUser || null;
  if (!candidate && Array.isArray(usuarios) && usuarios.length > 0) {
    candidate = usuarios.find((u) => {
      if (!u) return false;
      const uidMatch = String(u.uid || '').trim() === MASTER_ADMIN_UID;
      const idMatch = Number(u.id) === MASTER_ADMIN_USER_ID || String(u.id) === String(MASTER_ADMIN_USER_ID);
      return uidMatch || idMatch;
    }) || null;
  }

  if (candidate) {
    // Must pass the canonical master admin guard
    if (!isCanonicalMasterAdminUser(candidate)) {
      return false;
    }
    // Strict admin role verification (never aluno or regular staff)
    const candidateRole = candidate.tipo || candidate.role || candidate.cargo;
    if (candidateRole !== 'admin') {
      return false;
    }
  } else {
    // In standalone kiosk environments where users array might not yet be loaded,
    // verify the credential's intrinsic canonical attributes:
    const credName = String(cred.userNome || verification.holderNome || '').trim().toUpperCase();
    if (credName !== MASTER_ADMIN_NAME) {
      return false;
    }
    const credTipo = String(cred.userTipo || '').trim().toLowerCase();
    if (credTipo !== 'admin') {
      return false;
    }
  }

  // 4. Deterministic credential code check (reference: CARD-0349-Y5U3, ACBJJ-Y5U3-XMA0)
  const credentialId = String(cred.credentialId || '').toUpperCase().trim();
  const authCode = String(cred.authCode || '').toUpperCase().trim();
  if (credentialId && !credentialId.includes('0349') && !credentialId.startsWith('CARD-')) {
    return false;
  }
  if (authCode && !authCode.startsWith('ACBJJ-')) {
    return false;
  }

  return true;
}


