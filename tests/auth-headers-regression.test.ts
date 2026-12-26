import { getArenaAuthHeaders, getAuthHeaders, getCampAdminAuthHeaders } from '../src/utils/authHeaders.js';

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
  removeItem(key: string): void { this.values.delete(key); }
  clear(): void { this.values.clear(); }
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log('PASS:', message);
}

function arenaToken(iat: number): string {
  const payload = btoa(JSON.stringify({ uid: '1', iat, exp: iat + 604800, jti: 'abcdefghijklmnop' }));
  return 'acbjj.v1.' + payload.replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_') + '.signature';
}

const local = new MemoryStorage();
const session = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });

local.setItem('arena_session', JSON.stringify({ uid: '1', token: arenaToken(100) }));
session.setItem('arena_session', JSON.stringify({ uid: '1', token: arenaToken(200) }));
const headers = getAuthHeaders();
assert(headers.Authorization === 'Bearer ' + arenaToken(200), 'seleciona a sessão Arena mais recente entre os storages');

local.clear();
session.clear();
session.setItem('arena_campadmin_session', JSON.stringify({ admin: { id: 'camp-1' }, token: 'token-campadmin-valid' }));
assert(getArenaAuthHeaders().Authorization === undefined, 'não envia token de campeonato para /api/update-state');
assert(getAuthHeaders().Authorization === 'Bearer token-campadmin-valid', 'preserva o fallback de sessão de campeonato para fluxos legados');
assert(getCampAdminAuthHeaders().Authorization === 'Bearer token-campadmin-valid', 'prioriza o token de campeonato no escopo próprio');

local.setItem('arena_session', JSON.stringify({ uid: '1', token: arenaToken(300) }));
const explicit = getAuthHeaders({ Authorization: 'Bearer explicit-token' });
assert(explicit.Authorization === 'Bearer explicit-token', 'preserva Authorization explicitamente fornecido');

console.log('Todos os testes de seleção de sessão passaram.');