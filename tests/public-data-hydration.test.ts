import { readFileSync } from 'node:fs';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log('PASS:', message);
}

const routes = readFileSync(new URL('../api/_lib/db-routes.ts', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const endpoints = readFileSync(new URL('../api/_lib/system-endpoints.ts', import.meta.url), 'utf8');
const stateLoader = readFileSync(new URL('../api/_lib/cloudsql-state.ts', import.meta.url), 'utf8');

assert(
  routes.includes("router.get('/data', optionalDataAuth, handleDataRoute)"),
  'GET /api/data aceita visitante sem sessão e aplica o filtro público'
);
assert(
  routes.includes("router.all('/data', requireDataAuth, handleDataRoute)"),
  'métodos diferentes de GET continuam protegidos'
);
assert(
  routes.includes("router.all('/update-state', requireAuth, handleUpdateStateRoute)"),
  'gravações continuam exigindo autenticação'
);
assert(
  /res\.setHeader\('X-ACBJJ-Data-Scope', getSystemStateHydrationScope\(auth\)\)/.test(endpoints),
  'o escopo administrativo da resposta é definido pela autenticação validada no servidor'
);
assert(
  /catch \(err\) \{[\s\S]*?throw err;[\s\S]*?\n  \}/.test(stateLoader) &&
  !/catch \(err\) \{[\s\S]*?return \{ \.\.\.defaultState \};/.test(stateLoader),
  'falha ao ler o estado não é mascarada como sincronização válida com dados iniciais'
);
assert(
  /if \(!authHeader\) return ���q�^