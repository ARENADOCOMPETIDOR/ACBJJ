import { readFileSync } from 'node:fs';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log('PASS:', message);
}

const routes = readFileSync(new URL('../api/_lib/db-routes.ts', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const endpoints = readFileSync(new URL('../api/_lib/system-endpoints.ts', import.meta.url), 'utf8');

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
  /if \(!authHeader\) return next\(\);/.test(routes) &&
  /if \(!token\)[\s\S]*?status\(401\)/.test(routes),
  'somente ausência de credencial permite acesso anônimo; credencial malformada é recusada'
);

const publicKeys = endpoints.match(/const PUBLIC_STATE_KEYS = \[([\s\S]*?)\];/)?.[1] || '';
assert(publicKeys.length > 0, 'allowlist de dados públicos está definida');
assert(!/['"]liveStreams['"]/.test(publicKeys), 'transmissões ficam fora do payload público genérico');
for (const key of ['grade', 'noticias', 'videos', 'carouselFotos', 'themeKey', 'logoApp']) {
  assert(new RegExp(`['"]${key}['"]`).test(publicKeys), `dado público ${key} continua liberado`);
}

const fetchBlock = app.match(
  /const fetchLatestData = useCallback\(async \(attempt = 1, isManual = false, forceAnonymous = false\) => \{([\s\S]*?)\n  \}, \[\]\);/
)?.[1] || '';
assert(fetchBlock.length > 0, 'rotina inicial de sincronização está localizada');
assert(
  /const requestHeaders(?:: Record<string, string>)? = forceAnonymous \? cacheHeaders : getAuthHeaders\(cacheHeaders\)/.test(fetchBlock),
  'primeira carga consulta dados públicos mesmo sem sessão'
);
assert(
  !/if\s*\(!storedSession\?\.token\)[\s\S]*?return true;/.test(fetchBlock),
  'navegador limpo não encerra a hidratação antes da consulta ao servidor'
);
assert(
  /if \(response\.status === 401\)[\s\S]*?error\.status = 401;[\s\S]*?throw error;/.test(fetchBlock),
  'sessão recusada é preservada e não cai silenciosamente para consulta anônima'
);
assert(
  /if \(err\?\.status === 401\)[\s\S]*?return false;/.test(fetchBlock),
  'sessão recusada não libera a hidratação administrativa'
);
assert(
  !/persistSessionUser\(null\)/.test(fetchBlock),
  'falha de hidratação não apaga automaticamente a sessão armazenada'
);
assert(
  /return fetchLatestData\(attempt \+ 1, isManual, forceAnonymous\)/.test(fetchBlock),
  'repetições preservam o modo de autenticação'
);

const processBlock = app.match(
  /const processDataUpdate = \(data: any, isInitialHydration = false\): boolean => \{([\s\S]*?)\n  \};/
)?.[1] || '';
assert(processBlock.length > 0, 'processador de atualizações do estado está localizado');
assert(
  /return true;[\s\S]*?catch \(err\)[\s\S]*?return false;/.test(processBlock),
  'processamento informa sucesso ou falha explicitamente'
);
assert(
  !/finally[\s\S]*?setIsHydrated\(true\)/.test(processBlock),
  'atualizações parciais e eventos em tempo real não liberam a hidratação inicial'
);
assert(
  /processDataUpdate\(data, true\)\)/.test(fetchBlock) &&
  /processDataUpdate\(fullData, true\)\)/.test(fetchBlock),
  'a hidratação inicial só é concluída quando o payload foi processado com sucesso'
);

console.log('Todos os testes de carga pública e isolamento de sessão passaram.');
