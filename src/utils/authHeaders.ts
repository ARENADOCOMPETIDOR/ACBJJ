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
      if (parsed) {
        // Se for estrutura de arena_campadmin_session { token, admin }
        const campAdminToken = parsed.token || (parsed.admin?.id ? `token-campadmin-${parsed.admin.id}` : '');
        // Se for estrutura de arena_session { uid, token, id }
        const userToken = parsed.token || (parsed.uid ? `token-${parsed.uid}` : (parsed.id ? `token-${parsed.id}` : ''));
        const token = isCampAdminScope ? (campAdminToken || userToken) : (userToken || campAdminToken);
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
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

