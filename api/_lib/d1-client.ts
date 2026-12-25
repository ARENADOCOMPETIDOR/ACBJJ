type D1ProxyResponse = {
  rows?: any[];
  rowObjects?: Record<string, any>[];
  meta?: Record<string, any>;
  results?: D1ProxyResponse[];
  error?: string;
};

function getD1BaseUrl(): string {
  return String(process.env.ACBJJ_D1_API_URL || '').trim().replace(/\/+$/, '');
}

function getD1Token(): string {
  return String(process.env.ACBJJ_D1_API_TOKEN || '').trim();
}

export function isD1Configured(): boolean {
  const baseUrl = getD1BaseUrl();
  const token = getD1Token();
  return /^https:\/\//i.test(baseUrl) && token.length >= 32;
}

export async function d1Call<T extends D1ProxyResponse = D1ProxyResponse>(
  endpoint: string,
  payload?: Record<string, any>,
): Promise<T> {
  const baseUrl = getD1BaseUrl();
  const token = getD1Token();
  if (!/^https:\/\//i.test(baseUrl) || token.length < 32) {
    throw new Error('Cloudflare D1 não configurado: defina ACBJJ_D1_API_URL e ACBJJ_D1_API_TOKEN no servidor.');
  }

  const normalizedEndpoint = endpoint.replace(/^\/+/, '');
  const response = await fetch(baseUrl + '/' + normalizedEndpoint, {
    method: payload === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json',
      ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    cache: 'no-store',
  });

  const raw = await response.text();
  let parsed: any;
  try { parsed = raw ? JSON.parse(raw) : {}; }
  catch { throw new Error('Resposta inválida do serviço Cloudflare D1 (HTTP ' + response.status + ').'); }

  if (!response.ok || parsed?.success === false) {
    const detail = typeof parsed?.error === 'string' ? parsed.error : 'Falha na comunicação com Cloudflare D1.';
    throw new Error(detail + ' (HTTP ' + response.status + ')');
  }
  return parsed as T;
}

export async function d1Health(): Promise<any> {
  return d1Call<any>('health');
}

export async function getDatabaseDiagnostics(): Promise<any> {
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production' || process.env.ACBJJ_DATABASE_DRIVER === 'd1') return d1Health();
  return { ok: true, database: 'PostgreSQL', driver: 'postgres' };
}
