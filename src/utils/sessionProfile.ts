/**
 * Atualiza os dados do perfil da sessão com o registro canônico carregado do servidor.
 * O token é mantido localmente; nome, ID, UID, papel e status vêm do banco.
 */
export function mergeCanonicalSessionUser(sessionUser: any, canonicalUser: any): any {
  if (!sessionUser || !canonicalUser) return sessionUser;

  const isMasterAdmin =
    canonicalUser.tipo === 'admin' ||
    Number(canonicalUser.id) === 349 ||
    String(canonicalUser.id || '') === '349';

  const canonicalPhoto =
    canonicalUser.fotoPerfil ||
    (isMasterAdmin
      ? '/api/avatar/349'
      : canonicalUser.id
        ? `/api/avatar/${canonicalUser.id}`
        : '');

  return {
    ...sessionUser,
    ...canonicalUser,
    // A autenticação permanece vinculada ao token já emitido para esta sessão.
    token: sessionUser.token || canonicalUser.token || '',
    fotoPerfil: canonicalPhoto || sessionUser.fotoPerfil || '',
  };
}
