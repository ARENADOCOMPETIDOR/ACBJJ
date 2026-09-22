import { db } from './db.js';
import * as schema from '../../src/db/schema.js';
import { eq, or, sql } from 'drizzle-orm';
import {
  MASTER_ADMIN_USER_ID,
  MASTER_ADMIN_UID,
  MASTER_ADMIN_NAME,
  isProtectedMasterAdminUser,
} from './master-admin-guard.js';

/**
 * CARTEIRINHA IDENTITY IMMUTABILITY GUARD
 * 
 * Regra Permanente: Uma carteirinha emitida possui identidade técnica estável.
 * Nenhuma operação normal (renovação de validade, alteração de status, salvamento
 * de credenciais, impressão, sync ou repair) pode alterar:
 *  - credentialId
 *  - authCode
 *  - registro
 *  - qrToken
 * 
 * Master Admin YURI CRUZ possui identidade canônica e imutável atrelada ao
 * terminal físico permanente de presença:
 *  - credentialId: CARD-0349-Y5U3
 *  - authCode:     ACBJJ-Y5U3-XMA0
 *  - registro:     ACBJJ2026349
 *  - qrToken:      /verify/card/CARD-0349-Y5U3
 */

export const IMMUTABLE_CARTEIRINHA_FIELDS = [
  'credentialId',
  'authCode',
  'registro',
  'qrToken',
] as const;

export type ImmutableCarteirinhaField = (typeof IMMUTABLE_CARTEIRINHA_FIELDS)[number];

export const MASTER_ADMIN_CARTEIRINHA = {
  id: 'cart-admin-349',
  entityType: 'user',
  entityId: '349',
  userId: '1',
  userNome: MASTER_ADMIN_NAME,
  userTipo: 'admin',
  credentialId: 'CARD-0349-Y5U3',
  authCode: 'ACBJJ-Y5U3-XMA0',
  registro: 'ACBJJ2026349',
  qrToken: '/verify/card/CARD-0349-Y5U3',
  validade: 'DEZ/2060',
  status: 'ativo',
} as const;

/**
 * Checks whether a carteirinha entity, record or payload represents the Master Administrator (YURI CRUZ).
 */
export function isMasterAdminCarteirinha(candidate?: any): boolean {
  if (!candidate) return false;
  if (typeof candidate === 'string') {
    const s = candidate.trim().toUpperCase();
    return (
      s === 'CART-ADMIN-349' ||
      s === 'USER-349' ||
      s === '349' ||
      s === 'CARD-0349-Y5U3' ||
      s === 'ACBJJ-Y5U3-XMA0' ||
      s === 'CARD-0349-WWW0' ||
      s === 'CARD-0349-8888'
    );
  }

  // Check ID
  const idStr = String(candidate.id || '').trim();
  if (idStr === 'cart-admin-349' || idStr === 'user-349') {
    return true;
  }

  // Check entityId (349 is Yuri Cruz master admin ID)
  const entityId = String(candidate.entityId || candidate.entity_id || '').trim();
  if (entityId === String(MASTER_ADMIN_USER_ID) || entityId === '349') {
    return true;
  }

  // Check credentialId
  const credId = String(candidate.credentialId || candidate.credential_id || '').trim().toUpperCase();
  if (credId === 'CARD-0349-Y5U3' || credId === 'CARD-0349-WWW0' || credId === 'CARD-0349-8888') {
    return true;
  }

  // Check authCode
  const authCode = String(candidate.authCode || candidate.auth_code || '').trim().toUpperCase();
  if (authCode === 'ACBJJ-Y5U3-XMA0') {
    return true;
  }

  return false;
}

export interface CarteirinhaValidationOptions {
  isExplicitReissuance?: boolean;
  operatorId?: string | number;
  operatorName?: string;
  motivo?: string;
}

export interface CarteirinhaValidationResult {
  allowed: boolean;
  code?: 'VALID' | 'CARTEIRINHA_IDENTITY_IMMUTABLE' | 'MASTER_ADMIN_PROTECTED' | 'INVALID_PAYLOAD';
  error?: string;
  conflicts?: Array<{
    field: ImmutableCarteirinhaField;
    currentValue: string;
    proposedValue: string;
  }>;
  sanitizedPayload?: Record<string, any>;
}

/**
 * Validates whether an incoming write operation (save, update, status) attempts
 * to silently alter immutable identity fields of an already issued carteirinha.
 */
