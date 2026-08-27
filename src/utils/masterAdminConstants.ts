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
