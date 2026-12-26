import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasGeneralAdminHydrationScope } from '../src/utils/sessionHydration';

const admin = { tipo: 'admin', uid: '1', id: '349' };
const adminPayload = {
  usuarios: [{ uid: 'other-user', id: '10', tipo: 'professor' }],
  alunos: [],
  __acbjjDataScope: 'admin',
};

assert.equal(hasGeneralAdminHydrationScope(admin, adminPayload), true);
assert.equal(Object.prototype.hasOwnProperty.call(adminPayload, '__acbjjDataScope'), false);

for (const scope of ['organizer', 'scoped', 'public']) {
  assert.equal(hasGeneralAdminHydrationScope(admin, {
    usuarios: [{ uid: 'some-user', id: '10' }],
    alunos: [],
    __acbjjDataScope: scope,
  }), false);
}

assert.equal(hasGeneralAdminHydrationScope({ tipo: 'professor', uid: 'p1' }, {
  usuarios: [], alunos: [], __acbjjDataScope: 'scoped',
}), true);
assert.equal(hasGeneralAdminHydrationScope({ tipo: 'professor', uid: 'p1' }, {
  usuarios: [], alunos: [], __acbjjDataScope: 'admin',
}), false);
assert.equal(hasGeneralAdminHydrationScope(admin, {
  usuarios: [{ uid: '1', id: '349', tipo: 'admin' }], alunos: [],
}), true);
assert.equal(hasGeneralAdminHydrationScope(admin, { noticias: [] }), false);

const endpoint = readFileSync('api/cloudsql/[...path].ts', 'utf8');
assert.match(endpoint, /responsePath\.endsWith\('\/data'\)[\s\S]*authenticatedUser\?\.isAdmin === true[\s\S]*payload\.__acbjjDataScope = isVerifiedAdmin[\s\S]*originalSend\(body\)/);
const dataEndpoint = readFileSync('api/_lib/system-endpoints.ts', 'utf8');
assert.ok(dataEndpoint.includes('const scopedState = { ...scopeSystemStateForCaller(state, examCaller) };'));
assert.ok(dataEndpoint.includes('Object.assign(state, scopedState)'));

// Reproduz o alias antigo: a cópia permanece íntegra após a limpeza da origem.
const originalState = { usuarios: [{ id: 1 }], alunos: [{ id: 2 }], turmas: [{ id: 3 }] };
const scopedCopy = { ...originalState };
for (const key of Object.keys(originalState)) delete originalState[key];
Object.assign(originalState, scopedCopy);
assert.deepEqual(originalState.usuarios, [{ id: 1 }]);
assert.deepEqual(originalState.alunos, [{ id: 2 }]);
console.log('Todos os testes do marcador de escopo de hidratação passaram.');
