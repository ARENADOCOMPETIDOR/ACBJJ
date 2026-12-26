export function getAuthHeaders(
  extraHeaders: Record<string, string> = {},
  preferCampAdmin: boolean = false
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  // Se o chamador já forneceu Authorization explicitamente, preserva
  if (extraHeaders['Authorization']) {
    return headers;
  }

  try {
    const isCampAdminScope = preferCampAdmin || extraHeaders['X-Auth-Scope'] === 'campadmin';

    let sessionStr: string | null = null;
    if (isCampAdminScope) {
      sessionStr =
        localStorage.getItem('arena_campadmin_session') ||
        sessionStorage.getItem('arena_campadmin_session') ||
        localStorage.getItem('arena_session') ||
        sessionStorage.getItem('arena_session');
    } else {
      sessionStr =
        localStorage.getItem('arena_session') ||
        sessionStorage.getItem('arena_session') ||
        localStorage.getItem('arena_campadmin_session') ||
        sessionStorage.getItem('arena_campadmin_session');
    }

    if (sessionStr) {
      const parsed = JSON.parse(sessionStr);
      const token = typeof parsed?.token === 'string' ? parsed.token.trim() : '';

      // A API da Arena aceita tokens HMAC assinados; rotas de organizadores
      // de campeonatos aceitam seu token próprio, emitido e salvo pelo servidor.
      // Nunca fabricar token a partir de UID ou ID local.
      const isArenaToken = token.startsWith('acbjj.v1.');
      const isChampionshipAdminToken = token.startsWith('token-campadmin-') && Boolean(parsed?.admin?.id);
      if (isArenaToken || isChampionshipAdminToken) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
  } catch (err) {
    console.warn('[authHeaders] Error reading session from storage:', err);
  }

  return headers;
}

export function getCampAdminAuthHeaders(extraHeaders: Record<string, string> = {}): Record<string, string> {
  return getAuthHeaders(extraHeaders, true);
}

export async function getFreshAuthHeaders(extraHeaders: Record<string, string> = {}): Promise<Record<string, string>> {
  return getAuthHeaders(extraHeaders);
}

