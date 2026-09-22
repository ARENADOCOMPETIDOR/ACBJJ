import { db } from './db.js';
import * as schema from './schema.js';
import { eq } from 'drizzle-orm';

export function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

export function isValidCredentialId(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  return /^CARD-[0-9]{4}-[A-Z0-9]{4}$/i.test(id.trim());
}

export function isValidAuthCode(code: string | null | undefined): boolean {
  if (!code || typeof code !== 'string') return false;
  const trimmed = code.trim();
  if (trimmed.startsWith('AUTH-')) return false;
  return /^ACBJJ-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(trimmed);
}

export function isValidRegistro(reg: string | null | undefined): boolean {
  if (!reg || typeof reg !== 'string') return false;
  const trimmed = reg.trim();
  if (trimmed === 'null' || trimmed === 'undefined' || trimmed === '') return false;
  return /^ACBJJ2026\d+$/i.test(trimmed);
}

export interface CarteirinhaAuditItem {
  id: string;
  titular: string;
  entityType: string;
  entityId: string;
  userId: string;
  previous: {
    credentialId: string | null;
    authCode: string | null;
    registro: string | null;
  };
  repaired: {
    credentialId: string;
    authCode: string;
    registro: string;
    qrToken: string;
  };
}

export interface CarteirinhaAuditReport {
  totalAnalyzed: number;
  totalValidIntact: number;
  totalRepaired: number;
  repairedItems: CarteirinhaAuditItem[];
  intactItems: Array<{ id: string; titular: string; credentialId: string; authCode: string; registro: string }>;
}

export async function auditAndRepairCarteirinhasInDatabase(): Promise<CarteirinhaAuditReport> {
  const cards = await db.select().from(schema.carteirinhas);
  const users = await db.select().from(schema.users);
  const alunos = await db.select().from(schema.alunos);

  const usedAuthCodes = new Map<string, string>();
  const usedCredentialIds = new Map<string, string>();

  const repairedItems: CarteirinhaAuditItem[] = [];
  const intactItems: Array<{ id: string; titular: string; credentialId: string; authCode: string; registro: string }> = [];

  // Passo 1: Registrar todas as credenciais que já estão 100% no padrão correto para mantê-las estritamente intocadas
  for (const c of cards) {
    const isCredValid = isValidCredentialId(c.credentialId);
    const isAuthValid = isValidAuthCode(c.authCode);
    const isRegValid = isValidRegistro(c.registro);

    if (isCredValid && isAuthValid && isRegValid) {
      usedAuthCodes.set(c.authCode!.trim(), c.id);
      usedCredentialIds.set(c.credentialId!.trim(), c.id);
      intactItems.push({
        id: c.id,
        titular: c.userNome,
        credentialId: c.credentialId!,
        authCode: c.authCode!,
        registro: c.registro!,
      });
    }
  }

  // Passo 2: Reparar todos os registros fora do padrão, garantindo unicidade sem colisões
  for (const c of cards) {
    const isCredValid = isValidCredentialId(c.credentialId);
    const isAuthValid = isValidAuthCode(c.authCode);
    const isRegValid = isValidRegistro(c.registro);

    // Se já estava válida, já foi registrada no passo 1 e não é tocada
    if (isCredValid && isAuthValid && isRegValid) {
      continue;
    }

    // Identificar a pessoa canônica para restaurar o nome caso esteja genérico ("Titular")
    let realNome = c.userNome;
    const u = users.find(x => x.uid === c.userId || (c.entityId && String(x.id) === String(c.entityId)) || String(x.id) === String(c.id));
    const a = alunos.find(x => (c.entityId && String(x.id) === String(c.entityId)) || String(x.id) === String(c.id));
    if ((!realNome || realNome === 'Titular') && u) {
      realNome = u.name || (u as any).nome || realNome;
    } else if ((!realNome || realNome === 'Titular') && a) {
      realNome = a.nome || realNome;
    }

    const entityType = c.entityType || (String(c.id).startsWith('student-') ? 'student' : 'user');
    const rawEntityId = String(c.entityId || c.userId || c.id || '');
    const cleanEntityId = rawEntityId.replace(/\D/g, '') || (u ? String(u.id) : (a ? String(a.id) : '1'));

    const baseHashKey = `${entityType}-${cleanEntityId}`;
    let attempt = 0;
    let newCredentialId = '';
    let newAuthCode = '';

    while (
      !newAuthCode ||
      !newCredentialId ||
      !isValidCredentialId(newCredentialId) ||
      !isValidAuthCode(newAuthCode) ||
      (usedAuthCodes.has(newAuthCode) && usedAuthCodes.get(newAuthCode) !== c.id) ||
      (usedCredentialIds.has(newCredentialId) && usedCredentialIds.get(newCredentialId) !== c.id)
    ) {
      const salt = attempt === 0 ? '' : `-att-${attempt}`;
      const h1 = simpleHash(`seed1-${baseHashKey}${salt}`).toString(36).toUpperCase().padStart(4, '7').substring(0, 4);
      const h2 = simpleHash(`seed2-${baseHashKey}${salt}`).toString(36).toUpperCase().padStart(4, '9').substring(0, 4);
      newCredentialId = `CARD-${cleanEntityId.padStart(4, '0').slice(-4)}-${h1}`;
      newAuthCode = `ACBJJ-${h1}-${h2}`;
      attempt++;
    }

    usedAuthCodes.set(newAuthCode, c.id);
    usedCredentialIds.set(newCredentialId, c.id);

    const newRegistro = `ACBJJ2026${cleanEntityId.padStart(3, '0')}`;
    const newQrToken = `/verify/card/${newCredentialId}`;

    const rawC = typeof c.rawCarteirinha === 'object' && c.rawCarteirinha !== null ? (c.rawCarteirinha as any) : {};
    const updatedRaw = {
      ...rawC,
      id: c.id,
      credentialId: newCredentialId,
      authCode: newAuthCode,
      registro: newRegistro,
      qrToken: newQrToken,
      userNome: realNome,
      updatedAt: new Date().toISOString(),
    };

    await db.update(schema.carteirinhas)
      .set({
        credentialId: newCredentialId,
        authCode: newAuthCode,
        registro: newRegistro,
        qrToken: newQrToken,
        userNome: realNome,
        rawCarteirinha: updatedRaw,
        updatedAt: new Date(),
      })
      .where(eq(schema.carteirinhas.id, c.id));

    repairedItems.push({
      id: c.id,
      titular: realNome,
      entityType,
      entityId: cleanEntityId,
      userId: c.userId,
      previous: {
        credentialId: c.credentialId,
        authCode: c.authCode,
        registro: c.registro,
      },
      repaired: {
        credentialId: newCredentialId,
        authCode: newAuthCode,
        registro: newRegistro,
        qrToken: newQrToken,
      },
    });
  }

  return {
    totalAnalyzed: cards.length,
    totalValidIntact: intactItems.length,
    totalRepaired: repairedItems.length,
    repairedItems,
    intactItems,
  };
}
