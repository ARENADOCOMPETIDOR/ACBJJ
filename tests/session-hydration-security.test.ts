import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  hasGeneralAdminHydrationScope,
  preferNewestArenaSessionToken,
} from '../src/utils/sessionHydration.js';

function arenaToken(iat: number): string {
  const payload = Buffer.from(JSON.stringify({
    uid: 'admin-1',
    iat,
    exp: iat + 604800,
    jti: '0123456789abcdef',
  })).toString('base64url');
  return `acbjj.v1.${payload}.signature`;
}

describe('Proteção da sessão e do escopo administrativo', () => {
  it('preserva o token armazenado mais recente quando chega um token antigo do mesmo usuário', () => {
    const older = arenaToken(100);
    const newer = arenaToken(200);
    assert.equal(preferNewestArenaSessionToken(older, [newer]), newer);
  });

  it('aceita o token recebido quando ele é mais recente que os storages', () => {
    const older = arenaToken(100);
    const newer = arenaToken(300);
    assert.equal(preferNewestArenaSessionToken(newer, [older]), newer);
  });

  it('recupera o token armazenado válido quando o perfil recebido não traz token assinado', () => {
    const stored = arenaToken(200);
    assert.equal(preferNewestArenaSessionToken('', [stored]), stored);
  });

  it('não inventa sessão quando não existe token Arena válido', () => {
    assert.equal(preferNewestArenaSessionToken('', ['token-campadmin-old', 'invalid']), null);
  });

  it('não restringe hidratação de visitantes nem de outros perfis', () => {
    assert.equal(hasGeneralAdminHydrationScope({ tipo: 'aluno', id: 'a1' }, {}), true);
    assert.equal(hasGeneralAdminHydrationScope(null, null), true);
  });

  it('aceita payload administrativo que contém o próprio administrador e a lista de alunos', () => {
    assert.equal(hasGeneralAdminHydrationScope(
      { tipo: 'admin', uid: 'admin-1', id: '1' },
      { usuarios: [{ uid: 'admin-1', id: '1' }], alunos: [] },
    ), true);
  });

  it('rejeita payload público ou de outro escopo para uma sessão de administrador', () => {
    assert.equal(hasGeneralAdminHydrationScope(
      { tipo: 'admin', uid: 'admin-1', id: '1' },
      { usuarios: [], alunos: [] },
    ), false);
    assert.equal(hasGeneralAdminHydrationScope(
      { tipo: 'admin', uid: 'admin-1', id: '1' },
      { noticias: [], videos: [] },
    ), false);
  });
});
