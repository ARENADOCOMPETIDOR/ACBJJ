export interface SessionHydrationIdentity {
  tipo?: unknown;
  uid?: unknown;
  id?: unknown;
}

function tokenIssuedAt(token: unknown): number {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 4 || parts[0] !== 'acbjj' || parts[1] !== 'v1') return 0;
  try {
    const encoded = parts[2].replace(/-/g, '+').replace(/_/g, '/');
    const payload = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '='));
    const match = payload.match(/"iat"\s*:\s*(\d+)/);
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}

/**
 * Impede que uma sessão de administrador geral aceite como hidratação
 * completa um payload público/anônimo ou de outro escopo.
 */
export function hasGeneralAdminHydrationScope(
  session: SessionHydrationIdentity | null | undefined,
  data: unknown,
): boolean {
  if (String(session?.tipo || '').trim().toLowerCase() !== 'admin') return true;
  if (!data || typeof data !== 'object') return false;

  const payload = data as { usuarios?: unknown; alunos?: unknown };
  if (!Array.isArray(payload.usuarios) || !Array.isArray(payload.alunos)) return false;

  const identities = [session?.uid, session?.id]
    .map((value) => String(value || '').trim())
    .filter(Boolean);
  if (identities.length === 0) return false;

  return payload.usuarios.some((row: any) => {
    if (!row || typeof row !== 'object') return false;
    const rowIdentities = [row.uid, row.id]
      .map((value) => String(value || '').trim())
      .filter(Boolean);
    return identities.some((identity) => rowIdentities.includes(identity));
  });
}

/**
 * Seleciona o token Arena emitido mais recentemente entre a sessão recebida
 * e os tokens já guardados para o mesmo usuário.
 */
export function preferNewestArenaSessionToken(
  incomingToken: unknown,
  sameUserStoredTokens: unknown[],
): string | null {
  const incoming = typeof incomingToken === 'string' ? incomingToken.trim() : '';
  const validStoredTokens = sameUserStoredTokens
    .filter((token): token is string => typeof token === 'string' && token.trim().startsWith('acbjj.v1.'))
    .map((token) => token.trim())
    .sort((a, b) => tokenIssuedAt(b) - tokenIssuedAt(a));
  const newestStoredToken = validStoredTokens[0] || '';

  if (!incoming.startsWith('acbjj.v1.')) return newestStoredToken || null;
  if (newestStoredToken && tokenIssuedAt(newestStoredToken) > tokenIssuedAt(incoming)) {
    return newestStoredToken;
  }
  return incoming;
}