export function validateCarteirinhaIdentityImmutability(
  existingCard: any | null | undefined,
  incomingData: Record<string, any>,
  options: CarteirinhaValidationOptions = {}
): CarteirinhaValidationResult {
  const isMasterAdmin = isMasterAdminCarteirinha(existingCard) || isMasterAdminCarteirinha(incomingData);

  // CASE 1: Master Admin (Yuri Cruz)
  // Identity is absolute and canonical.
  if (isMasterAdmin) {
    const proposedCredId = incomingData.credentialId || incomingData.credential_id;
    const proposedAuthCode = incomingData.authCode || incomingData.auth_code;
    const proposedRegistro = incomingData.registro;
    const proposedQrToken = incomingData.qrToken || incomingData.qr_token;

    const hasDrift =
      (proposedCredId && proposedCredId !== MASTER_ADMIN_CARTEIRINHA.credentialId) ||
      (proposedAuthCode && proposedAuthCode !== MASTER_ADMIN_CARTEIRINHA.authCode) ||
      (proposedRegistro && proposedRegistro !== MASTER_ADMIN_CARTEIRINHA.registro) ||
      (proposedQrToken && proposedQrToken !== MASTER_ADMIN_CARTEIRINHA.qrToken);

    if (hasDrift && !options.isExplicitReissuance) {
      return {
        allowed: false,
        code: 'MASTER_ADMIN_PROTECTED',
        error: `OPERAÇÃO BLOQUEADA: A carteirinha do Master Admin YURI CRUZ possui identidade canônica protegida e imutável (CARD-0349-Y5U3 / ACBJJ-Y5U3-XMA0 / ACBJJ2026349). Alterações automáticas ou não autorizadas são terminantemente proibidas.`,
        conflicts: [
          ...(proposedCredId && proposedCredId !== MASTER_ADMIN_CARTEIRINHA.credentialId
            ? [{ field: 'credentialId' as const, currentValue: MASTER_ADMIN_CARTEIRINHA.credentialId, proposedValue: String(proposedCredId) }]
            : []),
          ...(proposedAuthCode && proposedAuthCode !== MASTER_ADMIN_CARTEIRINHA.authCode
            ? [{ field: 'authCode' as const, currentValue: MASTER_ADMIN_CARTEIRINHA.authCode, proposedValue: String(proposedAuthCode) }]
            : []),
          ...(proposedRegistro && proposedRegistro !== MASTER_ADMIN_CARTEIRINHA.registro
            ? [{ field: 'registro' as const, currentValue: MASTER_ADMIN_CARTEIRINHA.registro, proposedValue: String(proposedRegistro) }]
            : []),
        ],
      };
    }

    // Force canonical fields in sanitized payload for Master Admin
    const sanitized = { ...incomingData };
    sanitized.credentialId = MASTER_ADMIN_CARTEIRINHA.credentialId;
    sanitized.authCode = MASTER_ADMIN_CARTEIRINHA.authCode;
    sanitized.registro = MASTER_ADMIN_CARTEIRINHA.registro;
    sanitized.qrToken = MASTER_ADMIN_CARTEIRINHA.qrToken;
    sanitized.validade = MASTER_ADMIN_CARTEIRINHA.validade;
    sanitized.status = 'ativo';

    return {
      allowed: true,
      code: 'VALID',
      sanitizedPayload: sanitized,
    };
  }

  // CASE 2: New Card Provisioning (Card does not exist yet)
  if (!existingCard) {
    return {
      allowed: true,
      code: 'VALID',
      sanitizedPayload: { ...incomingData },
    };
  }

  // CASE 3: Existing Issued Card
  const currentCredId = existingCard.credentialId || existingCard.credential_id || '';
  const currentAuthCode = existingCard.authCode || existingCard.auth_code || '';
  const currentRegistro = existingCard.registro || '';
  const currentQrToken = existingCard.qrToken || existingCard.qr_token || '';

  const proposedCredId = incomingData.credentialId ?? incomingData.credential_id;
  const proposedAuthCode = incomingData.authCode ?? incomingData.auth_code;
  const proposedRegistro = incomingData.registro;
  const proposedQrToken = incomingData.qrToken ?? incomingData.qr_token;

  const conflicts: Array<{ field: ImmutableCarteirinhaField; currentValue: string; proposedValue: string }> = [];

  if (currentCredId && proposedCredId !== undefined && proposedCredId !== null && proposedCredId !== '') {
    if (String(proposedCredId).trim().toUpperCase() !== String(currentCredId).trim().toUpperCase()) {
      conflicts.push({
        field: 'credentialId',
        currentValue: currentCredId,
        proposedValue: String(proposedCredId),
      });
    }
  }

  if (currentAuthCode && proposedAuthCode !== undefined && proposedAuthCode !== null && proposedAuthCode !== '') {
    if (String(proposedAuthCode).trim().toUpperCase() !== String(currentAuthCode).trim().toUpperCase()) {
      conflicts.push({
        field: 'authCode',
        currentValue: currentAuthCode,
        proposedValue: String(proposedAuthCode),
      });
    }
  }

  if (currentRegistro && proposedRegistro !== undefined && proposedRegistro !== null && proposedRegistro !== '') {
    if (String(proposedRegistro).trim().toUpperCase() !== String(currentRegistro).trim().toUpperCase()) {
      conflicts.push({
        field: 'registro',
        currentValue: currentRegistro,
        proposedValue: String(proposedRegistro),
      });
    }
  }

  if (currentQrToken && proposedQrToken !== undefined && proposedQrToken !== null && proposedQrToken !== '') {
    if (String(proposedQrToken).trim() !== String(currentQrToken).trim()) {
      conflicts.push({
        field: 'qrToken',
        currentValue: currentQrToken,
        proposedValue: String(proposedQrToken),
      });
    }
  }

  if (conflicts.length > 0) {
    if (!options.isExplicitReissuance) {
      return {
        allowed: false,
        code: 'CARTEIRINHA_IDENTITY_IMMUTABLE',
        error: `OPERAÇÃO BLOQUEADA: A carteirinha já emitida possui identidade técnica imutável (${conflicts.map(c => `${c.field}: ${c.currentValue} -> ${c.proposedValue}`).join(', ')}). Nenhuma operação normal (renovação, status, salvar dados) pode alterar sua identidade. A alteração exige o procedimento explícito e auditado de Reemissão de Carteirinha.`,
        conflicts,
      };
    }
  }

  // Sanitized payload preserves existing immutable fields unless explicit reissuance
  const sanitized = { ...incomingData };
  if (!options.isExplicitReissuance) {
    if (currentCredId) sanitized.credentialId = currentCredId;
    if (currentAuthCode) sanitized.authCode = currentAuthCode;
    if (currentRegistro) sanitized.registro = currentRegistro;
    if (currentQrToken) sanitized.qrToken = currentQrToken;
  }

  return {
    allowed: true,
    code: 'VALID',
    sanitizedPayload: sanitized,
  };
}

