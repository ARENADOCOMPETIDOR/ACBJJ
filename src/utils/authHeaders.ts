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

    const sessionKeys = isCampAdminScope
      ? ['arena_campadmin_session', 'arena_session']
      : ['arena_session', 'arena_campadmin_session'];

    // Continua procurando até encontrar uma sessão real, mesmo que um storage
    // contenha um registro legado/inválido e o outro ainda tenha a sessão ativa.
    const sessionStores = [localStorage, sessionStorage];
    for (const store of sessionStores) {
      let authenticated = false;
      for (const key of sessionKeys) {
        const sessionStr = store.getItem(key);
        if (!sessionStr) continue;
        try {
          const parsed = JSON.parse(sessionStr);
          const token = typeof parsed?.token === 'string' ? parsed.token.trim() : '';
          const isArenaToken = token.startsWith('acbjj.v1.');
          const isChampionshipAdminToken = token.startsWith('token-campadmin-') && Boolean(parsed?.admin?.id);
          if (isArenaToken || isChampionshipAdminToken) {
            headers['Authorization'] = `Bearer ${token}`;
            authenticated = true;
            break;
          }
        } catch {}
      }
      if (authenticated) break;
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

