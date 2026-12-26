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
 * Impede que uma sess√£o de administrador geral aceite como hidrata√ß√£o
 * completa um payload p√∫blico/an√¥nimo ou de outro escopo.
 */
export function hasGeneralAdminHydrationScope(
  session: SessionHydrationIdentity | null | undefined,
  data: unknown,
  serverScope?: unknown,
): boolean {
  const isAdminSession = String(session?.tipo || '').trim().toLowerCase() === 'admin';
  const normalizedServerScope = String(serverScope || '').trim().toLowerCase();
  const isAdminResponse = normalizedServerScope === 'admin';

  if (!isAdminSession) return normalizedServerScope ? !isAdminResponse : true;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;

  const payload = data as { usuarios?: unknown; alunos?: unknown };
  if (!Array.isArray(payload.usuarios) || !Array.isArray(payload.alunos)) return false;

  // Quando a API informa o escopo, esse valor √© a autoridade do servidor.
  if (norm∂ªßq´^