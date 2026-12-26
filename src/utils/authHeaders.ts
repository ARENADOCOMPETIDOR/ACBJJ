function getTokenIssuedAt(token: string): number {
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

export function getAuthHeaders(
  extraHeaders: Record<string, string> = {},
  preferCampAdmin: boolean = false,
  arenaOnly: boolean = false
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  // Uma Authorization explícita pertence ao chamador e nunca é substituída.
  if (extraHeaders['Authorization'] || extraHeaders['authorization']) {
    return headers;
  }

  try {
    const isCampAdminScope = preferCampAdmin || extraHeaders['X-Auth-Scope'] === 'campadmin';
    const sessionKeys = isCampAdminScope
      ? ['arena_campadmin_session', 'arena_session']
      : ['arena_session', 'arena_campadmin_session'];

    const stores = [
      typeof localStorage !== 'undefined' ? localStorage : null,
      typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    ].filter((store): store is Storage => Boolean(store));

    const candidates: Array<{ token: string; priority: number; issuedAt: number; order: number }> = [];
    let order = 0;

    for (const store of stores) {
      for (const key of sessionKeys) {
        const sessionStr = store.getItem(key);
        if (!sessionStr) continue;
        try {
          const parsed = JSON.parse(sessionStr);
          const token = typeof parsed?.token === 'string' ? parsed.token.trim() : '';
          const isArenaToken = token.startsWith('acbjj.v1.');
          const isChampionshipAdminToken =
            token.startsWith('token-campadmin-') && Boolean(parsed?.admin?.id);

          // A função de escopo exclusivo da Arena rejeita credenciais de campeonato; os demais fluxos mantêm compatibilidade.
          if (isArenaToken || (!arenaOnly && isChampionshipAdminToken)) {
            candidates.push({
              token,
              priority: isCampAdminScope
                ? (isChampionshipAdminToken ? 1 : 0)
                : (isArenaToken ? 1 : 0),
              issuedAt: isArenaToken ? getTokenIssuedAt(token) : 0,
              order: order++,
            });
          }
        } catch {}
      }
    }

    candidates.sort((a, b) =>
      b.priority - a.priority ||
      b.issuedAt - a.issuedAt ||
      a.order - b.order
    );

    if (candidates.length > 0) {
      headers['Authorization'] = `Bearer ${candidates[0].token}`;
    }
  } catch (err) {
    console.warn('[authHeaders] Error reading session from storage:', err);
  }

  return headers;
}

export function getCampAdminAuthHeaders(extraHeaders: Record<string, string> = {}): Record<string, string> {
  return getAuthHeaders(extraHeaders, true);
}

/**
 * Credencial exclusiva da Arena, usada por gravações gerais como /api/update-state.
 * Nunca envia token de administrador de campeonato para endpoints protegidos por requireAuth.
 */
export function getArenaAuthHeaders(extraHeaders: Record<string, string> = {}): Record<string, string> {
  return getAuthHeaders(extraHeaders, false, true);
}

export async function getFreshAuthHeaders(extraHeaders: Record<string, string> = {}): Promise<Record<string, string>> {
  return getAuthHeaders(extraHeaders);
}