/**
 * Sanitizes any normal update payload (e.g. status/update, validade renewal, photo update)
 * to guarantee that immutable identity fields cannot be accidentally or silently overwritten.
 */
export function sanitizeCarteirinhaUpdatePayload(
  existingCard: any | null | undefined,
  incomingPayload: Record<string, any>
): Record<string, any> {
  const result = validateCarteirinhaIdentityImmutability(existingCard, incomingPayload, {
    isExplicitReissuance: false,
  });

  if (!result.allowed && result.code === 'MASTER_ADMIN_PROTECTED') {
    // Return payload forced to canonical Master Admin fields
    return {
      ...incomingPayload,
      credentialId: MASTER_ADMIN_CARTEIRINHA.credentialId,
      authCode: MASTER_ADMIN_CARTEIRINHA.authCode,
      registro: MASTER_ADMIN_CARTEIRINHA.registro,
      qrToken: MASTER_ADMIN_CARTEIRINHA.qrToken,
      validade: MASTER_ADMIN_CARTEIRINHA.validade,
      status: 'ativo',
    };
  }

  return result.sanitizedPayload || { ...incomingPayload };
}

/**
 * Logs a carteirinha identity security event to both carteirinha_logs and audit_logs.
 */
export async function logCarteirinhaIdentityEvent(event: {
  action: 'IDENTITY_RESTORED' | 'IDENTITY_MODIFICATION_BLOCKED' | 'EXPLICIT_REISSUANCE';
  cardId: string;
  credentialId: string;
  titularNome: string;
  operatorId?: string | number;
  operatorNome?: string;
  motivo: string;
  beforeState?: Record<string, any>;
  afterState?: Record<string, any>;
  conflicts?: any[];
}): Promise<void> {
  try {
    const nowIso = new Date().toISOString();
    const eventId = `cid-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    // 1. Log in audit_logs
    await db.insert(schema.auditLogs).values({
      id: eventId,
      userId: String(event.operatorId || 'system'),
      acao: event.action,
      detalhe: `[Carteirinha Identity Guard] ${event.action} para titular ${event.titularNome} (${event.credentialId}): ${event.motivo}`,
      rawLog: {
        action: event.action,
        cardId: event.cardId,
        titularNome: event.titularNome,
        credentialId: event.credentialId,
        motivo: event.motivo,
        result: event.action === 'IDENTITY_MODIFICATION_BLOCKED' ? 'blocked' : 'success',
        beforeState: event.beforeState || null,
        afterState: event.afterState || null,
        conflicts: event.conflicts,
        timestamp: nowIso,
      },
    }).catch((err) => {
      console.warn('[logCarteirinhaIdentityEvent audit_logs warn]:', err?.message || err);
    });

    // 2. Log in carteirinha_logs
    await db.insert(schema.carteirinhaLogs).values({
      id: eventId,
      credentialId: event.credentialId,
      userId: String(event.operatorId || 'system'),
      userNome: event.titularNome || 'Sistema',
      dataHora: nowIso,
      metodo: 'identity_guard',
      resultado: event.action,
      rawLog: {
        action: event.action,
        cardId: event.cardId,
        motivo: event.motivo,
        operator: event.operatorNome || 'Sistema',
        timestamp: nowIso,
      },
    }).catch((err) => {
      console.warn('[logCarteirinhaIdentityEvent carteirinha_logs warn]:', err?.message || err);
    });
  } catch (err) {
    console.error('[logCarteirinhaIdentityEvent Error]:', err);
  }
}
