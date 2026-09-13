/**
 * Backend Master Admin Guard Module
 * Enforces identity immutability, canonical protection, and audit logging for Master Administrator (ID 349 / UID 1).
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

  // Check numeric or string ID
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
 * Ensures a user payload is not allowed to mutate or overwrite the Master Admin.
 */
export function assertNotCorruptingMasterAdmin(
  targetRecord: any,
  incomingPayload: any,
  actionContext: string
): void {
  const isTargetMaster = isProtectedMasterAdminUser(targetRecord);
  const isIncomingMaster = isProtectedMasterAdminUser(incomingPayload);

  if (isTargetMaster || isIncomingMaster) {
    // If incoming payload tries to assign tipo to anything other than admin
    if (incomingPayload?.tipo && incomingPayload.tipo !== 'admin') {
      const err: any = new Error(
        `[MASTER ADMIN PROTECTION] ${actionContext}: Attempted to change Master Admin role to '${incomingPayload.tipo}'. Operation blocked.`
      );
      err.code = 'MASTER_ADMIN_ROLE_MUTATION_BLOCKED';
      err.statusCode = 403;
      throw err;
    }

    // If student payload is trying to link or overwrite Master Admin
    if (incomingPayload?.tipo === 'aluno' || actionContext.includes('student') || actionContext.includes('aluno')) {
      const err: any = new Error(
        `[MASTER ADMIN PROTECTION] ${actionContext}: Attempted to overwrite Master Admin account with student record. Operation blocked.`
      );
      err.code = 'MASTER_ADMIN_STUDENT_MUTATION_BLOCKED';
      err.statusCode = 403;
      throw err;
    }
  }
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

  // Email must match canonical email if present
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
      // Reference points to 349/1, but Master Admin user record does not exist in users
      return false;
    }

    // Must be verified canonical master admin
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
